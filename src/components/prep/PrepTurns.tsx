'use client';

import { useEffect, useRef, useState } from 'react';

import { mmss } from '@/components/prep/AnswerBox';
import PrepReviewBox from '@/components/prep/PrepReviewBox';
import { getTake, takeKey } from '@/lib/audio-store';
import type { PrepAttempt } from '@/types/prep';

/** Plays a recorded answer kept on this device. */
function Listen({ k }: { k: string }) {
  const [missing, setMissing] = useState(false);
  const playing = useRef<{ audio: HTMLAudioElement; url: string } | null>(null);
  const stop = () => {
    const p = playing.current;
    if (!p) return;
    p.audio.pause();
    URL.revokeObjectURL(p.url);
    playing.current = null;
  };
  // Stop and free the audio when the card closes.
  useEffect(() => stop, []);
  const play = async () => {
    stop();
    const take = await getTake(k);
    if (!take) {
      setMissing(true);
      return;
    }
    const url = URL.createObjectURL(take.blob);
    const audio = new Audio(url);
    playing.current = { audio, url };
    audio.onended = stop;
    audio.onerror = stop;
    void audio.play();
  };
  if (missing) return <span className="ml-2 font-mono text-[12px] text-faint">not on this device</span>;
  return (
    <button type="button" onClick={() => void play()} className="ml-2 font-mono text-[12px] text-faint hover:text-ink">
      listen
    </button>
  );
}

/** The answers and follow-ups of one try; reviews only when `withReview`. */
export default function PrepTurns({ attemptId, attempt, withReview }: { attemptId: string; attempt: PrepAttempt; withReview: boolean }) {
  return (
    <>
      <ol className="mt-5 space-y-3">
        {attempt.turns.map((t, i) =>
          i === 0 ? null : (
            <li key={i}>
              {t.role === 'probe' ? (
                <p className="text-ink">
                  <span className="mr-2 font-mono text-[12px] text-faint">and</span>
                  {t.text}
                </p>
              ) : (
                <>
                  <p className="whitespace-pre-wrap text-muted">{t.text}</p>
                  <p className="font-mono text-[12px] text-faint">
                    {t.seconds !== undefined && mmss(t.seconds)}
                    {t.wpm !== undefined && ` · ${t.wpm} wpm · ${t.fillers ?? 0} fillers`}
                    {t.wpm !== undefined && <Listen k={takeKey(attemptId, i)} />}
                  </p>
                  {withReview && t.review && <PrepReviewBox review={t.review} />}
                </>
              )}
            </li>
          ),
        )}
      </ol>
      {withReview && attempt.debate.length > 0 && (
        <ul className="mt-3 space-y-1 text-[14px]">
          {attempt.debate.map((d, i) => (
            <li key={i} className={d.by === 'me' ? 'text-muted' : 'text-ink'}>
              <span className="mr-2 font-mono text-[12px] text-faint">{d.by}</span>
              {d.text}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
