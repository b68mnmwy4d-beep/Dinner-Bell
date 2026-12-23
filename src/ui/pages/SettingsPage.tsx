import { useRef, useState } from 'preact/hooks';
import * as db from '../../db';
import { dayLong, today } from '../../lib/dates';
import { buildExport, parseExport } from '../../lib/importExport';
import { TIME_CHOICES, timeLabel } from '../../lib/planner';
import type { AvailableTime, Settings, Weekday } from '../../types';
import { ConnectionCard } from '../components/ConnectionCard';
import { Confirm } from '../components/Sheet';
import { useLive } from '../hooks';

const ORDER: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function encodeTime(t: AvailableTime) {
  return String(t);
}
function decodeTime(s: string): AvailableTime {
  return /^\d+$/.test(s) ? Number(s) : (s as AvailableTime);
}

export function SettingsPage() {
  const data = useLive(async () => ({ settings: await db.getSettings(), recipes: await db.listRecipes() }));
  const [confirm, setConfirm] = useState<null | 'clear' | 'samples'>(null);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  if (!data) return <div class="page" />;
  const { settings, recipes } = data;
  const samples = recipes.filter((r) => r.sample).length;
  const update = (patch: Partial<Settings>) => db.saveSettings({ ...settings, ...patch });

  const doExport = async () => {
    const file = buildExport(await db.snapshot());
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' });
    const name = `dinner-bell-${today()}.json`;
    const asFile = new File([blob], name, { type: 'application/json' });
    // On phones the share sheet is the easiest way to save or AirDrop the file.
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.canShare?.({ files: [asFile] })) {
      try {
        await navigator.share({ files: [asFile], title: 'Dinner Bell data' });
        return;
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMsg(`Saved ${name}.`);
  };

  const doImport = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const data = parseExport(await file.text());
      await db.importData(data);
      setMsg(`Imported ${data.recipes.length} recipes and ${data.plans.length} weekly plans. Newer copies were kept.`);
    } catch (err) {
      setMsg((err as Error).message);
    }
  };

  return (
    <div class="page">
      <header class="page-head plain"><h1>Settings</h1></header>

      <section class="card">
        <h2>Default time each night</h2>
        <p class="muted small">New weeks start with these. You can change any night on the This Week screen.</p>
        {ORDER.map((d) => (
          <label class="setting-row">
            <span>{dayLong(d)}</span>
            <select
              value={encodeTime(settings.defaultTimes[d])}
              onChange={(e) => update({ defaultTimes: { ...settings.defaultTimes, [d]: decodeTime((e.target as HTMLSelectElement).value) } })}
            >
              {TIME_CHOICES.map((t) => <option value={encodeTime(t)}>{timeLabel(t)}</option>)}
            </select>
          </label>
        ))}
      </section>

      <section class="card">
        <h2>Planning</h2>
        <label class="setting-row">
          <span>Week starts on</span>
          <select value={String(settings.weekStartsOn)} onChange={(e) => update({ weekStartsOn: Number((e.target as HTMLSelectElement).value) as 0 | 1 | 4 })}>
            <option value="0">Sunday</option>
            <option value="1">Monday</option>
            <option value="4">Thursday (matches the Lunds &amp; Byerlys ad)</option>
          </select>
        </label>
        <label class="setting-row">
          <span>Don't repeat recipes made in the last</span>
          <select value={String(settings.avoidRepeatWeeks)} onChange={(e) => update({ avoidRepeatWeeks: Number((e.target as HTMLSelectElement).value) })}>
            {[0, 1, 2, 3, 4, 6, 8].map((n) => <option value={String(n)}>{n === 0 ? 'Off' : `${n} week${n > 1 ? 's' : ''}`}</option>)}
          </select>
        </label>
        <label class="setting-row">
          <span>Household size</span>
          <div class="stepper">
            <button class="btn" aria-label="Fewer people" disabled={settings.householdSize <= 1} onClick={() => update({ householdSize: settings.householdSize - 1 })}>−</button>
            <strong aria-live="polite">{settings.householdSize}</strong>
            <button class="btn" aria-label="More people" onClick={() => update({ householdSize: settings.householdSize + 1 })}>+</button>
          </div>
        </label>
      </section>

      <ConnectionCard />

      <section class="card">
        <h2>Your data</h2>
        <p class="muted small">
          Everything is stored on this phone. To move it to the other phone, export here, send the file over, and import it there.
          Importing merges: for anything on both phones, the most recently edited copy wins.
        </p>
        <div class="stack">
          <button class="btn big" onClick={doExport}>Export data</button>
          <button class="btn big" onClick={() => fileRef.current?.click()}>Import data</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={doImport} />
          {samples > 0 && (
            <button class="btn big" onClick={() => setConfirm('samples')}>Remove {samples} sample recipes</button>
          )}
          <button class="btn big danger-outline" onClick={() => setConfirm('clear')}>Clear all data</button>
        </div>
        {msg && <p class="hint" role="status">{msg}</p>}
      </section>

      <p class="muted small center">Dinner Bell · works offline · v{__APP_VERSION__}</p>

      {confirm === 'samples' && (
        <Confirm
          title="Remove sample recipes?"
          message={`This removes the ${samples} recipes marked "Sample". Your own recipes stay.`}
          confirmLabel="Remove samples"
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            await db.removeSampleRecipes();
            setConfirm(null);
            setMsg('Sample recipes removed.');
          }}
        />
      )}
      {confirm === 'clear' && (
        <Confirm
          title="Clear all data?"
          message="This deletes every recipe, plan, grocery list and setting on this phone, and disconnects it from the recipe service. Export first if you want a backup."
          confirmLabel="Delete everything"
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={async () => {
            await db.clearAllData();
            setConfirm(null);
            setMsg('All data cleared.');
          }}
        />
      )}
    </div>
  );
}
