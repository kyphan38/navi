// ============================================================
// navi - Cloud Functions: interview prep mock (PLAN-prep.md section 4).
// users/{uid}/prepMocks is written here only. Each answer in a mock is a normal prepAnswer
// try with `mockId`; the app hides the reviews until the mock is done.
// ============================================================

import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/https';
import { runTrackedJob } from './aiJobs.ts';
import { findInternalData } from './shared/safety/internal-data.ts';
import {
  CURVEBALL_SCHEMA,
  SUMMARY_SCHEMA,
  buildCurveballPrompt,
  buildSummaryPrompt,
  curveballSlot,
  fakeCurveball,
  fakeSummary,
  isMockMinutes,
  parseCurveball,
  parseSummary,
  type MockItem,
} from './prepMock.ts';
import { ID, QID, lastAnswer, type Attempt } from './prepCore.ts';
import { OPTS, ask, guard } from './shared.ts';

const MAX_QUESTIONS = 12;

/**
 * Starts a mock: the app picks the questions (planMock), this adds one curveball question
 * in the middle and saves the run. Any mock still active is closed without a summary.
 */
export const prepMockStart = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { setId, qids, minutes } = (req.data ?? {}) as Record<string, unknown>;
  if (typeof setId !== 'string' || !QID.test(setId)) throw new HttpsError('invalid-argument', 'Bad set');
  if (!isMockMinutes(minutes)) throw new HttpsError('invalid-argument', 'Bad length');
  if (!Array.isArray(qids) || qids.length === 0 || qids.length > MAX_QUESTIONS || !qids.every((q) => typeof q === 'string' && QID.test(q))) {
    throw new HttpsError('invalid-argument', 'Bad questions');
  }
  const db = getFirestore();
  const user = db.doc(`users/${uid}`);
  const [setSnap, srcSnap, qSnaps] = await Promise.all([
    user.collection('prepSets').doc(setId).get(),
    user.collection('prep').doc('source').get(),
    db.getAll(...(qids as string[]).map((id) => user.collection('prepQuestions').doc(id))),
  ]);
  if (!setSnap.exists) throw new HttpsError('not-found', 'No such set');
  const asked: string[] = [];
  for (const s of qSnaps) {
    if (!s.exists || s.get('setId') !== setId || s.get('status') === 'retired' || s.get('flow') === 'reverse') {
      throw new HttpsError('failed-precondition', 'The questions changed. Try again.');
    }
    asked.push(s.get('text') as string);
  }
  const persona = (setSnap.get('persona') as string | undefined) ?? '';
  const facts = ((srcSnap.get('facts') as string[] | undefined) ?? []).slice(0, 80);
  // Stored text can be edited in Firestore directly, so scan it before it reaches the model.
  const stored = findInternalData([persona, ...facts, ...asked].join('\n'));
  if (stored.length) throw new HttpsError('invalid-argument', `Remove internal data first: ${stored.join(', ')}.`);

  return runTrackedJob(uid, 'prepMockStart', { kind: 'prepMockStart', ttlMs: 190_000 }, async () => {
    const cb = await ask(buildCurveballPrompt(persona, facts, asked), CURVEBALL_SCHEMA, parseCurveball, fakeCurveball, { thinking: 'low', temperature: 0.8 });
    if (findInternalData([cb.text, cb.intent, ...cb.checklist, ...cb.probes.map((p) => p.text)].join('\n')).length) throw new HttpsError('unavailable', 'Model answer was broken');
    const mockRef = user.collection('prepMocks').doc();
    const cbId = `cb-${mockRef.id}`;
    const ids = [...(qids as string[])];
    ids.splice(curveballSlot(ids.length), 0, cbId);
    const now = Date.now();
    return {
      result: { id: mockRef.id },
      targetId: mockRef.id,
      domainWrite: async (tx) => {
        // Read in the transaction, so a mock started meanwhile is closed too.
        const active = await tx.get(user.collection('prepMocks').where('status', '==', 'active'));
        active.docs.forEach((d) => tx.update(d.ref, { status: 'done', doneAt: now }));
        // A real question, so it stays to practise after the mock.
        tx.set(user.collection('prepQuestions').doc(cbId), {
          setId,
          flow: cb.flow,
          order: 1000,
          cvRef: null,
          cvHash: null,
          text: cb.text,
          intent: cb.intent,
          goodSignals: [],
          redFlags: [],
          checklist: cb.checklist,
          stories: [],
          probes: cb.probes,
          status: 'active',
          origin: 'manual',
          context: '',
          pinned: null,
          revealedDay: null,
          studyNote: null,
          studiedAt: null,
          mark: 'none',
          tries: 0,
          lastAt: null,
          nextAt: null,
          lastReadyDay: null,
          readyStep: 0,
        });
        tx.set(mockRef, { setId, minutes, qids: ids, curveball: cbId, status: 'active', summary: null, createdAt: now, doneAt: null });
      },
    };
  });
});

/** Ends a mock with a short summary of all its answers. */
export const prepMockFinish = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { id } = (req.data ?? {}) as { id?: unknown };
  if (typeof id !== 'string' || !ID.test(id)) throw new HttpsError('invalid-argument', 'Bad mock id');
  const db = getFirestore();
  const ref = db.doc(`users/${uid}/prepMocks/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'No such mock');
  if (snap.get('status') === 'done' && snap.get('summary')) return { ok: true };
  const qids = (snap.get('qids') as string[]) ?? [];
  const [setSnap, attempts, qSnaps] = await Promise.all([
    db.doc(`users/${uid}/prepSets/${snap.get('setId') as string}`).get(),
    db.collection(`users/${uid}/prepAttempts`).where('mockId', '==', id).get(),
    db.getAll(...qids.map((q) => db.doc(`users/${uid}/prepQuestions/${q}`))),
  ]);
  // Oldest first, so the newest try of a question wins.
  const sorted = attempts.docs.map((d) => d.data() as Attempt).sort((a, b) => a.createdAt - b.createdAt);
  const byQ = new Map(sorted.map((a) => [a.qid, a]));
  if (byQ.size === 0) throw new HttpsError('failed-precondition', 'Answer at least one question first.');
  const items: MockItem[] = qSnaps.map((s) => {
    const a = byQ.get(s.id);
    const r = a ? lastAnswer(a.turns)?.review : undefined;
    const first = a?.turns.find((t) => t.role === 'a');
    return { question: (s.get('text') as string | undefined) ?? '', verdict: r?.verdict ?? null, misses: r?.misses ?? [], honesty: r?.honesty ?? [], seconds: first?.seconds ?? null };
  });
  return runTrackedJob(uid, `prepMockFinish_${id}`, { kind: 'prepMockFinish', ttlMs: 190_000, targetId: id }, async () => {
    const summary = await ask(buildSummaryPrompt((setSnap.get('persona') as string | undefined) ?? '', items), SUMMARY_SCHEMA, parseSummary, fakeSummary, {
      thinking: 'low',
      temperature: 0.4,
    });
    return {
      result: { ok: true },
      domainWrite: async (tx) => {
        const cur = await tx.get(ref);
        if (!cur.exists || cur.get('summary')) return;
        tx.update(ref, { status: 'done', summary, doneAt: Date.now() });
      },
    };
  });
});
