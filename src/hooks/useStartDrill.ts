'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { useUid } from '@/components/AuthGate';
import { aiError, startDrill } from '@/lib/ai';
import { useAiJob } from '@/lib/aiJobs';
import type { ExplainAudience } from '@/types/explain';
import type { DrillLevel, DrillType } from '@/types/navi';

/** Starts a drill on the server, then opens it. */
export function useStartDrill() {
  const router = useRouter();
  const [localBusy, setBusy] = useState(false);
  // One drill starts at a time on the server; after a reload the wait line stays while it runs.
  const job = useAiJob(useUid(), 'drillStart');
  const busy = localBusy || job.pending;
  const [error, setError] = useState<string | null>(null);

  /** `explain`: reader and past drill for the explain drills (PLAN-explain.md P3). */
  const start = async (
    type: DrillType,
    level: DrillLevel,
    topic?: string,
    redoOf?: string,
    skillId?: string,
    explain?: { audience?: ExplainAudience; fromDrillId?: string },
    prepQid?: string,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const { id } = await startDrill({
        type,
        level,
        ...(topic ? { topic } : {}),
        ...(redoOf ? { redoOf } : {}),
        ...(skillId ? { skillId } : {}),
        ...(explain?.audience ? { audience: explain.audience } : {}),
        ...(explain?.fromDrillId ? { fromDrillId: explain.fromDrillId } : {}),
        ...(prepQid ? { prepQid } : {}),
      });
      router.push(`/drill/play/?id=${id}`);
    } catch (err) {
      setError(aiError(err));
      setBusy(false);
    }
  };

  return { start, busy, error };
}
