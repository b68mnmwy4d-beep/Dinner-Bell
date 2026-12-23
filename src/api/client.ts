// Calls to the cloud service (worker/). Every call carries the household code.
import type { CloudConnection } from './config';

/** A failure with a message to show, and the service's status if it answered. */
export class ServiceError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export async function send(conn: CloudConnection, path: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(`${conn.url}${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${conn.code}` },
    });
  } catch {
    throw unreachable();
  }
}

export const unreachable = () =>
  new ServiceError(
    navigator.onLine === false
      ? "You're offline. This needs the internet."
      : "Couldn't reach the recipe service. Check the connection and try again.",
  );

export async function readJson(res: Response): Promise<unknown> {
  let body: unknown;
  let text: string;
  try {
    text = await res.text();
  } catch {
    throw unreachable();
  }
  try {
    body = JSON.parse(text);
  } catch {
    throw new ServiceError(res.status === 200 ? 'The connection dropped. Please try again.' : `The recipe service failed (${res.status}).`, res.status);
  }
  // The service can only report late failures in the body, so check it even on a 200.
  const error = (body as { error?: unknown } | null)?.error;
  if (typeof error === 'string') throw new ServiceError(error, res.status);
  if (res.status !== 200) throw new ServiceError(`The recipe service failed (${res.status}).`, res.status);
  return body;
}

/** Throws with a readable message if the address or the code is wrong, or setup isn't finished. */
export async function checkConnection(conn: CloudConnection): Promise<{ canSuggest: boolean }> {
  const body = (await readJson(await send(conn, '/api/check'))) as { ok?: unknown; suggest?: unknown } | null;
  if (body?.ok !== true) throw new ServiceError("That address isn't the Dinner Bell service.");
  return { canSuggest: body.suggest === true };
}
