// Pure mock interview planner for interview prep.

import { sortFlow } from '@/lib/prep';
import { FLOWS, type Flow, type Mark, type PrepQuestion } from '@/types/prep';

export const MOCK_MINUTES = [30, 45, 60] as const;

const COUNT_FOR_MINUTES: Record<(typeof MOCK_MINUTES)[number], number> = { 30: 6, 45: 9, 60: 12 };
const MAX_PER_FLOW = 3;
const FLOW_RANK = Object.fromEntries(FLOWS.map((f, i) => [f, i])) as Record<Flow, number>;
const MARK_RANK: Record<Mark, number> = { none: 0, 'not-yet': 0, almost: 1, ready: 2 };

function compareLastAt(a: number | null, b: number | null): number {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a - b;
}

function compareWeakness(a: PrepQuestion, b: PrepQuestion): number {
  return (
    MARK_RANK[a.mark] - MARK_RANK[b.mark] ||
    compareLastAt(a.lastAt, b.lastAt) ||
    FLOW_RANK[a.flow] - FLOW_RANK[b.flow] ||
    a.order - b.order
  );
}

/** Index (0-based) where the curveball question goes in a mock run. */
export function curveballSlot(n: number): number {
  return Math.floor(n / 2);
}

/** Pick question ids in interview order for a timed mock on one set. */
export function planMock(questions: (PrepQuestion & { id: string })[], setId: string, minutes: 30 | 45 | 60): string[] {
  const pool = questions.filter((q) => q.setId === setId && q.status !== 'retired' && q.flow !== 'reverse');
  const target = Math.min(COUNT_FOR_MINUTES[minutes], pool.length);
  if (target === 0) return [];

  const picked: (PrepQuestion & { id: string })[] = [];
  const flowCounts = new Map<Flow, number>();

  const openings = pool.filter((q) => q.flow === 'opening').sort((a, b) => a.order - b.order);
  const firstOpening = openings[0] ?? null;
  if (firstOpening) {
    picked.push(firstOpening);
    flowCounts.set('opening', 1);
  }

  const remaining = pool.filter((q) => q !== firstOpening).sort(compareWeakness);
  const overflow: (PrepQuestion & { id: string })[] = [];

  for (const q of remaining) {
    if (picked.length >= target) break;
    const count = flowCounts.get(q.flow) ?? 0;
    if (count < MAX_PER_FLOW) {
      picked.push(q);
      flowCounts.set(q.flow, count + 1);
    } else {
      overflow.push(q);
    }
  }

  for (const q of overflow) {
    if (picked.length >= target) break;
    picked.push(q);
  }

  return sortFlow(picked).map((q) => q.id);
}
