// Fetches one recipe page for the app, which reads the recipe out of it. The page goes
// through untouched, because the free Cloudflare plan allows only 10 ms of CPU per request.
const MAX_PAGE = 5_000_000;
const TIMEOUT_MS = 20_000;

/** An error whose message is safe and useful to show in the app. */
export class PageError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Only ordinary web addresses: no IP addresses, ports, logins or names without a dot. */
export function publicUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.port || u.username || u.password) return null;
    // The last part of a real name has letters, which also rules out IPv4 and IPv6 addresses.
    if (!/\.(?:[a-z]{2,}|xn--[a-z0-9-]+)$/.test(u.hostname) || /\.(?:local|internal|localhost)$/.test(u.hostname)) return null;
    return u;
  } catch {
    return null;
  }
}

export async function fetchPage(raw: unknown): Promise<{ body: ArrayBuffer; contentType: string }> {
  let url = publicUrl(raw);
  if (!url) throw new PageError("That link doesn't look like a web page.", 400);

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    // Follow redirects by hand, so each address gets the same check.
    for (let hop = 0; hop < 6; hop++) {
      const res = await fetch(url, {
        redirect: 'manual',
        signal,
        headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.8', 'User-Agent': 'Mozilla/5.0 (compatible; DinnerBell/1.0)' },
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('Location') : null;
      if (next) {
        await res.body?.cancel();
        url = publicUrl(URL.canParse(next, url) ? new URL(next, url).href : null);
        if (!url) throw new PageError('That link leads somewhere the app can\'t open.', 422);
        continue;
      }
      if (res.status === 404 || res.status === 410) throw new PageError("That page doesn't exist. Check the link.", 422);
      if (res.status >= 500 && res.status !== 503) throw new PageError('That site is having trouble. Try again later.', 502);
      if (!res.ok) throw new PageError("That site doesn't let apps read its pages.", 422);
      const contentType = res.headers.get('Content-Type') ?? '';
      if (contentType && !/html/i.test(contentType)) throw new PageError("That link isn't a web page.", 422);
      return { body: await readUpTo(res, MAX_PAGE), contentType };
    }
    throw new PageError('That link keeps redirecting.', 422);
  } catch (e) {
    if (e instanceof PageError) throw e;
    if (signal.aborted) throw new PageError('That site took too long to answer. Try again.', 504);
    throw new PageError("Couldn't reach that site. Check the link.", 502);
  }
}

async function readUpTo(res: Response, max: number): Promise<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new PageError('That page is too large to read.', 422);
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out.buffer;
}
