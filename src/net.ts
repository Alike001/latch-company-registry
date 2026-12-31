// HTTP GET with a timeout, one retry on throttling or a timeout, and a small in-memory cache.

const USER_AGENT = "latch-company-registry/1.0 (+https://github.com/Alike001/latch-company-registry)";

export class RegistryError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const retryable = (error: unknown) => /HTTP (408|429|5\d\d)|TimeoutError|TypeError|fetch failed/.test(String((error as Error).message));

async function fetchText(url: string, timeoutMs: number): Promise<string> {
  const run = async () => {
    let response: Response;
    try {
      response = await fetch(url, { headers: { "user-agent": USER_AGENT }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (error) {
      throw new Error(`${new URL(url).host}: ${(error as Error).name}`);
    }
    if (!response.ok) throw new Error(`${new URL(url).host}: HTTP ${response.status}`);
    return response.text();
  };
  try {
    return await run();
  } catch (error) {
    if (!retryable(error)) throw error;
    await new Promise((r) => setTimeout(r, 400));
    return run();
  }
}

const cache = new Map<string, { at: number; body: Promise<string> }>();

/** GET a URL as text, reusing an answer younger than ttlMs. A failed fetch is not cached. */
export function getText(url: string, ttlMs: number, timeoutMs = 8000): Promise<string> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttlMs) return hit.body;
  const body = fetchText(url, timeoutMs);
  cache.set(url, { at: Date.now(), body });
  body.catch(() => cache.delete(url));
  return body;
}

export async function getJson<T>(url: string, ttlMs: number, timeoutMs?: number): Promise<T> {
  return JSON.parse(await getText(url, ttlMs, timeoutMs)) as T;
}
