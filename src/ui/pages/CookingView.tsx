import { useEffect, useState } from 'preact/hooks';
import * as db from '../../db';
import { formatAmount } from '../../lib/ingredientParser';
import { Icon } from '../components/Icon';
import { back, useLive } from '../hooks';

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Keep the screen on while cooking, where the browser supports it. */
function useWakeLock() {
  const [state, setState] = useState<'on' | 'unsupported' | 'off'>('off');
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockSentinelLike> } };
    if (!nav.wakeLock) {
      setState('unsupported');
      return;
    }
    let lock: WakeLockSentinelLike | null = null;
    let alive = true;
    const request = async () => {
      try {
        lock = await nav.wakeLock!.request('screen');
        if (alive) setState('on');
      } catch {
        if (alive) setState('off');
      }
    };
    // The lock is dropped when the page is hidden; get it back on return.
    const onVis = () => document.visibilityState === 'visible' && request();
    request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      lock?.release().catch(() => {});
    };
  }, []);
  return state;
}

export function CookingView({ id }: { id: string }) {
  const r = useLive(() => db.getRecipe(id), [id]);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [step, setStep] = useState(0);
  const wake = useWakeLock();

  if (!r) return <div class="page cook" />;
  const toggle = (i: number) => {
    const next = new Set(checked);
    next.has(i) ? next.delete(i) : next.add(i);
    setChecked(next);
  };
  const steps = r.steps.length ? r.steps : ['No steps saved for this recipe.'];

  return (
    <div class="page cook">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Done cooking" onClick={() => back(`/recipe/${id}`)}><Icon name="left" /></button>
        <h1 class="grow">{r.title}</h1>
      </header>
      <p class="muted small">
        {wake === 'on' ? 'Screen will stay on while this is open.' : wake === 'unsupported' ? "This browser can't keep the screen on." : ''}
      </p>

      <section>
        <h2>Ingredients</h2>
        <ul class="cook-ingredients">
          {r.ingredients.map((ing, i) => (
            <li>
              <label class={checked.has(i) ? 'done' : ''}>
                <input type="checkbox" checked={checked.has(i)} onChange={() => toggle(i)} />
                <span>
                  {formatAmount(ing.quantity, ing.unit)} {ing.name}
                  {ing.note ? <span class="muted">, {ing.note}</span> : null}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section class="cook-step" aria-live="polite">
        <div class="muted">Step {step + 1} of {steps.length}</div>
        <p class="step-text">{steps[step]}</p>
      </section>
      <div class="sticky-actions">
        <button class="btn big" disabled={step === 0} onClick={() => setStep(step - 1)}><Icon name="left" /> Back</button>
        {step < steps.length - 1 ? (
          <button class="btn primary big" onClick={() => setStep(step + 1)}>Next <Icon name="right" /></button>
        ) : (
          <button class="btn primary big" onClick={() => back(`/recipe/${id}`)}><Icon name="check" /> Done</button>
        )}
      </div>
    </div>
  );
}
