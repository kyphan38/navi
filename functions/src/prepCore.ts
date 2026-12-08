// Interview prep: shared steps of prepAnswer and the mock (PLAN-prep.md sections 4 and 6).
// Loads a question with its set and source, builds the next try, and writes the result
// in the job transaction. Firestore here; the prompt lives in prep.ts.

import {
  getFirestore,
  type DocumentReference,
  type Transaction,
} from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import { findInternalData } from "./shared/safety/internal-data.ts";
import { speechNumbers } from "./speechNumbers.ts";
import {
  FLOW_LIMITS,
  probeCount,
  type Debate,
  type PrepAction,
  type PrepQuestionLite,
  type PrepReview,
  type PrepTurn,
} from "./prep.ts";
import {
  applyVerdictOn,
  diffDays,
  isDayId,
  vnDay,
  type ScheduleInput,
} from "./prepSchedule.ts";

export const QID = /^[A-Za-z0-9-]{1,60}$/;
export const ID = /^[A-Za-z0-9]{1,40}$/;
const MAX_DEBATE = 12;

export type Question = PrepQuestionLite &
  ScheduleInput & {
    setId: string;
    cvRef: string | null;
    status: string;
    revealedDay: string | null;
    studyNote: string | null;
    studiedAt: number | null;
    drillType?: string;
  };
export type Attempt = {
  qid: string;
  setId: string;
  mockId: string | null;
  turns: PrepTurn[];
  debate: Debate[];
  day: string;
  createdAt: number;
};
type Source = { cv: { id: string; text: string }[]; facts: string[] };

export function cleanText(v: unknown, max: number, what: string): string {
  const t =
    typeof v === "string" ? v.normalize("NFC").trim().slice(0, max) : "";
  if (!t) throw new HttpsError("invalid-argument", `Empty ${what}`);
  const found = findInternalData(t);
  if (found.length)
    throw new HttpsError(
      "invalid-argument",
      `Remove internal data first: ${found.join(", ")}.`,
    );
  return t;
}

/** The device day, checked against Vietnam time so a wrong clock cannot skip the schedule. */
export function checkToday(v: unknown, now: number): string {
  if (!isDayId(v) || Math.abs(diffDays(vnDay(now), v)) > 1)
    throw new HttpsError("invalid-argument", "Bad day");
  return v;
}

export type Ctx = Awaited<ReturnType<typeof loadContext>>;

export async function loadContext(uid: string, qid: string) {
  const db = getFirestore();
  const qRef = db.doc(`users/${uid}/prepQuestions/${qid}`);
  const qSnap = await qRef.get();
  if (!qSnap.exists) throw new HttpsError("not-found", "No such question");
  const q = qSnap.data() as Question;
  const [setSnap, srcSnap] = await Promise.all([
    db.doc(`users/${uid}/prepSets/${q.setId}`).get(),
    db.doc(`users/${uid}/prep/source`).get(),
  ]);
  const persona = (setSnap.get("persona") as string | undefined) ?? "";
  const interviewDate =
    (setSnap.get("interviewDate") as string | null | undefined) ?? null;
  const src = (srcSnap.data() ?? { cv: [], facts: [] }) as Source;
  const cvLine = q.cvRef
    ? (src.cv.find((c) => c.id === q.cvRef)?.text ?? null)
    : null;
  // Target pack (PLAN-prep.md 9b): the must-haves this question is linked to, or all of them.
  const must =
    (setSnap.get("jd") as { must?: { text: string; qids: string[] }[] } | null | undefined)?.must ?? [];
  const linked = must.filter((m) => m.qids?.includes(qid));
  const jdMust = (linked.length ? linked : must).map((m) => String(m.text ?? "").slice(0, 300)).slice(0, 12);
  return {
    qid,
    qRef,
    q,
    persona,
    interviewDate,
    facts: src.facts ?? [],
    cvLine,
    jdMust,
  };
}

/** Questions to ask back are not graded; retired ones are gone; stored text is checked again. */
export function checkGradable(ctx: Ctx): void {
  if (ctx.q.flow === "reverse")
    throw new HttpsError(
      "failed-precondition",
      "Questions to ask back are not graded.",
    );
  if (ctx.q.status === "retired")
    throw new HttpsError("failed-precondition", "This question is retired.");
  // The owner can edit these in Firestore directly, so check them here too.
  const stored = findInternalData(
    [ctx.q.text, ctx.q.context, ctx.persona, ...(ctx.q.pinned ?? []), ...ctx.jdMust].join("\n"),
  );
  if (stored.length)
    throw new HttpsError(
      "invalid-argument",
      `Remove internal data from the question or your context first: ${stored.join(", ")}.`,
    );
}

export const lastAnswer = (turns: PrepTurn[]) => {
  const t = turns[turns.length - 1];
  return t?.role === "a" && t.review ? t : null;
};

export type Step = {
  isNew: boolean;
  ref: DocumentReference;
  attempt: Attempt;
  cold: boolean;
  turns: PrepTurn[]; // the last turn is the answer to review (pushback: the disputed one)
  debate: Debate[];
  prevReview: PrepReview | undefined;
  disputed: PrepReview | null;
  probesLeft: number;
};

/**
 * The next state of a try before the review. `answer` is the text to review; for audio it is
 * replaced by the transcript later. `turnExtra` adds seconds (and speech numbers) to that turn.
 */
export async function prepareStep(
  uid: string,
  ctx: Ctx,
  o: {
    action: PrepAction;
    attemptId: unknown;
    answer: string;
    turnExtra: Partial<PrepTurn>;
    today: string;
    now: number;
    mockId: string | null;
  },
): Promise<Step> {
  const db = getFirestore();
  const attempts = db.collection(`users/${uid}/prepAttempts`);
  const past = (await attempts.where("qid", "==", ctx.qid).get()).docs
    .map((d) => ({ id: d.id, ...(d.data() as Attempt) }))
    .sort((a, b) => b.createdAt - a.createdAt);
  const { action, answer, turnExtra, today, now } = o;
  const isNew = action === "answer" || action === "again";
  let ref = attempts.doc();
  let attempt: Attempt;
  let cold: boolean;
  let turns: PrepTurn[];
  let debate: Debate[] = [];
  if (isNew) {
    cold =
      past.filter((a) => a.day === today).length === 0 &&
      ctx.q.revealedDay !== today;
    attempt = {
      qid: ctx.qid,
      setId: ctx.q.setId,
      mockId: o.mockId,
      turns: [],
      debate: [],
      day: today,
      createdAt: now,
    };
    turns = [
      { role: "q", text: ctx.q.text },
      { role: "a", text: answer, ...turnExtra },
    ];
  } else {
    if (typeof o.attemptId !== "string" || !ID.test(o.attemptId))
      throw new HttpsError("invalid-argument", "Bad attempt id");
    const found = past.find((a) => a.id === o.attemptId);
    if (!found) throw new HttpsError("not-found", "No such attempt");
    ref = attempts.doc(o.attemptId);
    attempt = found;
    const last = lastAnswer(found.turns);
    if (!last?.review)
      throw new HttpsError("failed-precondition", "Answer first.");
    // A new day starts a new try, so yesterday's cold flag cannot count today.
    if (found.day !== today)
      throw new HttpsError(
        "failed-precondition",
        "This try is from another day. Start a new try.",
      );
    // The try keeps the cold flag of its first answer (section 4: a follow-up the same day can still count).
    cold = found.turns.find((t) => t.role === "a")?.review?.cold ?? false;
    debate = found.debate ?? [];
    if (action === "deeper") {
      const n = probeCount(found.turns);
      if (!last.review.nextProbe || n >= FLOW_LIMITS[ctx.q.flow].depthMax)
        throw new HttpsError(
          "failed-precondition",
          "No more follow-ups for this question.",
        );
      turns = [
        ...found.turns,
        {
          role: "probe",
          level: Math.min(3, n + 1) as 1 | 2 | 3,
          text: last.review.nextProbe,
        },
        { role: "a", text: answer, ...turnExtra },
      ];
    } else if (action === "rereview") {
      // An edited spoken answer keeps its length; pace and fillers are counted on the new text.
      const keepSecs =
        last.seconds === undefined
          ? {}
          : last.wpm === undefined
            ? { seconds: last.seconds }
            : (() => {
                const { wpm, fillers } = speechNumbers(answer, last.seconds);
                return { seconds: last.seconds, wpm, fillers };
              })();
      turns = [
        ...found.turns.slice(0, -1),
        { role: "a", text: answer, ...keepSecs, ...turnExtra },
      ];
    } else {
      if (debate.length >= MAX_DEBATE)
        throw new HttpsError(
          "failed-precondition",
          "This talk is long enough. Try again instead.",
        );
      turns = found.turns;
      debate = [...debate, { by: "me", text: answer }];
    }
  }
  const prevTry = past.find((a) => a.id !== ref.id);
  return {
    isNew,
    ref,
    attempt,
    cold,
    turns,
    debate,
    prevReview: prevTry ? lastAnswer(prevTry.turns)?.review : undefined,
    disputed:
      action === "pushback" ? (lastAnswer(turns)?.review ?? null) : null,
    probesLeft: Math.max(
      0,
      FLOW_LIMITS[ctx.q.flow].depthMax - probeCount(turns),
    ),
  };
}

/**
 * The transaction write after a review. `keepOld`: a rejected pushback only adds to the talk.
 * Re-reads the try and aborts when another step changed it meanwhile.
 */
export function stepWrite(
  step: Step,
  ctx: Ctx,
  o: {
    review: PrepReview;
    keepOld: boolean;
    reply: string | null;
    today: string;
    now: number;
  },
): (tx: Transaction) => Promise<void> {
  const { review, keepOld, today, now } = o;
  const nextTurns = step.turns.map((t, i) =>
    i === step.turns.length - 1 ? { ...t, review } : t,
  );
  const nextDebate =
    o.reply !== null
      ? [
          ...step.debate,
          { by: "coach" as const, text: o.reply || "I keep my review." },
        ]
      : step.debate;
  const baseLen = step.attempt.turns.length;
  const baseLast = step.attempt.turns[baseLen - 1]?.text ?? null;
  const mockRef = step.isNew && step.attempt.mockId
    ? step.ref.parent.parent!.collection("prepMocks").doc(step.attempt.mockId)
    : null;
  const baseDebate = step.attempt.debate?.length ?? 0;
  return async (tx) => {
    const [cur, qCur, mock] = await Promise.all([
      step.isNew ? Promise.resolve(null) : tx.get(step.ref),
      tx.get(ctx.qRef),
      mockRef ? tx.get(mockRef) : Promise.resolve(null),
    ]);
    const curTurns = (cur?.get("turns") as PrepTurn[] | undefined) ?? [];
    if (
      cur &&
      (!cur.exists ||
        curTurns.length !== baseLen ||
        // Same length but a new last answer: another edit landed first.
        (curTurns[baseLen - 1]?.text ?? null) !== baseLast ||
        ((cur.get("debate") as unknown[] | undefined) ?? []).length !==
          baseDebate)
    ) {
      throw new HttpsError("aborted", "This try changed. Reload the page.");
    }
    if (!qCur.exists) throw new HttpsError("not-found", "No such question");
    if (mock && (!mock.exists || mock.get("status") !== "active"))
      throw new HttpsError("failed-precondition", "This mock is over.");
    const q = qCur.data() as Question;
    if (keepOld) {
      tx.update(step.ref, { debate: nextDebate });
      return;
    }
    const sched = applyVerdictOn(
      q,
      review.verdict,
      step.cold,
      now,
      today,
      ctx.interviewDate,
    );
    // A ready answer shows the gap is closed, so the question leaves "to study".
    const study =
      review.gap === "knowledge" && review.study
        ? { studyNote: review.study, studiedAt: null }
        : review.verdict === "ready" && q.studyNote && q.studiedAt === null
          ? { studiedAt: now }
          : {};
    // A fresh review after a CV change means the answer was checked against the new line.
    const fresh = q.status === "stale" ? { status: "active" } : {};
    tx.update(ctx.qRef, { ...sched, ...study, ...fresh, revealedDay: today });
    if (step.isNew)
      tx.set(step.ref, {
        ...step.attempt,
        turns: nextTurns,
        verdict: review.verdict,
        debate: [],
      });
    else
      tx.update(step.ref, {
        turns: nextTurns,
        verdict: review.verdict,
        debate: nextDebate,
      });
  };
}
