/**
 * HTTP helpers shared by every connector.
 * - timedFetch: fetch with AbortController timeout + retry/backoff
 * - jsonp: script-tag JSONP for public APIs that lack CORS but support it
 *   (e.g. Deezer) — this stays 100% client-side, no proxy involved.
 */

export class HttpError extends Error {
  constructor(
    public status: number | 'timeout' | 'network',
    message: string,
    public rateLimited = false,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

interface FetchOpts {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  timeoutMs?: number;
  retries?: number;
  signal?: AbortSignal;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function timedFetch(url: string, opts: FetchOpts = {}): Promise<Response> {
  const { method = 'GET', headers = {}, timeoutMs = 8000, retries = 2, signal } = opts;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(new DOMException('timeout', 'AbortError')), timeoutMs);
    const onOuterAbort = () => ac.abort(signal?.reason);
    signal?.addEventListener('abort', onOuterAbort, { once: true });
    try {
      const res = await fetch(url, { method, headers, signal: ac.signal });
      clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
      if (res.status === 429) throw new HttpError(429, 'rate limited', true);
      if (res.status === 401 || res.status === 403)
        throw new HttpError(res.status, 'unauthorized — check API key in Settings', false);
      if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status}`);
      return res;
    } catch (err) {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onOuterAbort);
      lastErr = err;
      const h = err instanceof HttpError ? err : null;
      if (signal?.aborted) throw err;
      if (h?.rateLimited) throw h; // no point hammering a 429
      if (attempt < retries) await sleep(400 * Math.pow(2, attempt)); // backoff
    }
  }
  throw lastErr instanceof Error ? lastErr : new HttpError('network', 'request failed');
}

export async function fetchJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await timedFetch(url, opts);
  return (await res.json()) as T;
}

let jsonpSeq = 0;
/** JSONP loader for CORS-less public APIs that explicitly support it. */
export function jsonp<T>(url: string, timeoutMs = 8000): Promise<T> {
  return new Promise((resolve, reject) => {
    const name = `__snaptrackJsonp_${Date.now().toString(36)}_${jsonpSeq++}`;
    const sep = url.includes('?') ? '&' : '?';
    const script = document.createElement('script');
    const timer = setTimeout(() => {
      cleanup();
      reject(new HttpError('timeout', 'JSONP timeout'));
    }, timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      delete (window as unknown as Record<string, unknown>)[name];
      script.remove();
    }
    (window as unknown as Record<string, unknown>)[name] = (data: T) => {
      cleanup();
      resolve(data);
    };
    script.src = `${url}${sep}callback=${name}`;
    script.onerror = () => {
      cleanup();
      reject(new HttpError('network', 'JSONP network error'));
    };
    document.head.appendChild(script);
  });
}
