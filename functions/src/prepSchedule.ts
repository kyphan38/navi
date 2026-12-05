// Mark and next review time after a prep verdict (PLAN-prep.md section 4).
// Copy of applyVerdict in src/lib/prep.ts (functions cannot import src/); test/prep-fns.test.ts
// checks both give the same result. `today` is the device day the app sent.

export type Mark = 'none' | 'not-yet' | 'almost' | 'ready';
export type Verdict = 'not-yet' | 'almost' | 'ready';

const DAY = 86_400_000;

function noon(id: string): number {
  const [y, m, d] = id.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 12);
}

/** Days from a to b (b - a), both 'YYYY-MM-DD'. */
export const diffDays = (a: string, b: string) => Math.round((noon(b) - noon(a)) / DAY);

export const isDayId = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(noon(s)).toISOString().slice(0, 10) === s;

/** The day in Vietnam (UTC+7), starting at 04:00 like the app. Used to check the day the app sends. */
export const vnDay = (now: number) => new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);

export type ScheduleInput = { mark: Mark; readyStep: 0 | 1 | 2; lastReadyDay: string | null; tries: number };

export function applyVerdictOn(q: ScheduleInput, verdict: Verdict, cold: boolean, now: number, today: string, interviewDate: string | null) {
  let mark: Mark;
  let readyStep = q.readyStep;
  let lastReadyDay = q.lastReadyDay;
  let interval: number;
  if (verdict === 'not-yet') {
    mark = 'not-yet';
    readyStep = 0;
    interval = 1;
  } else if (verdict === 'almost') {
    mark = 'almost';
    readyStep = 0;
    interval = 2;
  } else if (cold) {
    if (q.lastReadyDay !== today) {
      readyStep = Math.min(2, q.readyStep + 1) as 0 | 1 | 2;
      lastReadyDay = today;
    }
    mark = 'ready';
    interval = readyStep === 2 ? 7 : 4;
  } else if (q.mark === 'ready') {
    mark = 'ready';
    interval = 4;
  } else {
    mark = 'almost';
    interval = 2;
  }
  if (interviewDate !== null) {
    const daysLeft = diffDays(today, interviewDate);
    if (daysLeft >= 1) interval = Math.min(interval, Math.max(1, Math.floor(daysLeft / 2)));
  }
  return { mark, readyStep, lastReadyDay, nextAt: now + interval * DAY, lastAt: now, tries: q.tries + 1 };
}

/** Drill score (percent) to a prep verdict. A drill is never a cold spoken answer, so it cannot give ready alone. */
export function verdictOfDrill(pct: number | null): Verdict | null {
  if (pct === null) return null;
  return pct >= 80 ? 'ready' : pct >= 55 ? 'almost' : 'not-yet';
}
