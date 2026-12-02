'use client';

import { useState } from 'react';

import Fold from '@/components/Fold';
import AnalogyBank from '@/components/explain/AnalogyBank';
import { Block, CopyWord, NodaLink, SectionTitle, WordPick } from '@/components/explain/bits';
import { AUDIENCES, CHECKLIST, framesFor, lensOf } from '@/lib/explain-playbook';
import { presetLink } from '@/lib/noda-link';
import type { AudienceLens, ExplainAudience, ExplainFrame } from '@/types/explain';

type Pick = ExplainAudience | 'all';
const PICKS: readonly { id: Pick; label: string }[] = [{ id: 'all', label: 'all' }, ...AUDIENCES];

function FrameBody({ f }: { f: ExplainFrame }) {
  return (
    <div className="space-y-5 border-l border-line pl-4">
      <p className="text-[14px] text-muted">{f.whenToUse}</p>
      <ol className="space-y-1 text-[15px] leading-[1.7] text-ink">
        {f.steps.map((s, i) => (
          <li key={s} className="flex gap-3">
            <span className="shrink-0 font-mono text-[12px] leading-[1.7rem] text-faint">{i + 1}</span>
            <span className="min-w-0">{s}</span>
          </li>
        ))}
      </ol>
      <Block label="template" text={f.template} />
      <div>
        <span className="font-mono text-[11px] tracking-[0.12em] text-faint">before</span>
        <p className="mt-1 whitespace-pre-wrap break-words text-[15px] leading-[1.7] text-muted">{f.badExample}</p>
      </div>
      <Block label="after" text={f.goodExample} />
    </div>
  );
}

function Lens({ lens }: { lens: AudienceLens }) {
  return (
    <div className="space-y-6">
      <div>
        <span className="font-mono text-[11px] tracking-[0.12em] text-faint">care about</span>
        <ul className="mt-1 space-y-1 text-[15px] leading-[1.7] text-ink">
          {lens.careAbout.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
      <Block label="lead with" text={lens.leadWith} />
      <div>
        <span className="font-mono text-[11px] tracking-[0.12em] text-faint">swap these words</span>
        <ul className="mt-1 text-[15px] leading-[1.7]">
          {lens.swaps.map((s) => (
            <li key={s.tech} className="group flex items-baseline gap-2 py-0.5">
              <span className="min-w-0 flex-1 break-words">
                <span className="text-muted">{s.tech}</span>
                <span className="px-2 text-faint" aria-label="becomes">
                  -&gt;
                </span>
                <span className="text-ink">{s.plain}</span>
              </span>
              <CopyWord text={s.plain} />
            </li>
          ))}
        </ul>
      </div>
      <Block label="written" text={lens.written} />
      <Block label="spoken, 15 seconds" text={lens.spoken} />
    </div>
  );
}

function Check() {
  const [on, setOn] = useState<boolean[]>(() => CHECKLIST.map(() => false));
  const all = on.every(Boolean);
  return (
    <div>
      <ul>
        {CHECKLIST.map((c, i) => (
          <li key={c}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on[i]}
              onClick={() => setOn(on.map((v, j) => (j === i ? !v : v)))}
              className="flex w-full items-baseline gap-3 py-1.5 text-left text-[15px] leading-[1.6]"
            >
              <span className={`relative top-[1px] size-2.5 shrink-0 rounded-[2px] border ${on[i] ? 'border-ink bg-ink' : 'border-line-strong'}`} aria-hidden />
              <span className={on[i] ? 'text-muted' : 'text-ink'}>{c}</span>
            </button>
          </li>
        ))}
      </ul>
      {on.some(Boolean) && (
        <div className="mt-2 flex items-baseline gap-4 font-mono text-[12px]">
          {all && <span className="font-medium text-ink">ready</span>}
          <button type="button" onClick={() => setOn(CHECKLIST.map(() => false))} className="text-faint transition-colors hover:text-ink active:text-ink">
            clear
          </button>
        </div>
      )}
    </div>
  );
}

export default function PlaybookTab() {
  const [who, setWho] = useState<Pick>('all');
  const frames = framesFor(who);
  return (
    <div className="space-y-12">
      <WordPick label="Audience" items={PICKS} value={who} onPick={setWho} />

      {who !== 'all' && (
        <section>
          <SectionTitle>lens</SectionTitle>
          <Lens lens={lensOf(who)} />
          <div className="mt-6">
            <NodaLink href={presetLink(who)} />
          </div>
        </section>
      )}

      <section>
        <SectionTitle>frames</SectionTitle>
        <div>
          {frames.map((f) => (
            <Fold key={f.id} title={f.name} meta={f.code}>
              <FrameBody f={f} />
            </Fold>
          ))}
        </div>
      </section>

      <section>
        <SectionTitle>analogy bank</SectionTitle>
        <AnalogyBank audience={who} />
      </section>

      <section>
        <SectionTitle>5-second check</SectionTitle>
        <Check />
      </section>
    </div>
  );
}
