'use client';

import { useEffect, useState } from 'react';

import AnswerBox from '@/components/prep/AnswerBox';
import PrepTurns from '@/components/prep/PrepTurns';
import Waiting from '@/components/Waiting';
import { useNow } from '@/hooks/useNow';
import { useStartDrill } from '@/hooks/useStartDrill';
import { aiError, prepEnrich, type PrepAction } from '@/lib/ai';
import { useAiJob } from '@/lib/aiJobs';
import { dayOf } from '@/lib/day';
import { findInternalData } from '@/lib/internal-data';
import { MARK_SYMBOL, sendBlockers } from '@/lib/prep';
import { loadBlocklist } from '@/lib/prep-import';
import { patchPrepQuestion, watchPrepAttempts, type PrepAttemptDoc, type PrepQuestionDoc } from '@/lib/repo-prep';

/** Reads the question out loud, like an interviewer. */
export function speak(text: string): void {
  if (typeof speechSynthesis === 'undefined') return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  speechSynthesis.speak(u);
}

const BTN = 'rounded-md border border-line px-3 py-1 text-[14px] text-ink hover:border-line-strong disabled:opacity-30';

function Lines({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="mt-2">
      <span className="font-mono text-[12px] text-faint">{label}</span>
      <ul className="mt-0.5 list-disc pl-5 text-muted">
        {items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

/** One question: answer, review, follow-ups, a new try or a push back. */
export default function PrepCard({ uid, q, onClose }: { uid: string; q: PrepQuestionDoc; onClose: () => void }) {
  const [attempts, setAttempts] = useState<PrepAttemptDoc[] | null>(null);
  const [mode, setMode] = useState<PrepAction | null>(null);
  const [short, setShort] = useState(false);
  const [pins, setPins] = useState((q.pinned ?? []).join(', '));
  const [shown, setShown] = useState(false);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [showOld, setShowOld] = useState(false);
  const [blocklist] = useState(() => loadBlocklist(localStorage));
  const [context, setContext] = useState(q.context);
  const [error, setError] = useState<string | null>(null);
  const job = useAiJob(uid, `prepAnswer_${q.id}`);
  const enrichJob = useAiJob(uid, `prepEnrich_${q.id}`);
  const [enriching, setEnriching] = useState(false);
  const drill = useStartDrill();
  const busy = job.pending;
  const today = dayOf(useNow());
  const reverse = q.flow === 'reverse';

  const latest = attempts?.[0] ?? null;
  // A try from another day stays hidden: reading it first would make today's try warm.
  const oldTry = !!latest && latest.day !== today;
  const visible = latest && (!oldTry || showOld) ? latest : null;
  // No try today: the answer box is open from the start.
  const inputMode: PrepAction | null = mode ?? (reverse || (latest && !oldTry) ? null : latest ? 'again' : 'answer');

  useEffect(() => watchPrepAttempts(uid, q.id, setAttempts), [uid, q.id]);

  if (!attempts) return null;
  const lastTurn = visible?.turns[visible.turns.length - 1];
  const review = lastTurn?.role === 'a' ? lastTurn.review : undefined;

  const open = (m: PrepAction) => {
    setMode(m);
    setError(null);
  };

  // Seeing the keywords is a hint, so a try after that today is not cold.
  const openPins = () => {
    setPinsOpen(true);
    if (q.revealedDay !== today) void patchPrepQuestion(uid, q.id, { revealedDay: today });
  };

  const reveal = async () => {
    setShown(true);
    if (q.revealedDay !== today) void patchPrepQuestion(uid, q.id, { revealedDay: today });
    if (!q.intent && !reverse) {
      setEnriching(true);
      try {
        await prepEnrich({ qid: q.id });
      } catch (err) {
        setError(aiError(err));
      } finally {
        setEnriching(false);
      }
    }
  };

  const contextBlockers = sendBlockers(context, blocklist, findInternalData);
  const saveContext = () => {
    const clean = context.trim();
    if (clean === q.context || contextBlockers.length) return;
    void patchPrepQuestion(uid, q.id, { context: clean });
  };
  // Keywords, not sentences: short cues to glance at while answering.
  const pinList = [...new Set(pins.split(',').map((x) => x.trim().slice(0, 60)).filter(Boolean))].slice(0, 12);
  const pinBlockers = sendBlockers(pinList.join(' '), blocklist, findInternalData);
  const savePins = () => {
    const list = pinList;
    if (list.join(',') === (q.pinned ?? []).join(',') || pinBlockers.length) return;
    void patchPrepQuestion(uid, q.id, { pinned: list.length ? list : null });
  };
  const turnIndex = !visible || inputMode === 'answer' || inputMode === 'again' ? 1 : inputMode === 'deeper' ? visible.turns.length + 1 : visible.turns.length - 1;

  const prompt =
    inputMode === 'deeper' ? review?.nextProbe : inputMode === 'pushback' ? 'Why do you disagree?' : inputMode === 'rereview' ? 'Edit your last answer.' : null;

  return (
    <section className="mt-8 text-[15px]">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-ink">
          <span className="mr-2">{MARK_SYMBOL[q.mark]}</span>
          {q.text}
        </p>
        <span className="flex shrink-0 gap-3 font-mono text-[12px] text-faint">
          <button type="button" onClick={() => speak(q.text)} className="hover:text-ink">
            read
          </button>
          {/* Seed questions leave with the seed; manual and real ones are retired here. */}
          {q.origin !== 'seed' && (
            <button
              type="button"
              onClick={() => {
                void patchPrepQuestion(uid, q.id, { status: 'retired' });
                onClose();
              }}
              className="hover:text-ink"
            >
              retire
            </button>
          )}
          <button type="button" onClick={onClose} className="hover:text-ink">
            close
          </button>
        </span>
      </div>
      {q.flow === 'cv' && (
        <div className="mt-2 flex gap-3 font-mono text-[12px]">
          <button type="button" onClick={() => setShort(true)} className={short ? 'text-ink' : 'text-faint hover:text-ink'}>
            30 s
          </button>
          <button type="button" onClick={() => setShort(false)} className={!short ? 'text-ink' : 'text-faint hover:text-ink'}>
            2 min
          </button>
        </div>
      )}
      {q.status === 'stale' && <p className="mt-1 text-[14px] text-faint">CV line changed. Check your answer still fits.</p>}

      {shown || reverse ? (
        <div className="mt-3 text-[14px]">
          {!q.intent && (enriching || enrichJob.pending) && <Waiting word="loading" />}
          {q.intent && <p className="text-muted">{q.intent}</p>}
          <Lines label="good signs" items={q.goodSignals} />
          <Lines label="red flags" items={q.redFlags} />
          <Lines label="cover" items={q.checklist} />
          <Lines label="stories" items={q.stories} />
        </div>
      ) : (
        <button type="button" onClick={() => void reveal()} className="mt-2 font-mono text-[12px] text-faint hover:text-ink">
          why asked
        </button>
      )}

      {oldTry && !showOld && (
        <button
          type="button"
          onClick={() => {
            setShowOld(true);
            if (q.revealedDay !== today) void patchPrepQuestion(uid, q.id, { revealedDay: today });
          }}
          className="mt-2 ml-4 font-mono text-[12px] text-faint hover:text-ink"
        >
          last try
        </button>
      )}
      {visible && <PrepTurns attemptId={visible.id} attempt={visible} withReview />}

      {inputMode ? (
        <AnswerBox
          key={`${inputMode}-${visible?.id ?? 'new'}`}
          uid={uid}
          qid={q.id}
          flow={q.flow}
          action={inputMode}
          attemptId={visible?.id}
          prompt={prompt}
          initialText={inputMode === 'rereview' && lastTurn?.role === 'a' ? lastTurn.text : ''}
          pinned={pinsOpen ? q.pinned : null}
          short={short && inputMode !== 'deeper'}
          turnIndex={turnIndex}
          onDone={() => setMode(null)}
          onCancel={mode && !oldTry ? () => setMode(null) : undefined}
        />
      ) : (
        visible &&
        !oldTry &&
        !busy && (
          <div className="mt-5 flex flex-wrap gap-2">
            {review?.nextProbe && (
              <button type="button" className={BTN} onClick={() => open('deeper')}>
                deeper
              </button>
            )}
            <button type="button" className={BTN} onClick={() => open('again')}>
              again
            </button>
            {review && (
              <>
                <button type="button" className={BTN} onClick={() => open('pushback')}>
                  push back
                </button>
                <button type="button" className={BTN} onClick={() => open('rereview')}>
                  edit and re-review
                </button>
              </>
            )}
          </div>
        )
      )}
      {busy && !inputMode && <Waiting word="reviewing" />}
      {error && <p className="mt-3 text-[14px] text-muted">{error}</p>}

      {q.flow === 'scenario' && (
        <div className="mt-5 text-[14px]">
          {drill.busy ? (
            <Waiting word="preparing" />
          ) : (
            <button type="button" className={BTN} onClick={() => void drill.start(q.drillType ?? 'incident', 'medium', q.text.slice(0, 200), undefined, undefined, undefined, q.id)}>
              practice as {(q.drillType ?? 'incident').replaceAll('-', ' ')} drill
            </button>
          )}
          {drill.error && <span className="ml-3 text-muted">{drill.error}</span>}
        </div>
      )}

      {q.studyNote && q.studiedAt === null && (
        <p className="mt-5 text-[14px]">
          <span className="mr-2 font-mono text-[12px] text-faint">to study</span>
          <span className="text-muted">{q.studyNote}</span>
          <button type="button" onClick={() => void patchPrepQuestion(uid, q.id, { studiedAt: Date.now() })} className="ml-3 font-mono text-[12px] text-faint hover:text-ink">
            done
          </button>
        </p>
      )}

      {!reverse &&
        (pinsOpen ? (
          <label className="mt-6 block text-[14px]">
            <span className="font-mono text-[12px] text-faint">pin keywords</span>
            <input
              value={pins}
              onChange={(e) => setPins(e.target.value)}
              onBlur={savePins}
              placeholder="runsheet, 1-2 days, Dev/QE"
              className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-1.5 text-[15px] text-ink placeholder:text-faint"
            />
            {pinBlockers.length > 0 && <span className="text-ink">Not saved. Remove first: {pinBlockers.join(', ')}.</span>}
          </label>
        ) : (
          <button type="button" onClick={openPins} className="mt-6 block font-mono text-[12px] text-faint hover:text-ink">
            keywords
          </button>
        ))}
      {!reverse && (
        <label className="mt-4 block text-[14px]">
          <span className="font-mono text-[12px] text-faint">my context</span>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            onBlur={saveContext}
            rows={2}
            maxLength={2000}
            placeholder="Facts the coach should know. No internal names."
            className="mt-1 w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-faint"
          />
          {contextBlockers.length > 0 && <span className="text-ink">Not saved. Remove first: {contextBlockers.join(', ')}.</span>}
        </label>
      )}
    </section>
  );
}
