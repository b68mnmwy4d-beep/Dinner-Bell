import { useState } from 'preact/hooks';
import * as db from '../../db';
import { addDays, dayShort, monthDay, today, weekStartFor } from '../../lib/dates';
import {
  createWeek, generateWeek, plannedHistory, rankForNight, swapNight, TIME_CHOICES, timeLabel, timeLimit, totalTime,
  type PlannerContext,
} from '../../lib/planner';
import type { AvailableTime, Night, Recipe, WeekPlan } from '../../types';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { go, useLive } from '../hooks';

export function WeekPage({ week }: { week?: string }) {
  const data = useLive(async () => {
    const [settings, recipes, cookLog, plans] = await Promise.all([
      db.getSettings(), db.listRecipes(), db.listCookLog(), db.listPlans(),
    ]);
    return { settings, recipes, cookLog, plans };
  });
  const [timeFor, setTimeFor] = useState<number | null>(null);
  const [chooseFor, setChooseFor] = useState<number | null>(null);
  const [note, setNote] = useState('');

  if (!data) return <div class="page" />;
  const { settings, recipes, cookLog, plans } = data;
  const now = today();
  const thisWeek = weekStartFor(now, settings.weekStartsOn);
  const weekStart = week ? weekStartFor(week, settings.weekStartsOn) : thisWeek;
  const stored = plans.find((p) => p.weekStart === weekStart);
  const plan: WeekPlan = stored ?? createWeek(weekStart, settings);
  const isPast = addDays(weekStart, 6) < now;
  const isCurrent = weekStart === thisWeek;
  const byId = new Map(recipes.map((r) => [r.id, r]));

  const ctx: PlannerContext = {
    recipes,
    cookLog,
    settings,
    recentPlanned: plannedHistory(plans, weekStart),
  };
  const fromDate = isCurrent ? now : undefined;
  const editable = (n: Night) => !isPast && (!fromDate || n.date >= fromDate);

  const save = (p: WeekPlan) => db.savePlan(p);
  const updateNight = (i: number, patch: Partial<Night>) => {
    const nights = plan.nights.map((n, j) => (j === i ? { ...n, ...patch } : n));
    return save({ ...plan, nights });
  };

  const generate = (regenerate: boolean) => {
    const next = generateWeek(plan, ctx, { regenerate, fromDate });
    const empty = next.nights.filter((n) => n.emptyReason).length;
    setNote(empty ? `${empty} night${empty > 1 ? 's' : ''} couldn't be filled.` : '');
    save(next);
  };

  const setTime = (i: number, t: AvailableTime) => {
    const n = plan.nights[i];
    const r = n.recipeId ? byId.get(n.recipeId) : undefined;
    const limit = timeLimit(t);
    const keep = r && limit !== null && totalTime(r) <= limit;
    updateNight(i, { availableTime: t, recipeId: keep ? n.recipeId : undefined, locked: keep ? n.locked : false, emptyReason: undefined });
    setTimeFor(null);
  };

  const markCooked = async (i: number, cooked: boolean) => {
    const n = plan.nights[i];
    if (!n.recipeId) return;
    await db.setCooked(n.recipeId, n.date, cooked);
    await updateNight(i, { cooked });
  };

  // Ask once about past nights that were planned but not marked either way.
  const askIndex = plan.nights.findIndex((n) => n.recipeId && n.date < now && n.cooked === undefined && stored);
  const hasAny = plan.nights.some((n) => n.recipeId);
  const needsFill = plan.nights.some((n) => editable(n) && typeof n.availableTime === 'number' && !n.recipeId && !n.locked);

  return (
    <div class="page">
      <header class="page-head">
        <button class="icon-btn" aria-label="Previous week" onClick={() => go(`/week?w=${addDays(weekStart, -7)}`)}>
          <Icon name="left" />
        </button>
        <div class="week-title">
          <h1>{isCurrent ? 'This Week' : isPast ? 'Past week' : weekStart === addDays(thisWeek, 7) ? 'Next Week' : 'Week of'}</h1>
          <div class="muted">{monthDay(weekStart)} – {monthDay(addDays(weekStart, 6))}</div>
        </div>
        <button class="icon-btn" aria-label="Next week" onClick={() => go(`/week?w=${addDays(weekStart, 7)}`)}>
          <Icon name="right" />
        </button>
      </header>
      {!isCurrent && (
        <button class="link-btn center" onClick={() => go('/week')}>Back to this week</button>
      )}

      {askIndex >= 0 && (
        <div class="card ask">
          <div>
            Did you make <strong>{byId.get(plan.nights[askIndex].recipeId!)?.title ?? 'this'}</strong> on{' '}
            {dayShort(plan.nights[askIndex].date)} {monthDay(plan.nights[askIndex].date)}?
          </div>
          <div class="row gap">
            <button class="btn" onClick={() => markCooked(askIndex, false)}>No</button>
            <button class="btn primary" onClick={() => markCooked(askIndex, true)}>Yes, we made it</button>
          </div>
        </div>
      )}

      <ol class="nights">
        {plan.nights.map((n, i) => {
          const r = n.recipeId ? byId.get(n.recipeId) : undefined;
          const canEdit = editable(n);
          const isToday = n.date === now;
          const plannable = typeof n.availableTime === 'number';
          return (
            <li class={`night card ${isToday ? 'today' : ''} ${n.locked ? 'locked' : ''}`}>
              <div class="night-top">
                <div class="night-day">
                  <strong>{dayShort(n.date)}</strong>
                  <span class="muted">{monthDay(n.date)}</span>
                </div>
                <button
                  class={`chip time ${plannable ? '' : 'alt'}`}
                  disabled={!canEdit}
                  onClick={() => setTimeFor(i)}
                  aria-label={`Time available ${timeLabel(n.availableTime)}. Change`}
                >
                  {plannable && <Icon name="clock" size={16} />} {timeLabel(n.availableTime)}
                </button>
              </div>
              <div class="night-main">
                {r ? (
                  <a class="night-recipe" href={`#/recipe/${r.id}`}>
                    <span class="title">{r.title}</span>
                    <span class="muted small">
                      {totalTime(r)} min{r.mainProtein ? ` · ${r.mainProtein}` : ''}{r.favorite ? ' · ★' : ''}
                    </span>
                  </a>
                ) : n.recipeId ? (
                  <span class="muted">Recipe was deleted</span>
                ) : plannable ? (
                  <span class="muted">{n.emptyReason ?? 'Nothing planned'}</span>
                ) : (
                  <span class="muted">{n.availableTime === 'skip' ? 'No dinner planned' : timeLabel(n.availableTime)}</span>
                )}
              </div>
              {n.recipeId && n.date <= now && (
                <label class="cooked">
                  <input type="checkbox" checked={!!n.cooked} onChange={(e) => markCooked(i, (e.target as HTMLInputElement).checked)} />
                  <span>Cooked</span>
                </label>
              )}
              {canEdit && plannable && (
                <div class="night-actions">
                  <button class="act" disabled={n.locked} onClick={() => save(swapNight(plan, i, ctx))}>
                    <Icon name="swap" size={20} /><span>Swap</span>
                  </button>
                  <button class="act" disabled={n.locked} onClick={() => setChooseFor(i)}>
                    <Icon name="choose" size={20} /><span>Choose</span>
                  </button>
                  <button class={`act ${n.locked ? 'on' : ''}`} disabled={!n.recipeId} aria-pressed={n.locked} onClick={() => updateNight(i, { locked: !n.locked })}>
                    <Icon name={n.locked ? 'lock' : 'unlock'} size={20} /><span>{n.locked ? 'Locked' : 'Lock'}</span>
                  </button>
                  <button class="act" disabled={!n.recipeId || n.locked} onClick={() => updateNight(i, { recipeId: undefined, emptyReason: undefined, cooked: undefined })}>
                    <Icon name="clear" size={20} /><span>Clear</span>
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {note && <p class="muted center">{note}</p>}

      {!isPast && (
        <div class="sticky-actions">
          {needsFill || !hasAny ? (
            <button class="btn primary big" onClick={() => generate(false)}>
              <Icon name="sparkle" /> Generate week
            </button>
          ) : null}
          {hasAny && (
            <button class={`btn big ${needsFill ? '' : 'primary'}`} onClick={() => generate(true)}>
              <Icon name="swap" /> Regenerate
            </button>
          )}
        </div>
      )}
      {isPast && <p class="muted center small">Past weeks are read-only, except for marking what you cooked.</p>}

      {timeFor !== null && (
        <Sheet title={`${dayShort(plan.nights[timeFor].date)} ${monthDay(plan.nights[timeFor].date)}: time for dinner`} onClose={() => setTimeFor(null)}>
          <div class="choice-grid">
            {TIME_CHOICES.map((t) => (
              <button class={`btn ${plan.nights[timeFor].availableTime === t ? 'primary' : ''}`} onClick={() => setTime(timeFor, t)}>
                {timeLabel(t)}
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {chooseFor !== null && (
        <ChooseSheet
          plan={plan}
          index={chooseFor}
          ctx={ctx}
          onPick={(r) => {
            updateNight(chooseFor, { recipeId: r.id, emptyReason: undefined });
            setChooseFor(null);
          }}
          onClose={() => setChooseFor(null)}
        />
      )}
    </div>
  );
}

function ChooseSheet({
  plan, index, ctx, onPick, onClose,
}: { plan: WeekPlan; index: number; ctx: PlannerContext; onPick: (r: Recipe) => void; onClose: () => void }) {
  const night = plan.nights[index];
  const limit = timeLimit(night.availableTime) ?? 0;
  const ranking = rankForNight(plan, index, ctx);
  const ranked = new Map(ranking.candidates.map((c, i) => [c.recipe.id, { ...c, order: i }]));
  // Show every recipe that fits the time: the planner's picks first, then the rest with the reason they weren't picked.
  const inWeek = new Set(plan.nights.filter((_, i) => i !== index).map((n) => n.recipeId));
  const fits = ctx.recipes
    .filter((r) => totalTime(r) <= limit)
    .sort((a, b) => (ranked.get(a.id)?.order ?? 999) - (ranked.get(b.id)?.order ?? 999) || a.title.localeCompare(b.title));
  const recent = new Set([...ctx.cookLog, ...(ctx.recentPlanned ?? [])]
    .filter((c) => c.date < plan.weekStart && c.date >= addDays(plan.weekStart, -7 * ctx.settings.avoidRepeatWeeks))
    .map((c) => c.recipeId));

  return (
    <Sheet title={`Choose for ${dayShort(night.date)} (${timeLabel(night.availableTime)})`} onClose={onClose}>
      {!fits.length && <p class="muted">{ranking.reason ?? 'Nothing fits this night.'}</p>}
      <ul class="pick-list">
        {fits.map((r) => {
          const flags: string[] = [];
          if (inWeek.has(r.id)) flags.push('already this week');
          if (recent.has(r.id)) flags.push('made recently');
          const c = ranked.get(r.id);
          if (c?.sameProteinAdjacent) flags.push(`${r.mainProtein} next to ${r.mainProtein}`);
          if (c?.proteinCapped) flags.push(`3rd ${r.mainProtein} night`);
          return (
            <li>
              <button class={`pick ${night.recipeId === r.id ? 'current' : ''}`} onClick={() => onPick(r)}>
                <span class="title">{r.favorite ? '★ ' : ''}{r.title}</span>
                <span class="muted small">
                  {totalTime(r)} min{r.mainProtein ? ` · ${r.mainProtein}` : ''}
                  {flags.length ? ` · ${flags.join(', ')}` : ''}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
