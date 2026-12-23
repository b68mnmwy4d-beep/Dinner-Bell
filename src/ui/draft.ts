import type { Recipe } from '../types';

/** A recipe handed from the paste or import screen to the edit form (not saved yet). */
let draft: Partial<Recipe> | null = null;
export const setDraft = (d: Partial<Recipe>) => (draft = d);
export function takeDraft(): Partial<Recipe> | null {
  const d = draft;
  draft = null;
  return d;
}
