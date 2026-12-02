// ============================================================
// navi - Firestore reads and writes for /explain/ (PLAN-explain.md 6).
// Same rule as repo.ts: writes are never awaited in the UI.
// ============================================================

import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from 'firebase/firestore';

import { getDb } from '@/lib/firebase-client';
import type { AnalogyInput } from '@/lib/explain-playbook';
import type { PersonalAnalogy } from '@/types/explain';

const warn = (what: string) => (err: unknown) => console.warn(`[repo] ${what}`, err);
const analogies = (uid: string) => collection(getDb(), 'users', uid, 'analogies');

/** Personal analogies, newest first. */
export function watchAnalogies(uid: string, cb: (items: PersonalAnalogy[]) => void): () => void {
  return onSnapshot(
    query(analogies(uid), orderBy('createdAt', 'desc')),
    (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as Omit<PersonalAnalogy, 'id'>), id: d.id }))),
    warn('analogies'),
  );
}

/** Input must come from checkAnalogy (trimmed, limits and internal data checked). */
export function addAnalogy(uid: string, a: AnalogyInput, now: number): void {
  void addDoc(analogies(uid), { ...a, createdAt: now, updatedAt: now }).catch(warn('add analogy'));
}

export function updateAnalogy(uid: string, id: string, a: AnalogyInput, now: number): void {
  void updateDoc(doc(analogies(uid), id), { ...a, updatedAt: now }).catch(warn('update analogy'));
}

export function deleteAnalogy(uid: string, id: string): void {
  void deleteDoc(doc(analogies(uid), id)).catch(warn('delete analogy'));
}
