// Pure logic for interview day (PLAN-prep.md P3). No React, Firebase, or Date.now().

import { setStatus, sortFlow } from '@/lib/prep';
import { FLOWS, type Flow, type JdMust, type Mark, type PrepJd, type PrepQuestion, type SetStatus } from '@/types/prep';

export type DayQuestion = Pick<
  PrepQuestion,
  'setId' | 'flow' | 'order' | 'text' | 'status' | 'mark' | 'tries' | 'pinned' | 'checklist' | 'stories'
> & { id: string };

export type SheetItem = { id: string; text: string; cues: string[] };
export type SheetSection = { flow: Flow; items: SheetItem[] };
export type CheatSheet = {
  facts: string[];
  stories: string[];
  sections: SheetSection[];
  askBack: string[];
  weak: string[];
};

export type WarmStep = {
  kind: 'intro' | 'story' | 'ask' | 'sheet';
  qid: string | null;
  text: string;
  seconds: number;
};

export const SHEET_STEP_TEXT = 'Read your cheat sheet.';

export type ReadyRow = {
  flow: Flow | 'all';
  total: number;
  ready: number;
  almost: number;
  notYet: number;
  none: number;
};

const STORY_MARK_RANK: Record<Mark, number> = { ready: 0, almost: 1, 'not-yet': 2, none: 3 };
const COVERAGE_MARK_RANK: Record<Mark, number> = { none: 0, 'not-yet': 1, almost: 2, ready: 3 };
const STORY_FLOWS = new Set<Flow>(['behavioral', 'cv']);

function forSet(questions: DayQuestion[], setId: string): DayQuestion[] {
  return sortFlow(questions.filter((q) => q.setId === setId && q.status !== 'retired'));
}

function itemCues(q: DayQuestion): string[] {
  const raw = q.pinned && q.pinned.length > 0 ? q.pinned : q.checklist.slice(0, 4);
  return raw.map((c) => c.trim()).filter(Boolean);
}

/** Build the interview-day cheat sheet for one set. */
export function cheatSheet(questions: DayQuestion[], setId: string, facts: string[]): CheatSheet {
  const qs = forSet(questions, setId);
  const cleanFacts = facts
    .map((f) => f.trim())
    .filter(Boolean)
    .slice(0, 20);

  const sections: SheetSection[] = [];
  for (const flow of FLOWS) {
    if (flow === 'reverse') continue;
    const items = qs
      .filter((q) => q.flow === flow)
      .map((q) => ({ id: q.id, text: q.text, cues: itemCues(q) }));
    if (items.length > 0) sections.push({ flow, items });
  }

  const seenStories = new Set<string>();
  const stories: string[] = [];
  for (const q of qs) {
    for (const raw of q.stories) {
      const s = raw.trim();
      if (!s || seenStories.has(s)) continue;
      seenStories.add(s);
      stories.push(s);
      if (stories.length >= 12) break;
    }
    if (stories.length >= 12) break;
  }

  const askBack = qs.filter((q) => q.flow === 'reverse').map((q) => q.text);

  const notYet = qs.filter((q) => q.flow !== 'reverse' && q.mark === 'not-yet');
  const almost = qs.filter((q) => q.flow !== 'reverse' && q.mark === 'almost');
  const weak = [...notYet, ...almost].slice(0, 8).map((q) => q.text);

  return { facts: cleanFacts, stories, sections, askBack, weak };
}

/** Build the morning warm-up plan for one set. */
export function planWarmup(questions: DayQuestion[], setId: string): WarmStep[] {
  const qs = forSet(questions, setId);
  const steps: WarmStep[] = [];

  const intro = qs.find((q) => q.flow === 'opening' && q.tries > 0);
  if (intro) {
    steps.push({ kind: 'intro', qid: intro.id, text: intro.text, seconds: 60 });
  }

  const storyPool = qs
    .filter((q) => STORY_FLOWS.has(q.flow) && q.tries > 0 && q.stories.length > 0)
    .sort((a, b) => STORY_MARK_RANK[a.mark] - STORY_MARK_RANK[b.mark]);

  const seenFirstStory = new Set<string>();
  let storyCount = 0;
  for (const q of storyPool) {
    const first = q.stories[0].trim();
    if (seenFirstStory.has(first)) continue;
    seenFirstStory.add(first);
    steps.push({ kind: 'story', qid: q.id, text: q.text, seconds: 120 });
    storyCount += 1;
    if (storyCount >= 3) break;
  }

  const asks = qs.filter((q) => q.flow === 'reverse').slice(0, 2);
  for (const q of asks) {
    steps.push({ kind: 'ask', qid: q.id, text: q.text, seconds: 30 });
  }

  steps.push({ kind: 'sheet', qid: null, text: SHEET_STEP_TEXT, seconds: 180 });
  return steps;
}

/** Count readiness marks per flow (excluding reverse) and overall for one set. */
export function readiness(questions: DayQuestion[], setId: string): ReadyRow[] {
  const qs = forSet(questions, setId);
  const rows: ReadyRow[] = [];
  const all: ReadyRow = { flow: 'all', total: 0, ready: 0, almost: 0, notYet: 0, none: 0 };

  for (const flow of FLOWS) {
    if (flow === 'reverse') continue;
    const inFlow = qs.filter((q) => q.flow === flow);
    if (inFlow.length === 0) continue;

    const row: ReadyRow = { flow, total: inFlow.length, ready: 0, almost: 0, notYet: 0, none: 0 };
    for (const q of inFlow) {
      if (q.mark === 'ready') row.ready += 1;
      else if (q.mark === 'almost') row.almost += 1;
      else if (q.mark === 'not-yet') row.notYet += 1;
      else row.none += 1;
    }

    rows.push(row);
    all.total += row.total;
    all.ready += row.ready;
    all.almost += row.almost;
    all.notYet += row.notYet;
    all.none += row.none;
  }

  if (rows.length === 0) return [];
  rows.push(all);
  return rows;
}

export type CoverageRow = {
  id: string;
  text: string;
  have: JdMust['have'];
  study: string | null;
  qids: string[];
  best: Mark | null;
};

/** Summarize question coverage and best mark for each JD must-have item. */
export function jdCoverage(jd: PrepJd | null | undefined, questions: DayQuestion[]): CoverageRow[] {
  if (!jd) return [];
  const activeById = new Map(questions.filter((q) => q.status !== 'retired').map((q) => [q.id, q]));
  return jd.must.map((m) => {
    const qids = m.qids.filter((id) => activeById.has(id));
    let best: Mark | null = null;
    for (const id of qids) {
      const mark = activeById.get(id)!.mark;
      if (best === null || COVERAGE_MARK_RANK[mark] > COVERAGE_MARK_RANK[best]) best = mark;
    }
    return { id: m.id, text: m.text, have: m.have, study: m.study, qids, best };
  });
}

/** Return status patches to activate one target pack and pause other active packs. */
export function activatePack(
  sets: { id: string; status?: SetStatus; jd?: PrepJd | null }[],
  id: string,
): { id: string; status: SetStatus }[] {
  const target = sets.find((s) => s.id === id);
  if (!target) return [];

  const changes: { id: string; status: SetStatus }[] = [];
  if (setStatus(target) !== 'active') changes.push({ id: target.id, status: 'active' });
  for (const s of sets) {
    if (s.id !== id && s.jd != null && setStatus(s) === 'active') {
      changes.push({ id: s.id, status: 'paused' });
    }
  }
  return changes;
}

/** Return ids of non-retired real-interview questions in a pack to move on close. */
export function realToMove(
  questions: { id: string; setId: string; origin: string; status: string }[],
  packId: string,
): string[] {
  return questions
    .filter((q) => q.setId === packId && q.origin === 'real' && q.status !== 'retired')
    .map((q) => q.id);
}

/** Find the first non-closed base external set (no jd). */
export function baseExternalId(
  sets: { id: string; target: string; jd?: PrepJd | null; status?: SetStatus }[],
): string | null {
  const found = sets.find((s) => s.target === 'external' && s.jd == null && setStatus(s) !== 'closed');
  return found ? found.id : null;
}
