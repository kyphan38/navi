'use client';

import { useState } from 'react';

import { findInternalData } from '@/lib/internal-data';
import { setStatus } from '@/lib/prep';
import { parsePrepSeed, planImport, saveBlocklist, scanSeed } from '@/lib/prep-import';
import { applyImport, setPrepInterviewDate, setSetStatuses, type PrepQuestionDoc, type PrepSetDoc } from '@/lib/repo-prep';
import type { PrepSeed } from '@/types/prep';

type Plan = ReturnType<typeof planImport>;

/** Load the seed file made outside the app, and set each interview date. */
export default function PrepImport({ uid, questions, sets }: { uid: string; questions: PrepQuestionDoc[]; sets: PrepSetDoc[] }) {
  const [seed, setSeed] = useState<PrepSeed | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [hits, setHits] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const read = async (file: File | undefined) => {
    setSeed(null);
    setPlan(null);
    setHits([]);
    setMsg(null);
    if (!file) return;
    try {
      const parsed = parsePrepSeed(JSON.parse(await file.text()));
      const found = scanSeed(parsed, findInternalData);
      setHits(found);
      setSeed(parsed);
      if (!found.length) setPlan(planImport(parsed, questions, Date.now(), sets));
    } catch (err) {
      setMsg(err instanceof SyntaxError ? 'Not a JSON file.' : err instanceof Error ? err.message : 'Could not read the file.');
    }
  };

  const run = async () => {
    if (!seed || !plan) return;
    setBusy(true);
    try {
      // The blocklist stays on this device only.
      saveBlocklist(localStorage, seed.blocklist);
      await applyImport(uid, plan);
      setMsg('Imported.');
      setSeed(null);
      setPlan(null);
    } catch {
      setMsg('Import failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const c = plan?.counts;
  // Closed sets leave every list; here they can only be reopened, as paused (one active pack).
  const open = sets.filter((s) => setStatus(s) !== 'closed');
  const closed = sets.filter((s) => setStatus(s) === 'closed');
  return (
    <section className="mt-8 text-[15px]">
      <label className="block">
        <span className="font-mono text-[12px] tracking-[0.12em] text-faint">seed file</span>
        <input type="file" accept=".json,application/json" onChange={(e) => {
            const file = e.target.files?.[0];
            // Cleared so picking the same file again after a fix still fires.
            e.target.value = '';
            void read(file);
          }} className="mt-2 block text-[14px] text-muted" />
      </label>
      {hits.length > 0 && (
        <div className="mt-3 text-[14px] text-ink">
          <p>Fix these in the seed first:</p>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {hits.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </div>
      )}
      {c && (
        <div className="mt-3 flex flex-wrap items-center gap-4 text-[14px]">
          <span className="text-muted">
            {c.add} new · {c.stale} changed CV · {c.retire} removed · {c.revive} back · {c.keep} same
            {plan.setPlan.close.length > 0 && ` · closes ${plan.setPlan.close.map((x) => x.id).join(', ')}`}
          </span>
          <button type="button" disabled={busy} onClick={() => void run()} className="rounded-md bg-ink px-4 py-1.5 text-bg disabled:opacity-30">
            import
          </button>
        </div>
      )}
      {msg && <p className="mt-3 text-[14px] text-muted">{msg}</p>}

      {open.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-mono text-[12px] tracking-[0.12em] text-faint">interview dates</h2>
          <ul className="space-y-2">
            {open.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3">
                <span className="text-ink">{s.title}</span>
                <input
                  type="date"
                  value={s.interviewDate ?? ''}
                  onChange={(e) => void setPrepInterviewDate(uid, s.id, e.target.value || null)}
                  aria-label={`Interview date for ${s.title}`}
                  className="rounded-md border border-line bg-surface px-2 py-1 text-[14px] text-ink"
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {closed.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-mono text-[12px] tracking-[0.12em] text-faint">closed</h2>
          <ul className="space-y-2">
            {closed.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3">
                <span className="text-muted">{s.title}</span>
                <button
                  type="button"
                  onClick={() => void setSetStatuses(uid, [{ id: s.id, status: 'paused' }]).catch(() => setMsg('Could not save.'))}
                  className="font-mono text-[12px] text-faint hover:text-ink"
                >
                  reopen
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
