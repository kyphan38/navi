// Pure seed parser, scanner, diff planner, and blocklist storage for interview prep.
// No React, Firebase, or Date.now().

import { hashText, prepDiff, scanBlocklist } from '@/lib/prep';
import {
  FLOWS,
  type CvBullet,
  type Flow,
  type PrepQuestion,
  type PrepSeed,
  type PrepSet,
  type PrepSource,
  type Probe,
  type SeedQuestion,
} from '@/types/prep';

const ID_RE = /^[a-z0-9-]{1,60}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const FLOW_SET = new Set<string>(FLOWS);
const BLOCKLIST_KEY = 'navi.prep.blocklist';

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function assertString(v: unknown, label: string, max: number, nonEmpty = false): string {
  if (typeof v !== 'string') throw new Error(`${label} must be a string.`);
  if (nonEmpty && v.trim().length === 0) throw new Error(`${label} cannot be empty.`);
  if (v.length > max) throw new Error(`${label} is longer than ${max} characters.`);
  return v;
}

function parseStringList(v: unknown, label: string, maxItems: number, maxLen: number): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error(`${label} must be a list.`);
  if (v.length > maxItems) throw new Error(`${label} has more than ${maxItems} items.`);
  return v.map((item, i) => assertString(item, `${label}[${i}]`, maxLen));
}

function parseProbes(v: unknown, qid: string): Probe[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new Error(`Question ${qid} probes must be a list.`);
  if (v.length > 6) throw new Error(`Question ${qid} has more than 6 probes.`);
  return v.map((item, i) => {
    if (!isRecord(item)) throw new Error(`Question ${qid} probe ${i} must be an object.`);
    if (item.level !== 1 && item.level !== 2 && item.level !== 3) {
      throw new Error(`Question ${qid} probe ${i} has an invalid level.`);
    }
    const text = assertString(item.text, `Question ${qid} probe ${i} text`, 300);
    return { level: item.level, text };
  });
}

/** Validate and normalize a raw prep seed JSON object. Throws on the first problem. */
export function parsePrepSeed(json: unknown): PrepSeed {
  if (!isRecord(json)) throw new Error('Seed must be a JSON object.');

  const version = assertString(json.version, 'Seed version', 40, true);

  if (!Array.isArray(json.cv)) throw new Error('Seed cv must be a list.');
  if (json.cv.length > 60) throw new Error('Seed cv has more than 60 items.');
  const cvIds = new Set<string>();
  const cv = json.cv.map((item, i) => {
    if (!isRecord(item)) throw new Error(`CV item ${i} must be an object.`);
    const id = assertString(item.id, `CV item ${i} id`, 60, true);
    if (cvIds.has(id)) throw new Error(`Duplicate CV id ${id}.`);
    cvIds.add(id);
    const section = assertString(item.section, `CV item ${id} section`, 120);
    const text = assertString(item.text, `CV item ${id} text`, 1000, true);
    return { id, section, text };
  });

  if (!Array.isArray(json.facts)) throw new Error('Seed facts must be a list.');
  const facts = parseStringList(json.facts, 'Seed facts', 80, 600);

  if (!Array.isArray(json.blocklist)) throw new Error('Seed blocklist must be a list.');
  const blocklist = json.blocklist.map((item, i) => {
    if (typeof item !== 'string') throw new Error(`Blocklist item ${i} must be a string.`);
    return item;
  });

  if (!Array.isArray(json.sets) || json.sets.length === 0) throw new Error('Seed has no sets.');
  const setIds = new Set<string>();
  const sets: (PrepSet & { id: string })[] = json.sets.map((item, i) => {
    if (!isRecord(item)) throw new Error(`Set ${i} must be an object.`);
    const id = typeof item.id === 'string' ? item.id : '';
    if (!ID_RE.test(id)) throw new Error(`Set ${i} has an invalid id.`);
    if (setIds.has(id)) throw new Error(`Duplicate set id ${id}.`);
    setIds.add(id);
    const title = assertString(item.title, `Set ${id} title`, 120, true);
    if (item.target !== 'internal' && item.target !== 'external') {
      throw new Error(`Set ${id} has an invalid target.`);
    }
    const persona = assertString(item.persona, `Set ${id} persona`, 1500);
    let interviewDate: string | null;
    if (item.interviewDate === null) {
      interviewDate = null;
    } else if (typeof item.interviewDate === 'string' && DAY_RE.test(item.interviewDate)) {
      interviewDate = item.interviewDate;
    } else {
      throw new Error(`Set ${id} has an invalid interviewDate.`);
    }
    return { id, title, target: item.target, persona, interviewDate };
  });

  if (!Array.isArray(json.questions) || json.questions.length === 0) {
    throw new Error('Seed has no questions.');
  }
  const qIds = new Set<string>();
  const questions: SeedQuestion[] = json.questions.map((item, i) => {
    if (!isRecord(item)) throw new Error(`Question ${i} must be an object.`);
    const id = typeof item.id === 'string' ? item.id : '';
    if (!ID_RE.test(id)) throw new Error(`Question ${i} has an invalid id.`);
    if (qIds.has(id)) throw new Error(`Duplicate question id ${id}.`);
    qIds.add(id);

    const set = typeof item.set === 'string' ? item.set : '';
    if (!setIds.has(set)) throw new Error(`Question ${id} references unknown set ${set}.`);

    const flow = typeof item.flow === 'string' ? item.flow : '';
    if (!FLOW_SET.has(flow)) throw new Error(`Question ${id} has an unknown flow.`);

    let cvRef: string | null;
    if (item.cvRef === null) {
      cvRef = null;
    } else if (typeof item.cvRef === 'string') {
      if (!cvIds.has(item.cvRef)) throw new Error(`Question ${id} references unknown cvRef ${item.cvRef}.`);
      cvRef = item.cvRef;
    } else {
      throw new Error(`Question ${id} has an invalid cvRef.`);
    }

    const text = assertString(item.text, `Question ${id} text`, 1000, true);
    const intent = item.intent === undefined ? '' : assertString(item.intent, `Question ${id} intent`, 1000);
    const goodSignals = parseStringList(item.goodSignals, `Question ${id} goodSignals`, 12, 300);
    const redFlags = parseStringList(item.redFlags, `Question ${id} redFlags`, 12, 300);
    const checklist = parseStringList(item.checklist, `Question ${id} checklist`, 12, 300);
    const stories = parseStringList(item.stories, `Question ${id} stories`, 6, 120);
    const probes = parseProbes(item.probes, id);

    return {
      id,
      set,
      flow: flow as Flow,
      cvRef,
      text,
      intent,
      goodSignals,
      redFlags,
      checklist,
      stories,
      probes,
    };
  });

  return { version, cv, facts, blocklist, sets, questions };
}

/** Scan all seed text against both the seed blocklist and an external internal-term checker. */
export function scanSeed(seed: PrepSeed, findInternal: (text: string) => string[]): string[] {
  const seen = new Set<string>();
  const hits: string[] = [];

  const check = (label: string, text: string) => {
    if (!text) return;
    for (const term of scanBlocklist(text, seed.blocklist)) {
      const entry = `${label}: ${term}`;
      if (!seen.has(entry)) {
        seen.add(entry);
        hits.push(entry);
      }
    }
    for (const term of findInternal(text)) {
      const entry = `${label}: ${term}`;
      if (!seen.has(entry)) {
        seen.add(entry);
        hits.push(entry);
      }
    }
  };

  for (const item of seed.cv) check(item.id, item.text);
  seed.facts.forEach((fact, i) => check(`fact-${i + 1}`, fact));
  for (const set of seed.sets) check(set.id, set.persona);

  for (const q of seed.questions) {
    check(q.id, q.text);
    if (q.intent) check(q.id, q.intent);
    for (const s of q.goodSignals ?? []) check(q.id, s);
    for (const s of q.redFlags ?? []) check(q.id, s);
    for (const s of q.checklist ?? []) check(q.id, s);
    for (const s of q.stories ?? []) check(q.id, s);
    for (const p of q.probes ?? []) check(q.id, p.text);
  }

  return hits;
}

function seedContent(q: SeedQuestion, order: number) {
  return {
    setId: q.set,
    flow: q.flow,
    order,
    cvRef: q.cvRef,
    text: q.text,
    intent: q.intent ?? '',
    goodSignals: [...(q.goodSignals ?? [])],
    redFlags: [...(q.redFlags ?? [])],
    checklist: [...(q.checklist ?? [])],
    stories: [...(q.stories ?? [])],
    probes: (q.probes ?? []).map((p) => ({ level: p.level, text: p.text })),
  };
}

/** Build the Firestore write plan for importing a seed over existing questions. */
export function planImport(
  seed: PrepSeed,
  existing: (PrepQuestion & { id: string })[],
  now: number,
): {
  source: PrepSource;
  sets: (PrepSet & { id: string })[];
  create: (PrepQuestion & { id: string })[];
  update: { id: string; patch: Partial<PrepQuestion> }[];
  counts: { add: number; stale: number; retire: number; revive: number; keep: number };
} {
  const cvWithHash: CvBullet[] = seed.cv.map((c) => ({
    id: c.id,
    section: c.section,
    text: c.text,
    hash: hashText(c.text),
  }));
  const cvHashMap = new Map(cvWithHash.map((c) => [c.id, c.hash]));

  // Blocklist stays local-only and is never written to Firestore.
  const source: PrepSource = {
    version: seed.version,
    cv: cvWithHash,
    facts: [...seed.facts],
    importedAt: now,
  };

  const sets: (PrepSet & { id: string })[] = seed.sets.map((s) => ({
    id: s.id,
    title: s.title,
    target: s.target,
    persona: s.persona,
    interviewDate: s.interviewDate,
  }));

  // 0-based order per set + flow in seed order.
  const flowCounters = new Map<string, number>();
  const orderMap = new Map<string, number>();
  const seedMap = new Map<string, SeedQuestion>();
  for (const q of seed.questions) {
    const key = `${q.set}\0${q.flow}`;
    const order = flowCounters.get(key) ?? 0;
    flowCounters.set(key, order + 1);
    orderMap.set(q.id, order);
    seedMap.set(q.id, q);
  }

  const existingMap = new Map(existing.map((q) => [q.id, q]));
  const diff = prepDiff(existing, seed.questions, cvWithHash);

  const hashOf = (cvRef: string | null): string | null => (cvRef === null ? null : (cvHashMap.get(cvRef) ?? null));

  const create: (PrepQuestion & { id: string })[] = diff.add.map((id) => {
    const q = seedMap.get(id)!;
    return {
      id: q.id,
      ...seedContent(q, orderMap.get(id)!),
      cvHash: hashOf(q.cvRef),
      status: 'active',
      origin: 'seed',
      context: '',
      pinned: null,
      revealedDay: null,
      studyNote: null,
      studiedAt: null,
      mark: 'none',
      tries: 0,
      lastAt: null,
      nextAt: null,
      lastReadyDay: null,
      readyStep: 0,
    };
  });

  const update: { id: string; patch: Partial<PrepQuestion> }[] = [];

  for (const item of diff.stale) {
    const q = seedMap.get(item.id)!;
    update.push({
      id: item.id,
      patch: {
        ...seedContent(q, orderMap.get(item.id)!),
        status: 'stale',
        cvHash: item.cvHash === '' ? null : item.cvHash,
      },
    });
  }

  for (const id of diff.revive) {
    const q = seedMap.get(id)!;
    update.push({
      id,
      patch: {
        ...seedContent(q, orderMap.get(id)!),
        status: 'active',
        cvHash: hashOf(q.cvRef),
      },
    });
  }

  for (const id of diff.keep) {
    const prev = existingMap.get(id);
    if (!prev || prev.origin !== 'seed') continue;
    const q = seedMap.get(id)!;
    update.push({
      id,
      patch: seedContent(q, orderMap.get(id)!),
    });
  }

  for (const id of diff.retire) {
    update.push({ id, patch: { status: 'retired' } });
  }

  return {
    source,
    sets,
    create,
    update,
    counts: {
      add: diff.add.length,
      stale: diff.stale.length,
      retire: diff.retire.length,
      revive: diff.revive.length,
      keep: diff.keep.length,
    },
  };
}

/** Load the local-only blocklist from storage; returns [] on missing or invalid JSON. */
export function loadBlocklist(store: Pick<Storage, 'getItem'>): string[] {
  const raw = store.getItem(BLOCKLIST_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string') ? parsed : [];
  } catch {
    return [];
  }
}

/** Save the local-only blocklist to storage. */
export function saveBlocklist(store: Pick<Storage, 'setItem'>, list: string[]): void {
  store.setItem(BLOCKLIST_KEY, JSON.stringify(list));
}
