'use client';

import { useState } from 'react';

import Waiting from '@/components/Waiting';
import { SectionTitle, WordPick } from '@/components/explain/bits';
import { useDrills } from '@/hooks/useDrills';
import { useStartDrill } from '@/hooks/useStartDrill';
import { DRILL_TYPES, doneOfType, openLevels, typeLabel } from '@/lib/drills';
import { AUDIENCES } from '@/lib/explain-playbook';
import type { ExplainAudience } from '@/types/explain';
import type { DrillLevel } from '@/types/navi';

type Kind = 'explain-translate' | 'explain-pushback';
const KINDS: readonly { id: Kind; label: string }[] = DRILL_TYPES.filter((t) => t.type.startsWith('explain-')).map((t) => ({ id: t.type as Kind, label: t.label }));
const WHO: readonly { id: ExplainAudience | 'any'; label: string }[] = [{ id: 'any', label: 'any' }, ...AUDIENCES];
const LEVEL_LABELS: Record<DrillLevel, string> = { easy: 'easy', medium: 'medium', hard: 'hard' };

/** Starts an explain drill on the shared drill engine; it plays in /drill/play/ like any drill. */
export default function PracticeTab() {
  const drills = useDrills();
  const { start, busy, error } = useStartDrill();
  const [kind, setKind] = useState<Kind>('explain-translate');
  const [who, setWho] = useState<ExplainAudience | 'any'>('any');
  const [from, setFrom] = useState<string>('new');
  const [picked, setPicked] = useState<DrillLevel | null>(null);

  if (!drills) return <Waiting word="loading" />;

  const open = openLevels(doneOfType(drills, kind));
  const level = picked && open.includes(picked) ? picked : open[open.length - 1];
  // Done drills that are not explain drills: their situation is worth explaining.
  const recent = drills
    .filter((d) => d.status === 'done' && !d.type.startsWith('explain-'))
    .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    .slice(0, 5);
  const sources = [{ id: 'new', label: 'new situation' }, ...recent.map((d) => ({ id: d.id, label: d.topic || typeLabel(d.type) }))];

  const go = () =>
    start(kind, level, undefined, undefined, undefined, {
      ...(who !== 'any' ? { audience: who } : {}),
      ...(from !== 'new' ? { fromDrillId: from } : {}),
    });

  return (
    <div className="space-y-8">
      <section>
        <SectionTitle>drill</SectionTitle>
        <WordPick label="Drill" items={KINDS} value={kind} onPick={setKind} />
        <p className="mt-2 text-[14px] text-muted">{DRILL_TYPES.find((t) => t.type === kind)?.line}</p>
      </section>

      <section>
        <SectionTitle>who</SectionTitle>
        <WordPick label="Who" items={WHO} value={who} onPick={setWho} />
      </section>

      <section>
        <SectionTitle>from</SectionTitle>
        <ul>
          {sources.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                role="radio"
                aria-checked={from === s.id}
                onClick={() => setFrom(s.id)}
                className="flex w-full min-w-0 items-baseline gap-3 py-1.5 text-left text-[15px]"
              >
                <span className={`relative top-[-1px] size-[7px] shrink-0 rounded-full border ${from === s.id ? 'border-ink bg-ink' : 'border-line-strong'}`} aria-hidden />
                <span className={`min-w-0 truncate ${from === s.id ? 'text-ink' : 'text-muted'}`}>{s.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <SectionTitle>level</SectionTitle>
        <WordPick label="Level" items={open.map((l) => ({ id: l, label: LEVEL_LABELS[l] }))} value={level} onPick={setPicked} />
      </section>

      <div className="flex items-baseline gap-5">
        {busy ? (
          <Waiting word="writing" />
        ) : (
          <button type="button" onClick={go} className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg transition-[opacity,transform] active:scale-[0.97]">
            start
          </button>
        )}
      </div>
      {error && <p className="text-[14px] font-medium text-ink">{error}</p>}
    </div>
  );
}
