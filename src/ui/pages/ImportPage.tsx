import { useState } from 'preact/hooks';
import { cleanPageUrl, importRecipe } from '../../api/importPage';
import * as db from '../../db';
import { Icon } from '../components/Icon';
import { setDraft } from '../draft';
import { back, go, useLive } from '../hooks';

export function ImportPage() {
  const data = useLive(async () => ({ recipes: await db.listRecipes(), conn: await db.getConnection() }));
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!data) return <div class="page" />;
  const { recipes, conn } = data;
  const url = cleanPageUrl(link);
  const saved = url ? recipes.find((r) => r.sourceUrl && cleanPageUrl(r.sourceUrl) === url) : undefined;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!conn || busy) return;
    if (!url) return setError('Paste the full link to the recipe page.');
    setBusy(true);
    setError('');
    const started = location.hash;
    try {
      const draft = await importRecipe(url, conn);
      // They may have gone to another screen while the page loaded.
      if (location.hash !== started) return;
      setDraft(draft);
      go('/recipe/new?pasted=1');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="page">
      <header class="page-head plain">
        <button class="icon-btn" aria-label="Back" onClick={() => back('/recipes')}><Icon name="left" /></button>
        <h1 class="grow">Import from a link</h1>
      </header>

      {!conn ? (
        <div class="card stack">
          <p>Paste a link to an online recipe and it's filled in for you. This phone isn't connected to the recipe service yet.</p>
          <a class="btn primary big" href="#/settings">Connect in Settings</a>
          <a class="btn big" href="#/recipe/paste"><Icon name="paste" /> Paste the recipe text instead</a>
        </div>
      ) : (
        <form class="stack" onSubmit={submit}>
          <p class="hint">Copy the link from your browser and paste it here. You can check everything before it's saved.</p>
          <label class="field">
            <span>Recipe link</span>
            <input inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellcheck={false} value={link} placeholder="https://" onInput={(e) => { setLink((e.target as HTMLInputElement).value); setError(''); }} />
          </label>
          {saved && <p class="hint">You already saved this one: <a href={`#/recipe/${saved.id}`}>{saved.title}</a></p>}
          <button class="btn primary big wide" type="submit" disabled={busy || !link.trim()}>
            <Icon name="link" /> {busy ? 'Reading the page…' : 'Import recipe'}
          </button>
          {error && (
            <>
              <p class="error" role="alert">{error}</p>
              <p class="muted small">You can still add it: copy the recipe's text from the page, then paste that.</p>
              <a class="btn big wide" href="#/recipe/paste"><Icon name="paste" /> Paste the recipe text</a>
            </>
          )}
        </form>
      )}
    </div>
  );
}
