'use client';

import { useEffect, useState } from 'react';

import { useUid } from '@/components/AuthGate';
import Fold from '@/components/Fold';
import AnalogyForm from '@/components/explain/AnalogyForm';
import { CopyWord, WordPick } from '@/components/explain/bits';
import { ANALOGIES } from '@/lib/explain-analogies';
import { CATEGORIES, filterAnalogies } from '@/lib/explain-playbook';
import { deleteAnalogy, watchAnalogies } from '@/lib/repo-explain';
import type { Analogy, AnalogyCategory, ExplainAudience, PersonalAnalogy } from '@/types/explain';

type Cat = AnalogyCategory | 'all';
const CATS: readonly { id: Cat; label: string }[] = [{ id: 'all', label: 'all' }, ...CATEGORIES];
const catLabel = (c: AnalogyCategory) => CATEGORIES.find((x) => x.id === c)?.label ?? c;

function Line({ label, text }: { label: string; text: string }) {
  return (
    <div className="group">
      <div className="flex items-baseline justify-between gap-3">
        <span className="font-mono text-[11px] tracking-[0.12em] text-faint">{label}</span>
        <CopyWord text={text} />
      </div>
      <p className="mt-0.5 break-words text-[15px] leading-[1.7] text-ink">{text}</p>
    </div>
  );
}

function Curated({ a, audience }: { a: Analogy; audience: ExplainAudience | 'all' }) {
  return (
    <div className="space-y-3 border-l border-line pl-4">
      <Line label="plain" text={a.plain} />
      <Line label="like" text={a.analogy} />
      {audience !== 'business' && <Line label="to dev/qe" text={a.forDevQe} />}
      {audience !== 'dev-qe' && <Line label="to business" text={a.forBusiness} />}
    </div>
  );
}

function Mine({ uid, a, onEdit }: { uid: string; a: PersonalAnalogy; onEdit: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-3 border-l border-line pl-4">
      {a.plain && <Line label="plain" text={a.plain} />}
      <Line label="like" text={a.analogy} />
      <div className="flex gap-4 font-mono text-[12px]">
        <button type="button" onClick={onEdit} className="text-faint transition-colors hover:text-ink active:text-ink">
          edit
        </button>
        <button
          type="button"
          onClick={() => (sure ? deleteAnalogy(uid, a.id) : setSure(true))}
          className={sure ? 'font-medium text-ink' : 'text-faint transition-colors hover:text-ink active:text-ink'}
        >
          {sure ? 'delete for good' : 'delete'}
        </button>
      </div>
    </div>
  );
}

export default function AnalogyBank({ audience }: { audience: ExplainAudience | 'all' }) {
  const uid = useUid();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<Cat>('all');
  const [mine, setMine] = useState<PersonalAnalogy[]>([]);
  // 'new' opens an empty form; an id opens that analogy in the form.
  const [editing, setEditing] = useState<string | null>(null);
  useEffect(() => watchAnalogies(uid, setMine), [uid]);

  const yours = filterAnalogies(mine, q, cat);
  const curated = filterAnalogies(ANALOGIES, q, cat);
  const editItem = mine.find((a) => a.id === editing) ?? null;
  // Deleted on another device while open here: close, so save cannot bring it back.
  if (editing && editing !== 'new' && !editItem) setEditing(null);

  return (
    <div className="space-y-5">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="search, for example tls"
        aria-label="Search analogies"
        className="w-full border-b border-line bg-transparent pb-1 text-[16px] text-ink placeholder:text-faint focus:border-line-strong"
      />
      <WordPick label="Group" items={CATS} value={cat} onPick={setCat} />

      {editing ? (
        <AnalogyForm key={editing} uid={uid} item={editItem} onDone={() => setEditing(null)} />
      ) : (
        <button type="button" onClick={() => setEditing('new')} className="font-mono text-[12px] text-faint transition-colors hover:text-ink active:text-ink">
          + add yours
        </button>
      )}

      {yours.length > 0 && (
        <div>
          <span className="font-mono text-[11px] tracking-[0.12em] text-faint">yours</span>
          {yours.map((a) => (
            <Fold key={a.id} title={a.term} meta={catLabel(a.category)}>
              <Mine uid={uid} a={a} onEdit={() => setEditing(a.id)} />
            </Fold>
          ))}
        </div>
      )}

      <div>
        {curated.map((a) => (
          <Fold key={a.id} title={a.term} meta={catLabel(a.category)}>
            <Curated a={a} audience={audience} />
          </Fold>
        ))}
        {curated.length === 0 && yours.length === 0 && <p className="py-1.5 text-[14px] text-faint">Nothing matches.</p>}
      </div>
    </div>
  );
}
