import { describe, expect, it } from 'vitest';
import {
  createWeek, generateWeek, rankForNight, swapNight, timeLimit, totalTime, weightedPick, type PlannerContext,
} from '../src/lib/planner';
import type { CookLog, Recipe, WeekPlan } from '../src/types';
import { fifteen, mulberry32, recipe, settings } from './fixtures';

const WEEK = '2026-12-20'; // a Sunday

function ctx(recipes: Recipe[], cookLog: CookLog[] = [], seed = 1): PlannerContext {
  return { recipes, cookLog, settings, random: mulberry32(seed) };
}
const byId = (rs: Recipe[]) => new Map(rs.map((r) => [r.id, r]));

function checkRules(plan: WeekPlan, recipes: Recipe[]) {
  const m = byId(recipes);
  const ids = plan.nights.map((n) => n.recipeId).filter(Boolean);
  expect(new Set(ids).size).toBe(ids.length); // no repeats in a week
  for (const n of plan.nights) {
    if (!n.recipeId) continue;
    const limit = timeLimit(n.availableTime)!;
    expect(totalTime(m.get(n.recipeId)!)).toBeLessThanOrEqual(limit); // hard rule
  }
}

describe('createWeek', () => {
  it('uses default times per weekday', () => {
    const w = createWeek(WEEK, settings);
    expect(w.nights).toHaveLength(7);
    expect(w.nights[0]).toMatchObject({ date: '2026-12-20', availableTime: 60, locked: false });
    expect(w.nights[5]).toMatchObject({ date: '2026-12-25', availableTime: 15 });
  });
});

describe('generateWeek', () => {
  it('fills every night with ~15 recipes and never exceeds the time limit', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], seed));
      expect(plan.nights.every((n) => n.recipeId)).toBe(true);
      checkRules(plan, fifteen);
    }
  });

  it('only uses a slow cooker recipe on 90+ nights', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], seed));
      plan.nights.forEach((n) => {
        if (n.recipeId === 'beef-360') expect(n.availableTime).toBe(90);
      });
    }
  });

  it('skips recipes made in the last 3 weeks', () => {
    const log: CookLog[] = [
      { recipeId: 'beef-25', date: '2026-12-15' },
      { recipeId: 'chicken-30', date: '2026-12-01' }, // 19 days before: within 3 weeks
      { recipeId: 'pork-30', date: '2026-11-28' }, // 22 days before: outside 3 weeks
    ];
    let porkSeen = false;
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, log, seed));
      const ids = plan.nights.map((n) => n.recipeId);
      expect(ids).not.toContain('beef-25');
      expect(ids).not.toContain('chicken-30');
      if (ids.includes('pork-30')) porkSeen = true;
    }
    expect(porkSeen).toBe(true);
  });

  it('uses a recent recipe only when nothing else fits', () => {
    const recipes = [recipe('only-quick', 15), recipe('long', 60)];
    const week = createWeek(WEEK, settings);
    week.nights.forEach((n, i) => (n.availableTime = i === 0 ? 15 : 'skip'));
    const plan = generateWeek(week, ctx(recipes, [{ recipeId: 'only-quick', date: '2026-12-18' }]));
    expect(plan.nights[0].recipeId).toBe('only-quick');
    expect(rankForNight(week, 0, ctx(recipes, [{ recipeId: 'only-quick', date: '2026-12-18' }])).relaxed).toMatch(/recent/i);
  });

  it('avoids the same protein on back-to-back nights', () => {
    let backToBack = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], seed));
      const m = byId(fifteen);
      for (let i = 1; i < 7; i++) {
        const a = m.get(plan.nights[i - 1].recipeId!)?.mainProtein;
        const b = m.get(plan.nights[i].recipeId!)?.mainProtein;
        if (a && a === b) backToBack++;
      }
    }
    // Down-weighted, not banned, so it can happen but should be rare.
    expect(backToBack / (200 * 6)).toBeLessThan(0.08);
  });

  it('never uses a protein more than twice in a week when there are alternatives', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], seed));
      const m = byId(fifteen);
      const counts = new Map<string, number>();
      for (const n of plan.nights) {
        const p = m.get(n.recipeId!)?.mainProtein;
        if (p) counts.set(p, (counts.get(p) ?? 0) + 1);
      }
      for (const c of counts.values()) expect(c).toBeLessThanOrEqual(2);
    }
  });

  it('prefers favorites and higher ratings', () => {
    const recipes = [recipe('plain', 20), recipe('fav', 20, { favorite: true, rating: 5 })];
    const week = createWeek(WEEK, settings);
    week.nights.forEach((n, i) => (n.availableTime = i === 0 ? 30 : 'skip'));
    let fav = 0;
    for (let seed = 1; seed <= 500; seed++) {
      if (generateWeek(week, ctx(recipes, [], seed)).nights[0].recipeId === 'fav') fav++;
    }
    // weights 5.5 vs 1 -> about 85%
    expect(fav / 500).toBeGreaterThan(0.75);
    expect(fav / 500).toBeLessThan(0.95);
  });

  it('leaves a night empty with a reason when nothing fits', () => {
    const week = createWeek(WEEK, settings);
    week.nights[5].availableTime = 15;
    const plan = generateWeek(week, ctx([recipe('slow', 120)]));
    expect(plan.nights[5].recipeId).toBeUndefined();
    expect(plan.nights[5].emptyReason).toBe('No saved recipes under 15 min');
    expect(generateWeek(week, ctx([])).nights[0].emptyReason).toBe('No saved recipes yet');
  });

  it('does not plan skip, leftovers or eating-out nights', () => {
    const week = createWeek(WEEK, settings);
    week.nights[0].availableTime = 'skip';
    week.nights[1].availableTime = 'leftovers';
    week.nights[2].availableTime = 'eating out';
    const plan = generateWeek(week, ctx(fifteen));
    expect(plan.nights.slice(0, 3).every((n) => !n.recipeId)).toBe(true);
    expect(plan.nights.slice(3).every((n) => n.recipeId)).toBe(true);
  });

  it('Generate keeps existing picks; Regenerate redoes only unlocked nights', () => {
    const first = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], 7));
    first.nights[2].locked = true;
    const lockedId = first.nights[2].recipeId;
    expect(generateWeek(first, ctx(fifteen, [], 99))).toMatchObject({ nights: first.nights });

    let changed = false;
    for (let seed = 1; seed <= 20; seed++) {
      const again = generateWeek(first, ctx(fifteen, [], seed), { regenerate: true });
      expect(again.nights[2].recipeId).toBe(lockedId);
      checkRules(again, fifteen);
      if (again.nights.some((n, i) => n.recipeId !== first.nights[i].recipeId)) changed = true;
    }
    expect(changed).toBe(true);
  });

  it('leaves nights before fromDate alone', () => {
    const week = createWeek(WEEK, settings);
    const plan = generateWeek(week, ctx(fifteen), { fromDate: '2026-12-23' });
    expect(plan.nights.slice(0, 3).every((n) => !n.recipeId)).toBe(true);
    expect(plan.nights.slice(3).every((n) => n.recipeId)).toBe(true);
  });
});

describe('swapNight', () => {
  it('cycles through the ranking for that night and keeps the rules', () => {
    const plan = generateWeek(createWeek(WEEK, settings), ctx(fifteen, [], 3));
    const seen = new Set<string>();
    let p = plan;
    for (let i = 0; i < 6; i++) {
      p = swapNight(p, 1, ctx(fifteen));
      seen.add(p.nights[1].recipeId!);
      checkRules(p, fifteen);
    }
    expect(seen.size).toBeGreaterThan(1);
    // other nights untouched
    p.nights.forEach((n, i) => i !== 1 && expect(n.recipeId).toBe(plan.nights[i].recipeId));
  });

  it('picks the top candidate first when the night is empty', () => {
    const week = createWeek(WEEK, settings);
    week.nights.forEach((n) => (n.availableTime = 'skip'));
    week.nights[0].availableTime = 30;
    const recipes = [recipe('a', 20), recipe('b', 20, { favorite: true })];
    expect(swapNight(week, 0, ctx(recipes)).nights[0].recipeId).toBe('b');
  });
});

describe('weightedPick', () => {
  it('returns undefined for an empty list', () => {
    expect(weightedPick([], Math.random)).toBeUndefined();
  });
});
