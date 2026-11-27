// project.js — "Worktrees/ambientes git separados", "multi-diretório no
// mesmo projeto" e "Desenvolvedor com memória" (FORJA.md, igual CLAUDE.md).
//
// Um "Projeto" aqui é só um caminho no Termux + um nome. Cada sessão pode
// ser associada a um projeto. Se existir um arquivo FORJA.md na raiz do
// projeto, o conteúdo dele entra no system prompt daquela sessão —
// instruções que persistem entre conversas, por projeto.

import { Memory } from './memory.js';
import { TermuxBridge } from './termux-bridge.js';

export const Project = {
  async list() {
    return (await Memory.getSetting('projects', [])) || [];
  },

  async save(project) {
    const projects = await this.list();
    const next = projects.filter(p => p.path !== project.path);
    next.push(project);
    await Memory.setSetting('projects', next);
    return next;
  },

  async remove(path) {
    const next = (await this.list()).filter(p => p.path !== path);
    await Memory.setSetting('projects', next);
    return next;
  },

  async getActiveForSession(sessionId) {
    const map = (await Memory.getSetting('sessionProjects', {})) || {};
    return map[sessionId] || null;
  },

  async setActiveForSession(sessionId, projectPath) {
    const map = (await Memory.getSetting('sessionProjects', {})) || {};
    map[sessionId] = projectPath;
    await Memory.setSetting('sessionProjects', map);
  },

  // Lê FORJA.md da raiz do projeto via Termux, se existir. Não falha se não existir.
  async readProjectMemory(projectPath) {
    if (!TermuxBridge.isAvailable()) return null;
    try {
      const r = await TermuxBridge.run(`cat "${projectPath}/FORJA.md" 2>/dev/null`);
      return r.stdout?.trim() ? r.stdout : null;
    } catch {
      return null;
    }
  },
};
