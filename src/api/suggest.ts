// Step 2: ask the cloud service (worker/) for new recipe ideas.
// The Claude API key lives only in the cloud service, never in the app.
import type { Minutes, Recipe } from '../types';
import { readJson, send } from './client';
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

/** Returns recipes with source: "ai" for review. Nothing is saved until the user picks. */
export async function suggestRecipes(req: SuggestRequest, conn: CloudConnection): Promise<Recipe[]> {
  const res = await send(conn, '/api/recipes/suggest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  const body = await readJson(res);
  if (!Array.isArray(body)) throw new Error("The recipe service sent something the app can't read.");
  return (body as Recipe[]).map((r) => ({ ...r, source: 'ai' as const, favorite: false }));
}
