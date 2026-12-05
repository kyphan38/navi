import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addDays, dayOf, parseDay } from '@/lib/day';
import {
  DAY,
  MARK_SYMBOL,
  applyVerdict,
  hashText,
  isCold,
  prepDiff,
  prepQueue,
  scanBlocklist,
  setStatus,
  setWeights,
  sortFlow,
} from '@/lib/prep';
import type { PrepQuestion } from '@/types/prep';

const NOON_DEC_05 = parseDay('2026-12-05').getTime();

function makeQuestion(id: string, overrides: Partial<PrepQuestion> = {}): PrepQuestion & { id: string } {
  return {
    id,
    setId: 'int',
    flow: 'sre-core',
    order: 1,
    cvRef: null,
    cvHash: null,
    text: `Question ${id}`,
    intent: '',
    goodSignals: [],
    redFlags: [],
    checklist: [],
    stories: [],
    probes: [],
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
    ...overrides,
  };
}

test('hashText normalizes case, spaces, and NFKC into 8 lowercase hex chars', () => {
  const h1 = hashText('  Cut   p99 latency by 40% ');
  const h2 = hashText('cut p99\t\nlatency BY 40%');
  const h3 = hashText('Cut p99 latency by 40\uFF05');
  assert.match(h1, /^[0-9a-f]{8}$/);
  assert.equal(h1, h2);
  assert.equal(h1, h3);
  assert.notEqual(h1, hashText('Cut p99 latency by 50%'));
});

test('MARK_SYMBOL maps every mark to its symbol', () => {
  assert.deepEqual(MARK_SYMBOL, { none: '○', 'not-yet': '◌', almost: '◐', ready: '●' });
});

test('sortFlow sorts by FLOWS order then order asc without mutating input', () => {
  const input = [
    { id: 'a', flow: 'motivation' as const, order: 1 },
    { id: 'b', flow: 'opening' as const, order: 2 },
    { id: 'c', flow: 'opening' as const, order: 1 },
    { id: 'd', flow: 'cv' as const, order: 3 },
  ];
  const copy = [...input];
  const sorted = sortFlow(input);
  assert.deepEqual(
    sorted.map((x) => x.id),
    ['c', 'b', 'd', 'a'],
  );
  assert.deepEqual(input, copy);
});

test('scanBlocklist uses Unicode word boundaries, keeps order and spelling, and skips blanks', () => {
  assert.deepEqual(scanBlocklist('I worked with the FIS team on payments.', ['FIS', 'ABC']), ['FIS']);
  assert.deepEqual(scanBlocklist('We ate FISH for lunch.', ['FIS']), []);
  assert.deepEqual(
    scanBlocklist('Dự án ở Công Ty cũ dùng C++ và FIS.', ['', '   ', 'C++', 'công ty', 'FIS', 'fis']),
    ['C++', 'công ty', 'FIS'],
  );
  assert.deepEqual(scanBlocklist('Người Việt Nam', ['Việt']), ['Việt']);
  assert.deepEqual(scanBlocklist('Người ViệtNam', ['Việt']), []);
});

test('prepDiff handles add, retire, already-retired, revive, stale, and manual/real keep', () => {
  const existing = [
    { id: 'keep-same', origin: 'seed' as const, cvRef: 'cv1', cvHash: 'h1', status: 'active' as const },
    { id: 'stale-changed', origin: 'seed' as const, cvRef: 'cv1', cvHash: 'old', status: 'active' as const },
    { id: 'stale-missing', origin: 'seed' as const, cvRef: 'cv-gone', cvHash: 'old', status: 'active' as const },
    { id: 'retire-me', origin: 'seed' as const, cvRef: null, cvHash: null, status: 'active' as const },
    { id: 'already-retired', origin: 'seed' as const, cvRef: null, cvHash: null, status: 'retired' as const },
    { id: 'revive-me', origin: 'seed' as const, cvRef: null, cvHash: null, status: 'retired' as const },
    { id: 'manual-q', origin: 'manual' as const, cvRef: 'cv1', cvHash: 'old', status: 'active' as const },
    { id: 'real-q', origin: 'real' as const, cvRef: null, cvHash: null, status: 'retired' as const },
  ];
  const seedQuestions = [
    { id: 'keep-same', cvRef: 'cv1' },
    { id: 'stale-changed', cvRef: 'cv1' },
    { id: 'stale-missing', cvRef: 'cv-gone' },
    { id: 'revive-me', cvRef: null },
    { id: 'new-1', cvRef: null },
    { id: 'new-2', cvRef: 'cv1' },
  ];
  const seedCv = [{ id: 'cv1', hash: 'h1' }];

  assert.deepEqual(prepDiff(existing, seedQuestions, seedCv), {
    add: ['new-1', 'new-2'],
    stale: [
      { id: 'stale-changed', cvHash: 'h1' },
      { id: 'stale-missing', cvHash: '' },
    ],
    retire: ['retire-me'],
    revive: ['revive-me'],
    keep: ['keep-same', 'manual-q', 'real-q'],
  });
});

test('isCold is true only on first attempt today when not revealed today', () => {
  assert.equal(isCold({ revealedDay: null }, '2026-12-05', 0), true);
  assert.equal(isCold({ revealedDay: '2026-12-04' }, '2026-12-05', 0), true);
  assert.equal(isCold({ revealedDay: '2026-12-05' }, '2026-12-05', 0), false);
  assert.equal(isCold({ revealedDay: null }, '2026-12-05', 1), false);
});

test('applyVerdict handles cold ready, same-day ready, warm ready, resets, and interview cap', () => {
  const today = dayOf(NOON_DEC_05);

  // Cold ready on day 1 -> readyStep 1, 4-day interval
  const r1 = applyVerdict(
    { mark: 'none', readyStep: 0, lastReadyDay: null, tries: 0 },
    'ready',
    true,
    NOON_DEC_05,
    null,
  );
  assert.deepEqual(r1, {
    mark: 'ready',
    readyStep: 1,
    lastReadyDay: today,
    nextAt: NOON_DEC_05 + 4 * DAY,
    lastAt: NOON_DEC_05,
    tries: 1,
  });

  // Cold ready again on the same day -> readyStep does not advance
  const rSameDay = applyVerdict(r1, 'ready', true, NOON_DEC_05 + 1_000, null);
  assert.equal(rSameDay.readyStep, 1);
  assert.equal(rSameDay.lastReadyDay, today);
  assert.equal(rSameDay.nextAt, NOON_DEC_05 + 1_000 + 4 * DAY);

  // Cold ready on a later day -> readyStep 2, 7-day interval
  const nextDayMs = NOON_DEC_05 + DAY;
  const r2 = applyVerdict(r1, 'ready', true, nextDayMs, null);
  assert.equal(r2.readyStep, 2);
  assert.equal(r2.lastReadyDay, addDays(today, 1));
  assert.equal(r2.nextAt, nextDayMs + 7 * DAY);

  // Warm ready from 'almost' -> stays 'almost', 2-day interval
  const warmFromAlmost = applyVerdict(
    { mark: 'almost', readyStep: 0, lastReadyDay: null, tries: 2 },
    'ready',
    false,
    NOON_DEC_05,
    null,
  );
  assert.equal(warmFromAlmost.mark, 'almost');
  assert.equal(warmFromAlmost.nextAt, NOON_DEC_05 + 2 * DAY);

  // Warm ready when already 'ready' -> stays 'ready', 4-day interval
  const warmFromReady = applyVerdict(
    { mark: 'ready', readyStep: 2, lastReadyDay: '2026-12-01', tries: 3 },
    'ready',
    false,
    NOON_DEC_05,
    null,
  );
  assert.equal(warmFromReady.mark, 'ready');
  assert.equal(warmFromReady.readyStep, 2);
  assert.equal(warmFromReady.nextAt, NOON_DEC_05 + 4 * DAY);

  // not-yet resets readyStep to 0 with 1-day interval
  const notYet = applyVerdict(r2, 'not-yet', true, nextDayMs, null);
  assert.equal(notYet.mark, 'not-yet');
  assert.equal(notYet.readyStep, 0);
  assert.equal(notYet.lastReadyDay, r2.lastReadyDay);
  assert.equal(notYet.nextAt, nextDayMs + DAY);

  // Interview date cap: 5 days left -> floor(5/2) = 2 days max
  const capped = applyVerdict(
    { mark: 'ready', readyStep: 1, lastReadyDay: '2026-12-01', tries: 1 },
    'ready',
    true,
    NOON_DEC_05,
    addDays(today, 5),
  );
  assert.equal(capped.readyStep, 2);
  assert.equal(capped.nextAt, NOON_DEC_05 + 2 * DAY);

  // 1 day left -> min cap is 1 day
  const cappedOne = applyVerdict(
    { mark: 'none', readyStep: 0, lastReadyDay: null, tries: 0 },
    'ready',
    true,
    NOON_DEC_05,
    addDays(today, 1),
  );
  assert.equal(cappedOne.nextAt, NOON_DEC_05 + DAY);
});

test('setWeights covers default, final week, past date, undated fallback, and single group', () => {
  const today = '2026-12-05';
  assert.deepEqual(setWeights([], today), {});

  // Default 0.7 / 0.3
  const def = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-20' },
      { id: 'ext', target: 'external', interviewDate: null },
    ],
    today,
    0.7,
  );
  assert.ok(Math.abs(def.int - 0.7) < 1e-9);
  assert.ok(Math.abs(def.ext - 0.3) < 1e-9);

  // Final week (0..7 days before internal interviewDate) -> 0.9 / 0.1
  const week = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-12' },
      { id: 'ext', target: 'external', interviewDate: null },
    ],
    today,
  );
  assert.ok(Math.abs(week.int - 0.9) < 1e-9);
  assert.ok(Math.abs(week.ext - 0.1) < 1e-9);

  // After date -> internal 0, external 1.0
  const after = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-04' },
      { id: 'ext', target: 'external', interviewDate: null },
    ],
    today,
  );
  assert.equal(after.int, 0);
  assert.equal(after.ext, 1);

  // After date with another undated internal set -> dated gets 0, undated keeps 0.7, external 0.3
  const mixed = setWeights(
    [
      { id: 'int-old', target: 'internal', interviewDate: '2026-12-01' },
      { id: 'int-open', target: 'internal', interviewDate: null },
      { id: 'ext', target: 'external', interviewDate: null },
    ],
    today,
    0.7,
  );
  assert.equal(mixed['int-old'], 0);
  assert.ok(Math.abs(mixed['int-open'] - 0.7) < 1e-9);
  assert.ok(Math.abs(mixed.ext - 0.3) < 1e-9);

  // Single group gets 1.0 split evenly
  const single = setWeights(
    [
      { id: 'e1', target: 'external', interviewDate: null },
      { id: 'e2', target: 'external', interviewDate: null },
    ],
    today,
  );
  assert.equal(single.e1, 0.5);
  assert.equal(single.e2, 0.5);
});

test('prepQueue skips retired and reverse, splits study, applies last-5-days filter, splits 4/2, and backfills', () => {
  const today = dayOf(NOON_DEC_05);
  const sets = [
    { id: 'int', target: 'internal' as const, interviewDate: addDays(today, 20) },
    { id: 'ext', target: 'external' as const, interviewDate: null },
  ];

  // Retired, reverse, study, and slot split 4/2 with max 6
  const qs = [
    makeQuestion('retired', { setId: 'int', status: 'retired' }),
    makeQuestion('reverse', { setId: 'int', flow: 'reverse' }),
    makeQuestion('study-2', { setId: 'int', flow: 'cv', order: 2, studyNote: 'Review SLOs', studiedAt: null }),
    makeQuestion('study-1', { setId: 'ext', flow: 'opening', order: 1, studyNote: 'Draft pitch', studiedAt: null }),
    makeQuestion('not-due', { setId: 'int', mark: 'ready', nextAt: NOON_DEC_05 + DAY }),
    makeQuestion('i1', { setId: 'int', flow: 'opening', order: 1, mark: 'none' }),
    makeQuestion('i2', { setId: 'int', flow: 'cv', order: 1, mark: 'not-yet', nextAt: NOON_DEC_05 }),
    makeQuestion('i3', { setId: 'int', flow: 'sre-core', order: 1, mark: 'almost', nextAt: NOON_DEC_05 }),
    makeQuestion('i4', { setId: 'int', flow: 'sre-core', order: 2, mark: 'ready', nextAt: NOON_DEC_05 }),
    makeQuestion('i5', { setId: 'int', flow: 'scenario', order: 1, mark: 'ready', nextAt: NOON_DEC_05 }),
    makeQuestion('e1', { setId: 'ext', flow: 'cv', order: 2, mark: 'none' }),
    makeQuestion('e2', { setId: 'ext', flow: 'scenario', order: 1, mark: 'almost', nextAt: NOON_DEC_05 }),
    makeQuestion('e3', { setId: 'ext', flow: 'behavioral', order: 1, mark: 'ready', nextAt: NOON_DEC_05 }),
  ];

  const res = prepQueue(qs, sets, NOON_DEC_05, 6, 0.7);
  assert.deepEqual(
    res.study.map((q) => q.id),
    ['study-1', 'study-2'],
  );
  assert.equal(res.due.length, 6);
  assert.equal(res.due.filter((q) => q.setId === 'int').length, 4);
  assert.equal(res.due.filter((q) => q.setId === 'ext').length, 2);
  // Final order: rank 0 (i1, i2, e1), rank 1 (i3, e2), rank 2 (i4)
  assert.deepEqual(
    res.due.map((q) => q.id),
    ['i1', 'i2', 'e1', 'i3', 'e2', 'i4'],
  );

  // Backfill when internal only has 1 item: external fills remaining 5 slots
  const backfillQs = [
    makeQuestion('i1', { setId: 'int', order: 1, mark: 'none' }),
    makeQuestion('e1', { setId: 'ext', order: 1, mark: 'none' }),
    makeQuestion('e2', { setId: 'ext', order: 2, mark: 'none' }),
    makeQuestion('e3', { setId: 'ext', order: 3, mark: 'none' }),
    makeQuestion('e4', { setId: 'ext', order: 4, mark: 'none' }),
    makeQuestion('e5', { setId: 'ext', order: 5, mark: 'none' }),
    makeQuestion('e6', { setId: 'ext', order: 6, mark: 'none' }),
  ];
  const backfilled = prepQueue(backfillQs, sets, NOON_DEC_05, 6);
  assert.equal(backfilled.due.length, 6);
  assert.equal(backfilled.due.filter((q) => q.setId === 'int').length, 1);
  assert.equal(backfilled.due.filter((q) => q.setId === 'ext').length, 5);

  // Last-5-days filter: only cv, opening, motivation, or mark 'almost' are kept
  const closeSets = [{ id: 'int', target: 'internal' as const, interviewDate: addDays(today, 3) }];
  const closeQs = [
    makeQuestion('keep-opening', { setId: 'int', flow: 'opening', mark: 'none' }),
    makeQuestion('keep-cv', { setId: 'int', flow: 'cv', mark: 'ready', nextAt: NOON_DEC_05 }),
    makeQuestion('keep-motivation', { setId: 'int', flow: 'motivation', mark: 'not-yet', nextAt: NOON_DEC_05 }),
    makeQuestion('keep-almost', { setId: 'int', flow: 'scenario', mark: 'almost', nextAt: NOON_DEC_05 }),
    makeQuestion('drop-sre-none', { setId: 'int', flow: 'sre-core', mark: 'none' }),
    makeQuestion('drop-beh-ready', { setId: 'int', flow: 'behavioral', mark: 'ready', nextAt: NOON_DEC_05 }),
  ];
  const closeRes = prepQueue(closeQs, closeSets, NOON_DEC_05, 6);
  assert.deepEqual(
    closeRes.due.map((q) => q.id),
    ['keep-opening', 'keep-motivation', 'keep-almost', 'keep-cv'],
  );
});

test('prepQueue: 80/20 by default, a set share, and at most 2 questions of one flow per set', () => {
  const sets = [
    { id: 'int', target: 'internal' as const, interviewDate: null },
    { id: 'ext', target: 'external' as const, interviewDate: null },
  ];
  const qs = [
    ...[1, 2, 3, 4].map((n) => makeQuestion(`cv${n}`, { setId: 'int', flow: 'cv', order: n, mark: 'none' })),
    ...[1, 2].map((n) => makeQuestion(`mind${n}`, { setId: 'int', flow: 'mindset', order: n, mark: 'none' })),
    ...[1, 2].map((n) => makeQuestion(`sre${n}`, { setId: 'int', flow: 'sre-core', order: n, mark: 'none' })),
    ...[1, 2, 3].map((n) => makeQuestion(`e${n}`, { setId: 'ext', flow: 'sre-core', order: n, mark: 'none' })),
  ];
  const def = prepQueue(qs, sets, NOON_DEC_05, 6);
  assert.equal(def.due.filter((q) => q.setId === 'int').length, 5);
  assert.equal(def.due.filter((q) => q.setId === 'ext').length, 1);
  assert.equal(def.due.filter((q) => q.flow === 'cv').length, 2, 'cv is capped at 2');
  assert.ok(def.due.some((q) => q.flow === 'mindset') && def.due.some((q) => q.id === 'sre1'));

  const half = prepQueue(qs, sets, NOON_DEC_05, 6, 0.5);
  assert.equal(half.due.length, 6);
  assert.equal(half.due.filter((q) => q.setId === 'ext').length, 2, 'ext gets 3 slots but only 2 of one flow');

  // With only one flow left, leftovers fill the day past the cap.
  const oneFlow = prepQueue(qs.filter((q) => q.flow === 'cv'), sets.slice(0, 1), NOON_DEC_05, 6);
  assert.equal(oneFlow.due.length, 4);
});

test('setStatus defaults undefined to active and preserves explicit values', () => {
  assert.equal(setStatus({}), 'active');
  assert.equal(setStatus({ status: 'active' }), 'active');
  assert.equal(setStatus({ status: 'paused' }), 'paused');
  assert.equal(setStatus({ status: 'closed' }), 'closed');
});

test('setWeights handles target packs, 2/3 vs 1/3 split, final-week cases a-d, and paused/closed sets', () => {
  const today = '2026-12-05';
  const approx = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} !== ${expected}`);

  // Paused and closed sets get 0; all inactive returns all zeros
  const allInactive = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: null, status: 'paused' },
      { id: 'pack', target: 'external', interviewDate: null, status: 'closed', pack: true },
    ],
    today,
  );
  assert.deepEqual(allInactive, { int: 0, pack: 0 });

  // Case a: neither final -> internal 0.7, external 0.3 (packs 2/3 = 0.2, base 1/3 = 0.1)
  const caseA = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-20', status: 'active' },
      { id: 'base', target: 'external', interviewDate: null, status: 'active', pack: false },
      { id: 'p1', target: 'external', interviewDate: '2026-12-25', status: 'active', pack: true },
      { id: 'p2', target: 'external', interviewDate: null, status: 'active', pack: true },
      { id: 'p-paused', target: 'external', interviewDate: '2026-12-06', status: 'paused', pack: true },
      { id: 'p-closed', target: 'external', interviewDate: null, status: 'closed', pack: true },
    ],
    today,
    0.7,
  );
  approx(caseA.int, 0.7);
  approx(caseA.base, 0.1);
  approx(caseA.p1, 0.1);
  approx(caseA.p2, 0.1);
  assert.equal(caseA['p-paused'], 0);
  assert.equal(caseA['p-closed'], 0);

  // Case b: only internalFinal -> internal 0.9, external 0.1 (packs 2/3, base 1/3)
  const caseB = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-10' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'p1', target: 'external', interviewDate: '2026-12-20', pack: true },
    ],
    today,
  );
  approx(caseB.int, 0.9);
  approx(caseB.p1, 0.1 * (2 / 3));
  approx(caseB.base, 0.1 * (1 / 3));

  // Case c: only packFinal -> final pack(s) share 0.6, internal 0.4, other external 0
  const caseC = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-25' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'p-soon-1', target: 'external', interviewDate: '2026-12-08', pack: true },
      { id: 'p-soon-2', target: 'external', interviewDate: '2026-12-08', pack: true },
      { id: 'p-later', target: 'external', interviewDate: '2026-12-10', pack: true },
    ],
    today,
  );
  approx(caseC.int, 0.4);
  approx(caseC['p-soon-1'], 0.3);
  approx(caseC['p-soon-2'], 0.3);
  assert.equal(caseC['p-later'], 0);
  assert.equal(caseC.base, 0);

  // Case d1: both in final week, internalFinal <= packFinal (tie goes to internal) -> internal 0.6, final pack 0.4
  const caseDTie = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-09' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'p-tie', target: 'external', interviewDate: '2026-12-09', pack: true },
    ],
    today,
  );
  approx(caseDTie.int, 0.6);
  approx(caseDTie['p-tie'], 0.4);
  assert.equal(caseDTie.base, 0);

  // Case d2: both in final week, packFinal < internalFinal -> final pack 0.6, internal 0.4
  const caseDPack = setWeights(
    [
      { id: 'int', target: 'internal', interviewDate: '2026-12-11' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'p-early', target: 'external', interviewDate: '2026-12-07', pack: true },
    ],
    today,
  );
  approx(caseDPack.int, 0.4);
  approx(caseDPack['p-early'], 0.6);
  assert.equal(caseDPack.base, 0);

  // No activeInternal -> external takes 1.0 split 2/3 packs, 1/3 base
  const onlyExternal = setWeights(
    [
      { id: 'int-paused', target: 'internal', interviewDate: null, status: 'paused' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'pack', target: 'external', interviewDate: null, pack: true },
    ],
    today,
  );
  assert.equal(onlyExternal['int-paused'], 0);
  approx(onlyExternal.pack, 2 / 3);
  approx(onlyExternal.base, 1 / 3);

  // No activeInternal and a pack in its final week -> that pack 0.9, base 0.1, other packs 0
  const packFinalOnly = setWeights(
    [
      { id: 'int-paused', target: 'internal', interviewDate: null, status: 'paused' },
      { id: 'base', target: 'external', interviewDate: null },
      { id: 'p-soon', target: 'external', interviewDate: '2026-12-08', pack: true },
      { id: 'p-later', target: 'external', interviewDate: null, pack: true },
    ],
    today,
  );
  approx(packFinalOnly['p-soon'], 0.9);
  approx(packFinalOnly.base, 0.1);
  assert.equal(packFinalOnly['p-later'], 0);
});

test('prepQueue skips paused/closed study items and keeps mustQids in the last 5 days', () => {
  const today = dayOf(NOON_DEC_05);
  const sets = [
    { id: 'paused-pack', target: 'external' as const, interviewDate: null, status: 'paused' as const, pack: true },
    { id: 'closed-pack', target: 'external' as const, interviewDate: null, status: 'closed' as const, pack: true },
    {
      id: 'active-pack',
      target: 'external' as const,
      interviewDate: addDays(today, 3),
      status: 'active' as const,
      pack: true,
      mustQids: ['must-sre'],
    },
  ];
  const qs = [
    makeQuestion('paused-study', { setId: 'paused-pack', studyNote: 'Read this', studiedAt: null }),
    makeQuestion('paused-due', { setId: 'paused-pack', mark: 'none' }),
    makeQuestion('closed-study', { setId: 'closed-pack', studyNote: 'Old note', studiedAt: null }),
    makeQuestion('active-study', { setId: 'active-pack', studyNote: 'Keep me', studiedAt: null }),
    makeQuestion('must-sre', { setId: 'active-pack', flow: 'sre-core', mark: 'none' }),
    makeQuestion('drop-sre', { setId: 'active-pack', flow: 'sre-core', mark: 'none' }),
  ];

  const res = prepQueue(qs, sets, NOON_DEC_05, 6);
  assert.deepEqual(
    res.study.map((q) => q.id),
    ['active-study'],
  );
  assert.deepEqual(
    res.due.map((q) => q.id),
    ['must-sre'],
  );
});
