import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MOCK_MINUTES, curveballSlot, planMock } from '@/lib/prep-mock';
import type { PrepQuestion } from '@/types/prep';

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

test('MOCK_MINUTES and curveballSlot', () => {
  assert.deepEqual(MOCK_MINUTES, [30, 45, 60]);
  assert.equal(curveballSlot(6), 3);
  assert.equal(curveballSlot(9), 4);
  assert.equal(curveballSlot(1), 0);
});

test('planMock puts lowest-order opening first even when ready', () => {
  const qs = [
    makeQuestion('op-2', { flow: 'opening', order: 2, mark: 'none' }),
    makeQuestion('op-1', { flow: 'opening', order: 1, mark: 'ready', lastAt: 500 }),
    makeQuestion('cv-1', { flow: 'cv', order: 1, mark: 'not-yet' }),
    makeQuestion('sre-1', { flow: 'sre-core', order: 1, mark: 'none' }),
  ];
  assert.deepEqual(planMock(qs, 'int', 30), ['op-1', 'op-2', 'cv-1', 'sre-1']);
});

test('planMock picks 6, 9, 12 questions for 30, 45, 60 minutes and caps at pool size', () => {
  const flows = ['opening', 'cv', 'mindset', 'sre-core', 'scenario', 'behavioral', 'motivation'] as const;
  const qs = Array.from({ length: 14 }, (_, i) =>
    makeQuestion(`q${i + 1}`, { flow: flows[i % flows.length], order: i + 1 }),
  );
  assert.equal(planMock(qs, 'int', 30).length, 6);
  assert.equal(planMock(qs, 'int', 45).length, 9);
  assert.equal(planMock(qs, 'int', 60).length, 12);
  assert.equal(planMock(qs.slice(0, 3), 'int', 30).length, 3);
});

test('planMock filters by setId and skips retired and reverse questions', () => {
  const qs = [
    makeQuestion('keep', { setId: 'int', flow: 'cv', order: 1 }),
    makeQuestion('other-set', { setId: 'ext', flow: 'cv', order: 1 }),
    makeQuestion('retired', { setId: 'int', flow: 'cv', order: 2, status: 'retired' }),
    makeQuestion('reverse', { setId: 'int', flow: 'reverse', order: 1 }),
    makeQuestion('stale', { setId: 'int', flow: 'mindset', order: 1, status: 'stale' }),
  ];
  assert.deepEqual(planMock(qs, 'int', 30), ['keep', 'stale']);
});

test('planMock ranks weak before ready and null lastAt before older lastAt, then returns in flow order', () => {
  const qs = [
    makeQuestion('ready-old', { flow: 'cv', order: 1, mark: 'ready', lastAt: 100 }),
    makeQuestion('almost-new', { flow: 'cv', order: 2, mark: 'almost', lastAt: 300 }),
    makeQuestion('almost-old', { flow: 'mindset', order: 1, mark: 'almost', lastAt: 100 }),
    makeQuestion('almost-null', { flow: 'motivation', order: 1, mark: 'almost', lastAt: null }),
    makeQuestion('notyet-old', { flow: 'behavioral', order: 1, mark: 'not-yet', lastAt: 200 }),
    makeQuestion('none-null', { flow: 'scenario', order: 1, mark: 'none', lastAt: null }),
    makeQuestion('sre-none', { flow: 'sre-core', order: 1, mark: 'none', lastAt: 50 }),
    makeQuestion('ready-new', { flow: 'motivation', order: 2, mark: 'ready', lastAt: 900 }),
  ];
  // Top 6 by weakness: none-null, sre-none, notyet-old, almost-null, almost-old, almost-new
  // Sorted in FLOWS order: cv, mindset, sre-core, scenario, behavioral, motivation
  assert.deepEqual(planMock(qs, 'int', 30), [
    'almost-new',
    'almost-old',
    'sre-none',
    'none-null',
    'notyet-old',
    'almost-null',
  ]);
});

test('planMock caps at 3 per flow and backfills from overflow when slots remain', () => {
  const qs = [
    makeQuestion('sre-1', { flow: 'sre-core', order: 1, mark: 'none' }),
    makeQuestion('sre-2', { flow: 'sre-core', order: 2, mark: 'none' }),
    makeQuestion('sre-3', { flow: 'sre-core', order: 3, mark: 'none' }),
    makeQuestion('sre-4', { flow: 'sre-core', order: 4, mark: 'none' }),
    makeQuestion('sre-5', { flow: 'sre-core', order: 5, mark: 'none' }),
    makeQuestion('cv-ready', { flow: 'cv', order: 1, mark: 'ready', lastAt: 500 }),
    makeQuestion('beh-ready', { flow: 'behavioral', order: 1, mark: 'ready', lastAt: 600 }),
  ];
  // 3 sre-core + cv-ready + beh-ready = 5, then backfill 1 slot with sre-4
  assert.deepEqual(planMock(qs, 'int', 30), ['cv-ready', 'sre-1', 'sre-2', 'sre-3', 'sre-4', 'beh-ready']);
});
