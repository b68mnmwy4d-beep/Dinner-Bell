// Import a recipe from a link. Browsers don't let the app read other sites, so the cloud
// service fetches the page and the app reads the recipe out of it here.
import { parseRecipePage } from '../lib/recipePage';
import type { Recipe } from '../types';
import { readJson, send, ServiceError, unreachable } from './client';
import type { CloudConnection } from './config';

/** The link in some shared text, tidied: "Tacos! example.com/tacos?utm_source=x" -> "https://example.com/tacos". */
export function cleanPageUrl(raw: string): string | null {
  const s = raw.trim();
  const found = s.match(/https?:\/\/\S+/i)?.[0] ?? (/^[^\s/]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(s) ? `https://${s}` : null);
  if (!found) return null;
  try {
    const u = new URL(found);
    if (!u.hostname.includes('.')) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(?:utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}

/** Returns recipe fields for the edit form. Nothing is saved until the user has checked them. */
export async function importRecipe(url: string, conn: CloudConnection): Promise<Partial<Recipe>> {
  const res = await send(conn, '/api/recipes/page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) await readJson(res); // throws the service's message
  let bytes: ArrayBuffer;
  try {
    bytes = await res.arrayBuffer();
  } catch {
    throw unreachable();
  }
  const recipe = parseRecipePage(decodePage(bytes, res.headers.get('Content-Type') ?? ''), url);
  if (!recipe) throw new ServiceError("Couldn't find a recipe on that page. Make sure the link opens the recipe itself, not a list or a home page.");
  return recipe;
}

/** Most pages are UTF-8, but older ones name another alphabet in the header or the first lines. */
function decodePage(bytes: ArrayBuffer, contentType: string): string {
  const utf8 = new TextDecoder().decode(bytes);
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(utf8.slice(0, 2048))?.[1];
  if (!charset || /^utf-?8$/i.test(charset)) return utf8;
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return utf8;
  }
}
