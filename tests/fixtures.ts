import type { Recipe, Settings } from '../src/types';
import { defaultSettings } from '../src/lib/defaults';

export function recipe(id: string, total: number, extra: Partial<Recipe> = {}): Recipe {
  return {
    id, title: id, prepTime: Math.min(10, total), cookTime: total - Math.min(10, total), servings: 4,
    ingredients: [], steps: [], tags: [], source: 'manual', favorite: false,
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra,
  };
}

export function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const settings: Settings = { ...defaultSettings(), defaultTimes: { 0: 60, 1: 30, 2: 30, 3: 45, 4: 30, 5: 15, 6: 90 } };

/** About 15 recipes with a spread of times and proteins. */
export const fifteen: Recipe[] = [
  recipe('chicken-15', 15, { mainProtein: 'chicken' }),
  recipe('beans-15', 15, { mainProtein: 'beans' }),
  recipe('eggs-15', 15, { mainProtein: 'eggs' }),
  recipe('beef-25', 25, { mainProtein: 'beef', favorite: true, rating: 5 }),
  recipe('chicken-30', 30, { mainProtein: 'chicken', rating: 4 }),
  recipe('pork-30', 30, { mainProtein: 'pork' }),
  recipe('fish-30', 30, { mainProtein: 'fish' }),
  recipe('veg-30', 30, { mainProtein: 'vegetarian' }),
  recipe('shrimp-25', 25, { mainProtein: 'shrimp' }),
  recipe('chicken-45', 45, { mainProtein: 'chicken' }),
  recipe('beef-45', 45, { mainProtein: 'beef' }),
  recipe('pork-60', 60, { mainProtein: 'pork' }),
  recipe('turkey-40', 40, { mainProtein: 'turkey' }),
  recipe('lentils-40', 40, { mainProtein: 'lentils' }),
  recipe('beef-360', 360, { mainProtein: 'beef', tags: ['slow cooker'] }),
];
