import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findInternalData } from '@/lib/internal-data';
import { hashText } from '@/lib/prep';
import { loadBlocklist, parsePrepSeed, planImport, planSetStatus, saveBlocklist, scanSeed } from '@/lib/prep-import';
import type { PrepQuestion, PrepSeed, PrepSet } from '@/types/prep';

function makeRawSeed() {
  return {
    version: '2026-12-05',
    cv: [
      { id: 'cv-deploy', section: 'work', text: 'Automated blue-green releases across two accounts.' },
      { id: 'cv-cost', section: 'work', text: 'Cut non-prod cloud spend by 20 percent.' },
    ],
    facts: ['Maintained two core pipelines.', 'No on-call rotation yet.'],
    blocklist: ['ACME-SECRET', '999 USD'],
    sets: [
      {
        id: 'internal-sre',
        title: 'Internal SRE transfer',
        target: 'internal' as const,
        persona: 'Hiring manager focused on toil and reliability.',
        interviewDate: '2027-01-10',
      },
      {
        id: 'ext-devops',
        title: 'External DevOps',
        target: 'external' as const,
        persona: 'Senior engineer testing fundamentals.',
        interviewDate: null,
      },
    ],
    questions: [
      {
        id: 'int-open-1',
        set: 'internal-sre',
        flow: 'opening',
        cvRef: null,
        text: 'Tell me about yourself.',
      },
      {
        id: 'int-cv-1',
        set: 'internal-sre',
        flow: 'cv',
        cvRef: 'cv-deploy',
        text: 'Walk me through your release pipeline.',
        intent: 'Check depth on rollout safety.',
        goodSignals: ['Mentions rollback per component'],
        redFlags: ['Skips verification'],
        checklist: ['Blue-green flow', 'Rollback trigger'],
        stories: ['release-automation'],
        probes: [{ level: 2, text: 'What happens if verification fails?' }],
      },
      {
        id: 'int-cv-2',
        set: 'internal-sre',
        flow: 'cv',
        cvRef: 'cv-cost',
        text: 'How did you lower cloud spend?',
      },
      {
        id: 'ext-open-1',
        set: 'ext-devops',
        flow: 'opening',
        cvRef: null,
        text: 'What kind of systems do you work on?',
      },
    ],
  };
}

function makeExisting(id: string, overrides: Partial<PrepQuestion> = {}): PrepQuestion & { id: string } {
  return {
    id,
    setId: 'internal-sre',
    flow: 'cv',
    order: 0,
    cvRef: null,
    cvHash: null,
    text: `Old text for ${id}`,
    intent: '',
    goodSignals: [],
    redFlags: [],
    checklist: [],
    stories: [],
    probes: [],
    status: 'active',
    origin: 'seed',
    context: 'my personal note',
    pinned: ['story-1'],
    revealedDay: '2026-12-01',
    studyNote: 'review metrics',
    studiedAt: 100,
    mark: 'almost',
    tries: 3,
    lastAt: 200,
    nextAt: 300,
    lastReadyDay: null,
    readyStep: 1,
    ...overrides,
  };
}

test('parsePrepSeed accepts a valid seed and defaults optional question fields', () => {
  const seed = parsePrepSeed(makeRawSeed());
  assert.equal(seed.version, '2026-12-05');
  assert.equal(seed.sets.length, 2);
  assert.equal(seed.questions.length, 4);

  const q0 = seed.questions[0];
  assert.equal(q0.intent, '');
  assert.deepEqual(q0.goodSignals, []);
  assert.deepEqual(q0.redFlags, []);
  assert.deepEqual(q0.checklist, []);
  assert.deepEqual(q0.stories, []);
  assert.deepEqual(q0.probes, []);

  const q1 = seed.questions[1];
  assert.equal(q1.intent, 'Check depth on rollout safety.');
  assert.deepEqual(q1.probes, [{ level: 2, text: 'What happens if verification fails?' }]);
});

test('parsePrepSeed throws clear errors on invalid shape or limits', () => {
  // Unknown flow
  const badFlow = makeRawSeed();
  badFlow.questions[0].flow = 'unknown-flow';
  assert.throws(() => parsePrepSeed(badFlow), /unknown flow/i);

  // Duplicate question id
  const dupId = makeRawSeed();
  dupId.questions[1].id = dupId.questions[0].id;
  assert.throws(() => parsePrepSeed(dupId), /duplicate question id/i);

  // Unknown set
  const badSet = makeRawSeed();
  badSet.questions[0].set = 'missing-set';
  assert.throws(() => parsePrepSeed(badSet), /unknown set/i);

  // Unknown cvRef
  const badCv = makeRawSeed();
  badCv.questions[0].cvRef = 'no-such-cv';
  assert.throws(() => parsePrepSeed(badCv), /unknown cvRef/i);

  // Over-limit text (> 1000 chars)
  const longText = makeRawSeed();
  longText.questions[0].text = 'x'.repeat(1001);
  assert.throws(() => parsePrepSeed(longText), /1000/);

  // Empty questions list
  const noQuestions = makeRawSeed();
  noQuestions.questions = [];
  assert.throws(() => parsePrepSeed(noQuestions), /no questions/i);
});

test('scanSeed reports unique blocklist and findInternal hits with source ids', () => {
  const raw = makeRawSeed();
  raw.questions[1].text = 'Did you use ACME-SECRET or SecretProj in release?';
  raw.questions[1].probes = [{ level: 1, text: 'What about ACME-SECRET again?' }];
  raw.facts[0] = 'Cost was 999 USD per month.';
  const seed: PrepSeed = parsePrepSeed(raw);

  const findInternal = (text: string) => (text.includes('SecretProj') ? ['SecretProj'] : []);
  const hits = scanSeed(seed, findInternal);

  assert.deepEqual(hits, ['fact-1: 999 USD', 'int-cv-1: ACME-SECRET', 'int-cv-1: SecretProj']);
});

test('planImport on empty existing creates all questions with per set+flow order and cvHash', () => {
  const seed = parsePrepSeed(makeRawSeed());
  const now = 1_700_000_000_000;
  const plan = planImport(seed, [], now);

  assert.equal(plan.source.version, '2026-12-05');
  assert.equal(plan.source.importedAt, now);
  assert.equal('blocklist' in plan.source, false);
  assert.equal(plan.sets.length, 2);
  assert.equal(plan.create.length, 4);
  assert.equal(plan.update.length, 0);
  assert.deepEqual(plan.counts, { add: 4, stale: 0, retire: 0, revive: 0, keep: 0 });

  const byId = new Map(plan.create.map((q) => [q.id, q]));
  assert.equal(byId.get('int-open-1')?.order, 0);
  assert.equal(byId.get('int-cv-1')?.order, 0);
  assert.equal(byId.get('int-cv-2')?.order, 1);
  assert.equal(byId.get('ext-open-1')?.order, 0);

  assert.equal(byId.get('int-open-1')?.cvHash, null);
  assert.equal(byId.get('int-cv-1')?.cvHash, hashText(seed.cv[0].text));
  assert.equal(byId.get('int-cv-1')?.status, 'active');
  assert.equal(byId.get('int-cv-1')?.origin, 'seed');
  assert.equal(byId.get('int-cv-1')?.mark, 'none');
  assert.equal(byId.get('int-cv-1')?.tries, 0);
});

test('planImport handles stale, retire, revive, keep, and skips manual/real questions', () => {
  const seed = parsePrepSeed(makeRawSeed());
  const costHash = hashText(seed.cv[1].text);

  const existing: (PrepQuestion & { id: string })[] = [
    // CV text changed -> stale (must keep progress fields untouched)
    makeExisting('int-cv-1', { cvRef: 'cv-deploy', cvHash: 'oldhash0', status: 'active' }),
    // Same cvHash -> keep (seed content updated, status not patched)
    makeExisting('int-cv-2', { cvRef: 'cv-cost', cvHash: costHash, status: 'active' }),
    // Was retired, now back in seed -> revive
    makeExisting('int-open-1', { flow: 'opening', cvRef: null, cvHash: null, status: 'retired' }),
    // Missing from seed -> retire
    makeExisting('old-seed-q', { status: 'active' }),
    // Manual and real questions -> never patched
    makeExisting('manual-q', { origin: 'manual', status: 'active' }),
    makeExisting('real-q', { origin: 'real', status: 'active' }),
  ];

  const plan = planImport(seed, existing, 1_700_000_000_000);
  assert.deepEqual(plan.counts, { add: 1, stale: 1, retire: 1, revive: 1, keep: 3 });
  assert.deepEqual(
    plan.create.map((q) => q.id),
    ['ext-open-1'],
  );

  const updates = new Map(plan.update.map((u) => [u.id, u.patch]));

  // Stale patch updates status, cvHash, and seed content, but never touches progress fields.
  const stalePatch = updates.get('int-cv-1');
  assert.ok(stalePatch);
  assert.equal(stalePatch.status, 'stale');
  assert.equal(stalePatch.cvHash, hashText(seed.cv[0].text));
  assert.equal(stalePatch.text, 'Walk me through your release pipeline.');
  assert.equal('mark' in stalePatch, false);
  assert.equal('tries' in stalePatch, false);
  assert.equal('context' in stalePatch, false);
  assert.equal('studyNote' in stalePatch, false);

  // Revive patch sets status active, cvHash, and seed content.
  const revivePatch = updates.get('int-open-1');
  assert.ok(revivePatch);
  assert.equal(revivePatch.status, 'active');
  assert.equal(revivePatch.cvHash, null);
  assert.equal(revivePatch.text, 'Tell me about yourself.');

  // Keep (seed) patches seed content only, leaving status unchanged.
  const keepPatch = updates.get('int-cv-2');
  assert.ok(keepPatch);
  assert.equal('status' in keepPatch, false);
  assert.equal(keepPatch.text, 'How did you lower cloud spend?');

  // Retire patch sets status retired only.
  assert.deepEqual(updates.get('old-seed-q'), { status: 'retired' });

  // Manual and real questions get no patch at all.
  assert.equal(updates.has('manual-q'), false);
  assert.equal(updates.has('real-q'), false);
});

test('loadBlocklist and saveBlocklist round trip and handle bad JSON', () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };

  assert.deepEqual(loadBlocklist(store), []);

  saveBlocklist(store, ['FIS', '200 USD']);
  assert.equal(data.get('navi.prep.blocklist'), JSON.stringify(['FIS', '200 USD']));
  assert.deepEqual(loadBlocklist(store), ['FIS', '200 USD']);

  data.set('navi.prep.blocklist', '{bad json');
  assert.deepEqual(loadBlocklist(store), []);

  data.set('navi.prep.blocklist', JSON.stringify({ not: 'an array' }));
  assert.deepEqual(loadBlocklist(store), []);
});

function withPack() {
  const raw = makeRawSeed();
  return {
    ...raw,
    sets: [
      ...raw.sets,
      {
        id: 'pack-acme',
        title: 'Acme DevOps',
        target: 'external' as const,
        persona: 'Engineering manager at a bank.',
        interviewDate: null,
        jd: {
          company: 'Acme',
          role: 'DevOps Engineer',
          url: 'https://example.com/job',
          must: [{ id: 'aws', text: 'AWS in production', have: 'yes', qids: ['int-cv-1'], study: null }],
          brief: ['A digital bank.'],
        },
      },
    ],
    questions: [...raw.questions, { id: 'acme-scn-1', set: 'pack-acme', flow: 'scenario', cvRef: null, text: 'Cut our AWS bill.', drillType: 'cost' }],
  };
}

type LooseJd = { must: { qids: string[] }[]; brief: string[] };
const jdOf = (r: ReturnType<typeof withPack>, i = 2) => (r.sets[i] as unknown as { jd: LooseJd }).jd;

test('parsePrepSeed reads a pack jd and a scenario drillType', () => {
  const seed = parsePrepSeed(withPack());
  const pack = seed.sets.find((s) => s.id === 'pack-acme')!;
  assert.equal(pack.jd?.company, 'Acme');
  assert.deepEqual(pack.jd?.must[0].qids, ['int-cv-1']);
  assert.equal(seed.sets.find((s) => s.id === 'ext-devops')!.jd, null);
  assert.equal(seed.questions.find((q) => q.id === 'acme-scn-1')!.drillType, 'cost');
});

test('parsePrepSeed rejects bad pack links, drill types and internal packs', () => {
  const badLink = withPack();
  jdOf(badLink).must[0].qids = ['nope'];
  assert.throws(() => parsePrepSeed(badLink), /unknown question nope/);
  const badDrill = withPack();
  (badDrill.questions[badDrill.questions.length - 1] as { drillType: string }).drillType = 'say-no';
  assert.throws(() => parsePrepSeed(badDrill), /unknown drillType/);
  const notScenario = withPack();
  Object.assign(notScenario.questions[0], { drillType: 'cost' });
  assert.throws(() => parsePrepSeed(notScenario), /not a scenario/);
  const internalPack = withPack();
  Object.assign(internalPack.sets[0], { jd: jdOf(internalPack) });
  assert.throws(() => parsePrepSeed(internalPack), /not external/);
});

test('scanSeed scans the pack jd text', () => {
  const raw = withPack();
  jdOf(raw).brief = ['Works with ACME-SECRET.'];
  const hits = scanSeed(parsePrepSeed(raw), () => []);
  assert.ok(hits.some((h) => h.startsWith('pack-acme')));
});

test('scanSeed allows a job id in the pack url; parsePrepSeed rejects a non-http url', () => {
  const raw = withPack();
  (jdOf(raw) as unknown as { url: string }).url = 'https://www.linkedin.com/jobs/view/4487129530/';
  assert.deepEqual(scanSeed(parsePrepSeed(raw), findInternalData), []);
  const bad = withPack();
  (jdOf(bad) as unknown as { url: string }).url = 'javascript:alert(1)';
  assert.throws(() => parsePrepSeed(bad), /must start with http/);
});

test('planSetStatus: a missing internal set closes without moving its real questions', () => {
  const seed = parsePrepSeed(withPack());
  const gone: PrepSet & { id: string } = { id: 'int-old', title: 'Old', target: 'internal', persona: '', interviewDate: null };
  const real = { id: 'r2', setId: 'int-old', origin: 'real', status: 'active' } as unknown as PrepQuestion & { id: string };
  assert.deepEqual(planSetStatus(seed.sets, [gone], [real]).close, [{ id: 'int-old', baseId: 'ext-devops', moveReal: [] }]);
});

test('planSetStatus: new pack active only without another active pack; missing sets close', () => {
  const seed = parsePrepSeed(withPack());
  const fresh = planSetStatus(seed.sets, [], []);
  assert.equal(fresh.status['pack-acme'], 'active');
  assert.equal(fresh.status['ext-devops'], 'active');

  const other: PrepSet & { id: string } = { id: 'pack-old', title: 'Old', target: 'external', persona: '', interviewDate: null, status: 'active', jd: { company: 'Old', role: 'r', url: '', must: [], brief: [] } };
  const real = { id: 'r1', setId: 'pack-old', origin: 'real', status: 'active' } as unknown as PrepQuestion & { id: string };
  const plan = planSetStatus(seed.sets, [other], [real]);
  assert.equal(plan.status['pack-acme'], 'active', 'pack-old is gone from the seed, so it does not count');
  assert.deepEqual(plan.close, [{ id: 'pack-old', baseId: 'ext-devops', moveReal: ['r1'] }]);

  const kept = planSetStatus([...seed.sets, { ...other }], [other], [real]);
  assert.equal(kept.status['pack-acme'], 'paused');
  assert.deepEqual(kept.close, []);
});
