// ============================================================
// navi - Firestore reads and writes for interview prep:
// questions, sets, source, attempts, and batch seed import.
// ============================================================

import {
  collection,
  deleteDoc,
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
import type { Flow, PrepAttempt, PrepMock, PrepQuestion, PrepSet, PrepSource } from '@/types/prep';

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

  for (const s of plan.sets) {
    const { id, title, target, persona, interviewDate } = s;
    const data = existingSetIds.has(id) ? { title, target, persona } : { title, target, persona, interviewDate };
    await push((b) => b.set(doc(setsCol(uid), id), data, { merge: true }));
  }

  for (const q of plan.create) {
    const { id, ...data } = q;
    await push((b) => b.set(doc(questionsCol(uid), id), data));
  }

  for (const u of plan.update) {
    await push((b) => b.update(doc(questionsCol(uid), u.id), u.patch));
  }

  if (ops > 0) await batch.commit();
}
