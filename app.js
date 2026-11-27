// app.js — liga a interface (index.html) aos módulos de memória, agente,
// provedores, MCP e conectores.

import { Memory } from './memory.js';
import { Providers } from './providers.js';
import { Agent } from './agent.js';
import { Connectors } from './connectors.js';
import { setConfirmHandler } from './tools.js';
import { Roles } from './roles.js';
import { Project } from './project.js';
import { Permissions } from './permissions.js';
import { Hooks } from './hooks.js';
import { Marketplace } from './marketplace.js';
import { Orchestrator } from './orchestrator.js';
import { parseSlashCommand } from './commands.js';

let currentSessionId = null;

const el = (id) => document.getElementById(id);

function setStatus(state, text) {
  el('status-dot').className = `dot dot-${state}`;
  el('status-text').textContent = text;
}

function appendMessage(role, text) {
  const div = document.createElement('div');
  div.className = `msg ${role}`;
  div.textContent = text;
  el('messages').appendChild(div);
  el('messages').scrollTop = el('messages').scrollHeight;
  return div;
}

function appendToolMessage(label, text) {
  const div = document.createElement('div');
  div.className = 'msg tool';
  const tag = document.createElement('span');
  tag.className = 'tool-label';
  tag.textContent = label;
  div.appendChild(tag);
  div.appendChild(document.createTextNode(text));
  el('messages').appendChild(div);
  el('messages').scrollTop = el('messages').scrollHeight;
}

async function refreshSessionList() {
  const sessions = await Memory.listSessions();
  const list = el('session-list');
  list.innerHTML = '';
  for (const s of sessions) {
    const item = document.createElement('div');
    item.className = `session-item${s.id === currentSessionId ? ' active' : ''}`;
    item.textContent = s.title;
    item.onclick = () => loadSession(s.id);
    list.appendChild(item);
  }
}

async function loadSession(sessionId) {
  currentSessionId = sessionId;
  el('messages').innerHTML = '';
  const history = await Memory.getMessages(sessionId);
  for (const m of history) {
    if (m.role === 'tool') appendToolMessage(m.meta?.toolName || 'ferramenta', m.content);
    else appendMessage(m.role, m.content);
  }
  await refreshSessionList();
  await refreshProjectSelectForSession();
}

async function newSession() {
  const session = await Memory.createSession(`Sessão ${new Date().toLocaleString('pt-BR')}`);
  await loadSession(session.id);
  await Hooks.fire('session_start', { sessionId: session.id });
  await refreshProjectSelectForSession();
}

async function updateStatusLine() {
  const providerId = await Memory.getSetting('activeProvider', 'gemini');
  const configs = await Memory.getSetting('providerConfigs', {});
  const model = configs[providerId]?.model || '(modelo padrão)';
  const roleId = el('select-role').value || 'ai-developer';
  const role = await Roles.getById(roleId);
  el('status-provider').textContent = `${providerId} · ${model} · ${role.label}`;
}

// ---------- Papéis (Custom Agents) ----------

async function refreshRoleSelect() {
  const roles = await Roles.listAll();
  const select = el('select-role');
  const prev = select.value;
  select.innerHTML = '';
  for (const r of roles) {
    const opt = document.createElement('option');
    opt.value = r.id;
    opt.textContent = r.label;
    select.appendChild(opt);
  }
  if (prev) select.value = prev;
}
el('select-role').addEventListener('change', updateStatusLine);

// ---------- Projetos (worktrees / multi-diretório / FORJA.md) ----------

async function refreshProjectSelectForSession() {
  const projects = await Project.list();
  const select = el('select-project');
  select.innerHTML = '<option value="">(nenhum)</option>';
  for (const p of projects) {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = p.name;
    select.appendChild(opt);
  }
  if (currentSessionId) {
    const active = await Project.getActiveForSession(currentSessionId);
    if (active) select.value = active;
  }
}

el('select-project').addEventListener('change', async () => {
  if (!currentSessionId) return;
  await Project.setActiveForSession(currentSessionId, el('select-project').value || null);
});

el('btn-new-project').addEventListener('click', async () => {
  const name = prompt('Nome do projeto:');
  if (!name) return;
  const path = prompt('Caminho no Termux (ex: ~/projetos/meu-app):');
  if (!path) return;
  await Project.save({ name, path });
  await refreshProjectSelectForSession();
});

// ---------- Confirmação de operação perigosa ----------

function confirmDangerousCommand(command) {
  return new Promise((resolve) => {
    const modal = el('modal-confirm');
    el('confirm-command').textContent = command;
    modal.showModal();
    const onYes = () => { modal.close(); cleanup(); resolve(true); };
    const onNo = () => { modal.close(); cleanup(); resolve(false); };
    function cleanup() {
      el('btn-confirm-yes').removeEventListener('click', onYes);
      el('btn-confirm-no').removeEventListener('click', onNo);
    }
    el('btn-confirm-yes').addEventListener('click', onYes);
    el('btn-confirm-no').addEventListener('click', onNo);
  });
}
setConfirmHandler(confirmDangerousCommand);

// ---------- Envio de mensagem ----------

el('composer').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const input = el('input-text');
  const rawText = input.value.trim();
  if (!rawText) return;
  if (!currentSessionId) await newSession();

  input.value = '';
  appendMessage('user', rawText);

  const slash = parseSlashCommand(rawText);

  // Comandos de orquestração (/compete, /negotiate, /pipeline) não passam
  // pelo loop normal do agente — rodam vários papéis e mostram cada etapa.
  if (slash?.orchestrate) {
    setStatus('working', `rodando ${slash.command}…`);
    try {
      if (slash.orchestrate === 'pipeline') {
        for await (const step of Orchestrator.runPipeline(slash.text)) {
          appendToolMessage(`${step.stage} — ${step.role}`, step.text);
        }
      } else if (slash.orchestrate === 'competition') {
        const [rolesPart, ...promptParts] = slash.text.split('|');
        const roleIds = rolesPart.split(',').map(s => s.trim()).filter(Boolean);
        const prompt = promptParts.join('|').trim() || slash.text;
        for await (const r of Orchestrator.runCompetition(prompt, roleIds.length ? roleIds : ['ai-developer', 'ai-architect'])) {
          appendToolMessage(r.role, r.text);
        }
      } else if (slash.orchestrate === 'negotiation') {
        const [rolesPart, ...topicParts] = slash.text.split('|');
        const [roleA, roleB] = rolesPart.split(',').map(s => s.trim());
        const topic = topicParts.join('|').trim() || slash.text;
        for await (const turn of Orchestrator.runNegotiation(topic, roleA || 'ai-architect', roleB || 'ai-strategist')) {
          appendToolMessage(turn.role, turn.text);
        }
      }
    } catch (e) {
      appendMessage('agent', `⚠ ${e.message}`);
    } finally {
      setStatus('idle', 'pronto');
    }
    return;
  }

  const planMode = el('toggle-plan-mode').checked || !!slash?.forcePlanMode;
  const roleId = slash?.role || el('select-role').value;
  const textToSend = slash ? slash.text : rawText;
  setStatus('working', 'pensando…');

  try {
    for await (const event of Agent.runTurn(currentSessionId, textToSend, {
      planMode,
      roleId,
      onStatus: (state, t) => setStatus(state, t),
    })) {
      if (event.type === 'text') appendMessage('agent', event.text);
      if (event.type === 'tool-call') appendToolMessage(`chamando: ${event.name}`, JSON.stringify(event.args, null, 2));
      if (event.type === 'tool-result') appendToolMessage(`resultado: ${event.name}`, event.text);
      if (event.type === 'error') appendMessage('agent', `⚠ ${event.text}`);
    }
  } finally {
    setStatus('idle', 'pronto');
    Agent.extractMemory(currentSessionId); // roda em segundo plano, não bloqueia a resposta
  }
});

el('input-text').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    el('composer').requestSubmit();
  }
});

el('btn-new-session').addEventListener('click', newSession);

// ---------- Modal: Provedores de IA ----------

async function renderProviderForm() {
  const list = Providers.list();
  const configs = (await Memory.getSetting('providerConfigs', {})) || {};
  const active = await Memory.getSetting('activeProvider', 'gemini');

  const container = el('provider-form-list');
  container.innerHTML = '';

  for (const p of list) {
    const cfg = configs[p.id] || {};
    const wrap = document.createElement('div');
    wrap.style.marginBottom = '14px';
    wrap.innerHTML = `
      <label style="display:flex;align-items:center;gap:8px;font-size:14px;margin-bottom:6px;">
        <input type="radio" name="active-provider" value="${p.id}" ${active === p.id ? 'checked' : ''}/>
        ${p.label}
      </label>
      <input type="password" placeholder="Chave de API" value="${cfg.apiKey || ''}" data-field="apiKey" data-provider="${p.id}"
        style="width:100%;margin-bottom:4px;padding:6px 8px;background:var(--bg-input);border:1px solid var(--border);border-radius:6px;color:var(--text);"/>
      <input type="text" placeholder="Modelo (opcional)" value="${cfg.model || ''}" data-field="model" data-provider="${p.id}"
        style="width:100%;margin-bottom:4px;padding:6px 8px;background:var(--bg-input);border:1px solid var(--border);border-radius:6px;color:var(--text);"/>
      ${p.needsBaseUrl ? `<input type="text" placeholder="URL base (ex: https://openrouter.ai/api/v1)" value="${cfg.baseUrl || ''}" data-field="baseUrl" data-provider="${p.id}"
        style="width:100%;padding:6px 8px;background:var(--bg-input);border:1px solid var(--border);border-radius:6px;color:var(--text);"/>` : ''}
    `;
    container.appendChild(wrap);
  }

  container.querySelectorAll('input[data-field]').forEach((input) => {
    input.addEventListener('change', async () => {
      const configs = (await Memory.getSetting('providerConfigs', {})) || {};
      const providerId = input.dataset.provider;
      configs[providerId] = { ...(configs[providerId] || {}), [input.dataset.field]: input.value };
      await Memory.setSetting('providerConfigs', configs);
    });
  });

  container.querySelectorAll('input[name="active-provider"]').forEach((radio) => {
    radio.addEventListener('change', async () => {
      await Memory.setSetting('activeProvider', radio.value);
      await updateStatusLine();
    });
  });
}

el('btn-settings').addEventListener('click', async () => { await renderProviderForm(); el('modal-settings').showModal(); });
el('btn-close-settings').addEventListener('click', () => el('modal-settings').close());

// ---------- Modal: Conectores ----------

async function renderConnectorList() {
  const connectors = await Connectors.list();
  const container = el('connector-list');
  container.innerHTML = '';
  if (!connectors.length) {
    container.innerHTML = '<p class="side-hint">Nenhum conector cadastrado ainda.</p>';
    return;
  }
  for (const c of connectors) {
    const row = document.createElement('div');
    row.className = 'toggle-row';
    row.innerHTML = `<span>${c.name} — ${(c.endpoints || []).length} endpoint(s)</span>`;
    const btn = document.createElement('button');
    btn.textContent = 'remover';
    btn.className = 'ghost';
    btn.style.padding = '4px 10px';
    btn.onclick = async () => { await Connectors.remove(c.name); await renderConnectorList(); };
    row.appendChild(btn);
    container.appendChild(row);
  }
}

el('btn-connectors').addEventListener('click', async () => { await renderConnectorList(); el('modal-connectors').showModal(); });
el('btn-close-connectors').addEventListener('click', () => el('modal-connectors').close());
el('btn-save-connector').addEventListener('click', async () => {
  try {
    const connector = JSON.parse(el('connector-json').value);
    if (!connector.name || !Array.isArray(connector.endpoints)) throw new Error('JSON precisa ter "name" e "endpoints".');
    await Connectors.save(connector);
    el('connector-json').value = '';
    await renderConnectorList();
  } catch (e) {
    alert(`Conector inválido: ${e.message}`);
  }
});

// ---------- Modal: MCP ----------

async function renderMcpList() {
  const servers = (await Memory.getSetting('mcpServers', [])) || [];
  const container = el('mcp-list');
  container.innerHTML = '';
  if (!servers.length) {
    container.innerHTML = '<p class="side-hint">Nenhum servidor MCP cadastrado ainda.</p>';
    return;
  }
  for (const url of servers) {
    const row = document.createElement('div');
    row.className = 'toggle-row';
    row.innerHTML = `<span style="font-family:var(--font-mono);font-size:12px;">${url}</span>`;
    const btn = document.createElement('button');
    btn.textContent = 'remover';
    btn.className = 'ghost';
    btn.style.padding = '4px 10px';
    btn.onclick = async () => {
      const next = servers.filter(s => s !== url);
      await Memory.setSetting('mcpServers', next);
      await renderMcpList();
    };
    row.appendChild(btn);
    container.appendChild(row);
  }
}

el('btn-mcp').addEventListener('click', async () => { await renderMcpList(); el('modal-mcp').showModal(); });
el('btn-close-mcp').addEventListener('click', () => el('modal-mcp').close());
el('btn-save-mcp').addEventListener('click', async () => {
  const url = el('mcp-url').value.trim();
  if (!url) return;
  const servers = (await Memory.getSetting('mcpServers', [])) || [];
  if (!servers.includes(url)) servers.push(url);
  await Memory.setSetting('mcpServers', servers);
  el('mcp-url').value = '';
  await renderMcpList();
});

// ---------- Modal: Permissões / Sandbox ----------

el('btn-permissions').addEventListener('click', async () => {
  const rules = await Permissions.get();
  el('toggle-sandbox').checked = !!rules.sandboxMode;
  el('sandbox-paths').value = (rules.allowedPaths || []).join('\n');
  el('sandbox-blocked').value = (rules.blockedCommandPatterns || []).join('\n');
  el('modal-permissions').showModal();
});
el('btn-close-permissions').addEventListener('click', () => el('modal-permissions').close());
el('btn-save-permissions').addEventListener('click', async () => {
  await Permissions.set({
    sandboxMode: el('toggle-sandbox').checked,
    allowedPaths: el('sandbox-paths').value.split('\n').map(s => s.trim()).filter(Boolean),
    blockedCommandPatterns: el('sandbox-blocked').value.split('\n').map(s => s.trim()).filter(Boolean),
  });
  el('modal-permissions').close();
});

// ---------- Modal: Hooks ----------

async function renderHooksList() {
  const hooks = await Hooks.list();
  const container = el('hooks-list');
  container.innerHTML = hooks.length ? '' : '<p class="side-hint">Nenhum hook cadastrado ainda.</p>';
  for (const h of hooks) {
    const row = document.createElement('div');
    row.className = 'toggle-row';
    row.innerHTML = `<span style="font-family:var(--font-mono);font-size:12px;">${h.event} → ${h.type}: ${h.target || h.url || h.command}</span>`;
    const btn = document.createElement('button');
    btn.textContent = 'remover';
    btn.className = 'ghost';
    btn.style.padding = '4px 10px';
    btn.onclick = async () => { await Hooks.remove(h.id); await renderHooksList(); };
    row.appendChild(btn);
    container.appendChild(row);
  }
}

el('btn-hooks').addEventListener('click', async () => { await renderHooksList(); el('modal-hooks').showModal(); });
el('btn-close-hooks').addEventListener('click', () => el('modal-hooks').close());
el('btn-save-hook').addEventListener('click', async () => {
  const event = el('hook-event').value;
  const type = el('hook-type').value;
  const target = el('hook-target').value.trim();
  if (!target) return;
  const hook = type === 'http' ? { event, type, url: target } : { event, type, command: target };
  await Hooks.save(hook);
  el('hook-target').value = '';
  await renderHooksList();
});

// ---------- Modal: Marketplace ----------

el('btn-marketplace').addEventListener('click', () => el('modal-marketplace').showModal());
el('btn-close-marketplace').addEventListener('click', () => el('modal-marketplace').close());
el('btn-export-package').addEventListener('click', async () => {
  const json = await Marketplace.exportPackage('meu-pacote-forja');
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'forja-pacote.json';
  a.click();
  URL.revokeObjectURL(url);
});
el('btn-import-package').addEventListener('click', async () => {
  try {
    const result = await Marketplace.importPackage(el('marketplace-import').value);
    alert(`Importado: ${result.roles} papéis, ${result.connectors} conectores, ${result.mcpServers} servidores MCP.`);
    el('marketplace-import').value = '';
    await refreshRoleSelect();
  } catch (e) {
    alert(`Falha ao importar: ${e.message}`);
  }
});

// ---------- Inicialização ----------

(async function init() {
  await refreshSessionList();
  await refreshRoleSelect();
  await updateStatusLine();
  const sessions = await Memory.listSessions();
  if (sessions.length) await loadSession(sessions[0].id);
  else await newSession();
})();
