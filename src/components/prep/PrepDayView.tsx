'use client';

import { useEffect, useState } from 'react';

import { mmss } from '@/components/prep/AnswerBox';
import { speak } from '@/components/prep/PrepCard';
import PrepPack from '@/components/prep/PrepPack';
import { dayOf } from '@/lib/day';
import { findInternalData } from '@/lib/internal-data';
import { sendBlockers } from '@/lib/prep';
import { cheatSheet, planWarmup, readiness, type WarmStep } from '@/lib/prep-day';
import { loadBlocklist } from '@/lib/prep-import';
import { addRealQuestion, revealPrepQuestions, type PrepQuestionDoc, type PrepSetDoc } from '@/lib/repo-prep';
import { FLOWS, type Flow } from '@/types/prep';

const BTN = 'rounded-md border border-line px-3 py-1 text-[14px] text-ink hover:border-line-strong disabled:opacity-30';
// Real questions go after the seed ones in each flow.
const REAL_ORDER = 900;

function Title({ children }: { children: string }) {
  return <h2 className="mb-2 mt-8 font-mono text-[12px] tracking-[0.12em] text-faint">{children}</h2>;
}

/** Marks per flow, so the weak groups stand out. */
function Board({ questions, setId }: { questions: PrepQuestionDoc[]; setId: string }) {
  const rows = readiness(questions, setId);
  if (!rows.length) return null;
  return (
    <table className="w-full font-mono text-[13px]">
      <thead className="text-faint">
        <tr>
          <th className="pb-1 text-left font-normal" />
          <th className="pb-1 text-right font-normal">●</th>
          <th className="pb-1 text-right font-normal">◐</th>
          <th className="pb-1 text-right font-normal">◌</th>
          <th className="pb-1 text-right font-normal">○</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.flow} className={r.flow === 'all' ? 'border-t border-line text-ink' : 'text-muted'}>
            <td className="py-0.5">{r.flow}</td>
            <td className="text-right">{r.ready}</td>
            <td className="text-right">{r.almost}</td>
            <td className="text-right">{r.notYet}</td>
            <td className="text-right">{r.none}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The 15-minute warm-up: say each answer out loud with a timer. Nothing is sent or saved. */
function Warmup({ steps, onSheet }: { steps: WarmStep[]; onSheet: () => void }) {
  const [i, setI] = useState<number | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (i === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [i]);

  const go = (n: number | null) => {
    const at = Date.now();
    setI(n);
    setStartedAt(at);
    setNow(at);
    if (n !== null && steps[n]?.kind === 'sheet') onSheet();
  };

  if (i === null) {
    const total = steps.reduce((s, x) => s + x.seconds, 0);
    return (
      <button type="button" className={BTN} onClick={() => go(0)}>
        start warm-up · {Math.round(total / 60)} min
      </button>
    );
  }
  if (i >= steps.length) {
    return (
      <p className="text-muted">
        Done.
        <button type="button" onClick={() => go(null)} className="ml-3 font-mono text-[12px] text-faint hover:text-ink">
          again
        </button>
      </p>
    );
  }
  const step = steps[i];
  const left = step.seconds - Math.max(0, Math.round((now - startedAt) / 1000));
  return (
    <div>
      <p className="font-mono text-[12px] text-faint">
        {i + 1} of {steps.length} · {step.kind}
      </p>
      <p className="mt-2 text-ink">
        {step.text}
        {step.kind !== 'sheet' && (
          <button type="button" onClick={() => speak(step.text)} className="ml-3 font-mono text-[12px] text-faint hover:text-ink">
            read
          </button>
        )}
      </p>
      <div className="mt-3 flex items-center gap-4">
        <button type="button" className={BTN} onClick={() => go(i + 1)}>
          next
        </button>
        <span className={`font-mono text-[12px] ${left < 0 ? 'text-ink' : 'text-faint'}`}>{left < 0 ? `+${mmss(-left)}` : mmss(left)}</span>
      </div>
    </div>
  );
}

/** Saves a question from a real interview, to practise like the others. */
function RealLog({ uid, setId, questions }: { uid: string; setId: string; questions: PrepQuestionDoc[] }) {
  const [text, setText] = useState('');
  const [flow, setFlow] = useState<Flow>('sre-core');
  const [blocklist] = useState(() => loadBlocklist(localStorage));
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const clean = text.trim().replace(/\s+/g, ' ').slice(0, 1000);
  const blockers = sendBlockers(clean, blocklist, findInternalData);
  const order = REAL_ORDER + questions.filter((q) => q.setId === setId && q.origin === 'real').length;

  const add = async () => {
    if (!clean || blockers.length) return;
    setBusy(true);
    setError(null);
    try {
      await addRealQuestion(uid, setId, flow, clean, order);
      setText('');
      setAdded(added + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="text-[14px]">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={2}
        maxLength={1000}
        placeholder="A question they asked. No internal names."
        aria-label="Real interview question"
        className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[15px] text-ink placeholder:text-faint"
      />
      {blockers.length > 0 && <p className="text-ink">Remove first: {blockers.join(', ')}.</p>}
      {/* Without the seed's blocklist only the generic checks run. */}
      {blocklist.length === 0 && <p className="text-faint">No blocklist on this device. Import the seed here first.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <select
          value={flow}
          onChange={(e) => setFlow(e.target.value as Flow)}
          aria-label="Group"
          className="rounded-md border border-line bg-surface px-2 py-1 font-mono text-[13px] text-ink"
        >
          {FLOWS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        <button type="button" className={BTN} disabled={busy || !clean || blockers.length > 0} onClick={() => void add()}>
          add
        </button>
        {added > 0 && <span className="font-mono text-[12px] text-faint">{added} added</span>}
      </div>
      {error && <p className="mt-2 text-muted">{error}</p>}
    </div>
  );
}

/**
 * Interview day: readiness by group, the morning warm-up, a printable cheat sheet and a log
 * for questions from the real interview. Only the cheat sheet prints.
 */
export default function PrepDayView({ uid, questions, setId, sets, facts }: { uid: string; questions: PrepQuestionDoc[]; setId: string; sets: PrepSetDoc[]; facts: string[] }) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const set = sets.find((s) => s.id === setId);
  const jd = set?.jd ?? null;
  const sheet = cheatSheet(questions, setId, facts);
  const steps = planWarmup(questions, setId);

  // The sheet shows every keyword, like the keywords button, so tries later today are not cold.
  const openSheet = () => {
    setSheetOpen(true);
    const today = dayOf(Date.now());
    const withCues = new Set(sheet.sections.flatMap((s) => s.items.filter((it) => it.cues.length > 0).map((it) => it.id)));
    const ids = questions.filter((q) => withCues.has(q.id) && q.revealedDay !== today).map((q) => q.id);
    if (ids.length) void revealPrepQuestions(uid, ids, today).catch(() => undefined);
  };

  return (
    <div className="text-[15px]">
      {set && <PrepPack uid={uid} set={set} sets={sets} questions={questions} />}
      <div className="print:hidden">
        <Title>ready</Title>
        <Board questions={questions} setId={setId} />
        <Title>warm-up</Title>
        <Warmup steps={steps} onSheet={openSheet} />
        <Title>cheat sheet</Title>
        <div className="flex gap-3">
          <button type="button" className={BTN} onClick={() => (sheetOpen ? setSheetOpen(false) : openSheet())}>
            {sheetOpen ? 'hide' : 'show'}
          </button>
          {sheetOpen && (
            <button type="button" className={BTN} onClick={() => window.print()}>
              print
            </button>
          )}
        </div>
      </div>

      {sheetOpen && (
        <div className="mt-4 text-[14px] print:mt-0 print:text-[11px]">
          {jd && (
            <>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">
                {jd.company} · {jd.role}
              </h3>
              <ul className="list-disc pl-5 text-muted">
                {jd.brief.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </>
          )}
          {sheet.facts.length > 0 && (
            <>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">facts</h3>
              <ul className="list-disc pl-5 text-muted">
                {sheet.facts.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            </>
          )}
          {sheet.stories.length > 0 && (
            <>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">stories</h3>
              <p className="text-muted">{sheet.stories.join(' · ')}</p>
            </>
          )}
          {sheet.sections.map((s) => (
            <div key={s.flow}>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">{s.flow}</h3>
              <ul className="space-y-1">
                {s.items.map((it) => (
                  <li key={it.id} className="break-inside-avoid">
                    <span className="text-ink">{it.text}</span>
                    {it.cues.length > 0 && <span className="block font-mono text-[12px] text-muted print:text-[10px]">{it.cues.join(' · ')}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {sheet.weak.length > 0 && (
            <>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">still weak</h3>
              <ul className="list-disc pl-5 text-muted">
                {sheet.weak.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </>
          )}
          {sheet.askBack.length > 0 && (
            <>
              <h3 className="mt-4 break-after-avoid font-mono text-[12px] text-faint print:text-[10px]">ask them</h3>
              <ul className="list-disc pl-5 text-muted">
                {sheet.askBack.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}

      <div className="print:hidden">
        <Title>after the interview</Title>
        <RealLog uid={uid} setId={setId} questions={questions} />
      </div>
    </div>
  );
}
