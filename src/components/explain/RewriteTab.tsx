'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import { useUid } from '@/components/AuthGate';
import Fold from '@/components/Fold';
import Waiting from '@/components/Waiting';
import RewriteResult from '@/components/explain/RewriteResult';
import { SectionTitle, WordPick } from '@/components/explain/bits';
import { aiError, explainRewrite } from '@/lib/ai';
import { AUDIENCES } from '@/lib/explain-playbook';
import { findInternalData } from '@/lib/internal-data';
import { deleteRewrite, watchRewrites } from '@/lib/repo-explain';
import { stringStore } from '@/lib/store';
import type { ExplainAudience, ExplainChannel, ExplainRewriteDoc, ExplainRewriteResult } from '@/types/explain';

const CHANNELS: readonly { id: ExplainChannel; label: string }[] = [
  { id: 'slack', label: 'slack' },
  { id: 'email', label: 'email' },
  { id: 'call-script', label: 'call script' },
  { id: 'cr-risk', label: 'cr risk' },
];
const MAX = 2000;

// Kept per tab session, so switching tabs or pages does not lose the draft.
const draftStore = stringStore<string>('navi.explain.draft', '', (raw) => raw.slice(0, MAX), 'session');

const labelOf = (list: readonly { id: string; label: string }[], id: string) => list.find((x) => x.id === id)?.label ?? id;

function Past({ uid, r }: { uid: string; r: ExplainRewriteDoc }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-4 border-l border-line pl-4">
      <RewriteResult r={r} />
      <button
        type="button"
        onClick={() => (sure ? deleteRewrite(uid, r.id) : setSure(true))}
        className={`font-mono text-[12px] ${sure ? 'font-medium text-ink' : 'text-faint transition-colors hover:text-ink active:text-ink'}`}
      >
        {sure ? 'delete for good' : 'delete'}
      </button>
    </div>
  );
}

export default function RewriteTab() {
  const uid = useUid();
  const draft = useSyncExternalStore(draftStore.subscribe, draftStore.get, draftStore.getServer);
  const [audience, setAudience] = useState<ExplainAudience>('business');
  const [channel, setChannel] = useState<ExplainChannel>('slack');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<(ExplainRewriteResult & { id: string }) | null>(null);
  const [history, setHistory] = useState<ExplainRewriteDoc[]>([]);
  useEffect(() => watchRewrites(uid, setHistory), [uid]);

  // Checked while typing, so internal data never reaches the button.
  const leaks = findInternalData(draft);
  const tooShort = draft.trim().length < 10;

  const check = async () => {
    if (leaks.length || tooShort || busy) return;
    setBusy(true);
    setError(null);
    try {
      setResult(await explainRewrite({ draft: draft.trim(), audience, channel }));
    } catch (err) {
      setError(aiError(err));
    } finally {
      setBusy(false);
    }
  };

  const past = history.filter((h) => h.id !== result?.id);

  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <WordPick label="Who reads it" items={AUDIENCES} value={audience} onPick={setAudience} />
        <WordPick label="Channel" items={CHANNELS} value={channel} onPick={setChannel} />
        <textarea
          value={draft}
          onChange={(e) => draftStore.set(e.target.value.slice(0, MAX))}
          rows={8}
          maxLength={MAX}
          placeholder="Paste your draft. No internal hosts, IPs, account ids, card numbers or customer data."
          aria-label="Draft"
          className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[16px] leading-[1.6] text-ink placeholder:text-faint focus:border-line-strong"
        />
        {leaks.length > 0 && <p className="text-[14px] font-medium text-ink">Remove {leaks.join(', ')} first.</p>}
        <div className="flex items-baseline gap-5">
          {busy ? (
            <Waiting word="reading" />
          ) : (
            <button
              type="button"
              onClick={check}
              disabled={leaks.length > 0 || tooShort}
              className="rounded-md bg-ink px-4 py-1.5 text-[14px] text-bg transition-[opacity,transform] active:scale-[0.97] disabled:opacity-30"
            >
              check draft
            </button>
          )}
          <span className="font-mono text-[12px] text-faint tabular-nums">
            {draft.length}/{MAX}
          </span>
        </div>
        {error && <p className="text-[14px] font-medium text-ink">{error}</p>}
      </div>

      {result && (
        <section>
          <SectionTitle>result</SectionTitle>
          <RewriteResult r={result} />
        </section>
      )}

      {past.length > 0 && (
        <section>
          <SectionTitle>recent</SectionTitle>
          {past.map((h) => (
            <Fold key={h.id} title={h.oneLineLead} meta={`${labelOf(AUDIENCES, h.audience)} · ${labelOf(CHANNELS, h.channel)}`}>
              <Past uid={uid} r={h} />
            </Fold>
          ))}
        </section>
      )}
    </div>
  );
}
