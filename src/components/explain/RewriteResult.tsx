'use client';

import { Block, CopyWord } from '@/components/explain/bits';
import type { ExplainRewriteResult } from '@/types/explain';

function Label({ children }: { children: string }) {
  return <span className="font-mono text-[11px] tracking-[0.12em] text-faint">{children}</span>;
}

/** One rewrite: lead, text to send, jargon that leaked, what the reader will ask, what is missing. */
export default function RewriteResult({ r }: { r: ExplainRewriteResult }) {
  return (
    <div className="space-y-6">
      <Block label="first line" text={r.oneLineLead} />
      <Block label="rewrite" text={r.rewrite} />

      {r.jargonLeaks.length > 0 && (
        <div>
          <Label>jargon leaks</Label>
          <ul className="mt-1">
            {r.jargonLeaks.map((l) => (
              <li key={l.term} className="py-1.5 text-[15px] leading-[1.7]">
                <span className="rounded-[4px] bg-wash px-1 font-medium text-ink">{l.term}</span>
                <span className="px-2 text-faint" aria-label="becomes">
                  -&gt;
                </span>
                <span className="text-ink">{l.swap}</span>
                <p className="text-[14px] text-muted">{l.why}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      {r.audienceWorries.length > 0 && (
        <div>
          <Label>what they will ask</Label>
          <ul className="mt-1 space-y-1 text-[15px] leading-[1.7] text-ink">
            {r.audienceWorries.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {r.missing.length > 0 && (
        <div>
          <Label>missing</Label>
          <ul className="mt-1 space-y-1 text-[15px] leading-[1.7] text-ink">
            {r.missing.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Works in the iOS home-screen app too, where a link to noda opens Safari. */}
      <CopyWord text={`${r.oneLineLead}\n\n${r.rewrite}`} label="copy for meeting" always />
    </div>
  );
}
