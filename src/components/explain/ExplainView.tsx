'use client';

import { useSyncExternalStore } from 'react';

import PageHead from '@/components/PageHead';
import PlaybookTab from '@/components/explain/PlaybookTab';
import PracticeTab from '@/components/explain/PracticeTab';
import RewriteTab from '@/components/explain/RewriteTab';

// Tabs live in the URL hash (PLAN-explain.md 8.1).
const TABS = ['playbook', 'rewrite', 'practice'] as const;
type Tab = (typeof TABS)[number];

function tabOf(hash: string): Tab {
  const t = new URLSearchParams(hash.replace(/^#/, '')).get('tab');
  return TABS.find((x) => x === t) ?? 'playbook';
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export default function ExplainView() {
  const tab = useSyncExternalStore(subscribe, () => tabOf(window.location.hash), () => 'playbook' as Tab);
  return (
    <main className="column">
      <PageHead title="explain" />
      <nav aria-label="Explain tabs" className="mt-6 flex gap-4 text-[14px]">
        {TABS.map((t) => (
          <a
            key={t}
            href={`#tab=${t}`}
            aria-current={t === tab ? 'page' : undefined}
            className={t === tab ? 'font-medium text-ink' : 'text-faint transition-colors hover:text-ink active:text-ink'}
          >
            {t}
          </a>
        ))}
      </nav>
      <div className="mt-8">{tab === 'rewrite' ? <RewriteTab /> : tab === 'practice' ? <PracticeTab /> : <PlaybookTab />}</div>
    </main>
  );
}
