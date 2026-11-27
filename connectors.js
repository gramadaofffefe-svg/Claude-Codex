// connectors.js — "conector personalizado": você descreve uma API HTTP em JSON
// e ela vira uma ou mais ferramentas que o agente pode chamar, sem precisar
// escrever nenhum código novo pra cada integração.
//
// Formato de um conector:
// {
//   "name": "clima",
//   "description": "Consulta previsão do tempo",
//   "baseUrl": "https://api.exemplo.com",
//   "authHeader": "Bearer SEU_TOKEN"   (opcional),
//   "endpoints": [
//     { "name": "previsao", "method": "GET", "path": "/forecast", "params": { "cidade": "string" } }
//   ]
// }

import { Memory } from './memory.js';

export const Connectors = {
  async list() {
    return (await Memory.getSetting('connectors', [])) || [];
  },

  async save(connector) {
    const current = await this.list();
    const next = current.filter(c => c.name !== connector.name);
    next.push(connector);
    await Memory.setSetting('connectors', next);
    return next;
  },

  async remove(name) {
    const current = await this.list();
    const next = current.filter(c => c.name !== name);
    await Memory.setSetting('connectors', next);
    return next;
  },

  // Converte todos os conectores salvos em definições de ferramenta pro agente.
  async toTools() {
    const connectors = await this.list();
    const tools = [];
    for (const c of connectors) {
      for (const ep of c.endpoints || []) {
        tools.push({
          name: `connector__${c.name}__${ep.name}`,
          description: `[${c.name}] ${ep.name}: ${c.description || ''}`.trim(),
          parameters: {
            type: 'object',
            properties: Object.fromEntries(
              Object.entries(ep.params || {}).map(([k, type]) => [k, { type: type === 'number' ? 'number' : 'string' }])
            ),
          },
          _connector: c,
          _endpoint: ep,
        });
      }
    }
    return tools;
  },

  async execute(connector, endpoint, args) {
    let path = endpoint.path;
    const query = new URLSearchParams();
    for (const [k, v] of Object.entries(args || {})) {
      if (path.includes(`:${k}`)) {
        path = path.replace(`:${k}`, encodeURIComponent(v));
      } else if ((endpoint.method || 'GET').toUpperCase() === 'GET') {
        query.set(k, v);
      }
    }
    const url = `${connector.baseUrl}${path}${query.toString() ? `?${query}` : ''}`;
    const headers = { 'Content-Type': 'application/json' };
    if (connector.authHeader) headers.Authorization = connector.authHeader;

    const method = (endpoint.method || 'GET').toUpperCase();
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'GET' ? undefined : JSON.stringify(args || {}),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Conector ${connector.name}.${endpoint.name}: ${res.status} ${text}`);
    return text;
  },
};
