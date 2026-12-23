import { useEffect, useState } from 'preact/hooks';
import { API_BASE, cleanServiceUrl } from '../../api/config';
import { checkConnection } from '../../api/client';
import * as db from '../../db';
import { useLive } from '../hooks';

/** Settings card that connects this phone to the recipe service. */
export function ConnectionCard() {
  const data = useLive(async () => ({ conn: await db.getConnection() }));
  const [url, setUrl] = useState(API_BASE);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const conn = data?.conn;

  useEffect(() => {
    if (conn) setUrl(conn.url);
  }, [conn?.url]);

  if (!data) return null;

  const connect = async (e: Event) => {
    e.preventDefault();
    const clean = cleanServiceUrl(url);
    if (!clean) return setError('Enter the service address, like dinner-bell.yourname.workers.dev.');
    if (!code.trim()) return setError('Enter your household code.');
    setBusy(true);
    setError('');
    try {
      const next = { url: clean, code: code.trim() };
      const { canSuggest } = await checkConnection(next);
      await db.saveConnection({ ...next, canSuggest });
      setCode('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section class="card">
      <h2>Recipe service</h2>
      {conn ? (
        <>
          <p class="hint" role="status">Connected. Use "Import from a link" on the Recipes tab.</p>
          <button class="btn big wide" onClick={() => db.clearConnection()}>Disconnect this phone</button>
        </>
      ) : (
        <form onSubmit={connect}>
          <p class="muted small">Importing recipes from a link needs this free service. Connect once on each phone. The code stays on this phone and isn't in exports.</p>
          <label class="field">
            <span>Service address</span>
            <input inputMode="url" autoCapitalize="none" autoCorrect="off" spellcheck={false} value={url} placeholder="dinner-bell.yourname.workers.dev" onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          </label>
          <label class="field">
            <span>Household code</span>
            <input type="password" autoComplete="off" value={code} onInput={(e) => setCode((e.target as HTMLInputElement).value)} />
          </label>
          {error && <p class="error" role="alert">{error}</p>}
          <button class="btn primary big wide" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Connect'}</button>
        </form>
      )}
    </section>
  );
}
