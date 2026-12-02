'use client';

import PageHead from '@/components/PageHead';
import PlaybookTab from '@/components/explain/PlaybookTab';

// P1 has only the playbook. Rewrite (P2) and practice (P3) add tabs here (PLAN-explain.md 8.1).
export default function ExplainView() {
  return (
    <main className="column">
      <PageHead title="explain" />
      <div className="mt-8">
        <PlaybookTab />
      </div>
    </main>
  );
}
