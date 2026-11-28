import { createStore, del, get, keys, set } from 'idb-keyval';

/**
 * Read-only offline cache (IndexedDB) for previously loaded screens.
 * Entries are namespaced per user and cleared on logout. When IndexedDB is
 * unavailable (private mode, tests) an in-memory map is used instead.
 */
const memory = new Map();
let store = null;
let useMemory = typeof indexedDB === 'undefined';

function idb() {
  if (useMemory) return null;
  if (!store) {
    try {
      store = createStore('teamup-offline', 'responses');
    } catch {
      useMemory = true;
      return null;
    }
  }
  return store;
}

const fullKey = (userId, key) => `${userId}::${key}`;

export async function cachePut(userId, key, data) {
  if (!userId) return;
  const entry = { data, savedAt: new Date().toISOString() };
  const s = idb();
  if (!s) return void memory.set(fullKey(userId, key), entry);
  try {
    await set(fullKey(userId, key), entry, s);
  } catch {
    memory.set(fullKey(userId, key), entry);
  }
}

/** Returns { data, savedAt } or null. */
export async function cacheGet(userId, key) {
  if (!userId) return null;
  const s = idb();
  if (!s) return memory.get(fullKey(userId, key)) ?? null;
  try {
    return (await get(fullKey(userId, key), s)) ?? memory.get(fullKey(userId, key)) ?? null;
  } catch {
    return memory.get(fullKey(userId, key)) ?? null;
  }
}

/** Remove every cached entry for one user (called on logout). */
export async function cacheClearUser(userId) {
  const prefix = `${userId}::`;
  for (const k of [...memory.keys()]) if (k.startsWith(prefix)) memory.delete(k);
  const s = idb();
  if (!s) return;
  try {
    const all = await keys(s);
    await Promise.all(all.filter((k) => String(k).startsWith(prefix)).map((k) => del(k, s)));
  } catch {
    /* ignore */
  }
}

/** Screens whose GET responses may be cached for offline read-only access. */
export const CACHEABLE = ['dashboard', 'teams:', 'team:', 'my-teams', 'users:', 'user:', 'github:me', 'invitations:', 'notifications', 'completions', 'me'];
export const isCacheable = (key) => CACHEABLE.some((p) => key === p || key.startsWith(p));
