// ============================================================
// navi - Cloud Functions: interview prep (PLAN-prep.md sections 6 and 7).
// users/{uid}/prepAttempts is written here only. The app writes questions, sets and source;
// these calls also update a question's mark and schedule after each review.
// Text was scanned on the device against the local blocklist; here it is scanned again
// for internal data before anything reaches the model.
//
// Voice (section 7): an audio call returns the transcript and the review WITHOUT saving
// (and without runTrackedJob, which stores its result). The device scans the transcript
// against the blocklist that never leaves it, then sends `save` with that transcript and
// review. The review in `save` comes from the owner's own device and is only clamped:
// one owner, so a faked review only fools themself.
// ============================================================

import { getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/https";
import { runTrackedJob } from "./aiJobs.ts";
import { findInternalData } from "./shared/safety/internal-data.ts";
import {
  ENRICH_SCHEMA,
  REVIEW_SCHEMA,
  buildEnrichPrompt,
  buildReviewPrompt,
  fakeEnrich,
  fakeReview,
  isPrepAction,
  parseEnrich,
  parseReview,
  reviewText,
  type PrepAction,
  type PrepReview,
  type PrepTurn,
} from "./prep.ts";
import {
  ID,
  QID,
  checkGradable,
  checkToday,
  cleanText,
  loadContext,
  prepareStep,
  stepWrite,
  type Ctx,
  type Step,
} from "./prepCore.ts";
import { OPTS, ask, guard } from "./shared.ts";
import { speechNumbers } from "./speechNumbers.ts";

const AUDIO_MIME = [
  "audio/webm",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/mpeg",
  "audio/aac",
];
// About 6 MB of audio: 10 minutes of speech in Opus or AAC is far below this.
const MAX_AUDIO_B64 = 8_000_000;
const VOICE_ACTIONS: PrepAction[] = ["answer", "again", "deeper", "rereview"];

/** Pace and fillers only: the word count is not stored. */
const pace = (text: string, secs: number) => {
  const { wpm, fillers } = speechNumbers(text, secs);
  return { wpm, fillers };
};

function audioPart(
  audio: unknown,
  mime: unknown,
): { mimeType: string; data: string } {
  const type =
    typeof mime === "string" ? mime.split(";")[0].trim().toLowerCase() : "";
  if (!AUDIO_MIME.includes(type))
    throw new HttpsError(
      "invalid-argument",
      "This audio type is not supported.",
    );
  if (
    typeof audio !== "string" ||
    !audio ||
    audio.length > MAX_AUDIO_B64 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)
  ) {
    throw new HttpsError(
      "invalid-argument",
      "The recording is empty or too long.",
    );
  }
  return { mimeType: type, data: audio };
}

/** A review sent back by the device in `save`, clamped like a model answer. */
function clampReview(
  v: unknown,
  probesLeft: number,
  hasPinned: boolean,
): Omit<PrepReview, "cold"> {
  const r = (v ?? {}) as Record<string, unknown>;
  try {
    return parseReview(
      JSON.stringify({
        ...r,
        gap: r.gap ?? "none",
        nextProbe: r.nextProbe ?? "",
        study: r.study ?? "",
        reply: "",
        changed: false,
        transcript: "",
      }),
      probesLeft,
      hasPinned,
    ).review;
  } catch {
    throw new HttpsError("invalid-argument", "Bad review");
  }
}

async function review(
  ctx: Ctx,
  step: Step,
  action: PrepAction,
  short: boolean,
  audio?: { mimeType: string; data: string },
) {
  const prompt = buildReviewPrompt({
    persona: ctx.persona,
    question: ctx.q,
    cvLine: ctx.cvLine,
    facts: ctx.facts,
    jdMust: ctx.jdMust,
    turns: step.turns,
    previous: step.prevReview
      ? { misses: step.prevReview.misses, fix: step.prevReview.fix }
      : null,
    debate: step.debate,
    current: step.disputed,
    action,
    audio: !!audio,
    short,
  });
  return ask(
    audio ? [{ text: prompt }, { inlineData: audio }] : prompt,
    REVIEW_SCHEMA,
    (t) => parseReview(t, step.probesLeft, !!ctx.q.pinned?.length),
    fakeReview,
    {
      thinking: "low",
      temperature: 0.3,
    },
  );
}

/** A mock try must belong to an active mock that holds this question. */
async function checkMock(
  uid: string,
  mockId: unknown,
  qid: string,
): Promise<string | null> {
  if (mockId === undefined || mockId === null) return null;
  if (typeof mockId !== "string" || !ID.test(mockId))
    throw new HttpsError("invalid-argument", "Bad mock id");
  const snap = await getFirestore()
    .doc(`users/${uid}/prepMocks/${mockId}`)
    .get();
  if (
    !snap.exists ||
    snap.get("status") !== "active" ||
    !((snap.get("qids") as string[] | undefined) ?? []).includes(qid)
  ) {
    throw new HttpsError("failed-precondition", "This mock is over.");
  }
  return mockId;
}

/**
 * One call for every step: a new try ('answer', 'again'), a follow-up answer ('deeper'),
 * an edited last answer ('rereview') or a disagreement with the review ('pushback').
 * With `audio`: transcribe and review, nothing saved. With `save`: store that result.
 */
export const prepAnswer = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const d = (req.data ?? {}) as Record<string, unknown>;
  const { action, qid } = d;
  if (!isPrepAction(action))
    throw new HttpsError("invalid-argument", "Unknown action");
  if (typeof qid !== "string" || !QID.test(qid))
    throw new HttpsError("invalid-argument", "Bad question id");
  const now = Date.now();
  const today = checkToday(d.today, now);
  const short = d.short === true;
  const voice = d.audio !== undefined;
  const save = d.save === true;
  if ((voice || save) && !VOICE_ACTIONS.includes(action))
    throw new HttpsError("invalid-argument", "Not for this step");
  if (voice && save)
    throw new HttpsError("invalid-argument", "Send audio or save, not both");
  const secs =
    typeof d.seconds === "number" && Number.isFinite(d.seconds)
      ? Math.min(3600, Math.max(0, Math.round(d.seconds)))
      : undefined;

  const ctx = await loadContext(uid, qid);
  checkGradable(ctx);
  const isNew = action === "answer" || action === "again";
  const audio = voice ? audioPart(d.audio, d.mime) : undefined;
  const answer = voice
    ? "(the audio below)"
    : cleanText(d.text, 6000, action === "pushback" ? "reply" : "answer");
  // Speech numbers only for spoken answers: typed text has no real pace.
  const turnExtra: Partial<PrepTurn> =
    secs === undefined
      ? {}
      : save
        ? { seconds: secs, ...pace(answer, secs) }
        : { seconds: secs };
  const prepare = async () =>
    prepareStep(uid, ctx, {
      action,
      attemptId: d.attemptId,
      answer,
      turnExtra,
      today,
      now,
      mockId: isNew ? await checkMock(uid, d.mockId, qid) : null,
    });

  if (voice) {
    // Nothing is saved here, so this needs no job lock; `save` checks everything again.
    const step = await prepare();
    const parsed = await review(ctx, step, action, short, audio);
    if (!parsed.transcript)
      throw new HttpsError(
        "failed-precondition",
        "No speech found in the recording.",
      );
    return {
      transcript: parsed.transcript,
      review: { ...parsed.review, cold: step.cold },
      numbers: secs !== undefined ? pace(parsed.transcript, secs) : null,
      // The device must not save a transcript or review with internal data; it can edit and send it as text.
      internal: findInternalData(
        `${parsed.transcript}\n${reviewText(parsed.review)}`,
      ),
    };
  }

  return runTrackedJob(
    uid,
    `prepAnswer_${qid}`,
    { kind: "prepAnswer", ttlMs: 190_000 },
    async () => {
      // Read the try inside the job, so two calls on one question cannot both start from the same state.
      const step = await prepare();
      if (save) {
        const r: PrepReview = {
          ...clampReview(d.review, step.probesLeft, !!ctx.q.pinned?.length),
          cold: step.cold,
        };
        const found = findInternalData(reviewText(r));
        if (found.length)
          throw new HttpsError(
            "invalid-argument",
            `Remove internal data first: ${found.join(", ")}.`,
          );
        return {
          result: {
            attemptId: step.ref.id,
            verdict: r.verdict,
            changed: false,
          },
          targetId: step.ref.id,
          domainWrite: stepWrite(step, ctx, {
            review: r,
            keepOld: false,
            reply: null,
            today,
            now,
          }),
        };
      }
      const parsed = await review(ctx, step, action, short);
      // A pushback the coach rejects keeps the old review and the schedule as they were.
      const keepOld =
        action === "pushback" && !parsed.changed && step.disputed !== null;
      const r: PrepReview =
        keepOld && step.disputed
          ? step.disputed
          : { ...parsed.review, cold: step.cold };
      return {
        result: {
          attemptId: step.ref.id,
          verdict: r.verdict,
          changed: parsed.changed,
        },
        targetId: step.ref.id,
        // In the job transaction: a late run cannot overwrite a newer step on the same try.
        domainWrite: stepWrite(step, ctx, {
          review: r,
          keepOld,
          reply: action === "pushback" ? parsed.reply : null,
          today,
          now,
        }),
      };
    },
  );
});

/** Fills why-asked, signals, checklist and follow-ups for one question that has none yet. */
export const prepEnrich = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { qid } = (req.data ?? {}) as { qid?: unknown };
  if (typeof qid !== "string" || !QID.test(qid))
    throw new HttpsError("invalid-argument", "Bad question id");
  const ctx = await loadContext(uid, qid);
  if (ctx.q.intent) return { ok: true };
  const found = findInternalData(`${ctx.q.text}\n${ctx.persona}`);
  if (found.length)
    throw new HttpsError(
      "invalid-argument",
      `Remove internal data first: ${found.join(", ")}.`,
    );
  return runTrackedJob(
    uid,
    `prepEnrich_${qid}`,
    { kind: "prepEnrich", ttlMs: 190_000, targetId: qid },
    async () => {
      const e = await ask(
        buildEnrichPrompt(ctx.persona, ctx.q, ctx.cvLine, ctx.facts),
        ENRICH_SCHEMA,
        parseEnrich,
        fakeEnrich,
        {
          thinking: "low",
          temperature: 0.5,
        },
      );
      return {
        result: { ok: true },
        domainWrite: async (tx) => {
          const cur = await tx.get(ctx.qRef);
          if (!cur.exists || cur.get("intent")) return;
          // Keep any list the seed already had.
          const keep = (
            k: "goodSignals" | "redFlags" | "checklist" | "probes",
          ) =>
            (cur.get(k) as unknown[] | undefined)?.length ? {} : { [k]: e[k] };
          tx.update(ctx.qRef, {
            intent: e.intent,
            ...keep("goodSignals"),
            ...keep("redFlags"),
            ...keep("checklist"),
            ...keep("probes"),
          });
        },
      };
    },
  );
});
