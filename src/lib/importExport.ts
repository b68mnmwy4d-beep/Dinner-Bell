import type { CookLog, ExportFile, GroceryState, Recipe, Settings, WeekPlan } from '../types';

export interface DataSnapshot {
  recipes: Recipe[];
  plans: WeekPlan[];
  cookLog: CookLog[];
  settings?: Settings;
  grocery: GroceryState[];
}

export function buildExport(data: DataSnapshot, exportedAt = new Date().toISOString()): ExportFile {
  return { app: 'dinner-bell', version: 1, exportedAt, ...data };
}

export function parseExport(text: string): ExportFile {
  let obj: unknown;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const f = obj as Partial<ExportFile>;
  if (!f || f.app !== 'dinner-bell' || !Array.isArray(f.recipes)) {
    throw new Error('That file is not a Dinner Bell export.');
  }
  return {
    app: 'dinner-bell',
    version: 1,
    exportedAt: f.exportedAt ?? '',
    recipes: f.recipes,
    plans: Array.isArray(f.plans) ? f.plans : [],
    cookLog: Array.isArray(f.cookLog) ? f.cookLog : [],
    settings: f.settings,
    grocery: Array.isArray(f.grocery) ? f.grocery : [],
  };
}

function newer<T extends { updatedAt: string }>(a: T | undefined, b: T): T {
  if (!a) return b;
  return (b.updatedAt ?? '') > (a.updatedAt ?? '') ? b : a;
}

function mergeBy<T extends { updatedAt: string }>(local: T[], incoming: T[], key: (t: T) => string): T[] {
  const map = new Map<string, T>();
  for (const t of local) map.set(key(t), t);
  for (const t of incoming) map.set(key(t), newer(map.get(key(t)), t));
  return [...map.values()];
}

export const cookLogKey = (c: CookLog) => `${c.recipeId}|${c.date}`;

/** Merge by id; the record with the newest updatedAt wins. Cook log entries are unioned. */
export function mergeData(local: DataSnapshot, incoming: DataSnapshot): DataSnapshot {
  const cook = new Map<string, CookLog>();
  for (const c of [...local.cookLog, ...incoming.cookLog]) cook.set(cookLogKey(c), { recipeId: c.recipeId, date: c.date });
  let settings = local.settings;
  if (incoming.settings) settings = newer(local.settings, incoming.settings);
  return {
    recipes: mergeBy(local.recipes, incoming.recipes, (r) => r.id),
    plans: mergeBy(local.plans, incoming.plans, (p) => p.weekStart),
    grocery: mergeBy(local.grocery, incoming.grocery, (g) => g.weekStart),
    cookLog: [...cook.values()],
    settings,
  };
}
