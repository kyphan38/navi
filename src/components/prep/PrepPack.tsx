'use client';

import { useState } from 'react';

import { MARK_SYMBOL, setStatus } from '@/lib/prep';
import { activatePack, baseExternalId, jdCoverage, realToMove } from '@/lib/prep-day';
import { closePrepSet, setSetStatuses, type PrepQuestionDoc, type PrepSetDoc } from '@/lib/repo-prep';

const LINK = 'font-mono text-[12px] text-faint hover:text-ink';

/**
 * A target pack (PLAN-prep.md 9b): the job, its status, and how well practice covers each
 * must-have of the job description.
 */
export default function PrepPack({ uid, set, sets, questions }: { uid: string; set: PrepSetDoc; sets: PrepSetDoc[]; questions: PrepQuestionDoc[] }) {
  const [confirmClose, setConfirmClose] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const jd = set.jd;
  if (!jd) return null;
  const status = setStatus(set);
  const rows = jdCoverage(jd, questions);

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    }
  };
  // Only one pack is active at a time; the others pause (owner decision, 9b T2).
  const activate = () => run(() => setSetStatuses(uid, activatePack(sets, set.id)));
  const pause = () => run(() => setSetStatuses(uid, [{ id: set.id, status: 'paused' }]));
  // Real-interview questions move to the base external set, so they stay in practice (Q3).
  const close = () => run(() => closePrepSet(uid, set.id, baseExternalId(sets), realToMove(questions, set.id)));

  return (
    <div className="mt-6 print:hidden">
      <p className="text-ink">
        {jd.company} · {jd.role}
        {jd.url && (
          <a href={jd.url} target="_blank" rel="noreferrer" className={`ml-3 ${LINK}`}>
            job
          </a>
        )}
      </p>
      <p className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[12px]">
        <span className="text-muted">{status}</span>
        {status !== 'active' && (
          <button type="button" onClick={() => void activate()} className={LINK}>
            activate
          </button>
        )}
        {status === 'active' && (
          <button type="button" onClick={() => void pause()} className={LINK}>
            pause
          </button>
        )}
        {confirmClose ? (
          <>
            <button type="button" onClick={() => void close()} className="text-ink hover:text-muted">
              close for good
            </button>
            <button type="button" onClick={() => setConfirmClose(false)} className={LINK}>
              keep
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmClose(true)} className={LINK}>
            close
          </button>
        )}
      </p>
      {error && <p className="mt-1 text-[14px] text-muted">{error}</p>}

      {rows.length > 0 && (
        <>
          <h2 className="mb-2 mt-8 font-mono text-[12px] tracking-[0.12em] text-faint">job needs</h2>
          <ul className="space-y-2 text-[14px]">
            {rows.map((r) => (
              <li key={r.id} className="flex gap-2">
                <span className="w-4 shrink-0 text-faint">{r.best ? MARK_SYMBOL[r.best] : '·'}</span>
                <span>
                  <span className="text-ink">{r.text}</span>
                  {r.have === 'no' && <span className="ml-2 font-mono text-[12px] text-faint">gap</span>}
                  {r.qids.length === 0 && <span className="ml-2 font-mono text-[12px] text-faint">no question</span>}
                  {r.study && <span className="block text-muted">{r.study}</span>}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
