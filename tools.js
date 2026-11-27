// tools.js — ferramentas nativas do Forja: shell/git/dependências via Termux.
// Cada ferramenta aqui é o que o modelo de IA pode "chamar" durante o raciocínio.

import { TermuxBridge, isDangerousCommand } from './termux-bridge.js';
import { Permissions } from './permissions.js';
import { Hooks } from './hooks.js';
import { Memory } from './memory.js';

// injetado pelo app.js — abre o modal de confirmação e resolve true/false
let confirmFn = async () => true;
export function setConfirmHandler(fn) { confirmFn = fn; }

export const BuiltinTools = [
  {
    name: 'run_shell',
    description: 'Executa um comando de shell real no Termux do aparelho (bash). Use para git, npm, pip, ls, cat etc.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Comando completo a executar' },
        workdir: { type: 'string', description: 'Diretório de trabalho (opcional)' },
      },
      required: ['command'],
    },
    async execute({ command, workdir }) {
      const cmdCheck = await Permissions.checkCommand(command);
      if (!cmdCheck.ok) return `Bloqueado: ${cmdCheck.reason}`;
      if (workdir) {
        const pathCheck = await Permissions.checkPath(workdir);
        if (!pathCheck.ok) return `Bloqueado: ${pathCheck.reason}`;
      }
      if (isDangerousCommand(command)) {
        const ok = await confirmFn(command);
        if (!ok) return 'Operação cancelada pelo usuário.';
      }
      await Hooks.fire('before_shell', { command, workdir });
      const r = await TermuxBridge.run(command, { workdir });
      await Hooks.fire('after_shell', { command, workdir, exitCode: r.exitCode });
      return `exit=${r.exitCode}\n--- stdout ---\n${r.stdout}\n--- stderr ---\n${r.stderr}`;
    },
  },
  {
    name: 'clone_repository',
    description: 'Clona um repositório git para uma pasta no aparelho via Termux.',
    parameters: {
      type: 'object',
      properties: {
        repoUrl: { type: 'string' },
        destFolder: { type: 'string', description: 'Caminho de destino, ex: ~/projetos/meu-repo' },
      },
      required: ['repoUrl', 'destFolder'],
    },
    async execute({ repoUrl, destFolder }) {
      const r = await TermuxBridge.cloneRepo(repoUrl, destFolder);
      return `exit=${r.exitCode}\n${r.stdout}\n${r.stderr}`;
    },
  },
  {
    name: 'install_dependencies',
    description: 'Instala dependências de um projeto (npm, yarn ou pip) via Termux.',
    parameters: {
      type: 'object',
      properties: {
        projectDir: { type: 'string' },
        manager: { type: 'string', enum: ['npm', 'yarn', 'pip'] },
      },
      required: ['projectDir'],
    },
    async execute({ projectDir, manager }) {
      const r = await TermuxBridge.installDeps(projectDir, manager || 'npm');
      return `exit=${r.exitCode}\n${r.stdout}\n${r.stderr}`;
    },
  },
  {
    name: 'read_other_session',
    description: 'Lê as mensagens de outra sessão de chat do Forja pelo título (ou parte dele), para reaproveitar contexto entre conversas.',
    parameters: { type: 'object', properties: { titleContains: { type: 'string' } }, required: ['titleContains'] },
    async execute({ titleContains }) {
      const sessions = await Memory.listSessions();
      const match = sessions.find(s => s.title.toLowerCase().includes(titleContains.toLowerCase()));
      if (!match) return `Nenhuma sessão encontrada contendo "${titleContains}".`;
      const messages = await Memory.getMessages(match.id);
      return messages.map(m => `${m.role}: ${m.content}`).join('\n').slice(-4000);
    },
  },
  {
    name: 'read_file',
    description: 'Lê o conteúdo de um arquivo de texto via Termux.',
    parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
    async execute({ path }) {
      const r = await TermuxBridge.run(`cat "${path}"`);
      return r.stdout || r.stderr;
    },
  },
  {
    name: 'write_file',
    description: 'Escreve (ou sobrescreve) um arquivo de texto via Termux.',
    parameters: {
      type: 'object',
      properties: { path: { type: 'string' }, content: { type: 'string' } },
      required: ['path', 'content'],
    },
    async execute({ path, content }) {
      const pathCheck = await Permissions.checkPath(path);
      if (!pathCheck.ok) return `Bloqueado: ${pathCheck.reason}`;
      const escaped = content.replace(/'/g, `'\\''`);
      const r = await TermuxBridge.run(`mkdir -p "$(dirname '${path}')" && printf '%s' '${escaped}' > '${path}'`);
      return r.exitCode === 0 ? `Arquivo salvo: ${path}` : r.stderr;
    },
  },
];
