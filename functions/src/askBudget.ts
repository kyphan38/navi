// Time limits for ask() in shared.ts. Pure file: the root test suite imports it.

/** Default time for one model call. */
export const CALL_MS = 85_000;
/** All tries of one ask() together: 15 s under the app's 175 s wait, for reads and writes around it. */
export const ASK_BUDGET_MS = 160_000;
/** A retry gets at least this much time, or it is skipped. */
const MIN_RETRY_MS = 30_000;

/** Time for the next try: the call's own limit, cut to what is left of the budget. Null: no time left. */
export function nextCallMs(attempt: number, elapsedMs: number, callMs = CALL_MS): number | null {
  const left = ASK_BUDGET_MS - elapsedMs;
  if (left < 1_000 || (attempt > 0 && left < MIN_RETRY_MS)) return null;
  return Math.max(1_000, Math.min(callMs, left));
}
