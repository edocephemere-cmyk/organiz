// Stockage local : IndexedDB (persistant, hors connexion) + cache mémoire.
const DB_NAME = 'organiz';
const DB_VERSION = 1;
export const STORES = ['tasks', 'events', 'projects', 'notes', 'categories', 'views', 'files'];

let db;
export const data = { tasks: [], events: [], projects: [], notes: [], categories: [], views: [] };
const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let notifyTimer;
function notify() { clearTimeout(notifyTimer); notifyTimer = setTimeout(() => listeners.forEach((f) => f()), 0); }

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function tx(store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    const res = fn(s);
    t.oncomplete = () => resolve(res && res.result !== undefined ? res.result : res);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}
export async function init() {
  db = await open();
  for (const s of Object.keys(data)) {
    data[s] = await tx(s, 'readonly', (st) => st.getAll());
  }
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* facultatif */ }
}
export function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
}
export function get(store, id) { return data[store].find((x) => x.id === id); }
export async function put(store, obj) {
  obj.updatedAt = new Date().toISOString();
  if (!obj.createdAt) obj.createdAt = obj.updatedAt;
  const arr = data[store];
  const i = arr.findIndex((x) => x.id === obj.id);
  if (i >= 0) arr[i] = obj; else arr.push(obj);
  notify();
  await tx(store, 'readwrite', (s) => s.put(clean(obj)));
  return obj;
}
export async function putMany(store, objs) {
  for (const o of objs) {
    o.updatedAt = new Date().toISOString(); if (!o.createdAt) o.createdAt = o.updatedAt;
    const i = data[store].findIndex((x) => x.id === o.id);
    if (i >= 0) data[store][i] = o; else data[store].push(o);
  }
  notify();
  await tx(store, 'readwrite', (s) => objs.forEach((o) => s.put(clean(o))));
}
export async function remove(store, id) {
  data[store] = data[store].filter((x) => x.id !== id);
  notify();
  await tx(store, 'readwrite', (s) => s.delete(id));
}
function clean(o) { return JSON.parse(JSON.stringify(o)); }

// Pièces jointes (Blob) : stockées à part, jamais en mémoire.
export async function putFile(file, ownerId) {
  const rec = { id: uid(), ownerId, name: file.name, type: file.type, size: file.size, blob: file, createdAt: new Date().toISOString() };
  await tx('files', 'readwrite', (s) => s.put(rec));
  return { id: rec.id, name: rec.name, type: rec.type, size: rec.size };
}
export function getFile(id) { return tx('files', 'readonly', (s) => s.get(id)); }
export function deleteFile(id) { return tx('files', 'readwrite', (s) => s.delete(id)); }
export function allFiles() { return tx('files', 'readonly', (s) => s.getAll()); }

// Remplacement complet (restauration de sauvegarde)
export async function replaceAll(dump, files = []) {
  for (const s of Object.keys(data)) {
    await tx(s, 'readwrite', (st) => { st.clear(); (dump[s] || []).forEach((o) => st.put(o)); });
    data[s] = dump[s] || [];
  }
  if (files.length) await tx('files', 'readwrite', (st) => files.forEach((f) => st.put(f)));
  notify();
}
