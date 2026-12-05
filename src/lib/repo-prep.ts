// ============================================================
// navi - Firestore reads and writes for interview prep:
// questions, sets, source, attempts, and batch seed import.
// ============================================================

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';

import { getDb } from '@/lib/firebase-client';
import type { planImport } from '@/lib/prep-import';
import type { Flow, PrepAttempt, PrepMock, PrepQuestion, PrepSet, PrepSettings, PrepSource, SetStatus } from '@/types/prep';

const warn = (what: string) => (err: unknown) => console.warn(`[repo] ${what}`, err);

const BATCH_LIMIT = 400;

export type PrepQuestionDoc = PrepQuestion & { id: string };
export type PrepSetDoc = PrepSet & { id: string };
export type PrepAttemptDoc = PrepAttempt & { id: string };
export type PrepMockDoc = PrepMock & { id: string };

const questionsCol = (uid: string) => collection(getDb(), 'users', uid, 'prepQuestions');
const setsCol = (uid: string) => collection(getDb(), 'users', uid, 'prepSets');
const sourceRef = (uid: string) => doc(getDb(), 'users', uid, 'prep', 'source');
const attemptsCol = (uid: string) => collection(getDb(), 'users', uid, 'prepAttempts');

// ------------------------------------------------------------------ watches

export function watchPrepQuestions(uid: string, cb: (items: PrepQuestionDoc[]) => void): () => void {
  return onSnapshot(
    questionsCol(uid),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PrepQuestion) }))),
    warn('prep questions'),
  );
}

export function watchPrepSets(uid: string, cb: (items: PrepSetDoc[]) => void): () => void {
  return onSnapshot(
    setsCol(uid),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PrepSet) }))),
    warn('prep sets'),
  );
}

const settingsRef = (uid: string) => doc(getDb(), 'users', uid, 'prep', 'settings');

export function watchPrepSettings(uid: string, cb: (settings: PrepSettings | null) => void): () => void {
  return onSnapshot(
    settingsRef(uid),
    (snap) => cb(snap.exists() ? (snap.data() as PrepSettings) : null),
    warn('prep settings'),
  );
}

export function setInternalShare(uid: string, percent: number): Promise<void> {
  return setDoc(settingsRef(uid), { internalShare: percent });
}

export function watchPrepSource(uid: string, cb: (source: PrepSource | null) => void): () => void {
  return onSnapshot(
    sourceRef(uid),
    (snap) => cb(snap.exists() ? (snap.data() as PrepSource) : null),
    warn('prep source'),
  );
}

export function watchPrepAttempts(uid: string, qid: string, cb: (items: PrepAttemptDoc[]) => void): () => void {
  return onSnapshot(
    // Sorted here: qid + createdAt would need a composite index, and one question has few attempts.
    query(attemptsCol(uid), where('qid', '==', qid)),
    (snap) =>
      cb(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as PrepAttempt) }))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, 10),
      ),
    warn('prep attempts'),
  );
}

/** Mocks, newest first. Few docs, so sorted here without an index. */
export function watchPrepMocks(uid: string, cb: (items: PrepMockDoc[]) => void): () => void {
  return onSnapshot(
    collection(getDb(), 'users', uid, 'prepMocks'),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PrepMock) })).sort((a, b) => b.createdAt - a.createdAt)),
    warn('prep mocks'),
  );
}

export function watchMockAttempts(uid: string, mockId: string, cb: (items: PrepAttemptDoc[]) => void): () => void {
  return onSnapshot(
    query(attemptsCol(uid), where('mockId', '==', mockId)),
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PrepAttempt) }))),
    warn('mock attempts'),
  );
}

// ------------------------------------------------------------------ writes

export function patchPrepQuestion(
  uid: string,
  id: string,
  patch: Partial<Pick<PrepQuestion, 'revealedDay' | 'context' | 'pinned' | 'studiedAt' | 'status'>>,
): Promise<void> {
  return updateDoc(doc(questionsCol(uid), id), patch);
}

/**
 * A question asked in a real interview (origin 'real'), kept to practise. The text was
 * scanned on the device first. Re-import never touches it: prepDiff skips non-seed questions.
 */
export async function addRealQuestion(uid: string, setId: string, flow: Flow, text: string, order: number): Promise<string> {
  const ref = doc(questionsCol(uid));
  const data: PrepQuestion = {
    setId,
    flow,
    order,
    cvRef: null,
    cvHash: null,
    text,
    intent: '',
    goodSignals: [],
    redFlags: [],
    checklist: [],
    stories: [],
    probes: [],
    status: 'active',
    origin: 'real',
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
  };
  await setDoc(ref, data);
  return ref.id;
}

/** Marks questions as seen today (the cheat sheet shows their keywords). */
export async function revealPrepQuestions(uid: string, ids: string[], day: string): Promise<void> {
  for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
    const batch = writeBatch(getDb());
    ids.slice(i, i + BATCH_LIMIT).forEach((id) => batch.update(doc(questionsCol(uid), id), { revealedDay: day }));
    await batch.commit();
  }
}

/** Status changes for target packs (activatePack), in one batch. */
export async function setSetStatuses(uid: string, changes: { id: string; status: SetStatus }[]): Promise<void> {
  if (!changes.length) return;
  const batch = writeBatch(getDb());
  for (const c of changes) batch.update(doc(setsCol(uid), c.id), { status: c.status });
  await batch.commit();
}

/** Closes a pack; its real-interview questions move to the base external set (owner decision Q3). */
export async function closePrepSet(uid: string, setId: string, baseId: string | null, moveReal: string[]): Promise<void> {
  const batch = writeBatch(getDb());
  batch.update(doc(setsCol(uid), setId), { status: 'closed' });
  if (baseId) for (const qid of moveReal) batch.update(doc(questionsCol(uid), qid), { setId: baseId });
  await batch.commit();
}

export function setPrepInterviewDate(uid: string, setId: string, day: string | null): Promise<void> {
  return updateDoc(doc(setsCol(uid), setId), { interviewDate: day });
}

export function deletePrepAttempt(uid: string, id: string): void {
  void deleteDoc(doc(attemptsCol(uid), id)).catch(warn('delete prep attempt'));
}

/** Apply a planned seed import in batches of at most 400 ops, keeping existing interview dates. */
export async function applyImport(uid: string, plan: ReturnType<typeof planImport>): Promise<void> {
  const db = getDb();
  const existingSets = await getDocs(setsCol(uid));
  const existingSetIds = new Set(existingSets.docs.map((d) => d.id));

  let batch = writeBatch(db);
  let ops = 0;

  const push = async (fn: (b: WriteBatch) => void) => {
    fn(batch);
    ops += 1;
    if (ops >= BATCH_LIMIT) {
      await batch.commit();
      batch = writeBatch(db);
      ops = 0;
    }
  };

  await push((b) => b.set(sourceRef(uid), plan.source));

  // interviewDate and status belong to the app: only a new set gets them from the plan.
  for (const s of plan.sets) {
    const { id, title, target, persona, interviewDate, jd } = s;
    const data = existingSetIds.has(id)
      ? { title, target, persona, jd: jd ?? null }
      : { title, target, persona, interviewDate, jd: jd ?? null, status: plan.setPlan.status[id] ?? 'active' };
    await push((b) => b.set(doc(setsCol(uid), id), data, { merge: true }));
  }

  for (const c of plan.setPlan.close) {
    await push((b) => b.update(doc(setsCol(uid), c.id), { status: 'closed' }));
    for (const qid of c.moveReal) await push((b) => b.update(doc(questionsCol(uid), qid), { setId: c.baseId }));
  }

  for (const q of plan.create) {
    const { id, ...data } = q;
    await push((b) => b.set(doc(questionsCol(uid), id), data));
  }

  for (const u of plan.update) {
    // update() keeps omitted keys, so a drillType removed from the seed is deleted here.
    const patch = 'drillType' in u.patch ? u.patch : { ...u.patch, drillType: deleteField() };
    await push((b) => b.update(doc(questionsCol(uid), u.id), patch));
  }

  if (ops > 0) await batch.commit();
}
