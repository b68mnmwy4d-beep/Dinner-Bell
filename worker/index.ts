// The cloud service. It fetches web pages for "Import from a link", and asks Claude for "Find new recipes".
// It holds the Claude API key, so the app never sees it. Importing works without a key.
// The service's address is public, so every call needs the household code.
import Anthropic from '@anthropic-ai/sdk';
import { fetchPage, PageError } from './page';
import { suggest, SuggestBody, UserError } from './suggest';

export interface Env {
  ANTHROPIC_API_KEY?: string;
  HOUSEHOLD_CODE?: string;
  ALLOWED_ORIGINS?: string;
  /** Only for local testing against a stand-in for Claude. */
  ANTHROPIC_BASE_URL?: string;
  RATE_LIMITER?: { limit(o: { key: string }): Promise<{ success: boolean }> };
}

const MIN_CODE_LENGTH = 12;
const MAX_BODY = 100_000;
/** Phones drop a request that stays silent for about a minute, so send a blank now and then. */
const KEEP_ALIVE_MS = 10_000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(req, env);
    const fail = (status: number, error: string) => Response.json({ error }, { status, headers: cors });
    const path = new URL(req.url).pathname;

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const isCheck = path === '/api/check' && req.method === 'GET';
    const isSuggest = path === '/api/recipes/suggest' && req.method === 'POST';
    const isPage = path === '/api/recipes/page' && req.method === 'POST';
    if (!isCheck && !isSuggest && !isPage) return fail(404, 'Not found.');

    if (!env.HOUSEHOLD_CODE) return fail(503, 'Setup is not finished: add the HOUSEHOLD_CODE secret in Cloudflare.');
    if (env.HOUSEHOLD_CODE.trim().length < MIN_CODE_LENGTH) {
      return fail(503, `HOUSEHOLD_CODE in Cloudflare must be at least ${MIN_CODE_LENGTH} characters.`);
    }

    const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
    if (env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key: ip })).success) {
      return fail(429, 'Too many tries. Wait a minute and try again.');
    }
    const given = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    if (!(await sameText(given.trim(), env.HOUSEHOLD_CODE.trim()))) {
      return fail(401, "That household code isn't right. Check it in Settings.");
    }
    if (isCheck) return Response.json({ ok: true, suggest: !!env.ANTHROPIC_API_KEY }, { headers: cors });

    const text = await req.text();
    if (text.length > MAX_BODY) return fail(413, 'That request is too large.');
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return fail(400, 'That request is not valid JSON.');
    }

    if (isPage) {
      try {
        const page = await fetchPage((json as { url?: unknown } | null)?.url);
        return new Response(page.body, {
          headers: {
            ...cors,
            // Plain text, so a browser never runs the page as if it were ours.
            'Content-Type': `text/plain${/;\s*charset=[\w"'-]+/i.exec(page.contentType)?.[0] ?? ''}`,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'no-store',
          },
        });
      } catch (e) {
        if (e instanceof PageError) return fail(e.status, e.message);
        console.error(e);
        return fail(500, 'Something went wrong. Please try again.');
      }
    }

    if (!env.ANTHROPIC_API_KEY) return fail(503, 'Finding new recipes needs a Claude key: add the ANTHROPIC_API_KEY secret in Cloudflare.');
    const body = SuggestBody.safeParse(json);
    if (!body.success) return fail(400, 'Those choices could not be read. Update the app and try again.');

    const client = new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY.trim(),
      baseURL: env.ANTHROPIC_BASE_URL,
      timeout: 120_000,
      maxRetries: 1,
    });
    return keepAlive(
      suggest(body.data, client).catch((e: unknown) => {
        if (e instanceof UserError) return { error: e.message };
        console.error(e);
        return { error: 'Something went wrong. Please try again.' };
      }),
      cors,
    );
  },
};

/**
 * Send spaces while the work runs, then the JSON. Leading spaces are still valid JSON.
 * The status is always 200 because it goes out first, so a failure is `{ error }` in the body.
 */
export function keepAlive(work: Promise<unknown>, headers: HeadersInit, everyMs = KEEP_ALIVE_MS): Response {
  const enc = new TextEncoder();
  let timer: ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) {
      c.enqueue(enc.encode(' '));
      timer = setInterval(() => c.enqueue(enc.encode(' ')), everyMs);
      void work.then((result) => {
        clearInterval(timer);
        try {
          c.enqueue(enc.encode(JSON.stringify(result)));
          c.close();
        } catch {
          // The phone hung up before the answer was ready.
        }
      });
    },
    cancel() {
      clearInterval(timer);
    },
  });
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json');
  h.set('Cache-Control', 'no-store');
  return new Response(stream, { headers: h });
}

function corsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') ?? '';
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
  return {
    Vary: 'Origin',
    ...(allowed.includes(origin) && {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
    }),
  };
}

/** Compare hashes, so the time taken says nothing about how close a guess was. */
async function sameText(a: string, b: string): Promise<boolean> {
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}
