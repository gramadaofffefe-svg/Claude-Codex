// memory.js — histórico de sessões/mensagens + "Auto Memory" (notas persistentes)
// Armazenamento local via IndexedDB, nada sai do aparelho por aqui.

const DB_NAME = 'forja-db';
const DB_VERSION = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('messages')) {
        const store = db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true });
        store.createIndex('bySession', 'sessionId');
      }
      if (!db.objectStoreNames.contains('memoryNotes')) {
        db.createObjectStore('memoryNotes', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('settings')) {
        db.createObjectStore('settings', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx(storeName, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const store = t.objectStore(storeName);
    const result = fn(store);
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
  });
}

export const Memory = {
  async createSession(title) {
    const session = { id: crypto.randomUUID(), title: title || 'Nova sessão', createdAt: Date.now() };
    await tx('sessions', 'readwrite', (store) => store.put(session));
    return session;
  },

  async listSessions() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('sessions', 'readonly').objectStore('sessions').getAll();
      req.onsuccess = () => resolve(req.result.sort((a, b) => b.createdAt - a.createdAt));
      req.onerror = () => reject(req.error);
    });
  },

  async addMessage(sessionId, role, content, meta = {}) {
    const msg = { sessionId, role, content, meta, ts: Date.now() };
    await tx('messages', 'readwrite', (store) => store.add(msg));
    return msg;
  },

  async getMessages(sessionId) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const idx = db.transaction('messages', 'readonly').objectStore('messages').index('bySession');
      const req = idx.getAll(IDBKeyRange.only(sessionId));
      req.onsuccess = () => resolve(req.result.sort((a, b) => a.ts - b.ts));
      req.onerror = () => reject(req.error);
    });
  },

  // Auto Memory: notas curtas e duráveis que atravessam sessões.
  async addMemoryNote(text, sourceSessionId) {
    await tx('memoryNotes', 'readwrite', (store) =>
      store.add({ text, sourceSessionId, ts: Date.now() })
    );
  },

  async listMemoryNotes(limit = 30) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('memoryNotes', 'readonly').objectStore('memoryNotes').getAll();
      req.onsuccess = () => resolve(req.result.sort((a, b) => b.ts - a.ts).slice(0, limit));
      req.onerror = () => reject(req.error);
    });
  },

  async setSetting(key, value) {
    await tx('settings', 'readwrite', (store) => store.put({ key, value }));
  },

  async getSetting(key, fallback = null) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const req = db.transaction('settings', 'readonly').objectStore('settings').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : fallback);
      req.onerror = () => reject(req.error);
    });
  },
};
