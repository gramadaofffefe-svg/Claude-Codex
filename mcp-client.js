// mcp-client.js — cliente MCP simplificado (JSON-RPC 2.0 sobre HTTP).
// Cada servidor MCP cadastrado vira um conjunto de ferramentas que o agente pode chamar.
// Isso cobre servidores MCP remotos (http/https). Servidores MCP locais via stdio
// exigiriam um processo nativo rodando no aparelho — fora do alcance de um APK comum.

let idCounter = 1;

async function rpcCall(baseUrl, method, params) {
  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: idCounter++, method, params }),
  });
  if (!res.ok) throw new Error(`MCP ${baseUrl}: ${res.status} ${await res.text()}`);
  const data = await res.json();
  if (data.error) throw new Error(`MCP ${baseUrl} erro: ${data.error.message}`);
  return data.result;
}

export const McpClient = {
  async listTools(serverUrl) {
    try {
      await rpcCall(serverUrl, 'initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'forja', version: '0.1.0' } });
    } catch (e) {
      // alguns servidores não exigem handshake explícito — segue mesmo assim
    }
    const result = await rpcCall(serverUrl, 'tools/list', {});
    return (result?.tools || []).map(t => ({
      name: `mcp__${t.name}`,
      description: t.description || '',
      parameters: t.inputSchema || { type: 'object', properties: {} },
      _mcpServer: serverUrl,
      _mcpToolName: t.name,
    }));
  },

  async callTool(serverUrl, toolName, args) {
    const result = await rpcCall(serverUrl, 'tools/call', { name: toolName, arguments: args });
    const content = result?.content || [];
    return content.map(c => c.text || JSON.stringify(c)).join('\n');
  },

  // "MCP Resources" — mesma ideia de tools/list, mas para recursos
  // (arquivos, dados) que o servidor MCP expõe pra leitura.
  async listResources(serverUrl) {
    const result = await rpcCall(serverUrl, 'resources/list', {});
    return result?.resources || [];
  },

  async readResource(serverUrl, uri) {
    const result = await rpcCall(serverUrl, 'resources/read', { uri });
    const contents = result?.contents || [];
    return contents.map(c => c.text || JSON.stringify(c)).join('\n');
  },
};
