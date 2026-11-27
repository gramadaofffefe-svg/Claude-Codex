// permissions.js — "Permission Rules" + "Sandbox Mode".
// Define exatamente quais caminhos e comandos o agente pode tocar.
// Checado ANTES de qualquer execução real em tools.js.

import { Memory } from './memory.js';

const DEFAULTS = {
  sandboxMode: false, // quando true, só permite os caminhos em allowedPaths
  allowedPaths: ['~/projetos'],
  blockedCommandPatterns: ['rm -rf /', 'mkfs', ':(){:|:&};:'],
};

export const Permissions = {
  async get() {
    return { ...DEFAULTS, ...((await Memory.getSetting('permissionRules', {})) || {}) };
  },

  async set(rules) {
    await Memory.setSetting('permissionRules', rules);
  },

  async checkPath(path) {
    const rules = await this.get();
    if (!rules.sandboxMode) return { ok: true };
    const allowed = rules.allowedPaths.some(p => path.startsWith(p.replace('~', '')) || path.startsWith(p));
    return allowed ? { ok: true } : { ok: false, reason: `Sandbox Mode ativo: caminho "${path}" fora das pastas permitidas (${rules.allowedPaths.join(', ')}).` };
  },

  async checkCommand(command) {
    const rules = await this.get();
    const blocked = rules.blockedCommandPatterns.find(p => command.includes(p));
    if (blocked) return { ok: false, reason: `Comando bloqueado pelas Permission Rules (contém "${blocked}").` };
    return { ok: true };
  },
};
