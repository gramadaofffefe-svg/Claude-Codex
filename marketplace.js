// marketplace.js — "Agent Marketplace" + "Custom Marketplaces" +
// "Plugin Development". Um "pacote" é um JSON com papéis, conectores e
// servidores MCP — dá pra exportar o que você montou e importar o que
// outra pessoa (ou você mesmo, noutro aparelho) montou. Compartilhar um
// pacote é só mandar o arquivo .json.

import { Memory } from './memory.js';
import { Roles } from './roles.js';
import { Connectors } from './connectors.js';

export const Marketplace = {
  async exportPackage(name) {
    const pkg = {
      forjaPackage: '1',
      name: name || 'meu-pacote',
      roles: await Roles.listCustom(),
      connectors: await Connectors.list(),
      mcpServers: (await Memory.getSetting('mcpServers', [])) || [],
    };
    return JSON.stringify(pkg, null, 2);
  },

  async importPackage(jsonText) {
    const pkg = JSON.parse(jsonText);
    if (pkg.forjaPackage !== '1') throw new Error('Formato de pacote não reconhecido.');

    for (const role of pkg.roles || []) await Roles.saveCustom(role);
    for (const connector of pkg.connectors || []) await Connectors.save(connector);

    const servers = (await Memory.getSetting('mcpServers', [])) || [];
    for (const url of pkg.mcpServers || []) if (!servers.includes(url)) servers.push(url);
    await Memory.setSetting('mcpServers', servers);

    return {
      roles: (pkg.roles || []).length,
      connectors: (pkg.connectors || []).length,
      mcpServers: (pkg.mcpServers || []).length,
    };
  },
};
