'use client';

import { useEffect, useState } from 'react';

import { useUid } from '@/components/AuthGate';
import PageHead from '@/components/PageHead';
import PrepCard from '@/components/prep/PrepCard';
import PrepDayView from '@/components/prep/PrepDayView';
import PrepImport from '@/components/prep/PrepImport';
import PrepMockView from '@/components/prep/PrepMockView';
import { useNow } from '@/hooks/useNow';
import { pruneTakes } from '@/lib/audio-store';
import { DEFAULT_INTERNAL_SHARE, INTERNAL_SHARES, MARK_SYMBOL, prepQueue, setStatus, sortFlow } from '@/lib/prep';
import { setInternalShare, watchPrepQuestions, watchPrepSets, watchPrepSettings, watchPrepSource, type PrepQuestionDoc, type PrepSetDoc } from '@/lib/repo-prep';
import { FLOWS, type PrepSettings, type PrepSource } from '@/types/prep';

type View = 'today' | 'flow' | 'cv' | 'mock' | 'day' | 'import';
const VIEWS: View[] = ['today', 'flow', 'cv', 'mock', 'day', 'import'];
// Recordings for listen-back stay on the device for 30 days.
const KEEP_TAKES_MS = 30 * 86_400_000;

function Title({ children }: { children: string }) {
  return <h2 className="mb-2 mt-6 font-mono text-[12px] tracking-[0.12em] text-faint">{children}</h2>;
}

function Row({ q, onOpen }: { q: PrepQuestionDoc; onOpen: (id: string) => void }) {
  return (
    <li>
      <button type="button" onClick={() => onOpen(q.id)} className="flex gap-2 text-left hover:text-muted">
        <span aria-label={q.mark} className="w-4 shrink-0 text-faint">
          {MARK_SYMBOL[q.mark]}
        </span>
        <span className="text-ink">
          {q.text}
          {q.status === 'stale' && <span className="ml-2 font-mono text-[12px] text-faint">cv changed</span>}
        </span>
      </button>
    </li>
  );
}

/** Interview prep: today's queue, questions in interview order or by CV line, and the seed import. */
export default function PrepView() {
  const uid = useUid();
  const [questions, setQuestions] = useState<PrepQuestionDoc[] | null>(null);
  const [sets, setSets] = useState<PrepSetDoc[]>([]);
  const [source, setSource] = useState<PrepSource | null>(null);
  const [settings, setSettings] = useState<PrepSettings | null>(null);
  const [view, setView] = useState<View>('today');
  const [setId, setSetId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [max, setMax] = useState(6);
  // Read again on each render, so a tab left open past 04:00 shows the new day's queue.
  const now = useNow();

  useEffect(() => watchPrepQuestions(uid, setQuestions), [uid]);
  useEffect(() => watchPrepSets(uid, setSets), [uid]);
  useEffect(() => watchPrepSource(uid, setSource), [uid]);
  useEffect(() => watchPrepSettings(uid, setSettings), [uid]);
  useEffect(() => {
    void pruneTakes(KEEP_TAKES_MS, Date.now());
  }, []);
  if (!questions) return <main className="column" />;

  const live = questions.filter((q) => q.status !== 'retired');
  // Closed packs leave every list; their history stays in Firestore.
  const openSets = sets.filter((s) => setStatus(s) !== 'closed');
  const current = (setId && openSets.some((s) => s.id === setId) ? setId : null) ?? openSets.find((s) => s.target === 'internal')?.id ?? openSets[0]?.id ?? null;
  const metas = sets.map((s) => ({ id: s.id, target: s.target, interviewDate: s.interviewDate, status: s.status, pack: !!s.jd, mustQids: s.jd?.must.flatMap((m) => m.qids) ?? [] }));
  const inSet = live.filter((q) => q.setId === current);
  const ready = inSet.filter((q) => q.mark === 'ready').length;
  const graded = inSet.filter((q) => q.flow !== 'reverse').length;
  const opened = openId ? (questions.find((q) => q.id === openId) ?? null) : null;
  const shownView: View = live.length ? view : 'import';
  const share = settings?.internalShare ?? Math.round(DEFAULT_INTERNAL_SHARE * 100);
  const { due, study } = prepQueue(live, metas, now, max, share / 100);
  // The split only matters while both an internal and an external set are active.
  const active = openSets.filter((s) => setStatus(s) === 'active');
  const showMix = active.some((s) => s.target === 'internal') && active.some((s) => s.target === 'external');

  return (
    <main className="column">
      <div className="print:hidden">
        <PageHead title="prep" meta={graded ? `${ready} of ${graded} ready` : undefined} />
      </div>

      {opened ? (
        <PrepCard key={opened.id} uid={uid} q={opened} onClose={() => setOpenId(null)} />
      ) : (
        <>
          <nav className="mt-6 flex flex-wrap gap-4 font-mono text-[13px] tracking-[0.12em] print:hidden">
            {VIEWS.map((v) => (
              <button key={v} type="button" onClick={() => setView(v)} className={v === shownView ? 'text-ink' : 'text-faint hover:text-ink'}>
                {v}
              </button>
            ))}
          </nav>
          {(shownView === 'flow' || shownView === 'cv' || shownView === 'day') && openSets.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-3 text-[14px] print:hidden">
              {openSets.map((s) => (
                <button key={s.id} type="button" onClick={() => setSetId(s.id)} className={s.id === current ? 'text-ink' : 'text-faint hover:text-ink'}>
                  {s.title}
                  {setStatus(s) === 'paused' && <span className="ml-1 font-mono text-[11px] text-faint">paused</span>}
                </button>
              ))}
            </div>
          )}

          <section className="text-[15px]">
            {shownView === 'today' && (
              <>
                <Title>due</Title>
                {due.length ? (
                  <ul className="space-y-2">
                    {due.map((q) => (
                      <Row key={q.id} q={q} onOpen={setOpenId} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted">Nothing due.</p>
                )}
                {due.length >= max && (
                  <button type="button" onClick={() => setMax(max + 6)} className="mt-3 font-mono text-[12px] text-faint hover:text-ink">
                    more
                  </button>
                )}
                {showMix && (
                  <label className="mt-6 flex items-center gap-2 font-mono text-[12px] text-faint">
                    internal
                    <select
                      value={share}
                      onChange={(e) => void setInternalShare(uid, Number(e.target.value)).catch(() => undefined)}
                      className="rounded-md border border-line bg-surface px-1 py-0.5 text-ink"
                    >
                      {INTERNAL_SHARES.map((p) => (
                        <option key={p} value={p}>
                          {p}%
                        </option>
                      ))}
                    </select>
                    <span>external {100 - share}%</span>
                  </label>
                )}
                {study.length > 0 && (
                  <>
                    <Title>to study</Title>
                    <ul className="space-y-2">
                      {study.map((q) => (
                        <Row key={q.id} q={q} onOpen={setOpenId} />
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}

            {shownView === 'flow' &&
              FLOWS.map((f) => {
                const list = sortFlow(inSet.filter((q) => q.flow === f));
                if (!list.length) return null;
                return (
                  <div key={f}>
                    <Title>{f}</Title>
                    <ul className="space-y-2">
                      {list.map((q) => (
                        <Row key={q.id} q={q} onOpen={setOpenId} />
                      ))}
                    </ul>
                  </div>
                );
              })}

            {shownView === 'cv' &&
              (source?.cv ?? []).map((c) => {
                const list = sortFlow(inSet.filter((q) => q.cvRef === c.id));
                if (!list.length) return null;
                return (
                  <div key={c.id}>
                    <Title>{c.section}</Title>
                    <p className="mb-2 text-[14px] text-muted">{c.text}</p>
                    <ul className="space-y-2">
                      {list.map((q) => (
                        <Row key={q.id} q={q} onOpen={setOpenId} />
                      ))}
                    </ul>
                  </div>
                );
              })}

            {shownView === 'mock' && <PrepMockView uid={uid} questions={questions} sets={openSets} />}
            {shownView === 'day' && current && <PrepDayView key={current} uid={uid} questions={questions} setId={current} sets={sets} facts={source?.facts ?? []} />}
            {shownView === 'import' && <PrepImport uid={uid} questions={questions} sets={sets} />}
          </section>
        </>
      )}
    </main>
  );
}
