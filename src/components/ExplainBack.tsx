'use client';

import { useState } from 'react';

import { useUid } from '@/components/AuthGate';
import Waiting from '@/components/Waiting';
import { aiError, explainBack, type Grade, type Turn } from '@/lib/ai';
import { useAiJob, useOnJobDone } from '@/lib/aiJobs';
import { naviDraftKey, usePersistentState } from '@/lib/draftStorage';

type Saved = { turns: Turn[]; grade: Grade | null };
type JobResult = { question?: string; grade?: Grade; turnCount: number };

/**
 * "Explain it back" (level 4): the AI plays a junior and asks 3 questions,
 * then grades. A pass is saved by the server as evidence.
 */
export default function ExplainBack({ skillId, skillName }: { skillId: string; skillName: string }) {
  const uid = useUid();
  // Turns and the answer survive closing the fold, another skill row or a reload.
  const [saved, setSaved] = usePersistentState<Saved>(naviDraftKey(uid, `explainBack.${skillId}`), { turns: [], grade: null }, {
    empty: (v) => !v.turns.length && !v.grade,
  });
  const [answer, setAnswer, clearAnswer] = usePersistentState<string>(naviDraftKey(uid, `explainBack.${skillId}.answer`), '', { empty: (v) => !v.trim() });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const job = useAiJob<JobResult>(uid, `explainBack_${skillId}`);
  const { turns, grade } = saved;

  // Idempotent: a result counts only while it answers the turns we have now.
  const apply = (res: JobResult) =>
    setSaved((prev) => {
      if (prev.grade || res.turnCount !== prev.turns.length) return prev;
      if (prev.turns.some((t) => !t.answer)) return prev;
      if (res.grade) return { ...prev, grade: res.grade };
      if (res.question) return { ...prev, turns: [...prev.turns, { question: res.question }] };
      return prev;
    });
  useOnJobDone(job, apply);

  const step = async (next: Turn[]) => {
    setBusy(true);
    setError(null);
    setSaved({ turns: next, grade: null });
    try {
      apply(await explainBack({ skillId, turns: next }));
      clearAnswer();
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(false);
    }
  };
  const working = busy || job.pending;
  const shownError = error ?? (working ? null : job.error);

  const current = turns[turns.length - 1];
  const send = () => {
    if (!answer.trim() || !current || working) return;
    void step([...turns.slice(0, -1), { ...current, answer: answer.trim() }]);
  };

  if (!turns.length && !grade) {
    return (
      <div className="text-[14px]">
        {working ? (
          <Waiting />
        ) : (
          <button type="button" onClick={() => void step([])} className="font-mono text-[12px] text-faint hover:text-ink">
            {shownError ? 'try again' : `teach "${skillName}" to a junior`}
          </button>
        )}
        {shownError && <p className="mt-1 text-muted">{shownError}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3 text-[15px]">
      {turns.map((t, i) => (
        <div key={i}>
          <p className="text-ink">
            <span className="mr-2 font-mono text-[12px] text-faint">junior</span>
            {t.question}
          </p>
          {t.answer && <p className="mt-1 whitespace-pre-wrap text-muted">{t.answer}</p>}
        </div>
      ))}

      {grade ? (
        <div className="border-l border-line-strong pl-3">
          <p className="font-mono text-[12px] text-ink">{grade.pass ? 'passed · level 4' : 'not yet'}</p>
          <p className="mt-1 text-muted">{grade.feedback}</p>
          {grade.gaps.map((g, i) => (
            <p key={i} className="text-[14px] text-faint">
              - {g}
            </p>
          ))}
          <button type="button" onClick={() => setSaved({ turns: [], grade: null })} className="mt-1 font-mono text-[12px] text-faint hover:text-ink">
            again
          </button>
        </div>
      ) : working ? (
        <Waiting word={turns.every((t) => t.answer) || turns.length >= 3 ? 'grading' : 'thinking'} />
      ) : current?.answer ? (
        // The last answer was sent but no reply came back (closed tab, error).
        <button type="button" onClick={() => void step(turns)} className="font-mono text-[12px] text-faint hover:text-ink">
          try again
        </button>
      ) : (
        current &&
        !current.answer && (
          <div className="space-y-2">
            <textarea
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={3}
              maxLength={3000}
              placeholder="Your answer"
              className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[16px] leading-relaxed text-ink placeholder:text-faint focus:border-line-strong"
            />
            <button type="button" onClick={send} disabled={!answer.trim()} className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg active:scale-[0.97] disabled:opacity-30">
              send
            </button>
          </div>
        )
      )}
      {shownError && <p className="text-[14px] text-muted">{shownError}</p>}
    </div>
  );
}
