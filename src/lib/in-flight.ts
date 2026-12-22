// The same heavy work asked for twice at the same moment runs once.
const running: Map<string, Promise<unknown>> = ((globalThis as { __inFlight?: Map<string, Promise<unknown>> }).__inFlight ??= new Map());

/** Callers that arrive while `run` for this key is going on get its answer; nothing is kept afterwards. */
export function onceAtATime<T>(key: string, run: () => Promise<T>): Promise<T> {
  const going = running.get(key) as Promise<T> | undefined;
  if (going) return going;
  const mine = run().finally(() => running.delete(key));
  running.set(key, mine);
  return mine;
}
