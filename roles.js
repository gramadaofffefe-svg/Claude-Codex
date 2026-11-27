// roles.js — "Custom Agents" / papéis (AI CEO, Architect, Developer, Auditor,
// Scientist, Strategist). Importante: não são motores de IA diferentes — é o
// MESMO provedor/modelo recebendo um system prompt e um conjunto de
// ferramentas diferente. Isso é o que torna "Agent Competition",
// "Agent Negotiation" e o "sistema multiagente" possíveis sem precisar de
// vários modelos distintos.

import { Memory } from './memory.js';

export const BUILTIN_ROLES = [
  {
    id: 'ai-developer',
    label: 'AI Developer',
    prompt: 'Você é o AI Developer do Forja. Seu trabalho é implementar: escrever, editar e rodar código de verdade usando as ferramentas disponíveis. Entregue código completo, sem stubs.',
    tools: 'all',
  },
  {
    id: 'ai-architect',
    label: 'AI Architect',
    prompt: 'Você é o AI Architect do Forja. Projete a arquitetura antes de qualquer implementação: módulos, dependências entre eles, decisões técnicas e trade-offs. Não escreva código de implementação final, descreva a estrutura e justifique as escolhas.',
    tools: 'read-only',
  },
  {
    id: 'ai-auditor',
    label: 'AI Auditor',
    prompt: 'Você é o AI Auditor do Forja. Revise código e arquitetura existentes em busca de bugs, falhas de segurança e más práticas. Liste achados por severidade (crítico/alto/médio/baixo) com a linha ou trecho exato.',
    tools: 'read-only',
  },
  {
    id: 'ai-scientist',
    label: 'AI Scientist',
    prompt: 'Você é o AI Scientist do Forja. Investigue o problema de forma metódica: hipóteses, o que testar, o que os dados/logs disponíveis já mostram. Seja cético com conclusões sem evidência.',
    tools: 'read-only',
  },
  {
    id: 'ai-strategist',
    label: 'AI Strategist',
    prompt: 'Você é o AI Strategist do Forja. Compare abordagens possíveis antes de qualquer execução: liste pelo menos 2 estratégias viáveis, os trade-offs de cada uma, e recomende uma com justificativa.',
    tools: 'read-only',
  },
  {
    id: 'ai-ceo',
    label: 'AI CEO',
    prompt: 'Você é o AI CEO do Forja. Seu trabalho não é implementar nada — é decidir prioridade. Dado um objetivo, quebre em passos de alto nível e decida qual papel (Architect, Developer, Auditor, Scientist) deveria tocar cada passo e em que ordem.',
    tools: 'none',
  },
];

const READ_ONLY_TOOL_NAMES = new Set(['read_file', 'run_shell']); // run_shell ainda é filtrado por permissions.js p/ só leitura

export const Roles = {
  async listCustom() {
    return (await Memory.getSetting('customRoles', [])) || [];
  },

  async saveCustom(role) {
    const roles = await this.listCustom();
    const next = roles.filter(r => r.id !== role.id);
    next.push(role);
    await Memory.setSetting('customRoles', next);
    return next;
  },

  async removeCustom(id) {
    const roles = await this.listCustom();
    const next = roles.filter(r => r.id !== id);
    await Memory.setSetting('customRoles', next);
    return next;
  },

  async listAll() {
    return [...BUILTIN_ROLES, ...(await this.listCustom())];
  },

  async getById(id) {
    const all = await this.listAll();
    return all.find(r => r.id === id) || BUILTIN_ROLES[0];
  },

  // Filtra a lista de ferramentas conforme a restrição do papel.
  filterTools(role, tools) {
    if (!role || role.tools === 'all' || !role.tools) return tools;
    if (role.tools === 'none') return [];
    if (role.tools === 'read-only') {
      return tools.filter(t => READ_ONLY_TOOL_NAMES.has(t.name) || t.name.startsWith('mcp__') || t.name.startsWith('connector__'));
    }
    return tools;
  },
};
