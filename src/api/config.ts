/** Default address of the cloud service (steps 2 and 3). Empty means it is typed in Settings. */
export const API_BASE: string = import.meta.env?.VITE_API_BASE ?? '';

/** How this phone reaches the cloud service. Kept on the phone and left out of exports. */
export interface CloudConnection {
  url: string;
  code: string;
  /** The service has a Claude key, so "Find new recipes" is offered. Importing needs no key. */
  canSuggest?: boolean;
}

/** Tidy a typed or pasted address: "x.workers.dev/" -> "https://x.workers.dev". Null if it isn't one. */
export function cleanServiceUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(s) ? s : `https://${s}`);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol !== 'https:' && !(local && u.protocol === 'http:')) return null;
    if (!local && !u.hostname.includes('.')) return null;
    return u.origin;
  } catch {
    return null;
  }
}
