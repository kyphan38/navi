// Pure logic for interview prep (PLAN-prep.md). No React, Firebase, or Date.now().

import { dayOf, diffDays } from '@/lib/day';
import { FLOWS, type Flow, type Mark, type PrepQuestion, type SetStatus, type Verdict } from '@/types/prep';

/** Milliseconds in one 24-hour day. */
export const DAY = 86_400_000;

/** Display symbol for each question mark. */
export const MARK_SYMBOL: Record<Mark, string> = { none: '○', 'not-yet': '◌', almost: '◐', ready: '●' };

const FLOW_RANK = Object.fromEntries(FLOWS.map((f, i) => [f, i])) as Record<Flow, number>;
const MARK_RANK: Record<Mark, number> = { none: 0, 'not-yet': 0, almost: 1, ready: 2 };
const LAST_FIVE_FLOWS = new Set<Flow>(['cv', 'opening', 'motivation']);

function compareFlow(a: { flow: Flow; order: number }, b: { flow: Flow; order: number }): number {
  return FLOW_RANK[a.flow] - FLOW_RANK[b.flow] || a.order - b.order;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Normalize text (NFKC, lowercase, single spaces) and return an 8-char FNV-1a 32-bit hex hash. */
export function hashText(text: string): string {
  const norm = text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const bytes = new TextEncoder().encode(norm);
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Return a new array sorted by FLOWS order, then by order ascending. */
export function sortFlow<T extends { flow: Flow; order: number }>(qs: T[]): T[] {
  return [...qs].sort(compareFlow);
}

/** Find blocklist terms in text using Unicode letter/digit boundaries, in blocklist order without duplicates. */
export function scanBlocklist(text: string, blocklist: string[]): string[] {
  const normText = text.normalize('NFKC').toLowerCase();
  const seen = new Set<string>();
  const matches: string[] = [];

  for (const term of blocklist) {
    const normTerm = term.normalize('NFKC').toLowerCase().trim();
    if (!normTerm || seen.has(normTerm)) continue;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(normTerm)}(?![\\p{L}\\p{N}])`, 'u');
    if (re.test(normText)) {
      seen.add(normTerm);
      matches.push(term);
    }
  }
  return matches;
}

export type PrepDiffExisting = {
  id: string;
  origin: 'seed' | 'manual' | 'real';
  cvRef: string | null;
  cvHash: string | null;
  status: 'active' | 'stale' | 'retired';
};

export type PrepDiffResult = {
  add: string[];
  stale: { id: string; cvHash: string }[];
  retire: string[];
  revive: string[];
  keep: string[];
};

/** Diff existing questions against a new seed and CV hash list. */
export function prepDiff(
  existing: PrepDiffExisting[],
  seedQuestions: { id: string; cvRef: string | null }[],
  seedCv: { id: string; hash: string }[],
): PrepDiffResult {
  const existingIds = new Set(existing.map((q) => q.id));
  const seedMap = new Map(seedQuestions.map((q) => [q.id, q]));
  const cvMap = new Map(seedCv.map((c) => [c.id, c.hash]));
  const add: string[] = [];
  const stale: { id: string; cvHash: string }[] = [];
  const retire: string[] = [];
  const revive: string[] = [];
  const keep: string[] = [];

  for (const sq of seedQuestions) {
    if (!existingIds.has(sq.id)) add.push(sq.id);
  }

  for (const q of existing) {
    if (q.origin !== 'seed') {
      keep.push(q.id);
      continue;
    }
    const sq = seedMap.get(q.id);
    if (!sq) {
      if (q.status !== 'retired') retire.push(q.id);
      continue;
    }
    if (q.status === 'retired') {
      revive.push(q.id);
    } else if (sq.cvRef !== null) {
      const nextHash = cvMap.get(sq.cvRef);
      if (nextHash === undefined) stale.push({ id: q.id, cvHash: '' });
      else if (nextHash !== q.cvHash) stale.push({ id: q.id, cvHash: nextHash });
      else keep.push(q.id);
    } else {
      keep.push(q.id);
    }
  }

  return { add, stale, retire, revive, keep };
}

/** True when this is the first attempt today and the answer was not revealed today. */
export function isCold(q: { revealedDay: string | null }, today: string, attemptsTodayForThisQuestion: number): boolean {
  return attemptsTodayForThisQuestion === 0 && q.revealedDay !== today;
}

export type VerdictUpdate = {
  mark: Mark;
  readyStep: 0 | 1 | 2;
  lastReadyDay: string | null;
  nextAt: number;
  lastAt: number;
  tries: number;
};

/** Compute the next mark, ready step, and review timestamp after an attempt verdict. */
export function applyVerdict(
  q: Pick<PrepQuestion, 'mark' | 'readyStep' | 'lastReadyDay' | 'tries'>,
  verdict: Verdict,
  cold: boolean,
  now: number,
  interviewDate: string | null,
): VerdictUpdate {
  const today = dayOf(now);
  let mark: Mark;
  let readyStep: 0 | 1 | 2 = q.readyStep;
  let lastReadyDay = q.lastReadyDay;
  let interval: number;

  if (verdict === 'not-yet') {
    mark = 'not-yet';
    readyStep = 0;
    interval = 1;
  } else if (verdict === 'almost') {
    mark = 'almost';
    readyStep = 0;
    interval = 2;
  } else if (cold) {
    if (q.lastReadyDay !== today) {
      readyStep = Math.min(2, q.readyStep + 1) as 0 | 1 | 2;
      lastReadyDay = today;
    }
    mark = 'ready';
    interval = readyStep === 2 ? 7 : 4;
  } else if (q.mark === 'ready') {
    mark = 'ready';
    interval = 4;
  } else {
    mark = 'almost';
    interval = 2;
  }

  if (interviewDate !== null) {
    const daysLeft = diffDays(today, interviewDate);
    if (daysLeft >= 1) interval = Math.min(interval, Math.max(1, Math.floor(daysLeft / 2)));
  }

  return { mark, readyStep, lastReadyDay, nextAt: now + interval * DAY, lastAt: now, tries: q.tries + 1 };
}

/** Return the effective status of a prep set, defaulting older docs to active. */
export function setStatus(s: { status?: SetStatus }): SetStatus {
  return s.status ?? 'active';
}

export type PrepSetMeta = {
  id: string;
  target: 'internal' | 'external';
  interviewDate: string | null;
  status?: SetStatus;
  pack?: boolean;
  mustQids?: string[];
};

function daysInFinalWeek(today: string, date: string | null): number | null {
  if (date === null) return null;
  const d = diffDays(today, date);
  return d >= 0 && d <= 7 ? d : null;
}

/** The owner's default split when both internal and external are active and no interview is close. */
export const DEFAULT_INTERNAL_SHARE = 0.8;
/** Choices for the internal share, in percent. */
export const INTERNAL_SHARES = [50, 60, 70, 80, 90] as const;
/** At most this many questions of one flow per set in today's queue, so the day mixes topics. */
const PER_FLOW = 2;

/** Compute normalized queue weights across internal, base external, and target pack sets. */
export function setWeights(sets: PrepSetMeta[], today: string, internalShare = DEFAULT_INTERNAL_SHARE): Record<string, number> {
  if (sets.length === 0) return {};
  const weights: Record<string, number> = Object.fromEntries(sets.map((s) => [s.id, 0]));
  const active = sets.filter((s) => setStatus(s) === 'active');

  const internal = active.filter((s) => s.target === 'internal');
  const datedInternal = internal.filter((s) => s.interviewDate !== null);
  const allDatedPast = datedInternal.length > 0 && datedInternal.every((s) => diffDays(today, s.interviewDate!) < 0);
  const activeInternal = allDatedPast ? internal.filter((s) => s.interviewDate === null) : internal;

  const external = active.filter((s) => s.target === 'external');
  const packs = external.filter((s) => s.pack === true);
  const base = external.filter((s) => !s.pack);

  const assignExternal = (share: number) => {
    if (packs.length > 0 && base.length > 0) {
      for (const s of packs) weights[s.id] = (share * 2) / 3 / packs.length;
      for (const s of base) weights[s.id] = share / 3 / base.length;
    } else if (packs.length > 0) {
      for (const s of packs) weights[s.id] = share / packs.length;
    } else if (base.length > 0) {
      for (const s of base) weights[s.id] = share / base.length;
    }
  };

  if (activeInternal.length === 0 && external.length === 0) {
    for (const s of internal) weights[s.id] = 1 / internal.length;
    return weights;
  }
  if (activeInternal.length === 0) {
    // A pack in its final week takes most of Today, like internal does in its final week.
    const finals = packs.filter((s) => daysInFinalWeek(today, s.interviewDate) !== null);
    if (finals.length > 0) {
      const soonest = Math.min(...finals.map((s) => daysInFinalWeek(today, s.interviewDate)!));
      const first = finals.filter((s) => daysInFinalWeek(today, s.interviewDate) === soonest);
      const share = base.length > 0 ? 0.9 : 1;
      for (const s of first) weights[s.id] = share / first.length;
      for (const s of base) weights[s.id] = 0.1 / base.length;
      return weights;
    }
    assignExternal(1);
    return weights;
  }
  if (external.length === 0) {
    for (const s of activeInternal) weights[s.id] = 1 / activeInternal.length;
    return weights;
  }

  let internalFinal: number | null = null;
  for (const s of activeInternal) {
    const d = daysInFinalWeek(today, s.interviewDate);
    if (d !== null && (internalFinal === null || d < internalFinal)) internalFinal = d;
  }

  let packFinal: number | null = null;
  let finalPacks: PrepSetMeta[] = [];
  for (const s of packs) {
    const d = daysInFinalWeek(today, s.interviewDate);
    if (d === null) continue;
    if (packFinal === null || d < packFinal) {
      packFinal = d;
      finalPacks = [s];
    } else if (d === packFinal) {
      finalPacks.push(s);
    }
  }

  if (internalFinal === null && packFinal === null) {
    for (const s of activeInternal) weights[s.id] = internalShare / activeInternal.length;
    assignExternal(1 - internalShare);
  } else if (internalFinal !== null && packFinal === null) {
    for (const s of activeInternal) weights[s.id] = 0.9 / activeInternal.length;
    assignExternal(0.1);
  } else if (internalFinal === null && packFinal !== null) {
    for (const s of activeInternal) weights[s.id] = 0.4 / activeInternal.length;
    for (const s of finalPacks) weights[s.id] = 0.6 / finalPacks.length;
  } else if (internalFinal! <= packFinal!) {
    for (const s of activeInternal) weights[s.id] = 0.6 / activeInternal.length;
    for (const s of finalPacks) weights[s.id] = 0.4 / finalPacks.length;
  } else {
    for (const s of activeInternal) weights[s.id] = 0.4 / activeInternal.length;
    for (const s of finalPacks) weights[s.id] = 0.6 / finalPacks.length;
  }
  return weights;
}

/** Build the daily due queue and unstudied study list from all prep questions. */
export function prepQueue(
  questions: (PrepQuestion & { id: string })[],
  sets: PrepSetMeta[],
  now: number,
  max = 6,
  internalShare = DEFAULT_INTERNAL_SHARE,
): { due: (PrepQuestion & { id: string })[]; study: (PrepQuestion & { id: string })[] } {
  const today = dayOf(now);
  const setMap = new Map(sets.map((s) => [s.id, s]));
  const weights = setWeights(sets, today, internalShare);
  const studyRaw: (PrepQuestion & { id: string })[] = [];
  const bySet = new Map<string, (PrepQuestion & { id: string })[]>();

  for (const q of questions) {
    if (q.status === 'retired' || q.flow === 'reverse') continue;
    if ((weights[q.setId] ?? 0) <= 0) continue;
    if (q.studyNote !== null && q.studiedAt === null) {
      studyRaw.push(q);
      continue;
    }
    if (q.mark !== 'none' && (q.nextAt === null || q.nextAt > now)) continue;

    const set = setMap.get(q.setId);
    if (set?.interviewDate) {
      const daysLeft = diffDays(today, set.interviewDate);
      const isMust = set.mustQids?.includes(q.id) ?? false;
      if (daysLeft >= 0 && daysLeft <= 5 && !LAST_FIVE_FLOWS.has(q.flow) && q.mark !== 'almost' && !isMust) continue;
    }

    const list = bySet.get(q.setId) ?? [];
    list.push(q);
    bySet.set(q.setId, list);
  }

  const compareRankFlow = (a: PrepQuestion, b: PrepQuestion) =>
    MARK_RANK[a.mark] - MARK_RANK[b.mark] || compareFlow(a, b);
  const picked: (PrepQuestion & { id: string })[] = [];
  const leftover: (PrepQuestion & { id: string })[] = [];

  if (max > 0) {
    const weightedSets = sets
      .filter((s) => (weights[s.id] ?? 0) > 0)
      .sort((a, b) => (weights[b.id] ?? 0) - (weights[a.id] ?? 0));

    for (const s of weightedSets) {
      const list = bySet.get(s.id);
      if (!list) continue;
      list.sort(compareRankFlow);
      const slots = Math.min(Math.round((weights[s.id] ?? 0) * max), Math.max(0, max - picked.length));
      const perFlow = new Map<string, number>();
      let taken = 0;
      for (const q of list) {
        const n = perFlow.get(q.flow) ?? 0;
        if (taken < slots && n < PER_FLOW) {
          picked.push(q);
          perFlow.set(q.flow, n + 1);
          taken += 1;
        } else {
          leftover.push(q);
        }
      }
    }

    if (picked.length < max && leftover.length > 0) {
      leftover.sort(
        (a, b) =>
          MARK_RANK[a.mark] - MARK_RANK[b.mark] ||
          (weights[b.setId] ?? 0) - (weights[a.setId] ?? 0) ||
          compareFlow(a, b),
      );
      picked.push(...leftover.slice(0, max - picked.length));
    }
  }

  picked.sort(compareRankFlow);
  return { due: picked, study: sortFlow(studyRaw) };
}

/** Seconds for one answer per flow (PLAN-prep.md section 4). Functions keep the same table. */
export const FLOW_TIME_SEC: Record<Flow, number> = {
  opening: 60,
  cv: 120,
  mindset: 120,
  'sre-core': 120,
  behavioral: 120,
  motivation: 120,
  scenario: 600,
  reverse: 0,
};

/** Internal data and local blocklist hits in text the owner is about to send. */
export function sendBlockers(text: string, blocklist: string[], findInternal: (t: string) => string[]): string[] {
  return [...new Set([...findInternal(text), ...scanBlocklist(text, blocklist)])];
}
