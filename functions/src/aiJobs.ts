// ai-jobs helper v1
// Server-persisted AI jobs for navi Cloud Functions.
// Stored at users/{uid}/aiJobs/{jobKey}.

import { getFirestore, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError } from 'firebase-functions/https';

export type AiJobStatus = 'pending' | 'done' | 'error';

export type AiJobDoc<T = unknown> = {
  kind: string;
  status: AiJobStatus;
  runId: string;
  startedAt: number;
  expiresAt: number;
  updatedAt: number;
  targetId?: string;
  inputHash?: string;
  result?: T;
  error?: string;
};

export type ClaimResult =
  | { action: 'claimed'; runId: string }
  | { action: 'already-pending'; existing: AiJobDoc }
  | { action: 'already-done'; existing: AiJobDoc };

export function jobRef(db: Firestore, uid: string, jobKey: string): DocumentReference {
  return db.collection('users').doc(uid).collection('aiJobs').doc(jobKey);
}

export function hashString(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export async function claimAiJob(
  db: Firestore,
  ref: DocumentReference,
  opts: {
    kind: string;
    ttlMs: number;
    targetId?: string;
    inputHash?: string;
    reuseDone?: boolean;
  },
): Promise<ClaimResult> {
  const now = Date.now();
  const runId = `${now.toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? (snap.data() as AiJobDoc) : null;

    if (
      opts.reuseDone &&
      existing?.status === 'done' &&
      (!opts.inputHash || existing.inputHash === opts.inputHash)
    ) {
      return { action: 'already-done', existing };
    }

    if (
      existing?.status === 'pending' &&
      typeof existing.expiresAt === 'number' &&
      existing.expiresAt > now
    ) {
      return { action: 'already-pending', existing };
    }

    const docData: AiJobDoc = {
      kind: opts.kind,
      status: 'pending',
      runId,
      startedAt: now,
      expiresAt: now + opts.ttlMs,
      updatedAt: now,
      ...(opts.targetId ? { targetId: opts.targetId } : {}),
      ...(opts.inputHash ? { inputHash: opts.inputHash } : {}),
    };
    tx.set(ref, docData);
    return { action: 'claimed', runId };
  });
}

export async function completeAiJob<T>(
  db: Firestore,
  ref: DocumentReference,
  runId: string,
  patch: {
    kind: string;
    result?: T;
    targetId?: string;
    inputHash?: string;
  },
  domainWrite?: (tx: Transaction) => Promise<void> | void,
): Promise<boolean> {
  const now = Date.now();
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? (snap.data() as AiJobDoc) : null;
    if (existing && existing.runId !== runId) {
      logger.warn('aiJob stale completion skipped', { path: ref.path, runId, activeRunId: existing.runId });
      return false;
    }

    if (domainWrite) {
      await domainWrite(tx);
    }

    const docData: AiJobDoc<T> = {
      kind: patch.kind,
      status: 'done',
      runId,
      startedAt: existing?.startedAt ?? now,
      expiresAt: existing?.expiresAt ?? now,
      updatedAt: now,
      ...(patch.targetId !== undefined
        ? { targetId: patch.targetId }
        : existing?.targetId
          ? { targetId: existing.targetId }
          : {}),
      ...(patch.inputHash !== undefined
        ? { inputHash: patch.inputHash }
        : existing?.inputHash
          ? { inputHash: existing.inputHash }
          : {}),
      ...(patch.result !== undefined ? { result: patch.result } : {}),
    };
    tx.set(ref, docData);
    return true;
  });
}

export async function failAiJob(
  db: Firestore,
  ref: DocumentReference,
  runId: string,
  errorMessage: string,
): Promise<boolean> {
  const now = Date.now();
  const safeMessage = errorMessage.slice(0, 400);
  return db.runTransaction(async (tx: Transaction) => {
    const snap = await tx.get(ref);
    const existing = snap.exists ? (snap.data() as AiJobDoc) : null;
    if (!existing || existing.runId !== runId) {
      return false;
    }
    tx.set(ref, {
      ...existing,
      status: 'error',
      error: safeMessage,
      updatedAt: now,
    });
    return true;
  });
}

export async function runTrackedJob<T>(
  uid: string,
  jobKey: string,
  opts: {
    kind: string;
    ttlMs: number;
    targetId?: string;
    inputHash?: string;
    reuseDone?: boolean;
  },
  work: () => Promise<{
    result: T;
    targetId?: string;
    domainWrite?: (tx: Transaction) => Promise<void> | void;
  }>,
): Promise<T> {
  const db = getFirestore();
  const ref = jobRef(db, uid, jobKey);
  const claim = await claimAiJob(db, ref, opts);
  if (claim.action === 'already-done') {
    return claim.existing.result as T;
  }
  if (claim.action === 'already-pending') {
    throw new HttpsError('already-exists', 'AI request already running');
  }

  try {
    const { result, targetId, domainWrite } = await work();
    await completeAiJob(
      db,
      ref,
      claim.runId,
      { kind: opts.kind, result, targetId: targetId ?? opts.targetId, inputHash: opts.inputHash },
      domainWrite,
    );
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'AI request failed';
    await failAiJob(db, ref, claim.runId, msg).catch(() => false);
    throw err;
  }
}
