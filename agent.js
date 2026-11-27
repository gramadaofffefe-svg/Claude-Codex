// agent.js — o cérebro do Forja: monta a lista de ferramentas disponíveis
// (internas + MCP + conectores), conversa com o provedor de IA escolhido,
// executa as ferramentas que ele pedir e repete até ter uma resposta final.

import { Memory } from './memory.js';
import { Providers } from './providers.js';
import { McpClient } from './mcp-client.js';
import { Connectors } from './connectors.js';
import { BuiltinTools } from './tools.js';
import { Roles } from './roles.js';
import { Project } from './project.js';
import { Hooks } from './hooks.js';

const MAX_TOOL_ROUNDS = 8;

async function buildToolset() {
  const tools = [...BuiltinTools];

  const mcpServers = (await Memory.getSetting('mcpServers', [])) || [];
  for (const url of mcpServers) {
    try {
      const mcpTools = await McpClient.listTools(url);
      tools.push(...mcpTools);
    } catch (e) {
      console.warn(`MCP tools indisponíveis (${url}):`, e.message);
    }
    try {
      const resources = await McpClient.listResources(url);
      for (const res of resources) {
        tools.push({
          name: `mcp_resource__${res.name || res.uri}`.replace(/[^a-zA-Z0-9_]/g, '_'),
          description: `Lê o recurso MCP "${res.name || res.uri}" (${res.description || url})`,
          parameters: { type: 'object', properties: {} },
          async execute() { return McpClient.readResource(url, res.uri); },
        });
      }
    } catch (e) {
      // nem todo servidor MCP expõe resources/list — ignora silenciosamente
    }
  }

  const connectorTools = await Connectors.toTools();
  tools.push(...connectorTools);

  return tools;
}

async function executeTool(tool, args) {
  if (tool.execute) return tool.execute(args);
  if (tool._mcpServer) return McpClient.callTool(tool._mcpServer, tool._mcpToolName, args);
  if (tool._connector) return Connectors.execute(tool._connector, tool._endpoint, args);
  throw new Error(`Ferramenta sem executor: ${tool.name}`);
}

function buildSystemPrompt({ planMode, memoryNotes, role, projectMemory, workdir }) {
  let prompt = role?.prompt || 'Você é o Forja, um agente de codificação. Seja direto e execute o que for pedido usando as ferramentas disponíveis.';
  if (workdir) {
    prompt += `\n\nDiretório de trabalho do projeto atual: ${workdir}. Use esse caminho como base para comandos e arquivos, a menos que outro seja pedido explicitamente.`;
  }
  if (projectMemory) {
    prompt += `\n\nInstruções persistentes deste projeto (FORJA.md):\n${projectMemory}`;
  }
  if (planMode) {
    prompt += '\n\nPLAN MODE ATIVO: não execute run_shell, write_file, clone_repository nem install_dependencies ainda. ' +
      'Primeiro leia o que for preciso (read_file, run_shell só com comandos de leitura como ls/cat/git status) e apresente um plano ' +
      'numerado de passos. Só execute mudanças depois que o usuário confirmar o plano explicitamente.';
  }
  if (memoryNotes?.length) {
    prompt += '\n\nMemória de sessões anteriores (use se for relevante, ignore se não for):\n' +
      memoryNotes.map(n => `- ${n.text}`).join('\n');
  }
  return prompt;
}

export const Agent = {
  async *runTurn(sessionId, userText, { planMode = false, roleId = null, onStatus } = {}) {
    await Memory.addMessage(sessionId, 'user', userText);

    const providerId = await Memory.getSetting('activeProvider', 'gemini');
    const providerConfig = (await Memory.getSetting('providerConfigs', {}))[providerId] || {};
    if (!providerConfig.apiKey && providerId !== 'custom') {
      yield { type: 'error', text: `Nenhuma chave configurada para o provedor "${providerId}". Abra Provedores de IA.` };
      return;
    }

    onStatus?.('working', 'montando ferramentas…');
    let tools = await buildToolset();

    const role = roleId ? await Roles.getById(roleId) : null;
    if (role) tools = Roles.filterTools(role, tools);

    const projectPath = await Project.getActiveForSession(sessionId);
    const workdir = projectPath;
    const projectMemory = projectPath ? await Project.readProjectMemory(projectPath) : null;

    const memoryNotes = await Memory.listMemoryNotes(12);
    const systemPrompt = buildSystemPrompt({ planMode, memoryNotes, role, projectMemory, workdir });

    const history = await Memory.getMessages(sessionId);
    const messages = history.map(m => ({ role: m.role, content: m.content, toolName: m.meta?.toolName, toolCallId: m.meta?.toolCallId }));

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      onStatus?.('working', round === 0 ? 'pensando…' : 'executando ferramentas…');

      let result;
      try {
        result = await Providers.send(providerId, providerConfig, { systemPrompt, messages, tools });
      } catch (e) {
        onStatus?.('error', 'falha no provedor');
        yield { type: 'error', text: e.message };
        return;
      }

      if (result.text) {
        await Memory.addMessage(sessionId, 'assistant', result.text);
        yield { type: 'text', text: result.text };
      }

      if (!result.toolCalls?.length) {
        onStatus?.('idle', 'pronto');
        await Hooks.fire('task_done', { sessionId, text: result.text });
        return;
      }

      messages.push({ role: 'assistant', content: result.text || '' });

      for (const call of result.toolCalls) {
        const tool = tools.find(t => t.name === call.name);
        yield { type: 'tool-call', name: call.name, args: call.args };

        let output;
        if (!tool) {
          output = `Ferramenta não encontrada: ${call.name}`;
        } else {
          try {
            output = await executeTool(tool, call.args);
          } catch (e) {
            output = `Erro ao executar ${call.name}: ${e.message}`;
          }
        }

        yield { type: 'tool-result', name: call.name, text: output };
        await Memory.addMessage(sessionId, 'tool', output, { toolName: call.name, toolCallId: call.id });
        messages.push({ role: 'tool', content: output, toolName: call.name, toolCallId: call.id });
      }
    }

    onStatus?.('idle', 'limite de passos atingido nesta rodada');
    yield { type: 'error', text: 'Muitas chamadas de ferramenta em sequência — parei por segurança. Peça para continuar se precisar.' };
  },

  // Auto Memory: pede pro próprio modelo resumir o que vale lembrar da sessão.
  async extractMemory(sessionId) {
    const providerId = await Memory.getSetting('activeProvider', 'gemini');
    const providerConfig = (await Memory.getSetting('providerConfigs', {}))[providerId] || {};
    const history = await Memory.getMessages(sessionId);
    if (history.length < 2) return;

    const transcript = history.map(m => `${m.role}: ${m.content}`).join('\n').slice(-6000);
    try {
      const result = await Providers.send(providerId, providerConfig, {
        systemPrompt: 'Extraia, em até 3 frases curtas, fatos duráveis desta conversa que valem a pena lembrar em sessões futuras ' +
          '(preferências, decisões, nomes de projetos). Se não houver nada durável, responda apenas "nada".',
        messages: [{ role: 'user', content: transcript }],
        tools: [],
      });
      const text = result.text.trim();
      if (text && text.toLowerCase() !== 'nada') {
        await Memory.addMemoryNote(text, sessionId);
      }
    } catch (e) {
      console.warn('Auto Memory falhou:', e.message);
    }
  },
};
