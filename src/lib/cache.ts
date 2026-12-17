/**
 * Two-layer query cache (spec 3.3): in-memory session cache + localStorage
 * with a TTL. Keeps us rate-limit friendly; identical queries hit the cache.
 * Never stores API keys.
 */
const LS_PREFIX = 'snaptrack.cache.v1.';
const DEFAULT_TTL_MS = 30 * 60 * 1000;
const LS_BUDGET = 200;

const memory = new Map<string, { value: unknown; expires: number }>();

function lsGet<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as { value: T; expires: number };
    if (Date.now() > parsed.expires) {
      localStorage.removeItem(LS_PREFIX + key);
      return undefined;
    }
    return parsed.value;
  } catch {
    return undefined;
  }
}

function lsSet(key: string, value: unknown, ttl: number): void {
  try {
    // Trim oldest entries when over budget.
    const keys: { k: string; t: number }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LS_PREFIX)) {
        try {
          const v = JSON.parse(localStorage.getItem(k) ?? '{}') as { expires?: number };
          keys.push({ k, t: v.expires ?? 0 });
        } catch {
          keys.push({ k, t: 0 });
        }
      }
    }
    if (keys.length >= LS_BUDGET) {
      keys.sort((a, b) => a.t - b.t);
      for (const { k } of keys.slice(0, keys.length - LS_BUDGET + 1)) localStorage.removeItem(k);
    }
    localStorage.setItem(LS_PREFIX + key, JSON.stringify({ value, expires: Date.now() + ttl }));
  } catch {
    /* storage full or unavailable — memory cache still works */
  }
}

export async function cached<T>(
  key: string,
  ttlMs: number,
  producer: () => Promise<T>,
): Promise<T> {
  const mem = memory.get(key);
  if (mem && Date.now() < mem.expires) return mem.value as T;
  const stored = lsGet<T>(key);
  if (stored !== undefined) {
    memory.set(key, { value: stored, expires: Date.now() + DEFAULT_TTL_MS });
    return stored;
  }
  const value = await producer();
  memory.set(key, { value, expires: Date.now() + ttlMs });
  lsSet(key, value, ttlMs);
  return value;
}

export function clearCache(): void {
  memory.clear();
  try {
    const doomed: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(LS_PREFIX)) doomed.push(k);
    }
    for (const k of doomed) localStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}

export function cacheSize(): number {
  return memory.size;
}
