// ============================================================
// navi - Cloud Functions: basics extras (PLAN-basics.md 10)
// basicsExplain grades "explain it back"; basicsLab writes a weekend lab once
// per concept. Neither changes skill levels: the app adds lab evidence when the
// learner says the lab is done.
// ============================================================

import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/https';
import { hashString, runTrackedJob } from './aiJobs.ts';
import { conceptOf, isConceptId } from './basics/catalog.ts';
import { EXPLAIN_SCHEMA, LAB_SCHEMA, buildExplainPrompt, buildLabPrompt, fakeExplain, fakeLab, parseExplain, parseLab } from './basics/extras.ts';
import { DAY, GEMINI_MODEL_FINISH, GEMINI_MODEL_START, GEMINI_THINKING_FINISH, GEMINI_THINKING_START, OPTS, ask, guard, loadProfile, thinkingOf } from './shared.ts';

export const basicsExplain = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { conceptId, text } = (req.data ?? {}) as { conceptId?: unknown; text?: unknown };
  if (!isConceptId(conceptId)) throw new HttpsError('invalid-argument', 'Unknown concept');
  const body = typeof text === 'string' ? text.trim().slice(0, 2000) : '';
  if (body.split(/\s+/).length < 12) throw new HttpsError('invalid-argument', 'Write at least 2-3 sentences.');
  const stateRef = getFirestore().doc(`users/${uid}/basics/${conceptId}`);
  const state = await stateRef.get();
  if (!state.exists) throw new HttpsError('failed-precondition', 'Learn this concept first.');

  return runTrackedJob(
    uid,
    `basicsExplain_${conceptId}`,
    { kind: 'basicsExplain', ttlMs: 190_000, targetId: conceptId, inputHash: hashString(body) },
    async () => {
      const grade = await ask(buildExplainPrompt(conceptOf(conceptId)!, body), EXPLAIN_SCHEMA, parseExplain, fakeExplain, {
        model: GEMINI_MODEL_FINISH.value(),
        thinking: thinkingOf(GEMINI_THINKING_FINISH.value()),
        temperature: 0.3,
      });
      return {
        result: { grade },
        domainWrite: async (tx) => {
          const snap = await tx.get(stateRef);
          if (!snap.exists) return;
          const now = Date.now();
          const prevNext = (snap.get('nextReviewAt') as number | null | undefined) ?? null;
          tx.update(stateRef, {
            explainedAt: now,
            nextReviewAt: grade.pass ? prevNext : now + DAY,
            updatedAt: now,
          });
        },
      };
    },
  );
});

/** The lab for one concept, written once and kept in users/{uid}/basicLabs/{conceptId}. */
export const basicsLab = onCall({ ...OPTS, timeoutSeconds: 300 }, async (req) => {
  const uid = guard(req.auth);
  const { conceptId } = (req.data ?? {}) as { conceptId?: unknown };
  if (!isConceptId(conceptId)) throw new HttpsError('invalid-argument', 'Unknown concept');
  const ref = getFirestore().doc(`users/${uid}/basicLabs/${conceptId}`);
  if ((await ref.get()).exists) return { ok: true };

  return runTrackedJob(
    uid,
    `basicsLab_${conceptId}`,
    { kind: 'basicsLab', ttlMs: 310_000, targetId: conceptId },
    async () => {
      const profile = await loadProfile(uid);
      const lab = await ask(buildLabPrompt(conceptOf(conceptId)!, profile.role), LAB_SCHEMA, parseLab, fakeLab, {
        model: GEMINI_MODEL_START.value(),
        thinking: thinkingOf(GEMINI_THINKING_START.value()),
        temperature: 0.4,
      });
      return {
        result: { ok: true },
        domainWrite: async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists) tx.set(ref, { ...lab, createdAt: Date.now() });
        },
      };
    },
  );
});
