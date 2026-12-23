import { useEffect, useRef, useState } from 'preact/hooks';
import * as db from '../../db';
import { readAdFiles } from '../../lib/adFile';
import { monthDay, today } from '../../lib/dates';
import { findSaleEnd, parseAd, STORES, usualSaleEnd, type PricePlace, type Store } from '../../lib/sales';
import { Icon } from '../components/Icon';
import { back, go, useLive } from '../hooks';

/** The list of stores: open an ad, then add its deals. */
export function AdsPage() {
  const ads = useLive(db.listAds);
  if (!ads) return <div class="page" />;
  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back" onClick={() => back('/grocery')}><Icon name="left" /></button>
        <h1 class="grow">Store sales</h1>
      </header>
      <p class="hint">Open a store's ad and save it as a PDF, or copy its text. Then add it here. Anything on your grocery list that's on sale gets marked.</p>
      {STORES.map((s) => {
        const ad = ads.find((a) => a.store === s.id);
        const over = !!ad && ad.validTo < today();
        return (
          <section class="card" key={s.id}>
            <h2>{s.name}</h2>
            <p class="muted small">
              {!ad ? 'No ad added yet.' : over ? `The last ad ended ${monthDay(ad.validTo)}.` : `${ad.items.length} deal${ad.items.length > 1 ? 's' : ''}, through ${monthDay(ad.validTo)}.`}
            </p>
            <div class="row gap">
              <a class="btn" href={s.adUrl} target="_blank" rel="noreferrer"><Icon name="link" /> Open the ad</a>
              <a class="btn primary" href={`#/ads/${s.id}`}><Icon name="paste" /> {ad && !over ? 'Replace deals' : 'Add deals'}</a>
              {ad && <button class="btn ghost" onClick={() => db.removeAd(s.id)} aria-label={`Remove ${s.name} deals`}>Remove</button>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Paste one store's ad, check what was read, and save it. */
export function AdPastePage({ store }: { store: Store }) {
  const name = STORES.find((s) => s.id === store)!.name;
  const [text, setText] = useState('');
  const [place, setPlace] = useState<PricePlace | undefined>();
  const [end, setEnd] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');
  const [fromFile, setFromFile] = useState(false);
  const open = useRef(true);
  useEffect(() => () => void (open.current = false), []);

  const review = (ad: string) => {
    setError('');
    setPlace(undefined);
    setEnd(findSaleEnd(ad, today()) ?? usualSaleEnd(store, today()));
    setReviewing(true);
    window.scrollTo(0, 0);
  };
  const read = () => {
    if (!parseAd(text).items.length) return setError("Couldn't find any prices in that. Copy the ad's text, or type one deal per line, like: chicken thighs $2.99/lb");
    review(text);
  };
  const load = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const files = [...(input.files ?? [])];
    input.value = ''; // so the same file can be picked again
    if (!files.length) return;
    setError('');
    setProgress('Opening the ad…');
    try {
      const ad = await readAdFiles(files, (m) => open.current && setProgress(m));
      if (!open.current) return;
      if (!parseAd(ad).items.length) return setError("Couldn't find any deals in that file. Try copying the ad's text and pasting it below.");
      setText(ad);
      setFromFile(true);
      review(ad);
    } catch (err) {
      console.warn(err);
      const locked = (err as Error)?.name === 'PasswordException';
      setError(
        locked ? 'That PDF is locked with a password.'
        : navigator.onLine === false ? 'Loading a file needs the internet the first time.'
        : "Couldn't open that file. Close and reopen the app and try again, or paste the ad's text below.",
      );
    } finally {
      setProgress('');
    }
  };

  if (!reviewing) {
    return (
      <div class="page">
        <header class="page-head plain">
          <button class="icon-btn" aria-label="Back" onClick={() => back('/ads')}><Icon name="left" /></button>
          <h1 class="grow">{name} deals</h1>
        </header>
        <label class={`btn primary big wide file-btn ${progress ? 'busy' : ''}`}>
          <Icon name="upload" /> {progress ? 'Reading…' : 'Load a PDF or picture'}
          <input type="file" accept="application/pdf,.pdf,image/*" multiple disabled={!!progress} onChange={load} />
        </label>
        {progress
          ? <p class="hint" role="status">{progress}</p>
          : <p class="muted small">It's read on this phone and isn't sent anywhere. Or paste the ad's text below, extra text and all, or type one deal per line.</p>}
        <textarea
          class="paste-box"
          value={text}
          onInput={(e) => { setText((e.target as HTMLTextAreaElement).value); setFromFile(false); }}
          placeholder={'chicken thighs $2.99/lb\nyellow onions 99¢/lb'}
          aria-label="Ad text"
        />
        {error && <p class="error" role="alert">{error}</p>}
        <div class="sticky-actions">
          <button class="btn primary big" disabled={!text.trim() || !!progress} onClick={read}>Find deals</button>
        </div>
      </div>
    );
  }

  const parsed = parseAd(text, place);
  const save = async () => {
    await db.saveAd({ store, items: parsed.items, validTo: end });
    go('/grocery');
  };
  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back to the text" onClick={() => setReviewing(false)}><Icon name="left" /></button>
        <h1 class="grow">{parsed.items.length} {name} deal{parsed.items.length === 1 ? '' : 's'}</h1>
      </header>
      <label class="field">
        <span>Sale ends</span>
        <input type="date" value={end} min={today()} onInput={(e) => setEnd((e.target as HTMLInputElement).value)} />
      </label>
      {fromFile ? (
        <>
          <p class="muted small">Check these against the ad. Reading a file can miss deals or mix up prices.</p>
          <button class="btn wide" onClick={() => setReviewing(false)}><Icon name="edit" /> Fix or remove deals</button>
        </>
      ) : (
        <>
          <p class="muted small">Check a few prices against the ad. If they're on the wrong items, switch them.</p>
          <button class="btn wide" onClick={() => setPlace(parsed.place === 'after' ? 'before' : 'after')}><Icon name="swap" /> Prices are on the wrong items</button>
        </>
      )}
      <ul class="grocery deals">
        {parsed.items.map((i) => (
          <li key={i.name}>
            <span class="grow">{i.name}</span>
            <span class="sale">{i.deal}</span>
          </li>
        ))}
      </ul>
      <div class="sticky-actions">
        <button class="btn primary big" disabled={!parsed.items.length || !end} onClick={save}>Save deals</button>
      </div>
    </div>
  );
}
