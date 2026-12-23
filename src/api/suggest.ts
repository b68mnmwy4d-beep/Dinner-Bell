// Step 2: ask the cloud service (worker/) for new recipe ideas.
// The Claude API key lives only in the cloud service, never in the app.
import type { Minutes, Recipe } from '../types';
import type { CloudConnection } from './config';

export interface SuggestRequest {
  /** null means no time limit ("90+ min"). */
  maxTotalTime: Minutes | null;
  includeTags: string[];
  avoidTags: string[];
  /** Titles we already have, so suggestions are new. */
  existingTitles: string[];
  servings?: number;
  count?: number;
}

async function call(conn: CloudConnection, path: string, init: RequestInit = {}): Promise<unknown> {
  let text: string;
  let status: number;
  try {
    const res = await fetch(`${conn.url}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${conn.code}` },
    });
    status = res.status;
    text = await res.text();
  } catch {
    throw new Error(
      navigator.onLine === false
        ? "You're offline. Finding new recipes needs the internet."
        : "Couldn't reach the recipe service. Check the connection and try again.",
    );
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(status === 200 ? 'The connection dropped. Please try again.' : `The recipe service failed (${status}).`);
  }
  // The service can only report late failures in the body, so check it even on a 200.
  const error = (body as { error?: unknown } | null)?.error;
  if (typeof error === 'string') throw new Error(error);
  if (status !== 200) throw new Error(`The recipe service failed (${status}).`);
  return body;
}

/** Throws with a readable message if the address or the code is wrong, or setup isn't finished. */
export async function checkConnection(conn: CloudConnection): Promise<void> {
  const body = await call(conn, '/api/check');
  if ((body as { ok?: unknown } | null)?.ok !== true) throw new Error("That address isn't the Dinner Bell service.");
}

/** Returns recipes with source: "ai" for review. Nothing is saved until the user picks. */
export async function suggestRecipes(req: SuggestRequest, conn: CloudConnection): Promise<Recipe[]> {
  const body = await call(conn, '/api/recipes/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!Array.isArray(body)) throw new Error("The recipe service sent something the app can't read.");
  return (body as Recipe[]).map((r) => ({ ...r, source: 'ai' as const, favorite: false }));
}
