import { useEffect, useState } from 'preact/hooks';
import { onChange } from '../db';

/** Run an async loader now and again whenever stored data changes. */
export function useLive<T>(load: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [value, setValue] = useState<T | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const run = () => load().then((v) => alive && setValue(v));
    run();
    const off = onChange(run);
    return () => {
      alive = false;
      off();
    };
  }, deps);
  return value;
}

function readHash() {
  return location.hash.replace(/^#/, '') || '/week';
}

export function useRoute(): string {
  const [route, setRoute] = useState(readHash());
  useEffect(() => {
    const on = () => {
      setRoute(readHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  location.hash = path;
}

export function back(fallback: string) {
  if (history.length > 1) history.back();
  else go(fallback);
}
