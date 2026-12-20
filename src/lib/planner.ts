import type { AvailableTime, CookLog, Night, Recipe, Settings, WeekPlan } from '../types';
import { addDays, weekday } from './dates';

export const totalTime = (r: Recipe) => (r.prepTime || 0) + (r.cookTime || 0);

export const TIME_CHOICES: AvailableTime[] = [15, 30, 45, 60, 90, 'skip', 'leftovers', 'eating out'];

export function timeLabel(t: AvailableTime): string {
  if (typeof t === 'number') return t >= 90 ? '90+ min' : `${t} min`;
  if (t === 'skip') return 'Skip';
  if (t === 'leftovers') return 'Leftovers';
  return 'Eating out';
}

/** "90+" means no upper limit. */
export function timeLimit(t: AvailableTime): number | null {
  if (typeof t !== 'number') return null;
  return t >= 90 ? Infinity : t;
}

export function needsRecipe(n: Night): boolean {
  return typeof n.availableTime === 'number';
}

export function createWeek(weekStart: string, settings: Settings): WeekPlan {
  const nights: Night[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(weekStart, i);
    nights.push({ date, availableTime: settings.defaultTimes[weekday(date)], locked: false });
  }
  return { weekStart, nights, updatedAt: new Date().toISOString() };
}

export interface PlannerContext {
  recipes: Recipe[];
  cookLog: CookLog[];
  settings: Pick<Settings, 'avoidRepeatWeeks'>;
  /** Recipes planned (and not marked "not cooked") in earlier weeks' plans, with their dates. */
  recentPlanned?: CookLog[];
  random?: () => number;
  /** Extra weight multiplier per recipe. Step 3 can use this to prefer recipes with ingredients on sale. */
  boost?: (r: Recipe) => number;
}

export interface RankedCandidate {
  recipe: Recipe;
  weight: number;
  /** Made within avoidRepeatWeeks. Only used when nothing else fits. */
  recent: boolean;
  /** Protein already on 2 other nights this week. Only used when nothing else fits. */
  proteinCapped: boolean;
  /** Same protein as the night before or after. */
  sameProteinAdjacent: boolean;
}

export interface Ranking {
  candidates: RankedCandidate[];
  /** Set when nothing fits, e.g. "No saved recipes under 15 min". */
  reason?: string;
  /** Set when a rule had to be relaxed to find anything. */
  relaxed?: string;
}

const proteinOf = (r?: Recipe) => r?.mainProtein?.trim().toLowerCase() || undefined;

function recentIds(weekStart: string, ctx: PlannerContext): Set<string> {
  const from = addDays(weekStart, -7 * Math.max(0, ctx.settings.avoidRepeatWeeks));
  const ids = new Set<string>();
  for (const c of [...ctx.cookLog, ...(ctx.recentPlanned ?? [])]) {
    if (c.date >= from && c.date < weekStart) ids.add(c.recipeId);
  }
  return ids;
}

export function baseWeight(r: Recipe): number {
  return 1 + (r.favorite ? 2 : 0) + (r.rating ?? 0) * 0.5;
}

/**
 * All recipes that could go on night `index`, best first, following the rules:
 * 1. total time <= the night's available time (hard rule)
 * 2. not made in the last avoidRepeatWeeks weeks, not already in this week
 * 3. protein variety: no same protein back-to-back (down-weighted), max 2 per week
 * 4. weighted toward favorites and higher ratings
 */
export function rankForNight(plan: WeekPlan, index: number, ctx: PlannerContext): Ranking {
  const night = plan.nights[index];
  const limit = timeLimit(night.availableTime);
  if (limit === null) return { candidates: [] };

  const byId = new Map(ctx.recipes.map((r) => [r.id, r]));
  const fits = ctx.recipes.filter((r) => totalTime(r) <= limit);
  if (!ctx.recipes.length) return { candidates: [], reason: 'No saved recipes yet' };
  if (!fits.length) return { candidates: [], reason: `No saved recipes under ${limit} min` };

  const inWeek = new Set<string>();
  const proteinCount = new Map<string, number>();
  plan.nights.forEach((n, i) => {
    if (i === index || !n.recipeId) return;
    inWeek.add(n.recipeId);
    const p = proteinOf(byId.get(n.recipeId));
    if (p) proteinCount.set(p, (proteinCount.get(p) ?? 0) + 1);
  });
  const prevP = proteinOf(byId.get(plan.nights[index - 1]?.recipeId ?? ''));
  const nextP = proteinOf(byId.get(plan.nights[index + 1]?.recipeId ?? ''));
  const recent = recentIds(plan.weekStart, ctx);

  const notInWeek = fits.filter((r) => !inWeek.has(r.id));
  if (!notInWeek.length) {
    return { candidates: [], reason: `Every recipe under ${limit === Infinity ? '90+' : limit} min is already this week` };
  }

  const all: RankedCandidate[] = notInWeek.map((r) => {
    const p = proteinOf(r);
    const adjacent = !!p && (p === prevP || p === nextP);
    return {
      recipe: r,
      weight: baseWeight(r) * (adjacent ? 0.2 : 1) * (ctx.boost?.(r) ?? 1),
      recent: recent.has(r.id),
      proteinCapped: !!p && (proteinCount.get(p) ?? 0) >= 2,
      sameProteinAdjacent: adjacent,
    };
  });

  // Relax rules in reverse order of importance until something is left.
  const tiers: [string | undefined, (c: RankedCandidate) => boolean][] = [
    [undefined, (c) => !c.recent && !c.proteinCapped],
    ['Repeats a protein a third time this week', (c) => !c.recent],
    ['Made recently, but nothing else fits', (c) => !c.proteinCapped],
    ['Made recently, but nothing else fits', () => true],
  ];
  for (const [relaxed, keep] of tiers) {
    const list = all.filter(keep);
    if (list.length) {
      list.sort((a, b) => b.weight - a.weight || a.recipe.title.localeCompare(b.recipe.title));
      return { candidates: list, relaxed };
    }
  }
  return { candidates: [] };
}

export function weightedPick<T extends { weight: number }>(items: T[], random: () => number): T | undefined {
  const sum = items.reduce((s, i) => s + i.weight, 0);
  if (!items.length || sum <= 0) return items[0];
  let r = random() * sum;
  for (const i of items) {
    r -= i.weight;
    if (r < 0) return i;
  }
  return items[items.length - 1];
}

function fitCount(n: Night, recipes: Recipe[]): number {
  const limit = timeLimit(n.availableTime);
  return limit === null ? 0 : recipes.filter((r) => totalTime(r) <= limit).length;
}

export interface GenerateOptions {
  /** Clear unlocked nights first (Regenerate). */
  regenerate?: boolean;
  /** Nights before this date are left alone (they already happened). */
  fromDate?: string;
}

/** Fill every unlocked night that needs a recipe. Locked nights are never changed. */
export function generateWeek(plan: WeekPlan, ctx: PlannerContext, opts: GenerateOptions = {}): WeekPlan {
  const random = ctx.random ?? Math.random;
  const next: WeekPlan = { ...plan, nights: plan.nights.map((n) => ({ ...n })) };
  const editable = (n: Night) => !n.locked && (!opts.fromDate || n.date >= opts.fromDate);

  next.nights.forEach((n) => {
    if (!editable(n)) return;
    if (opts.regenerate || !needsRecipe(n)) {
      delete n.recipeId;
    }
    delete n.emptyReason;
  });

  // Fill the tightest nights first (fewest recipes that fit), so a 15-minute
  // Friday isn't left empty because Monday took the only quick recipe.
  const order = next.nights
    .map((n, i) => ({ n, i, fit: fitCount(n, ctx.recipes) }))
    .filter(({ n }) => editable(n) && needsRecipe(n) && !n.recipeId)
    .sort((a, b) => a.fit - b.fit || a.i - b.i);

  order.forEach(({ n, i }) => {
    const ranking = rankForNight(next, i, ctx);
    const pick = weightedPick(ranking.candidates, random);
    if (pick) n.recipeId = pick.recipe.id;
    else n.emptyReason = ranking.reason;
  });
  return next;
}

/** Swap: the next best pick for that night (cycles through the ranking). */
export function swapNight(plan: WeekPlan, index: number, ctx: PlannerContext): WeekPlan {
  const ranking = rankForNight(plan, index, ctx);
  const nights = plan.nights.map((n) => ({ ...n }));
  const night = nights[index];
  const list = ranking.candidates;
  if (!list.length) {
    delete night.recipeId;
    night.emptyReason = ranking.reason;
  } else {
    const at = list.findIndex((c) => c.recipe.id === night.recipeId);
    const pick = list[(at + 1) % list.length];
    night.recipeId = pick.recipe.id;
    delete night.emptyReason;
  }
  return { ...plan, nights };
}

/** Last-made date and times-made count for a recipe, from the cook log. */
export function cookStats(recipeId: string, log: CookLog[]): { lastMade?: string; timesMade: number } {
  let lastMade: string | undefined;
  let timesMade = 0;
  for (const c of log) {
    if (c.recipeId !== recipeId) continue;
    timesMade++;
    if (!lastMade || c.date > lastMade) lastMade = c.date;
  }
  return { lastMade, timesMade };
}

/** Recipes planned in earlier weeks that weren't marked "not cooked". */
export function plannedHistory(plans: WeekPlan[], beforeWeek: string): CookLog[] {
  const out: CookLog[] = [];
  for (const p of plans) {
    if (p.weekStart >= beforeWeek) continue;
    for (const n of p.nights) if (n.recipeId && n.cooked !== false) out.push({ recipeId: n.recipeId, date: n.date });
  }
  return out;
}
