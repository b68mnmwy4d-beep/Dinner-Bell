import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import * as db from '../src/db';
import { buildExport, mergeData, parseExport } from '../src/lib/importExport';
import { recipe } from './fixtures';

describe('mergeData', () => {
  it('merges by id and keeps the newest updatedAt', () => {
    const local = { recipes: [recipe('a', 10, { title: 'old', updatedAt: '2026-01-01' }), recipe('b', 10)], plans: [], cookLog: [{ recipeId: 'a', date: '2026-12-01' }], grocery: [] };
    const incoming = { recipes: [recipe('a', 10, { title: 'new', updatedAt: '2026-02-01' }), recipe('c', 10)], plans: [], cookLog: [{ recipeId: 'a', date: '2026-12-01' }, { recipeId: 'c', date: '2026-12-02' }], grocery: [] };
    const m = mergeData(local, incoming);
    expect(m.recipes.map((r) => [r.id, r.title]).sort()).toEqual([['a', 'new'], ['b', 'b'], ['c', 'c']]);
    expect(m.cookLog).toHaveLength(2);
    const older = mergeData(incoming, local);
    expect(older.recipes.find((r) => r.id === 'a')!.title).toBe('new');
  });

  it('rejects files that are not exports', () => {
    expect(() => parseExport('nope')).toThrow(/JSON/);
    expect(() => parseExport('{"app":"other"}')).toThrow(/Dinner Bell/);
  });
});

describe('db round trip', () => {
  beforeEach(async () => {
    await db.clearAllData();
  });

  it('export, clear, then import restores everything', async () => {
    await db.seedIfFirstLaunch();
    await db.saveRecipe(recipe('mine', 20, { title: 'My recipe' }));
    await db.savePlan({ weekStart: '2026-12-20', nights: [{ date: '2026-12-20', availableTime: 30, recipeId: 'mine', locked: true }], updatedAt: '' });
    await db.setCooked('mine', '2026-12-20', true);
    const s = await db.getSettings();
    await db.saveSettings({ ...s, householdSize: 2 });
    await db.saveGrocery({ weekStart: '2026-12-20', checked: ['onion'], custom: [{ id: '1', text: 'milk', aisle: 'dairy' }], updatedAt: '' });

    const before = await db.snapshot();
    const file = JSON.stringify(buildExport(before));

    await db.clearAllData();
    expect((await db.snapshot()).recipes).toHaveLength(0);
    await db.seedIfFirstLaunch(); // must not re-add samples after a clear
    expect((await db.snapshot()).recipes).toHaveLength(0);

    await db.importData(parseExport(file));
    const after = await db.snapshot();
    const sort = <T>(xs: T[], k: (x: T) => string) => [...xs].sort((a, b) => k(a).localeCompare(k(b)));
    expect(sort(after.recipes, (r) => r.id)).toEqual(sort(before.recipes, (r) => r.id));
    expect(after.plans).toEqual(before.plans);
    expect(after.cookLog).toEqual(before.cookLog);
    expect(after.settings).toEqual(before.settings);
    expect(after.grocery).toEqual(before.grocery);
  });

  it('removes all sample recipes in one go', async () => {
    const d = await db.db();
    await d.clear('meta');
    await db.seedIfFirstLaunch();
    await db.saveRecipe(recipe('mine', 20));
    expect((await db.listRecipes()).length).toBeGreaterThan(10);
    await db.removeSampleRecipes();
    expect((await db.listRecipes()).map((r) => r.id)).toEqual(['mine']);
  });

  it('unmarking cooked removes the log entry', async () => {
    await db.setCooked('x', '2026-12-01', true);
    await db.setCooked('x', '2026-12-01', false);
    expect(await db.listCookLog()).toEqual([]);
  });
});
