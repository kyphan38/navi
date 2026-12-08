'use client';

// Error boundary for the main screens. One screen crash keeps the layout and nav alive.
// Next 16 passes `retry` (re-fetch and re-render), not `reset`.

import { useEffect } from 'react';
import { reportError } from '@/shared/errors/reportErrors';

export default function MainError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    // Only log error name, message and digest - never study data or uid.
    console.error('[navi] screen crashed:', error.name, error.message, error.digest ?? '');
    reportError('navi', error);
  }, [error]);

  return (
    <div className="mx-auto my-12 flex max-w-md flex-col items-start gap-3 rounded-md border border-line-strong bg-surface p-4">
      <h2 className="text-base font-semibold text-ink">This screen stopped working</h2>
      <p className="text-[13px] text-muted">
        Your data is safe.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => retry()}
          className="rounded-md bg-ink px-4 py-2 text-sm text-bg transition active:scale-[0.99]"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-md border border-line px-4 py-2 text-sm text-muted transition hover:bg-wash active:scale-[0.99]"
        >
          Reload app
        </button>
      </div>
    </div>
  );
}
