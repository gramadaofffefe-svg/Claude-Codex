// termux-bridge.js — ponte real com o Termux via plugin nativo Capacitor.
// É ISSO que dá ao Forja a capacidade de clonar repositório, instalar
// dependências e rodar comandos de verdade no celular, sem root.
//
// Requisitos no aparelho (uma vez só):
//   1. Termux instalado, com `allow-external-apps = true` em
//      ~/.termux/termux.properties (e `termux-reload-settings`).
//   2. O Forja precisa da permissão Android com.termux.permission.RUN_COMMAND
//      (já declarada no plugin nativo — ver android-plugin/).
//
// Sem isso, as funções abaixo retornam erro explicando o que falta —
// nunca fingem sucesso.

import { Capacitor, registerPlugin } from '@capacitor/core';

const TermuxPlugin = registerPlugin('TermuxBridge');

// Comandos considerados irreversíveis/perigosos — exigem confirmação explícita
// na interface antes de rodar. Isso é decisão de produto, não limitação técnica:
// evita que o agente apague ou publique algo sem o usuário ver antes.
const DANGEROUS_PATTERNS = [
  /\brm\s+-rf\b/i,
  /\bgit\s+push\b/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\bnpm\s+publish\b/i,
  /\bdrop\s+(table|database)\b/i,
  /\bmv\s+.+\s+\/dev\/null\b/i,
  /:\(\)\s*\{.*\};:/, // fork bomb
];

export function isDangerousCommand(command) {
  return DANGEROUS_PATTERNS.some(p => p.test(command));
}

export const TermuxBridge = {
  isAvailable() {
    return Capacitor.getPlatform() === 'android';
  },

  // workdir: caminho dentro do armazenamento do Termux, ex: /data/data/com.termux/files/home/projetos
  async run(command, { workdir, background = false } = {}) {
    if (!this.isAvailable()) {
      throw new Error('Ponte com Termux só funciona no APK Android instalado — não no navegador.');
    }
    try {
      const result = await TermuxPlugin.runCommand({ command, workdir: workdir || '', background });
      return { stdout: result.stdout || '', stderr: result.stderr || '', exitCode: result.exitCode ?? 0 };
    } catch (e) {
      throw new Error(
        `Falha ao falar com o Termux: ${e.message}. ` +
        `Confira: Termux instalado, allow-external-apps=true em termux.properties, ` +
        `e permissão RUN_COMMAND concedida ao Forja.`
      );
    }
  },

  async cloneRepo(repoUrl, destFolder) {
    return this.run(`git clone "${repoUrl}" "${destFolder}"`);
  },

  async installDeps(projectDir, manager = 'npm') {
    const cmd = manager === 'pip'
      ? `cd "${projectDir}" && pip install -r requirements.txt`
      : manager === 'yarn'
        ? `cd "${projectDir}" && yarn install`
        : `cd "${projectDir}" && npm install`;
    return this.run(cmd);
  },
};
