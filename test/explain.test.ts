import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ANALOGIES } from '@/lib/explain-analogies';
import { ANALOGY_LIMITS, AUDIENCES, CATEGORIES, CHECKLIST, FRAMES, LENSES, checkAnalogy, filterAnalogies, framesFor, lensOf } from '@/lib/explain-playbook';

const words = (s: string) => s.trim().split(/\s+/).length;
const every = JSON.stringify({ ANALOGIES, FRAMES, LENSES, CHECKLIST });

test('six frames, each with 3-4 steps and all text filled', () => {
  assert.equal(FRAMES.length, 6);
  assert.equal(new Set(FRAMES.map((f) => f.id)).size, 6);
  for (const f of FRAMES) {
    assert.ok(f.steps.length >= 3 && f.steps.length <= 4, f.id);
    assert.ok(f.audiences.length > 0, f.id);
    for (const k of ['name', 'code', 'whenToUse', 'template', 'badExample', 'goodExample'] as const) assert.ok(f[k].trim(), `${f.id}.${k}`);
    assert.equal(f.code.split('-').length, f.steps.length, `${f.id} code matches steps`);
  }
});

test('framesFor: all returns every frame; each audience gets incident and spoken frames', () => {
  assert.equal(framesFor('all').length, 6);
  for (const a of AUDIENCES) {
    const ids = framesFor(a.id).map((f) => f.id);
    assert.ok(ids.includes('incident-update') && ids.includes('spoken-60s'), a.id);
  }
  assert.deepEqual(framesFor('dev-qe').map((f) => f.id), ['incident-update', 'infra-for-dev', 'spoken-60s']);
});

test('one lens per audience, 3 cares and 4-6 swaps each', () => {
  assert.deepEqual(LENSES.map((l) => l.id), AUDIENCES.map((a) => a.id));
  for (const l of LENSES) {
    assert.equal(l.careAbout.length, 3, l.id);
    assert.ok(l.swaps.length >= 4 && l.swaps.length <= 6, l.id);
    assert.ok(l.leadWith && l.written && l.spoken, l.id);
    assert.ok(words(l.spoken) < words(l.written), `${l.id} spoken is shorter`);
  }
  assert.equal(lensOf('pm').id, 'pm');
});

test('about 30 analogies, unique ids, every group used, plain lines under 15 words', () => {
  assert.ok(ANALOGIES.length >= 28 && ANALOGIES.length <= 34);
  assert.equal(new Set(ANALOGIES.map((a) => a.id)).size, ANALOGIES.length);
  for (const c of CATEGORIES) assert.ok(ANALOGIES.some((a) => a.category === c.id), c.id);
  for (const a of ANALOGIES) {
    assert.ok(words(a.plain) < 15, `${a.id}: ${words(a.plain)} words`);
    assert.ok(a.analogy && a.forDevQe && a.forBusiness, a.id);
    assert.ok(a.term.length <= ANALOGY_LIMITS.term && a.analogy.length <= ANALOGY_LIMITS.analogy, a.id);
  }
});

test('five checklist lines', () => {
  assert.equal(CHECKLIST.length, 5);
});

test('no em dash anywhere in the playbook', () => {
  assert.ok(!every.includes(String.fromCharCode(0x2014)));
});

test('filterAnalogies: by group and by every query word, case does not matter', () => {
  assert.equal(filterAnalogies(ANALOGIES, '', 'all').length, ANALOGIES.length);
  assert.ok(filterAnalogies(ANALOGIES, '', 'payments').every((a) => a.category === 'payments'));
  assert.deepEqual(filterAnalogies(ANALOGIES, 'TLS expired', 'all').map((a) => a.id), ['tls-cert-expired']);
  assert.deepEqual(filterAnalogies(ANALOGIES, 'tls', 'payments'), []);
});

test('checkAnalogy: trims, needs term and analogy, keeps rules limits, blocks internal data', () => {
  const ok = checkAnalogy({ term: '  Kafka lag ', category: 'data-cache', plain: '', analogy: ' Mail waits in the mailroom. ' });
  assert.deepEqual(ok, { ok: true, value: { term: 'Kafka lag', category: 'data-cache', plain: '', analogy: 'Mail waits in the mailroom.' } });
  assert.equal(checkAnalogy({ term: ' ', category: 'payments', plain: '', analogy: 'x' }).ok, false);
  assert.equal(checkAnalogy({ term: 'x', category: 'payments', plain: '', analogy: 'y'.repeat(501) }).ok, false);
  assert.equal(checkAnalogy({ term: 'x', category: 'nope' as never, plain: '', analogy: 'y' }).ok, false);
  const leak = checkAnalogy({ term: 'db', category: 'payments', plain: '', analogy: 'like pay-db.corp at 10.0.0.1' });
  assert.equal(leak.ok, false);
  assert.match(leak.ok ? '' : leak.error, /IP address/);
});
