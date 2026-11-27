// orchestrator.js — "Sistema multiagente", "Agent Competition",
// "Agent Negotiation", "Dynamic Intelligence" e o "fluxo de agentes para
// planejar, desenvolver, testar e documentar".
//
// Importante (mesma observação do roles.js): isso NÃO roda várias IAs
// diferentes ao mesmo tempo — roda o mesmo provedor/modelo várias vezes,
// cada vez com um papel (system prompt) diferente. O valor está na
// orquestração, não em "inteligências" separadas.

import { Memory } from './memory.js';
import { Providers } from './providers.js';
import { Roles } from './roles.js';

async function askRole(roleId, userText, extraContext = '') {
  const role = await Roles.getById(roleId);
  const providerId = await Memory.getSetting('activeProvider', 'gemini');
  const providerConfig = (await Memory.getSetting('providerConfigs', {}))[providerId] || {};
  const result = await Providers.send(providerId, providerConfig, {
    systemPrompt: role.prompt + (extraContext ? `\n\nContexto adicional:\n${extraContext}` : ''),
    messages: [{ role: 'user', content: userText }],
    tools: [],
  });
  return { role: role.label, text: result.text };
}

export const Orchestrator = {
  // "Agent Competition" — vários papéis respondem o mesmo pedido, você compara.
  async* runCompetition(userText, roleIds) {
    for (const roleId of roleIds) {
      try {
        yield await askRole(roleId, userText);
      } catch (e) {
        yield { role: roleId, text: `(falhou: ${e.message})` };
      }
    }
  },

  // "Agent Negotiation" — dois papéis debatem em rodadas, cada um vendo a fala anterior do outro.
  async* runNegotiation(topic, roleIdA, roleIdB, rounds = 3) {
    let lastMessage = topic;
    for (let i = 0; i < rounds; i++) {
      const a = await askRole(roleIdA, lastMessage, i === 0 ? '' : 'Responda ao argumento anterior do outro lado.');
      yield a;
      lastMessage = a.text;
      const b = await askRole(roleIdB, lastMessage, 'Responda ao argumento anterior do outro lado.');
      yield b;
      lastMessage = b.text;
    }
  },

  // "Fluxo planejar → desenvolver → testar → documentar" / "Dynamic Intelligence"
  // (times montados conforme a complexidade — aqui, a sequência fixa que cobre o pedido original)
  async* runPipeline(userText) {
    const plan = await askRole('ai-architect', userText);
    yield { stage: 'plano', ...plan };

    const dev = await askRole('ai-developer', userText, `Plano aprovado:\n${plan.text}`);
    yield { stage: 'implementação', ...dev };

    const audit = await askRole('ai-auditor', 'Revise o que foi implementado abaixo.', dev.text);
    yield { stage: 'revisão', ...audit };

    const docs = await askRole('ai-architect', 'Documente, em poucos parágrafos, o que foi feito e como usar.', dev.text);
    yield { stage: 'documentação', ...docs };
  },
};
