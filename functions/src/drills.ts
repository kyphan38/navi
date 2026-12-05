// ============================================================
// navi - Cloud Functions: drills (start, answer, finish)
// Split out of index.ts; shared helpers live in shared.ts.
// ============================================================

import { getFirestore, type DocumentReference } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/https';
import { DRILLS, ROUNDS, isDrillType, isExplainType, openLevels, type DrillLevel, type DrillType } from './drill/catalog.ts';
import { AUDIENCES, type ExplainAudience } from './explain.ts';
import { ownDrillPath, scenarioFromDrill } from './drill/from-drill.ts';
import { fakeAnswer, fakeFinish, fakeStart } from './drill/fake.ts';
import { ANSWER_SCHEMA, FINISH_SCHEMA, START_SCHEMA, buildAnswerPrompt, buildFinishPrompt, buildStartPrompt, cleanAnswer, parseAnswer, parseFinish, parseStart, type DrillKey, type Round, type ScenarioSource } from './drill/prompts.ts';
import { GEMINI_MODEL_START, GEMINI_THINKING_START, GEMINI_MODEL_FINISH, GEMINI_THINKING_FINISH, thinkingOf, DAY, OPTS, guard, ask, loadProfile } from './shared.ts';

// The strong start and finish model took over 85 s on production (2026-12-02): give it most of the budget.
const SLOW_CALL_MS = 145_000;
import { saveTerms } from './termFns.ts';
import { runTrackedJob } from './aiJobs.ts';
import { markPrepFromDrill, prepScenario } from './prepDrill.ts';

type StoredDrill = {
  type: DrillType;
  level: DrillLevel;
  brief: string;
  rounds: Round[];
  status: 'active' | 'done' | 'dropped';
  prepQid?: string;
};

async function loadActive(uid: string, drillId: unknown) {
  if (typeof drillId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(drillId)) throw new HttpsError('invalid-argument', 'Bad drill id');
  const user = getFirestore().collection('users').doc(uid);
  const ref = user.collection('drills').doc(drillId);
  const [snap, keySnap] = await Promise.all([ref.get(), user.collection('drillKeys').doc(drillId).get()]);
  if (!snap.exists || !keySnap.exists) throw new HttpsError('not-found', 'No such drill');
  const drill = snap.data() as StoredDrill;
  if (drill.status !== 'active') throw new HttpsError('failed-precondition', 'Drill is not active');
  return { ref, drill, key: keySnap.data() as DrillKey, updateTime: snap.updateTime! };
}

/** Writes only if nobody changed the drill since it was read (a double tap sends twice). */
async function writeIfSame(ref: DocumentReference, data: Record<string, unknown>, updateTime: FirebaseFirestore.Timestamp) {
  try {
    await ref.update(data, { lastUpdateTime: updateTime });
  } catch (err) {
    if ((err as { code?: number }).code === 9) throw new HttpsError('aborted', 'The drill changed. Reload the page.');
    throw err;
  }
}

/** What a new drill is built from. `scenario`: a real problem (Ask a senior). `redoOf`: the low-score drill it redoes. */
export type StartInput = {
  type: DrillType;
  level: DrillLevel;
  topic?: string;
  scenario?: string;
  source?: ScenarioSource;
  redoOf?: string;
  fromAsk?: string;
  /** Interview prep (PLAN-prep P2): the question it practises; the drill score updates its mark. */
  prepQid?: string;
  /** Track drills (PLAN-track.md 3.3): the skill it trains, known before any tagging. */
  skillId?: string;
  /** Explain drills only: who the learner explains to (random when not set). */
  audience?: ExplainAudience;
};

/** Checks the level is open for this type (from the learner's done drills). */
async function assertOpen(uid: string, type: DrillType, lvl: DrillLevel): Promise<void> {
  if (lvl === 'easy') return;
  // Two equality filters need no composite index; sort here.
  const past = await getFirestore().collection(`users/${uid}/drills`).where('type', '==', type).where('status', '==', 'done').get();
  const done = past.docs
    .map((d) => d.data() as { level: DrillLevel; score: Record<string, number | null> | null; doneAt: number | null })
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  if (!openLevels(done).includes(lvl)) throw new HttpsError('failed-precondition', 'Level not open yet');
}

/** Highest level open for this type. */
export async function highestOpen(uid: string, type: DrillType): Promise<DrillLevel> {
  const past = await getFirestore().collection(`users/${uid}/drills`).where('type', '==', type).where('status', '==', 'done').get();
  // Newest first, the same order assertOpen uses.
  const done = past.docs
    .map((d) => d.data() as { level: DrillLevel; score: Record<string, number | null> | null; doneAt: number | null })
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const open = openLevels(done).filter((l) => (DRILLS[type].levels as readonly string[]).includes(l));
  return open[open.length - 1] ?? 'easy';
}

/** Writes the hidden story and round 1; drops any drill still active. Returns the new id. */
export async function startDrill(uid: string, input: StartInput): Promise<string> {
  const { type, level: lvl } = input;
  const spec = DRILLS[type];
  await assertOpen(uid, type, lvl);
  const topic = input.topic?.trim() ? input.topic.trim().slice(0, 200) : spec.topics[Math.floor(Math.random() * spec.topics.length)];
  const scenario = (input.scenario ?? '').trim().slice(0, 2000);

  const audience = isExplainType(type) ? (input.audience ?? AUDIENCES[Math.floor(Math.random() * AUDIENCES.length)]) : undefined;

  const profile = await loadProfile(uid);
  const res = await ask(buildStartPrompt(profile, type, lvl, topic, scenario, input.source, audience), START_SCHEMA, parseStart, () => fakeStart(type, lvl), {
    model: GEMINI_MODEL_START.value(),
    thinking: thinkingOf(GEMINI_THINKING_START.value()),
    temperature: 0.9,
    timeoutMs: SLOW_CALL_MS,
  });

  const db = getFirestore();
  const user = db.collection('users').doc(uid);
  const active = await user.collection('drills').where('status', '==', 'active').get();
  const ref = user.collection('drills').doc();
  const now = Date.now();
  const batch = db.batch();
  active.docs.forEach((d) => batch.update(d.ref, { status: 'dropped' }));
  batch.set(ref, {
    group: spec.group,
    type,
    level: lvl,
    topic: res.topic,
    skillIds: input.skillId ? [input.skillId] : [],
    clock: res.clock,
    brief: res.brief,
    rounds: [res.round],
    status: 'active',
    score: null,
    debrief: null,
    seniorPath: null,
    whatIf: [],
    newTerms: [],
    ...(input.redoOf ? { redoOf: input.redoOf } : {}),
    ...(input.fromAsk ? { fromAsk: input.fromAsk } : {}),
    ...(input.prepQid ? { prepQid: input.prepQid } : {}),
    startedAt: now,
    doneAt: null,
  });
  batch.set(user.collection('drillKeys').doc(ref.id), {
    truth: res.truth,
    seniorPath: res.seniorPath,
    rubric: res.rubric,
    outline: res.outline,
    ...(audience ? { audience } : {}),
  });
  await batch.commit();
  return ref.id;
}

const ID = /^[A-Za-z0-9]{1,40}$/;
const SKILL_ID = /^[A-Za-z0-9-]{1,40}$/;

/** New drill: hidden story + round 1. Drops any drill still active. `redoOf` marks a redo (V5). */
export const drillStart = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { type, level, topic, redoOf, skillId, audience, fromDrillId, prepQid } = (req.data ?? {}) as Record<string, unknown>;
  if (!isDrillType(type)) throw new HttpsError('invalid-argument', 'Unknown drill type');
  const spec = DRILLS[type];
  if (typeof level !== 'string' || !(spec.levels as readonly string[]).includes(level)) throw new HttpsError('invalid-argument', 'Unknown level');
  if (redoOf !== undefined && (typeof redoOf !== 'string' || !ID.test(redoOf))) throw new HttpsError('invalid-argument', 'Bad drill id');
  let skill: string | undefined;
  if (skillId !== undefined) {
    if (typeof skillId !== 'string' || !SKILL_ID.test(skillId)) throw new HttpsError('invalid-argument', 'Bad skill id');
    // Only a skill the learner has; an unknown one is dropped, not an error.
    if ((await getFirestore().doc(`users/${uid}/skills/${skillId}`).get()).exists) skill = skillId;
  }
  // Explain drills: a reader, and maybe a done drill of the caller's own to explain.
  if (audience !== undefined && (!isExplainType(type) || !AUDIENCES.includes(audience as ExplainAudience))) {
    throw new HttpsError('invalid-argument', 'Bad audience');
  }
  // A redo of an explain drill keeps its reader (saved in the hidden key).
  let reader = audience as ExplainAudience | undefined;
  if (reader === undefined && isExplainType(type) && typeof redoOf === 'string') {
    const was = (await getFirestore().doc(`users/${uid}/drillKeys/${redoOf}`).get()).get('audience');
    if (AUDIENCES.includes(was)) reader = was;
  }
  let scenario: string | undefined;
  let pastTopic: string | undefined;
  if (fromDrillId !== undefined) {
    const path = isExplainType(type) ? ownDrillPath(uid, fromDrillId) : null;
    if (!path) throw new HttpsError('invalid-argument', 'Bad drill id');
    const past = (await getFirestore().doc(path).get()).data();
    scenario = scenarioFromDrill(past) ?? undefined;
    if (!scenario) throw new HttpsError('failed-precondition', 'That drill is not done');
    if (typeof past?.topic === 'string') pastTopic = past.topic;
  }
  const prep = prepQid !== undefined ? await prepScenario(uid, prepQid) : null;
  if (prep && prep.drillType !== type) throw new HttpsError('invalid-argument', 'Wrong drill type for this question');
  if (prep) scenario = prep.scenario;
  // A prep drill uses the asked level when it is open, else the highest open one.
  let lvl = level as DrillLevel;
  if (prep) {
    const order: DrillLevel[] = ['easy', 'medium', 'hard'];
    const top = await highestOpen(uid, type);
    if (order.indexOf(lvl) > order.indexOf(top)) lvl = top;
  }
  const id = await runTrackedJob(uid, 'drillStart', { kind: 'drillStart', ttlMs: 190_000 }, async () => {
    const newId = await startDrill(uid, {
      type,
      level: lvl,
      topic: typeof topic === 'string' ? topic : pastTopic,
      redoOf: redoOf as string | undefined,
      skillId: skill,
      audience: reader,
      ...(scenario ? { scenario, source: prep ? ('prep' as const) : ('drill' as const) } : {}),
      ...(prep ? { prepQid: prep.qid } : {}),
    });
    return { result: newId, targetId: newId };
  });
  return { id };
});

/** Saves the answer to the last round; returns `done` when it was the last one. */
export const drillAnswer = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { drillId, answer } = (req.data ?? {}) as Record<string, unknown>;
  let text: string;
  try {
    text = cleanAnswer(answer);
  } catch (err) {
    throw new HttpsError('invalid-argument', err instanceof Error ? err.message : 'Bad answer');
  }
  const { ref, drill, key, updateTime } = await loadActive(uid, drillId);
  const rounds = drill.rounds.slice();
  const last = rounds[rounds.length - 1];
  if (!last || last.answer) throw new HttpsError('failed-precondition', 'Round already answered');
  rounds[rounds.length - 1] = { ...last, answer: text };

  if (rounds.length >= ROUNDS[drill.level]) {
    await writeIfSame(ref, { rounds }, updateTime);
    return { done: true };
  }

  return runTrackedJob(uid, `drillAnswer_${ref.id}`, { kind: 'drillAnswer', ttlMs: 190_000, targetId: ref.id }, async () => {
    const profile = await loadProfile(uid);
    const res = await ask(
      buildAnswerPrompt(profile, drill.type, drill.level, drill.brief, key, rounds),
      ANSWER_SCHEMA,
      parseAnswer,
      () => fakeAnswer(rounds.length, drill.level),
      { thinking: 'default' },
    );
    rounds[rounds.length - 1] = { ...rounds[rounds.length - 1], reveal: res.reveal };
    rounds.push(res.round);
    await writeIfSame(ref, { rounds }, updateTime);
    return { result: { done: false } };
  });
});

/** Scores the finished drill, writes the debrief and the mistakes. */
export const drillFinish = onCall(OPTS, async (req) => {
  const uid = guard(req.auth);
  const { drillId } = (req.data ?? {}) as Record<string, unknown>;
  const { ref, drill, key, updateTime } = await loadActive(uid, drillId);
  const answered = drill.rounds.filter((r) => r.answer).length;
  if (answered < ROUNDS[drill.level]) throw new HttpsError('failed-precondition', 'Drill is not finished');

  return runTrackedJob(uid, `drillFinish_${ref.id}`, { kind: 'drillFinish', ttlMs: 190_000, targetId: ref.id }, async () => {
  const profile = await loadProfile(uid);
  const res = await ask(
    buildFinishPrompt(profile, drill.type, drill.level, drill.brief, key, drill.rounds),
    FINISH_SCHEMA,
    (t) => parseFinish(t, drill.type),
    fakeFinish,
    { model: GEMINI_MODEL_FINISH.value(), thinking: thinkingOf(GEMINI_THINKING_FINISH.value()), temperature: 0.4, timeoutMs: SLOW_CALL_MS },
  );

  const now = Date.now();
  const db = getFirestore();
  await writeIfSame(
    ref,
    {
      status: 'done',
      score: res.scores,
      debrief: res.debrief,
      seniorPath: res.seniorPath || key.seniorPath,
      whatIf: res.whatIf,
      automate: res.automate,
      evenBetter: res.evenBetter,
      newTerms: res.newTerms.map((t) => t.name),
      doneAt: now,
    },
    updateTime,
  );
  await saveTerms(uid, res.newTerms, 'drill', ref.id);
  if (drill.prepQid) await markPrepFromDrill(uid, drill.prepQid, res.scores, now);
  if (res.mistakes.length) {
    const batch = db.batch();
    const mistakes = db.collection('users').doc(uid).collection('mistakes');
    for (const m of res.mistakes) {
      batch.set(mistakes.doc(), {
        drillId: ref.id,
        skillId: null,
        text: m.text,
        lesson: m.lesson,
        box: 1,
        nextReviewAt: now + DAY,
        createdAt: now,
      });
    }
    await batch.commit();
  }
  return { result: { ok: true } };
  });
});

// ------------------------------------------------------------------ terms (P2)
