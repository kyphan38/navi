import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  activatePack,
  baseExternalId,
  cheatSheet,
  jdCoverage,
  planWarmup,
  readiness,
  realToMove,
  SHEET_STEP_TEXT,
  type DayQuestion,
} from '@/lib/prep-day';
import type { PrepJd } from '@/types/prep';

function makeQuestion(id: string, overrides: Partial<DayQuestion> = {}): DayQuestion {
  return {
    id,
    setId: 'int',
    flow: 'sre-core',
    order: 1,
    text: `Question ${id}`,
    status: 'active',
    mark: 'none',
    tries: 0,
    pinned: null,
    checklist: [],
    stories: [],
    ...overrides,
  };
}

test('cheatSheet drops retired and other-set questions and does not mutate inputs', () => {
  const qs: DayQuestion[] = [
    makeQuestion('other-set', { setId: 'ext', flow: 'opening', text: 'Other set' }),
    makeQuestion('retired-q', { setId: 'int', flow: 'opening', status: 'retired', text: 'Retired' }),
    makeQuestion('stale-q', { setId: 'int', flow: 'opening', status: 'stale', text: 'Stale kept' }),
    makeQuestion('rev-q', { setId: 'int', flow: 'reverse', order: 2, text: 'Ask 2' }),
    makeQuestion('rev-1', { setId: 'int', flow: 'reverse', order: 1, text: 'Ask 1' }),
  ];
  const facts = ['  fact 1 ', '', '   ', ...Array.from({ length: 22 }, (_, i) => `f${i + 2}`)];
  const qsSnapshot = structuredClone(qs);
  const factsSnapshot = [...facts];

  const sheet = cheatSheet(qs, 'int', facts);

  assert.deepEqual(qs, qsSnapshot);
  assert.deepEqual(facts, factsSnapshot);
  assert.equal(sheet.facts.length, 20);
  assert.equal(sheet.facts[0], 'fact 1');
  assert.equal(sheet.facts[19], 'f20');
  assert.deepEqual(
    sheet.sections.map((s) => s.flow),
    ['opening'],
  );
  assert.deepEqual(
    sheet.sections[0].items.map((i) => i.id),
    ['stale-q'],
  );
  assert.deepEqual(sheet.askBack, ['Ask 1', 'Ask 2']);
});

test('cheatSheet picks cues from pinned when non-empty else first 4 of checklist', () => {
  const qs = [
    makeQuestion('pinned-q', {
      flow: 'opening',
      order: 1,
      pinned: ['  cue A ', '', 'cue B'],
      checklist: ['c1', 'c2', 'c3', 'c4', 'c5'],
    }),
    makeQuestion('empty-pinned-q', {
      flow: 'opening',
      order: 2,
      pinned: [],
      checklist: ['  c1 ', 'c2', 'c3', 'c4', 'c5'],
    }),
    makeQuestion('null-pinned-q', {
      flow: 'cv',
      order: 1,
      pinned: null,
      checklist: ['  x1 ', '', 'x2', 'x3', 'x4'],
    }),
  ];

  const sheet = cheatSheet(qs, 'int', []);
  assert.deepEqual(sheet.sections[0].items, [
    { id: 'pinned-q', text: 'Question pinned-q', cues: ['cue A', 'cue B'] },
    { id: 'empty-pinned-q', text: 'Question empty-pinned-q', cues: ['c1', 'c2', 'c3', 'c4'] },
  ]);
  assert.deepEqual(sheet.sections[1].items, [
    { id: 'null-pinned-q', text: 'Question null-pinned-q', cues: ['x1', 'x2', 'x3'] },
  ]);
});

test('cheatSheet dedupes stories in sortFlow order and caps at 12', () => {
  const qs = [
    makeQuestion('later', {
      flow: 'motivation',
      order: 1,
      stories: ['  Story B  ', 'Story A', '', '   '],
    }),
    makeQuestion('earlier', {
      flow: 'cv',
      order: 1,
      stories: ['Story A', 'Story C', 'Story D', 'Story E', 'Story F', 'Story G'],
    }),
    makeQuestion('mid', {
      flow: 'behavioral',
      order: 1,
      stories: ['Story H', 'Story I', 'Story J', 'Story K', 'Story L', 'Story M', 'Story N'],
    }),
  ];

  const sheet = cheatSheet(qs, 'int', []);
  assert.deepEqual(sheet.stories, [
    'Story A',
    'Story C',
    'Story D',
    'Story E',
    'Story F',
    'Story G',
    'Story H',
    'Story I',
    'Story J',
    'Story K',
    'Story L',
    'Story M',
  ]);
  assert.equal(sheet.stories.length, 12);
});

test('cheatSheet orders weak questions not-yet then almost, excludes reverse, and caps at 8', () => {
  const qs = [
    makeQuestion('rev-weak', { flow: 'reverse', mark: 'not-yet', text: 'Reverse weak' }),
    makeQuestion('ready-q', { flow: 'opening', mark: 'ready', text: 'Ready' }),
    makeQuestion('a1', { flow: 'opening', order: 1, mark: 'almost', text: 'Almost 1' }),
    makeQuestion('a2', { flow: 'cv', order: 1, mark: 'almost', text: 'Almost 2' }),
    makeQuestion('a3', { flow: 'cv', order: 2, mark: 'almost', text: 'Almost 3' }),
    makeQuestion('a4', { flow: 'cv', order: 3, mark: 'almost', text: 'Almost 4' }),
    makeQuestion('a5', { flow: 'cv', order: 4, mark: 'almost', text: 'Almost 5' }),
    makeQuestion('n2', { flow: 'scenario', order: 1, mark: 'not-yet', text: 'Not yet 2' }),
    makeQuestion('n1', { flow: 'opening', order: 2, mark: 'not-yet', text: 'Not yet 1' }),
    makeQuestion('n3', { flow: 'behavioral', order: 1, mark: 'not-yet', text: 'Not yet 3' }),
    makeQuestion('n4', { flow: 'motivation', order: 1, mark: 'not-yet', text: 'Not yet 4' }),
  ];

  const sheet = cheatSheet(qs, 'int', []);
  assert.deepEqual(sheet.weak, [
    'Not yet 1',
    'Not yet 2',
    'Not yet 3',
    'Not yet 4',
    'Almost 1',
    'Almost 2',
    'Almost 3',
    'Almost 4',
  ]);
});

test('planWarmup skips untried questions, ranks stories, dedupes by first story, caps, and ends with sheet', () => {
  const qs = [
    makeQuestion('open-untried', { flow: 'opening', order: 1, tries: 0 }),
    makeQuestion('open-tried-1', { flow: 'opening', order: 2, tries: 1, text: 'Intro 1' }),
    makeQuestion('open-tried-2', { flow: 'opening', order: 3, tries: 2, text: 'Intro 2' }),
    makeQuestion('story-untried', { flow: 'behavioral', order: 1, tries: 0, mark: 'ready', stories: ['S0'] }),
    makeQuestion('story-no-stories', { flow: 'cv', order: 1, tries: 3, mark: 'ready', stories: [] }),
    makeQuestion('story-wrong-flow', { flow: 'sre-core', order: 1, tries: 3, mark: 'ready', stories: ['SX'] }),
    makeQuestion('s-none', { flow: 'cv', order: 2, tries: 1, mark: 'none', stories: ['S-none'] }),
    makeQuestion('s-not-yet', { flow: 'behavioral', order: 2, tries: 1, mark: 'not-yet', stories: ['S-ny'] }),
    makeQuestion('s-almost-2', { flow: 'behavioral', order: 3, tries: 1, mark: 'almost', stories: ['S-almost'] }),
    makeQuestion('s-ready-1', { flow: 'cv', order: 3, tries: 2, mark: 'ready', stories: ['  S1  '] }),
    makeQuestion('s-ready-dup', { flow: 'behavioral', order: 4, tries: 2, mark: 'ready', stories: ['S1', 'S2'] }),
    makeQuestion('s-almost-1', { flow: 'cv', order: 4, tries: 1, mark: 'almost', stories: ['S-almost-first'] }),
    makeQuestion('ask-1', { flow: 'reverse', order: 1, tries: 0, text: 'Ask 1' }),
    makeQuestion('ask-2', { flow: 'reverse', order: 2, tries: 0, text: 'Ask 2' }),
    makeQuestion('ask-3', { flow: 'reverse', order: 3, tries: 1, text: 'Ask 3' }),
  ];

  const steps = planWarmup(qs, 'int');
  assert.deepEqual(steps, [
    { kind: 'intro', qid: 'open-tried-1', text: 'Intro 1', seconds: 60 },
    { kind: 'story', qid: 's-ready-1', text: 'Question s-ready-1', seconds: 120 },
    { kind: 'story', qid: 's-almost-1', text: 'Question s-almost-1', seconds: 120 },
    { kind: 'story', qid: 's-almost-2', text: 'Question s-almost-2', seconds: 120 },
    { kind: 'ask', qid: 'ask-1', text: 'Ask 1', seconds: 30 },
    { kind: 'ask', qid: 'ask-2', text: 'Ask 2', seconds: 30 },
    { kind: 'sheet', qid: null, text: SHEET_STEP_TEXT, seconds: 180 },
  ]);
});

test('planWarmup returns only sheet when no qualifying questions exist', () => {
  const qs = [
    makeQuestion('retired', { flow: 'opening', tries: 2, status: 'retired' }),
    makeQuestion('other', { setId: 'ext', flow: 'reverse', tries: 0 }),
  ];
  assert.deepEqual(planWarmup(qs, 'int'), [
    { kind: 'sheet', qid: null, text: SHEET_STEP_TEXT, seconds: 180 },
  ]);
});

test('readiness counts marks per non-reverse flow and adds all row', () => {
  const qs = [
    makeQuestion('o1', { flow: 'opening', mark: 'ready' }),
    makeQuestion('o2', { flow: 'opening', mark: 'almost' }),
    makeQuestion('c1', { flow: 'cv', mark: 'not-yet' }),
    makeQuestion('c2', { flow: 'cv', mark: 'none' }),
    makeQuestion('c3', { flow: 'cv', mark: 'ready' }),
    makeQuestion('rev', { flow: 'reverse', mark: 'ready' }),
    makeQuestion('ret', { flow: 'mindset', mark: 'ready', status: 'retired' }),
    makeQuestion('ext', { setId: 'ext', flow: 'mindset', mark: 'ready' }),
  ];

  assert.deepEqual(readiness(qs, 'int'), [
    { flow: 'opening', total: 2, ready: 1, almost: 1, notYet: 0, none: 0 },
    { flow: 'cv', total: 3, ready: 1, almost: 0, notYet: 1, none: 1 },
    { flow: 'all', total: 5, ready: 2, almost: 1, notYet: 1, none: 1 },
  ]);
});

test('readiness returns empty array when no non-reverse questions remain', () => {
  const qs = [
    makeQuestion('rev', { flow: 'reverse', mark: 'ready' }),
    makeQuestion('ret', { flow: 'opening', status: 'retired' }),
    makeQuestion('ext', { setId: 'ext', flow: 'opening' }),
  ];
  assert.deepEqual(readiness(qs, 'int'), []);
  assert.deepEqual(readiness([], 'int'), []);
});

test('jdCoverage returns [] for null/undefined, filters retired/missing qids, and picks best mark', () => {
  assert.deepEqual(jdCoverage(null, []), []);
  assert.deepEqual(jdCoverage(undefined, []), []);

  const jd: PrepJd = {
    company: 'Acme',
    role: 'SRE',
    url: 'https://example.com',
    brief: [],
    must: [
      { id: 'm1', text: 'K8s', have: 'yes', qids: ['q-missing', 'q-ny', 'q-almost', 'q-retired'], study: null },
      { id: 'm2', text: 'TF', have: 'partial', qids: ['q-base-ready', 'q-none'], study: 'Read docs' },
      { id: 'm3', text: 'Go', have: 'no', qids: ['q-retired', 'q-missing'], study: 'Practice' },
    ],
  };
  const qs: DayQuestion[] = [
    makeQuestion('q-ny', { setId: 'pack-1', mark: 'not-yet' }),
    makeQuestion('q-almost', { setId: 'pack-1', mark: 'almost' }),
    makeQuestion('q-retired', { setId: 'pack-1', mark: 'ready', status: 'retired' }),
    makeQuestion('q-base-ready', { setId: 'ext-base', mark: 'ready' }),
    makeQuestion('q-none', { setId: 'pack-1', mark: 'none' }),
  ];

  assert.deepEqual(jdCoverage(jd, qs), [
    { id: 'm1', text: 'K8s', have: 'yes', study: null, qids: ['q-ny', 'q-almost'], best: 'almost' },
    { id: 'm2', text: 'TF', have: 'partial', study: 'Read docs', qids: ['q-base-ready', 'q-none'], best: 'ready' },
    { id: 'm3', text: 'Go', have: 'no', study: 'Practice', qids: [], best: null },
  ]);
});

test('activatePack activates target pack, pauses other active packs, and leaves non-pack sets alone', () => {
  const jd: PrepJd = { company: 'Acme', role: 'SRE', url: '', must: [], brief: [] };
  const sets = [
    { id: 'int', status: 'active' as const, jd: null },
    { id: 'ext-base', jd: undefined },
    { id: 'pack-1', status: 'active' as const, jd },
    { id: 'pack-2', status: 'paused' as const, jd },
    { id: 'pack-3', status: 'closed' as const, jd },
    { id: 'pack-implicit', jd },
  ];

  assert.deepEqual(activatePack(sets, 'unknown'), []);
  assert.deepEqual(activatePack(sets, 'pack-2'), [
    { id: 'pack-2', status: 'active' },
    { id: 'pack-1', status: 'paused' },
    { id: 'pack-implicit', status: 'paused' },
  ]);
  assert.deepEqual(activatePack(sets, 'pack-1'), [{ id: 'pack-implicit', status: 'paused' }]);
});

test('realToMove returns non-retired real question ids in the given pack', () => {
  const qs = [
    { id: 'r1', setId: 'p1', origin: 'real', status: 'active' },
    { id: 'r2', setId: 'p1', origin: 'real', status: 'stale' },
    { id: 'r-ret', setId: 'p1', origin: 'real', status: 'retired' },
    { id: 'seed-1', setId: 'p1', origin: 'seed', status: 'active' },
    { id: 'other-pack', setId: 'p2', origin: 'real', status: 'active' },
  ];
  assert.deepEqual(realToMove(qs, 'p1'), ['r1', 'r2']);
});

test('baseExternalId finds first non-closed external set without jd', () => {
  const jd: PrepJd = { company: 'Acme', role: 'SRE', url: '', must: [], brief: [] };
  assert.equal(
    baseExternalId([
      { id: 'int', target: 'internal', jd: null },
      { id: 'pack', target: 'external', jd, status: 'active' },
      { id: 'ext-closed', target: 'external', jd: null, status: 'closed' },
      { id: 'ext-base', target: 'external', jd: null, status: 'paused' },
      { id: 'ext-base-2', target: 'external' },
    ]),
    'ext-base',
  );
  assert.equal(baseExternalId([{ id: 'pack', target: 'external', jd }]), null);
});
