// ============================================================
// navi - Cloud Functions: rewrite a draft for people outside DevOps (PLAN-explain.md 3)
// ============================================================

import { getFirestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/https';
import {
  AUDIENCES,
  CHANNELS,
  DRAFT_MAX,
  DRAFT_MIN,
  KEEP_REWRITES,
  REWRITE_SCHEMA,
  buildRewritePrompt,
  fakeRewrite,
  idsToTrim,
  parseRewrite,
  type ExplainAudience,
  type ExplainChannel,
} from './explain.ts';
import { findInternalData } from './shared/safety/internal-data.ts';
import { GEMINI_MODEL_FINISH, GEMINI_THINKING_FINISH, OPTS, ask, guard, thinkingOf } from './shared.ts';

export const explainRewrite = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { draft: raw, audience, channel } = (req.data ?? {}) as { draft?: unknown; audience?: unknown; channel?: unknown };
  if (!AUDIENCES.includes(audience as ExplainAudience)) throw new HttpsError('invalid-argument', 'Pick who will read it');
  if (!CHANNELS.includes(channel as ExplainChannel)) throw new HttpsError('invalid-argument', 'Pick a channel');
  const draft = typeof raw === 'string' ? raw.normalize('NFC').trim() : '';
  if (draft.length < DRAFT_MIN) throw new HttpsError('invalid-argument', 'Write a bit more');
  if (draft.length > DRAFT_MAX) throw new HttpsError('invalid-argument', 'Too long');
  // Second guard: the browser checks first, but a call can skip the browser.
  const found = findInternalData(draft);
  if (found.length) throw new HttpsError('invalid-argument', `Remove internal data first: ${found.join(', ')}.`);

  const result = await ask(buildRewritePrompt(draft, audience as ExplainAudience, channel as ExplainChannel), REWRITE_SCHEMA, parseRewrite, fakeRewrite, {
    model: GEMINI_MODEL_FINISH.value(),
    thinking: thinkingOf(GEMINI_THINKING_FINISH.value()),
    temperature: 0.4,
  });

  // The raw draft is never stored (PLAN-explain.md, open point A).
  const col = getFirestore().collection('users').doc(uid).collection('explainRewrites');
  const ref = col.doc();
  await ref.set({ audience, channel, ...result, createdAt: Date.now() });

  // The rewrite is saved: a failed trim only leaves a few extra docs, so the user still gets the result.
  try {
    const snap = await col.orderBy('createdAt', 'desc').select().get();
    const old = idsToTrim(snap.docs.map((d) => ({ id: d.id })), KEEP_REWRITES);
    if (old.length) {
      const batch = getFirestore().batch();
      for (const id of old) batch.delete(col.doc(id));
      await batch.commit();
    }
  } catch (err) {
    logger.error('explainRewrites trim failed', err instanceof Error ? err.message : String(err));
  }
  return { id: ref.id, ...result };
});
