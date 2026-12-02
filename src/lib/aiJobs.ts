'use client';

// Client subscription helper for server-persisted navi AI jobs.
// Watches users/{uid}/aiJobs/{jobKey} with C4 client timeout and H3 permission fallback.

import { useEffect, useState } from 'react';
import { deleteDoc, doc, onSnapshot } from 'firebase/firestore';

import { getDb } from '@/lib/firebase-client';

export type ClientAiJob<T = unknown> = {
  kind: string;
  status: 'pending' | 'done' | 'error';
  runId: string;
  startedAt: number;
  expiresAt: number;
  updatedAt: number;
  targetId?: string;
  inputHash?: string;
  result?: T;
  error?: string;
};

export type UseAiJobState<T> = {
  job: ClientAiJob<T> | null;
  pending: boolean;
  expired: boolean;
  done: boolean;
  fresh: boolean;
  error: string | null;
  result: T | undefined;
  dismiss: () => void;
};

const FRESH_MS = 30 * 60_000;

export function hashString(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

type WatchState<T> = {
  key: string;
  job: ClientAiJob<T> | null;
  rulesBlocked: boolean;
};

export function useAiJob<T = unknown>(uid: string | null | undefined, jobKey: string | null): UseAiJobState<T> {
  const activeKey = uid && jobKey ? `${uid}::${jobKey}` : '';
  const [state, setState] = useState<WatchState<T>>({ key: '', job: null, rulesBlocked: false });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!uid || !jobKey || !activeKey) return;

    const ref = doc(getDb(), 'users', uid, 'aiJobs', jobKey);
    return onSnapshot(
      ref,
      (snap) => {
        setState({ key: activeKey, job: snap.exists() ? (snap.data() as ClientAiJob<T>) : null, rulesBlocked: false });
        setNow(Date.now());
      },
      (err) => {
        // H3: rules may not be deployed yet; fall back cleanly to local state.
        const code = (err as { code?: string })?.code ?? '';
        setState((prev) => ({
          key: activeKey,
          job: prev.key === activeKey ? prev.job : null,
          rulesBlocked: code === 'permission-denied' ? true : prev.key === activeKey && prev.rulesBlocked,
        }));
        console.warn('[aiJobs] watch error', jobKey, err);
      },
    );
  }, [uid, jobKey, activeKey]);

  const job = activeKey && state.key === activeKey ? state.job : null;
  const rulesBlocked = activeKey && state.key === activeKey ? state.rulesBlocked : false;

  // C4: schedule a wakeup when pending job expires so UI flips from Waiting to Retry.
  useEffect(() => {
    if (!job || job.status !== 'pending') return;
    const ms = Math.max(0, job.expiresAt - Date.now()) + 50;
    const timer = setTimeout(() => setNow(Date.now()), ms);
    return () => clearTimeout(timer);
  }, [job]);

  const expired = Boolean(job && job.status === 'pending' && job.expiresAt <= now);
  const pending = Boolean(!rulesBlocked && job && job.status === 'pending' && !expired);
  const done = Boolean(!rulesBlocked && job && job.status === 'done');
  // Only results from the last 30 minutes are offered back; older ones are history.
  const fresh = Boolean(job && job.updatedAt > now - FRESH_MS);
  const error =
    !rulesBlocked && job?.status === 'error'
      ? job.error || 'AI request failed. Try again.'
      : expired
        ? 'The previous AI request timed out. Try again.'
        : null;

  const dismiss = () => {
    setState({ key: activeKey, job: null, rulesBlocked });
    if (!uid || !jobKey || rulesBlocked) return;
    void deleteDoc(doc(getDb(), 'users', uid, 'aiJobs', jobKey)).catch((err) => console.warn('[aiJobs] dismiss', err));
  };

  return {
    job,
    pending,
    expired,
    done,
    fresh,
    error,
    result: done ? job?.result : undefined,
    dismiss,
  };
}

/**
 * Runs `apply` once per finished run (during render, guarded by runId) so a result
 * that landed while the page was closed is shown when the user comes back.
 */
export function useOnJobDone<T>(state: UseAiJobState<T>, apply: (result: T) => void): void {
  const [seen, setSeen] = useState<string | null>(null);
  const runId = state.done && state.fresh && state.result !== undefined ? (state.job?.runId ?? null) : null;
  if (runId && runId !== seen) {
    setSeen(runId);
    apply(state.result as T);
  }
}
