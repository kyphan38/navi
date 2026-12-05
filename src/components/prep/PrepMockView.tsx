'use client';

import { useEffect, useState } from 'react';

import AnswerBox from '@/components/prep/AnswerBox';
import { speak } from '@/components/prep/PrepCard';
import PrepTurns from '@/components/prep/PrepTurns';
import Waiting from '@/components/Waiting';
import { aiError, prepMockFinish, prepMockStart } from '@/lib/ai';
import { useAiJob } from '@/lib/aiJobs';
import { MOCK_MINUTES, planMock } from '@/lib/prep-mock';
import { watchMockAttempts, watchPrepMocks, type PrepAttemptDoc, type PrepMockDoc, type PrepQuestionDoc, type PrepSetDoc } from '@/lib/repo-prep';

const BTN = 'rounded-md border border-line px-3 py-1 text-[14px] text-ink hover:border-line-strong disabled:opacity-30';
// In a mock, like a real interview: one follow-up at most per question.
const MOCK_PROBES = 1;

/** One mock run: questions in order, reviews hidden until the end. */
function Run({ uid, mock, questions, onFinish }: { uid: string; mock: PrepMockDoc; questions: PrepQuestionDoc[]; onFinish: () => void }) {
  const [attempts, setAttempts] = useState<PrepAttemptDoc[]>([]);
  const [moved, setMoved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const finishJob = useAiJob(uid, `prepMockFinish_${mock.id}`);
  useEffect(() => watchMockAttempts(uid, mock.id, setAttempts), [uid, mock.id]);

  const byQ = new Map(attempts.map((a) => [a.qid, a]));
  const done = mock.status === 'done';
  // Questions before the last answered one were passed, also after a reload.
  const lastAnswered = mock.qids.reduce((n, id, i) => (byQ.has(id) ? i : n), -1);
  const passed = (id: string, i: number) => i < lastAnswered || moved.includes(id);
  // The current question: the first one not answered, or answered with a follow-up still open.
  const current = done ? null : (mock.qids.find((id, i) => !passed(id, i)) ?? null);
  const q = current ? questions.find((x) => x.id === current) : undefined;
  const attempt = current ? byQ.get(current) : undefined;
  const last = attempt?.turns[attempt.turns.length - 1];
  const probes = attempt?.turns.filter((t) => t.role === 'probe').length ?? 0;
  const followUp = attempt && last?.role === 'a' && last.review?.nextProbe && probes < MOCK_PROBES ? last.review.nextProbe : null;
  const answered = mock.qids.filter((id) => byQ.has(id)).length;

  const finish = async () => {
    setBusy(true);
    setError(null);
    // Keep this mock open when it stops being the active one.
    onFinish();
    try {
      await prepMockFinish({ id: mock.id });
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="mt-6">
        {mock.summary && (
          <div className="text-[15px]">
            <p className="text-ink">{mock.summary.overall}</p>
            <ul className="mt-2 list-disc pl-5 text-muted">
              {mock.summary.practise.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        {mock.qids.map((id, i) => {
          const a = byQ.get(id);
          const text = questions.find((x) => x.id === id)?.text ?? '';
          return (
            <div key={id} className="mt-6">
              <p className="text-ink">
                <span className="mr-2 font-mono text-[12px] text-faint">{i + 1}.</span>
                {text}
                {id === mock.curveball && <span className="ml-2 font-mono text-[12px] text-faint">curveball</span>}
              </p>
              {a ? <PrepTurns attemptId={a.id} attempt={a} withReview /> : <p className="text-[14px] text-faint">Not answered.</p>}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mt-6 text-[15px]">
      <p className="font-mono text-[12px] text-faint">
        {answered} of {mock.qids.length} · {mock.minutes} min
      </p>
      {q ? (
        <>
          <p className="mt-3 text-ink">
            {q.text}
            <button type="button" onClick={() => speak(q.text)} className="ml-3 font-mono text-[12px] text-faint hover:text-ink">
              read
            </button>
          </p>
          {attempt && <PrepTurns attemptId={attempt.id} attempt={attempt} withReview={false} />}
          {!attempt ? (
            <AnswerBox key={`${q.id}-a`} uid={uid} qid={q.id} flow={q.flow} action="answer" mockId={mock.id} pinned={null} turnIndex={1} onDone={() => undefined} />
          ) : followUp ? (
            <>
              <AnswerBox
                key={`${q.id}-d`}
                uid={uid}
                qid={q.id}
                flow={q.flow}
                action="deeper"
                attemptId={attempt.id}
                prompt={followUp}
                pinned={null}
                turnIndex={attempt.turns.length + 1}
                onDone={() => undefined}
              />
              <button type="button" className={`${BTN} mt-3`} onClick={() => setMoved([...moved, q.id])}>
                skip follow-up
              </button>
            </>
          ) : (
            <button type="button" className={`${BTN} mt-4`} onClick={() => setMoved([...moved, q.id])}>
              next question
            </button>
          )}
        </>
      ) : (
        <p className="mt-3 text-muted">All questions done.</p>
      )}
      <div className="mt-8">
        {busy || finishJob.pending ? (
          <Waiting word="scoring" />
        ) : (
          <button type="button" className={BTN} disabled={answered === 0} onClick={() => void finish()}>
            finish mock
          </button>
        )}
        {error && <p className="mt-2 text-[14px] text-muted">{error}</p>}
      </div>
    </div>
  );
}

/** Start a timed mock on one set, or open the running one and past results. */
/** `questions` includes retired ones, so a past mock still shows their text. */
export default function PrepMockView({ uid, questions, sets }: { uid: string; questions: PrepQuestionDoc[]; sets: PrepSetDoc[] }) {
  const [mocks, setMocks] = useState<PrepMockDoc[] | null>(null);
  const [setId, setSetId] = useState<string | null>(null);
  const [minutes, setMinutes] = useState<(typeof MOCK_MINUTES)[number]>(30);
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startJob = useAiJob(uid, 'prepMockStart');
  useEffect(() => watchPrepMocks(uid, setMocks), [uid]);
  if (!mocks) return null;

  const active = mocks.find((m) => m.status === 'active') ?? null;
  const shown = active ?? mocks.find((m) => m.id === openId) ?? null;
  const current = setId ?? sets.find((s) => s.target === 'internal')?.id ?? sets[0]?.id ?? null;

  const start = async () => {
    if (!current) return;
    const qids = planMock(questions, current, minutes);
    if (!qids.length) return setError('No questions in this set.');
    setBusy(true);
    setError(null);
    try {
      await prepMockStart({ setId: current, qids, minutes });
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(false);
    }
  };

  if (shown) {
    return (
      <>
        {!active && (
          <button type="button" onClick={() => setOpenId(null)} className="mt-6 font-mono text-[12px] text-faint hover:text-ink">
            back
          </button>
        )}
        <Run key={shown.id} uid={uid} mock={shown} questions={questions} onFinish={() => setOpenId(shown.id)} />
      </>
    );
  }

  return (
    <div className="mt-6 text-[15px]">
      <div className="flex flex-wrap gap-3 text-[14px]">
        {sets.map((s) => (
          <button key={s.id} type="button" onClick={() => setSetId(s.id)} className={s.id === current ? 'text-ink' : 'text-faint hover:text-ink'}>
            {s.title}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-3 font-mono text-[13px]">
        {MOCK_MINUTES.map((m) => (
          <button key={m} type="button" onClick={() => setMinutes(m)} className={m === minutes ? 'text-ink' : 'text-faint hover:text-ink'}>
            {m} min
          </button>
        ))}
      </div>
      <div className="mt-4">
        {busy || startJob.pending ? (
          <Waiting word="preparing" />
        ) : (
          <button type="button" onClick={() => void start()} disabled={!current} className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg disabled:opacity-30">
            start mock
          </button>
        )}
        {error && <p className="mt-2 text-[14px] text-muted">{error}</p>}
      </div>
      {mocks.length > 0 && (
        <ul className="mt-8 space-y-2 text-[14px]">
          {mocks.slice(0, 10).map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => setOpenId(m.id)} className="text-left hover:text-muted">
                <span className="font-mono text-[12px] text-faint">{new Date(m.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
                <span className="ml-3 text-ink">{sets.find((s) => s.id === m.setId)?.title ?? m.setId}</span>
                <span className="ml-3 text-muted">{m.summary?.overall.slice(0, 80) ?? 'no summary'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
