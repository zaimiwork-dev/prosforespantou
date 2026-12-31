// Photos that failed without a signal stayed crossed out after it came back, for
// hours (persona test r9, Δημήτρης): a mounted photo is not asked for again by
// itself. A photo that gave up says so here; the next answer that arrives from our
// server (lib/api) means the connection works, and the photos on screen try again.
// Someone who just looks at the screen asks for nothing, so while photos wait we ask
// ourselves, ever more seldom (`checkConnectionWith`).
// PURE: no React Native, so it is tested as plain code.

let waiting = false;
let round = 0;
const listeners = new Set<() => void>();

/** How many times one photo may start over: a link that is really dead must not ask for ever. */
export const MAX_ROUNDS = 3;

const FIRST_CHECK_MS = 4000;
const LAST_CHECK_MS = 60_000;
let check: (() => Promise<unknown>) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

/** A small request that succeeds when there is a connection (lib/api gives it). */
export const checkConnectionWith = (ask: () => Promise<unknown>): void => { check = ask; };

function checkIn(ms: number): void {
  const mine = setTimeout(() => {
    check?.().then(connectionWorks, () => {
      if (timer === mine) checkIn(Math.min(ms * 2, LAST_CHECK_MS));
    });
  }, ms);
  timer = mine;
}

export function photoGaveUp(): void {
  waiting = true;
  if (check && !timer) checkIn(FIRST_CHECK_MS);
}

export function connectionWorks(): void {
  if (!waiting) return;
  waiting = false;
  if (timer) clearTimeout(timer);
  timer = null;
  round += 1;
  for (const l of listeners) l();
}

/** For useSyncExternalStore: the number changes when photos should be asked for again. */
export const photoRound = (): number => round;
export function onPhotoRound(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
