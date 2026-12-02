'use client';

import { useState } from 'react';

import { WordPick } from '@/components/explain/bits';
import { ANALOGY_LIMITS, CATEGORIES, checkAnalogy } from '@/lib/explain-playbook';
import { findInternalData } from '@/lib/internal-data';
import { addAnalogy, updateAnalogy } from '@/lib/repo-explain';
import type { AnalogyCategory, PersonalAnalogy } from '@/types/explain';

const field = 'w-full border-b border-line bg-transparent pb-1 text-[16px] text-ink placeholder:text-faint focus:border-line-strong';

/** Add or edit a personal analogy. Checked for internal data in the browser before it is saved. */
export default function AnalogyForm({ uid, item, onDone }: { uid: string; item: PersonalAnalogy | null; onDone: () => void }) {
  const [term, setTerm] = useState(item?.term ?? '');
  const [category, setCategory] = useState<AnalogyCategory>(item?.category ?? 'payments');
  const [plain, setPlain] = useState(item?.plain ?? '');
  const [analogy, setAnalogy] = useState(item?.analogy ?? '');
  const [error, setError] = useState<string | null>(null);

  // Shown while typing, so internal data never reaches the save button.
  const leaks = findInternalData(`${term}\n${plain}\n${analogy}`);

  const save = () => {
    const res = checkAnalogy({ term, category, plain, analogy });
    if (!res.ok) {
      setError(res.error);
      return;
    }
    const now = Date.now();
    if (item) updateAnalogy(uid, item.id, res.value, now);
    else addAnalogy(uid, res.value, now);
    onDone();
  };

  return (
    <div className="space-y-4 border-l border-line pl-4 text-[15px]">
      <input value={term} onChange={(e) => setTerm(e.target.value)} maxLength={ANALOGY_LIMITS.term} placeholder="term" aria-label="Term" className={field} />
      <WordPick label="Group" items={CATEGORIES} value={category} onPick={setCategory} />
      <input value={plain} onChange={(e) => setPlain(e.target.value)} maxLength={ANALOGY_LIMITS.plain} placeholder="plain words (optional)" aria-label="Plain words" className={field} />
      <textarea
        value={analogy}
        onChange={(e) => setAnalogy(e.target.value)}
        maxLength={ANALOGY_LIMITS.analogy}
        rows={3}
        placeholder="it is like..."
        aria-label="Analogy"
        className="w-full resize-y rounded-md border border-line bg-surface px-3 py-2 text-[16px] leading-[1.6] text-ink placeholder:text-faint focus:border-line-strong"
      />
      {leaks.length > 0 && <p className="text-[14px] font-medium text-ink">Remove {leaks.join(', ')} first.</p>}
      {error && leaks.length === 0 && <p className="text-[14px] font-medium text-ink">{error}</p>}
      <div className="flex items-baseline gap-5 font-mono text-[12px]">
        <button type="button" onClick={save} disabled={leaks.length > 0} className="text-muted transition-colors hover:text-ink active:text-ink disabled:opacity-30">
          save
        </button>
        <button type="button" onClick={onDone} className="text-faint transition-colors hover:text-ink active:text-ink">
          cancel
        </button>
      </div>
    </div>
  );
}
