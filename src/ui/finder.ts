import { useEffect, useState } from 'preact/hooks';
import type { CloudConnection } from '../api/config';
import { suggestRecipes, type SuggestRequest } from '../api/suggest';
import type { Recipe } from '../types';

// The search lives outside the page, so its choices and results survive opening a recipe and coming back.
export interface FinderState {
  /** null means no time limit. */
  time: number | null;
  include: string;
  avoid: string;
  busy: boolean;
  results: Recipe[];
  error: string;
}

let state: FinderState = { time: 30, include: '', avoid: '', busy: false, results: [], error: '' };
const listeners = new Set<() => void>();
export function setFinder(patch: Partial<FinderState>) {
  state = { ...state, ...patch };
  for (const fn of listeners) fn();
}

export async function find(req: SuggestRequest, conn: CloudConnection) {
  if (state.busy) return;
  setFinder({ busy: true, error: '' });
  try {
    setFinder({ busy: false, results: await suggestRecipes(req, conn) });
  } catch (e) {
    setFinder({ busy: false, error: (e as Error).message });
  }
}

export function useFinder(): FinderState {
  const [, redraw] = useState(0);
  useEffect(() => {
    const on = () => redraw((n) => n + 1);
    listeners.add(on);
    return () => {
      listeners.delete(on);
    };
  }, []);
  return state;
}
