// Step 2 (not built yet): ask the cloud function for new recipe ideas.
// The Claude API key lives only in the cloud function, never in the app.
import type { Minutes, Recipe } from '../types';
import { API_BASE } from './config';

export interface SuggestRequest {
  maxTotalTime: Minutes;
  includeTags: string[];
  avoidTags: string[];
  /** Titles we already have, so suggestions are new. */
  existingTitles: string[];
  count?: number;
}

/** Returns recipes with source: "ai" for review. Nothing is saved until the user picks. */
export async function suggestRecipes(req: SuggestRequest): Promise<Recipe[]> {
  if (!API_BASE) throw new Error('Recipe suggestions are not set up yet.');
  const res = await fetch(`${API_BASE}/api/recipes/suggest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(`Suggestions failed (${res.status})`);
  const recipes = (await res.json()) as Recipe[];
  return recipes.map((r) => ({ ...r, source: 'ai' as const, favorite: false }));
}
