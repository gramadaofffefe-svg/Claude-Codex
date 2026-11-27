// hooks.js — "HTTP Hooks" + "Setup Hooks". Dispara uma chamada HTTP ou um
// comando de shell quando um evento específico acontece.
// Eventos disparados pelo resto do app: 'session_start', 'before_shell',
// 'after_shell', 'task_done'.

import { Memory } from './memory.js';
import { TermuxBridge } from './termux-bridge.js';

export const Hooks = {
  async list() {
    return (await Memory.getSetting('hooks', [])) || [];
  },

  async save(hook) {
    const hooks = await this.list();
    hooks.push({ id: crypto.randomUUID(), ...hook });
    await Memory.setSetting('hooks', hooks);
    return hooks;
  },

  async remove(id) {
    const hooks = (await this.list()).filter(h => h.id !== id);
    await Memory.setSetting('hooks', hooks);
    return hooks;
  },

  // payload fica disponível pro comando/corpo como {{payload}} (substituição simples de texto)
  async fire(event, payload = {}) {
    const hooks = (await this.list()).filter(h => h.event === event);
    for (const hook of hooks) {
      try {
        if (hook.type === 'http') {
          await fetch(hook.url, {
            method: hook.method || 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
        } else if (hook.type === 'shell') {
          const command = hook.command.replace('{{payload}}', JSON.stringify(payload));
          await TermuxBridge.run(command);
        }
      } catch (e) {
        console.warn(`Hook "${hook.id}" (${event}) falhou:`, e.message);
      }
    }
  },
};
