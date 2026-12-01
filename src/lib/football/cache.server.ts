type Entry = { value: unknown; expires: number };

const store = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();

/** Upper bound for entries kept in memory; trimming goes down to {@link KEEP_AFTER_TRIM}. */
const MAX_ENTRIES = 1500;
const KEEP_AFTER_TRIM = 1100;

/** "Last good answer" fallbacks must survive trimming as long as anything else can be dropped. */
const isFallbackKey = (key: string) => key.includes(":last") || key.startsWith("engine-last:");

/**
 * Make room without wiping everything: drop expired entries first, then the oldest
 * regular entries, and only touch the last-good fallbacks when nothing else is left.
 */
function trim() {
  const now = Date.now();
  for (const [key, entry] of store) if (entry.expires < now) store.delete(key);
  if (store.size <= MAX_ENTRIES) return;
  for (const key of store.keys()) {
    if (store.size <= KEEP_AFTER_TRIM) return;
    if (!isFallbackKey(key)) store.delete(key);
  }
  for (const key of store.keys()) {
    if (store.size <= KEEP_AFTER_TRIM) return;
    store.delete(key);
  }
}

export function cacheGet<T>(key: string): T | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expires < Date.now()) {
    store.delete(key);
    return null;
  }
  return hit.value as T;
}

export function cacheSet(key: string, value: unknown, ttlMs: number) {
  // Re-inserting moves the key to the end, so insertion order tracks recency of writes.
  store.delete(key);
  store.set(key, { value, expires: Date.now() + ttlMs });
  if (store.size > MAX_ENTRIES) trim();
}

/** Cached + de-duplicated async work: identical concurrent calls share one request. */
export async function cached<T>(key: string, ttlMs: number, work: () => Promise<T>, refresh = false): Promise<T> {
  const hit = refresh ? null : cacheGet<T>(key);
  if (hit !== null) return hit;
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const promise = work()
    .then((value) => {
      cacheSet(key, value, ttlMs);
      return value;
    })
    .finally(() => {
      inflight.delete(key);
    });
  inflight.set(key, promise);
  return promise;
}

export function cacheDrop(prefix: string) {
  for (const key of [...store.keys()]) if (key.startsWith(prefix)) store.delete(key);
}

/** Test helper: current number of entries. */
export function cacheSize() {
  return store.size;
}
