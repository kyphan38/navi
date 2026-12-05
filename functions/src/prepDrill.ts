// Interview prep and drills (PLAN-prep.md section 4, P2): a scenario question can run as an
// incident drill with CV-level background, and the drill score updates the question's mark.

import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/https';
import { logger } from 'firebase-functions';
import { percent } from './drill/catalog.ts';
import { findInternalData } from './internalData.ts';
import { QID, loadContext } from './prepCore.ts';
import { applyVerdictOn, vnDay } from './prepSchedule.ts';
import type { Verdict } from './prep.ts';

/** Drill score (percent) to a prep verdict. A drill is never a cold spoken answer, so it cannot give ready alone. */
export function verdictOfDrill(pct: number | null): Verdict | null {
  if (pct === null) return null;
  return pct >= 80 ? 'ready' : pct >= 55 ? 'almost' : 'not-yet';
}

/** The question and CV-level background, as the drill's scenario. */
export async function prepScenario(uid: string, qid: unknown): Promise<{ qid: string; scenario: string }> {
  if (typeof qid !== 'string' || !QID.test(qid)) throw new HttpsError('invalid-argument', 'Bad question id');
  const ctx = await loadContext(uid, qid);
  if (ctx.q.status === 'retired') throw new HttpsError('failed-precondition', 'This question is retired.');
  if (ctx.q.flow !== 'scenario') throw new HttpsError('failed-precondition', 'Only scenario questions run as a drill.');
  const scenario = [
    `Interview question: ${ctx.q.text}`,
    ctx.cvLine ? `CV line: ${ctx.cvLine}` : '',
    ctx.facts.length ? `Background:\n${ctx.facts.slice(0, 12).map((f) => `- ${f}`).join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 2000);
  if (findInternalData(scenario).length) throw new HttpsError('invalid-argument', 'Remove internal data from the question or facts first.');
  return { qid, scenario };
}

/** After a prep drill: a warm try, so at best the mark stays or moves to almost. */
export async function markPrepFromDrill(uid: string, qid: string, scores: Record<string, number | null>, now: number): Promise<void> {
  const verdict = verdictOfDrill(percent(scores));
  if (!verdict) return;
  const db = getFirestore();
  const qRef = db.doc(`users/${uid}/prepQuestions/${qid}`);
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(qRef);
      if (!snap.exists || snap.get('status') === 'retired') return;
      const q = snap.data() as { setId: string; mark: 'none' | 'not-yet' | 'almost' | 'ready'; readyStep: 0 | 1 | 2; lastReadyDay: string | null; tries: number };
      const set = await tx.get(db.doc(`users/${uid}/prepSets/${q.setId}`));
      const date = (set.get('interviewDate') as string | null | undefined) ?? null;
      const today = vnDay(now);
      // The drill debrief shows the answer, so a try later today is not cold.
      tx.update(qRef, { ...applyVerdictOn(q, verdict, false, now, today, date), revealedDay: today });
    });
  } catch (err) {
    // The drill result is already saved; a missed mark update must not fail it.
    logger.warn('prep mark from drill failed', err instanceof Error ? err.message : String(err));
  }
}
