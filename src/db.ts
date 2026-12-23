// The one module that touches storage. A sync backend can be added here later
// without changing the UI: every read and write in the app goes through these functions.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { CloudConnection } from './api/config';
import type { CookLog, GroceryState, Recipe, Settings, WeekPlan } from './types';
import { defaultSettings } from './lib/defaults';
import { cookLogKey, mergeData, type DataSnapshot } from './lib/importExport';
import type { Store, StoreAd } from './lib/sales';
import { sampleRecipes } from './lib/sampleRecipes';

interface DinnerBellDB extends DBSchema {
  recipes: { key: string; value: Recipe };
  plans: { key: string; value: WeekPlan };
  cookLog: { key: string; value: CookLog; indexes: { byRecipe: string } };
  settings: { key: string; value: Settings };
  grocery: { key: string; value: GroceryState };
  meta: { key: string; value: unknown };
}

const STORES = ['recipes', 'plans', 'cookLog', 'settings', 'grocery', 'meta'] as const;

let dbPromise: Promise<IDBPDatabase<DinnerBellDB>> | null = null;
const listeners = new Set<() => void>();

/** Subscribe to any data change. Returns an unsubscribe function. */
export function onChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function changed() {
  for (const fn of listeners) fn();
}

export function db(): Promise<IDBPDatabase<DinnerBellDB>> {
  if (!dbPromise) {
    dbPromise = openDB<DinnerBellDB>('dinner-bell', 1, {
      upgrade(d) {
        d.createObjectStore('recipes', { keyPath: 'id' });
        d.createObjectStore('plans', { keyPath: 'weekStart' });
        const cl = d.createObjectStore('cookLog');
        cl.createIndex('byRecipe', 'recipeId');
        d.createObjectStore('settings');
        d.createObjectStore('grocery', { keyPath: 'weekStart' });
        d.createObjectStore('meta');
      },
    });
  }
  return dbPromise;
}

/** For tests: forget the open connection. */
export function _resetConnection() {
  dbPromise = null;
}

// ---------- Recipes ----------
export async function listRecipes(): Promise<Recipe[]> {
  const all = await (await db()).getAll('recipes');
  return all.sort((a, b) => a.title.localeCompare(b.title));
}
export async function getRecipe(id: string) {
  return (await db()).get('recipes', id);
}
export async function saveRecipe(r: Recipe) {
  await (await db()).put('recipes', { ...r, updatedAt: new Date().toISOString() });
  changed();
}
export async function deleteRecipe(id: string) {
  await (await db()).delete('recipes', id);
  changed();
}
export async function removeSampleRecipes() {
  const d = await db();
  const tx = d.transaction('recipes', 'readwrite');
  for (const r of await tx.store.getAll()) if (r.sample) await tx.store.delete(r.id);
  await tx.done;
  changed();
}

// ---------- Plans ----------
export async function getPlan(weekStart: string) {
  return (await db()).get('plans', weekStart);
}
export async function listPlans() {
  return (await db()).getAll('plans');
}
export async function savePlan(p: WeekPlan) {
  await (await db()).put('plans', { ...p, updatedAt: new Date().toISOString() });
  changed();
}

// ---------- Cook log ----------
export async function listCookLog(): Promise<CookLog[]> {
  return (await db()).getAll('cookLog');
}
export async function setCooked(recipeId: string, date: string, cooked: boolean) {
  const d = await db();
  const key = cookLogKey({ recipeId, date });
  if (cooked) await d.put('cookLog', { recipeId, date }, key);
  else await d.delete('cookLog', key);
  changed();
}

// ---------- Settings ----------
export async function getSettings(): Promise<Settings> {
  return (await (await db()).get('settings', 'settings')) ?? defaultSettings();
}
export async function saveSettings(s: Settings) {
  await (await db()).put('settings', { ...s, updatedAt: new Date().toISOString() }, 'settings');
  changed();
}

// ---------- Cloud connection ----------
// Kept in "meta", which snapshot() leaves out, so the household code never lands in an export file.
export async function getConnection(): Promise<CloudConnection | undefined> {
  return (await (await db()).get('meta', 'connection')) as CloudConnection | undefined;
}
export async function saveConnection(c: CloudConnection) {
  await (await db()).put('meta', c, 'connection');
  changed();
}
export async function clearConnection() {
  await (await db()).delete('meta', 'connection');
  changed();
}

// ---------- Grocery ----------
export async function getGrocery(weekStart: string): Promise<GroceryState> {
  return (
    (await (await db()).get('grocery', weekStart)) ?? {
      weekStart,
      checked: [],
      custom: [],
      updatedAt: new Date(0).toISOString(),
    }
  );
}
export async function saveGrocery(g: GroceryState) {
  await (await db()).put('grocery', { ...g, updatedAt: new Date().toISOString() });
  changed();
}

// ---------- Store ads ----------
// Kept in "meta" and left out of exports: an ad is only good for a week or so.
export async function listAds(): Promise<StoreAd[]> {
  return ((await (await db()).get('meta', 'ads')) as StoreAd[] | undefined) ?? [];
}
async function changeAds(change: (ads: StoreAd[]) => StoreAd[]) {
  const tx = (await db()).transaction('meta', 'readwrite');
  const ads = ((await tx.store.get('ads')) as StoreAd[] | undefined) ?? [];
  await tx.store.put(change(ads), 'ads');
  await tx.done;
  changed();
}
/** Replaces the store's earlier ad. */
export const saveAd = (ad: StoreAd) => changeAds((ads) => [...ads.filter((a) => a.store !== ad.store), ad]);
export const removeAd = (store: Store) => changeAds((ads) => ads.filter((a) => a.store !== store));

// ---------- First launch ----------
export async function seedIfFirstLaunch() {
  const d = await db();
  if (await d.get('meta', 'seeded')) return;
  const tx = d.transaction(['recipes', 'meta'], 'readwrite');
  for (const r of sampleRecipes()) await tx.objectStore('recipes').put(r);
  await tx.objectStore('meta').put(true, 'seeded');
  await tx.done;
  changed();
}

// ---------- Export / import / clear ----------
export async function snapshot(): Promise<DataSnapshot> {
  const d = await db();
  return {
    recipes: await d.getAll('recipes'),
    plans: await d.getAll('plans'),
    cookLog: await d.getAll('cookLog'),
    settings: await d.get('settings', 'settings'),
    grocery: await d.getAll('grocery'),
  };
}

/** Merge imported data into what's stored (by id, newest updatedAt wins). */
export async function importData(incoming: DataSnapshot) {
  const merged = mergeData(await snapshot(), incoming);
  const d = await db();
  const tx = d.transaction([...STORES], 'readwrite');
  for (const r of merged.recipes) await tx.objectStore('recipes').put(r);
  for (const p of merged.plans) await tx.objectStore('plans').put(p);
  for (const g of merged.grocery) await tx.objectStore('grocery').put(g);
  for (const c of merged.cookLog) await tx.objectStore('cookLog').put(c, cookLogKey(c));
  if (merged.settings) await tx.objectStore('settings').put(merged.settings, 'settings');
  await tx.objectStore('meta').put(true, 'seeded');
  await tx.done;
  changed();
}

/** Wipe everything. Samples are not re-added afterwards. */
export async function clearAllData() {
  const d = await db();
  const tx = d.transaction([...STORES], 'readwrite');
  for (const s of STORES) await tx.objectStore(s).clear();
  await tx.objectStore('meta').put(true, 'seeded');
  await tx.done;
  changed();
}
