'use client';

import { useEffect, useState } from 'react';

import { readSessionState, writeSessionState } from '@/lib/draftStorage';

/** Time a hard round should take. */
const ROUND_SECONDS = 5 * 60;

/**
 * Hard drills only: time left for this round, as plain numbers (DESIGN.md: no
 * blinking). Past zero it just says "over"; nothing is stopped.
 */
export default function RoundTimer({ storageKey }: { storageKey?: string }) {
  // The start time lives in this tab's session, so a reload does not reset the clock.
  const [startedAt] = useState(() => {
    const saved = storageKey ? readSessionState<number>(storageKey) : null;
    if (typeof saved === 'number') return saved;
    const at = Date.now();
    if (storageKey) writeSessionState(storageKey, at);
    return at;
  });
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = ROUND_SECONDS - Math.floor((now - startedAt) / 1000);
  return (
    <span className="font-mono text-[12px] text-faint tabular-nums" aria-label="Time left for this round">
      {left > 0 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : 'over'}
    </span>
  );
}
