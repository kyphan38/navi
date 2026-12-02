'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import AnswerBox from '@/components/AnswerBox';
import { useUid } from '@/components/AuthGate';
import Debrief from '@/components/Debrief';
import { DrillLog } from '@/components/DrillLog';
import PageHead from '@/components/PageHead';
import RoundTimer from '@/components/RoundTimer';
import { useAiJob } from '@/lib/aiJobs';
import { clearLocalDraft, naviDraftKey } from '@/lib/draftStorage';
import Waiting from '@/components/Waiting';
import { aiError, answerDrill, finishDrill } from '@/lib/ai';
import { ROUNDS, typeLabel } from '@/lib/drills';
import { dropDrill, watchDrill, type DrillDoc } from '@/lib/repo';
import LoopLine from '@/components/LoopLine';

export default function DrillPlay() {
  const uid = useUid();
  const router = useRouter();
  const id = useSearchParams().get('id') ?? '';
  const [drill, setDrill] = useState<DrillDoc | null | undefined>(undefined);
  const [localBusy, setBusy] = useState<'answer' | 'finish' | null>(null);
  const answerJob = useAiJob(uid, id ? `drillAnswer_${id}` : null);
  const finishJob = useAiJob(uid, id ? `drillFinish_${id}` : null);
  // A call still running on the server after a reload keeps the wait line and blocks a second send.
  const busy = localBusy ?? (finishJob.pending ? 'finish' : answerJob.pending ? 'answer' : null);
  // The answer being sent, shown in the log until the server saves it.
  const [pending, setPending] = useState<{ round: number; text: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const roundKey = (drillId: string, round: number) => naviDraftKey(uid, `drill.${drillId}.${round}`);

  useEffect(() => (id ? watchDrill(uid, id, setDrill) : undefined), [uid, id]);

  if (!id || drill === null) {
    return (
      <main className="column">
        <PageHead title="drill" />
        <p className="mt-8 text-[15px] text-muted">
          Drill not found.{' '}
          <Link href="/drill/" className="text-faint hover:text-ink">
            back
          </Link>
        </p>
      </main>
    );
  }
  if (drill === undefined) return <main className="column" />;

  const total = ROUNDS[drill.level];
  const answered = drill.rounds.filter((r) => r.answer).length;
  const current = drill.rounds[drill.rounds.length - 1];
  const needsScore = drill.status === 'active' && answered >= total;

  const finish = async () => {
    setBusy('finish');
    setError(null);
    try {
      await finishDrill({ drillId: drill.id });
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(null);
    }
  };

  const send = async (answer: string) => {
    setBusy('answer');
    setPending({ round: drill.rounds.length, text: answer });
    setError(null);
    try {
      const { done } = await answerDrill({ drillId: drill.id, answer });
      clearLocalDraft(roundKey(drill.id, drill.rounds.length));
      if (done) {
        await finish();
        return;
      }
    } catch (err) {
      setError(aiError(err));
      setPending(null);
    }
    setBusy(null);
  };

  const drop = () => {
    dropDrill(uid, drill.id);
    router.push('/drill/');
  };

  // Show the sent answer at once; the snapshot replaces it when the server saves it.
  const shown =
    pending && pending.round === drill.rounds.length && current && !current.answer
      ? { ...drill, rounds: [...drill.rounds.slice(0, -1), { ...current, answer: pending.text }] }
      : drill;

  const meta =
    drill.status === 'active' ? `${Math.min(answered + 1, total)}/${total}` : drill.status === 'dropped' ? 'dropped' : `${total}/${total}`;

  return (
    <main className="column">
      <PageHead title={`${typeLabel(drill.type)} · ${drill.level}`} meta={meta} />
      <LoopLine />
      <div className="mt-1 flex items-baseline justify-between gap-4">
        <p className="min-w-0 truncate text-[14px] text-faint">{drill.topic}</p>
        <div className="flex shrink-0 gap-4 font-mono text-[12px] text-faint">
          {drill.status === 'active' && !busy && (
            <button type="button" onClick={drop} className="hover:text-ink">
              drop
            </button>
          )}
          <Link href="/drill/" className="hover:text-ink">
            back
          </Link>
        </div>
      </div>

      {drill.status === 'done' ? (
        <Debrief drill={drill} />
      ) : (
        <div className="mt-8">
          <DrillLog drill={shown} />
          {drill.status === 'active' && (
            <div className="mt-6 pl-[3.75rem]">
              {busy ? (
                <Waiting word={busy === 'finish' ? 'scoring' : 'thinking'} />
              ) : needsScore ? (
                <button type="button" onClick={() => void finish()} className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg active:scale-[0.97]">
                  score it
                </button>
              ) : current && !current.answer ? (
                // key: a fresh box (no old pick or text) for each round
                <div key={drill.rounds.length}>
                  {drill.level === 'hard' && (
                    <div className="mb-2">
                      <RoundTimer storageKey={roundKey(drill.id, drill.rounds.length) + '.timer'} />
                    </div>
                  )}
                  <AnswerBox round={current} busy={busy !== null} onSend={(a) => void send(a)} draftKey={roundKey(drill.id, drill.rounds.length)} />
                </div>
              ) : null}
              {error && (
                <p role="alert" className="mt-3 text-[14px] text-muted">
                  {error}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </main>
  );
}
