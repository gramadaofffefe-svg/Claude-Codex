// commands.js — comandos de barra. Cada um é um atalho que já escolhe o
// papel certo e um prompt pronto, pra não precisar digitar tudo toda vez.

import { Memory } from './memory.js';

export const SLASH_COMMANDS = {
  '/security-review': {
    role: 'ai-auditor',
    expand: () => 'Faça uma revisão de segurança no projeto da pasta de trabalho atual: procure segredos expostos, injeção de comando, validação de entrada ausente e dependências desatualizadas. Liste achados por severidade.',
  },
  '/code-review': {
    role: 'ai-auditor',
    expand: () => 'Faça uma revisão profunda do código do projeto atual, cobrindo arquitetura, legibilidade, duplicação e possíveis bugs.',
  },
  '/deep-research': {
    role: 'ai-scientist',
    expand: (arg) => `Pesquise sobre: ${arg || '(tema não informado)'}. Use os conectores de busca configurados, se houver. Produza um relatório estruturado com fontes.`,
    requiresConnector: true,
  },
  '/insights': {
    role: 'ai-scientist',
    expand: () => 'Analise o histórico de sessões anteriores e as notas de memória salvas. Produza um relatório curto: padrões recorrentes, decisões tomadas, e o que ficou pendente.',
  },
  '/team-onboarding': {
    role: 'ai-architect',
    expand: () => 'Gere um documento de onboarding para um novo desenvolvedor entrar neste projeto: visão geral, como rodar localmente, estrutura de pastas, e convenções usadas.',
  },
  '/dataviz': {
    role: 'ai-developer',
    expand: (arg) => `Monte um gráfico/dashboard (HTML + Chart.js, um arquivo único) para: ${arg || '(descreva os dados)'}.`,
  },
  '/plan': {
    role: 'ai-architect',
    expand: (arg) => `Planeje, sem executar nada ainda: ${arg || '(descreva o objetivo)'}`,
    forcePlanMode: true,
  },
  '/pipeline': {
    orchestrate: 'pipeline',
    expand: (arg) => arg,
  },
  '/compete': {
    orchestrate: 'competition',
    expand: (arg) => arg,
  },
  '/negotiate': {
    orchestrate: 'negotiation',
    expand: (arg) => arg,
  },
};

export function parseSlashCommand(text) {
  const trimmed = text.trim();
  if (!trimmed.startsWith('/')) return null;
  const [cmd, ...rest] = trimmed.split(' ');
  const def = SLASH_COMMANDS[cmd];
  if (!def) return null;
  return {
    command: cmd,
    role: def.role,
    text: def.expand(rest.join(' ')),
    forcePlanMode: !!def.forcePlanMode,
    orchestrate: def.orchestrate || null,
  };
}

export async function listAvailableCommands() {
  return Object.keys(SLASH_COMMANDS);
}
