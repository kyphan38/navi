'use client';

import { useEffect, useState } from 'react';

import Waiting from '@/components/Waiting';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder';
import { aiError, prepAnswer, prepSave, prepVoice, type PrepAction, type PrepVoiceResult } from '@/lib/ai';
import { isSilent } from '@/lib/audio-silence';
import { saveTake, takeKey } from '@/lib/audio-store';
import { dayOf } from '@/lib/day';
import { findInternalData } from '@/lib/internal-data';
import { FLOW_TIME_SEC, sendBlockers } from '@/lib/prep';
import { loadBlocklist } from '@/lib/prep-import';
import type { Flow } from '@/types/prep';

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const SHORT_SEC = 30;
const VOICE: PrepAction[] = ['answer', 'again', 'deeper', 'rereview'];
// Base64 adds a third; the server takes up to 8 MB of base64.
const MAX_AUDIO_BYTES = 5_900_000;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

type Pending = PrepVoiceResult & { blob: Blob; mime: string; seconds: number };

/**
 * The answer input for one step: typed (or dictated) text, or a recording that Gemini
 * transcribes and reviews. A clean recording is saved at once, so its review is never seen
 * before the try counts. One with blocked words waits, without its review, to be edited and
 * sent as text. The audio itself stays on this device for listen-back.
 */
export default function AnswerBox(props: {
  uid: string;
  qid: string;
  flow: Flow;
  action: PrepAction;
  attemptId?: string;
  mockId?: string;
  prompt?: string | null;
  initialText?: string;
  pinned: string[] | null;
  short?: boolean;
  turnIndex: number; // index of the answer turn in the try, for the listen-back key
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { qid, flow, action, attemptId, mockId, short, turnIndex, onDone, onCancel } = props;
  const [text, setText] = useState(props.initialText ?? '');
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const [blocklist] = useState(() => loadBlocklist(localStorage));
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rec = useVoiceRecorder();
  const limit = short ? SHORT_SEC : FLOW_TIME_SEC[flow];
  const timed = action !== 'pushback' && action !== 'rereview' && limit > 0;
  const canVoice = VOICE.includes(action);

  useEffect(() => {
    if (!timed || pending) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [timed, pending]);

  const elapsed = rec.status === 'recording' ? Math.round(rec.elapsedMs / 1000) : Math.max(0, Math.round((now - startedAt) / 1000));
  const blockers = sendBlockers(text, blocklist, findInternalData);
  const edited = !!pending && text.trim() !== pending.transcript;
  const base = {
    action,
    qid,
    ...(attemptId && action !== 'answer' && action !== 'again' ? { attemptId } : {}),
    ...(short ? { short: true } : {}),
    ...(mockId && (action === 'answer' || action === 'again') ? { mockId } : {}),
  };

  const run = async (word: string, fn: () => Promise<void>) => {
    setBusy(word);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(null);
    }
  };

  const sendText = () =>
    run('reviewing', async () => {
      await prepAnswer({ ...base, text: text.trim(), ...(timed && !pending ? { seconds: elapsed } : {}), ...(pending ? { seconds: pending.seconds } : {}), today: dayOf(Date.now()) });
      onDone();
    });

  const store = async (p: Pending) => {
    const { attemptId: id } = await prepSave({ ...base, save: true, text: p.transcript, review: p.review, seconds: p.seconds, today: dayOf(Date.now()) });
    // Listen-back stays on this device only.
    await saveTake({ key: takeKey(id, turnIndex), blob: p.blob, mime: p.mime, transcript: p.transcript, seconds: p.seconds });
    onDone();
  };

  // The review too: it can quote words from the answer, and the blocklist is only here.
  const reviewWords = (r: Pending['review']) =>
    [...r.hits, ...r.misses, ...r.honesty, ...r.fix, ...r.improved, ...r.stillMissing, ...r.outline, ...r.language, r.keep, r.nextProbe ?? '', r.study ?? ''].join('\n');
  const hitsOf = (p: Pending) => [...new Set([...p.internal, ...sendBlockers(`${p.transcript}\n${reviewWords(p.review)}`, blocklist, findInternalData)])];

  const record = async () => {
    setError(null);
    if (rec.status === 'idle') {
      setStartedAt(Date.now());
      await rec.start();
      return;
    }
    const seconds = Math.max(1, Math.round(rec.elapsedMs / 1000));
    const blob = await rec.stop();
    if (!blob) return;
    await run('listening', async () => {
      if (blob.size > MAX_AUDIO_BYTES) throw Object.assign(new Error('big'), { code: 'failed-precondition', message: 'The recording is too long. Try a shorter answer.' });
      if (await isSilent(blob)) throw Object.assign(new Error('silent'), { code: 'failed-precondition', message: 'No speech heard. Try again.' });
      const res = await prepVoice({ ...base, audio: await toBase64(blob), mime: blob.type, seconds, today: dayOf(Date.now()) });
      const p: Pending = { ...res, blob, mime: blob.type, seconds };
      setPending(p);
      setText(res.transcript);
      if (hitsOf(p).length === 0) {
        setBusy('saving');
        await store(p);
      }
    });
  };

  // Only after a failed auto-save.
  const save = () => pending && run('saving', () => store(pending));

  const hits = pending ? hitsOf(pending) : [];

  return (
    <div className="mt-5">
      {props.prompt && <p className="text-ink">{props.prompt}</p>}
      {props.pinned && props.pinned.length > 0 && <p className="mt-1 font-mono text-[12px] text-faint">{props.pinned.join(' · ')}</p>}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        maxLength={6000}
        placeholder={canVoice ? 'Record, or type with dictation.' : 'Type your reply.'}
        aria-label="Your answer"
        disabled={rec.status !== 'idle'}
        className="mt-2 w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[16px] leading-relaxed text-ink placeholder:text-faint focus:border-line-strong"
      />
      {blockers.length > 0 && <p className="text-[14px] text-ink">Remove first: {blockers.join(', ')}.</p>}
      {pending && hits.length > 0 && <p className="text-[14px] text-ink">Not saved: the transcript has {hits.join(', ')}. Edit it and send as text.</p>}
      {pending?.numbers && (
        <p className="mt-1 font-mono text-[12px] text-faint">
          {mmss(pending.seconds)} · {pending.numbers.wpm} wpm · {pending.numbers.fillers} fillers
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-4">
        {busy ? (
          <Waiting word={busy} />
        ) : (
          <>
            {pending && !edited && hits.length === 0 ? (
              <button type="button" onClick={() => void save()} className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg">
                save
              </button>
            ) : (
              rec.status === 'idle' && (
                <button
                  type="button"
                  onClick={() => void sendText()}
                  disabled={!text.trim() || blockers.length > 0}
                  className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg disabled:opacity-30"
                >
                  {pending ? 'send edited' : 'send'}
                </button>
              )
            )}
            {canVoice && !pending && (
              <button type="button" onClick={() => void record()} disabled={rec.status === 'starting'} className="rounded-md border border-line px-3 py-1 text-[14px] text-ink">
                {rec.status === 'idle' ? 'record' : 'stop'}
              </button>
            )}
            {rec.status !== 'idle' && (
              <button type="button" onClick={rec.cancel} className="font-mono text-[12px] text-faint hover:text-ink">
                drop
              </button>
            )}
            {rec.limitReached && <span className="text-[14px] text-ink">Time is up. Stop to send.</span>}
            {pending && (
              <button
                type="button"
                onClick={() => {
                  setPending(null);
                  setText('');
                }}
                className="font-mono text-[12px] text-faint hover:text-ink"
              >
                record again
              </button>
            )}
          </>
        )}
        {timed && !pending && (
          <span className={`font-mono text-[12px] ${elapsed > limit ? 'text-ink' : 'text-faint'}`}>
            {rec.status === 'recording' && 'rec '}
            {mmss(elapsed)} / {mmss(limit)}
          </span>
        )}
        {onCancel && !busy && rec.status === 'idle' && (
          <button type="button" onClick={onCancel} className="font-mono text-[12px] text-faint hover:text-ink">
            cancel
          </button>
        )}
      </div>
      {(error || rec.error) && <p className="mt-2 text-[14px] text-muted">{error ?? rec.error}</p>}
    </div>
  );
}
