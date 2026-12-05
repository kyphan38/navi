import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  FLOW_LIMITS,
  buildEnrichPrompt,
  buildReviewPrompt,
  fakeEnrich,
  fakeReview,
  parseEnrich,
  parseReview,
  reviewText,
  type PrepQuestionLite,
} from '../functions/src/prep.ts';
import { buildCurveballPrompt, buildSummaryPrompt, curveballSlot as serverSlot, fakeCurveball, fakeSummary, isMockMinutes, parseCurveball, parseSummary } from '../functions/src/prepMock.ts';
import { applyVerdictOn, isDayId, verdictOfDrill, vnDay } from '../functions/src/prepSchedule.ts';
import { speechNumbers as serverSpeech } from '../functions/src/speechNumbers.ts';
import { PLAIN_ENGLISH } from '../functions/src/style.ts';
import { FLOW_TIME_SEC, applyVerdict, sendBlockers } from '@/lib/prep';
import { dayOf } from '@/lib/day';
import { curveballSlot as clientSlot } from '@/lib/prep-mock';
import { speechNumbers as appSpeech } from '@/lib/speech-numbers';
import type { Mark, Verdict } from '@/types/prep';

const q: PrepQuestionLite = {
  flow: 'cv',
  text: 'Tell me about the release runsheet.',
  intent: 'To check ownership.',
  goodSignals: ['Clear scope'],
  redFlags: ['Vague'],
  checklist: ['Before', 'After'],
  stories: ['Runsheet'],
  probes: [{ level: 1, text: 'Why?' }],
  context: '',
  pinned: null,
};

test('review prompt carries facts, rules and the transcript', () => {
  const p = buildReviewPrompt({
    persona: 'Former SRE lead',
    question: q,
    cvLine: 'Cut release prep to 1-2 days.',
    facts: ['40+ releases'],
    turns: [
      { role: 'q', text: q.text },
      { role: 'a', text: 'I wrote it.', seconds: 200 },
    ],
    previous: { misses: ['No number'], fix: ['Add a number'] },
    debate: [],
    current: null,
    action: 'answer',
  });
  assert.ok(p.startsWith(PLAIN_ENGLISH));
  for (const s of ['Former SRE lead', '40+ releases', 'Cut release prep to 1-2 days.', 'Candidate (200 s): I wrote it.', 'Gap-bridge', 'No number', 'Follow-ups still allowed after this answer: 3']) {
    assert.ok(p.includes(s), s);
  }
  assert.ok(!p.includes('disagrees'));
  assert.ok(!p.includes(String.fromCharCode(0x2014)), 'no long dash in the prompt');
});

test('pushback prompt holds the anti-sycophancy rule and the talk', () => {
  const p = buildReviewPrompt({
    persona: '',
    question: q,
    cvLine: null,
    facts: [],
    turns: [{ role: 'q', text: q.text }, { role: 'a', text: 'x' }],
    previous: null,
    debate: [{ by: 'me', text: 'TVT is a gate.' }],
    current: { ...parseReview(fakeReview(), 1, false).review, honesty: ['Said gate, facts say manual'], cold: true },
    action: 'pushback',
  });
  assert.ok(p.includes('Your last review: verdict almost.'));
  assert.ok(p.includes('Said gate, facts say manual'));
  assert.ok(p.includes('Never change the verdict only because they disagree'));
  assert.ok(p.includes('me: TVT is a gate.'));
});

test('parseReview clamps lists and drops follow-ups when none are left', () => {
  const r = parseReview(fakeReview(), 0, false);
  assert.equal(r.review.verdict, 'almost');
  assert.equal(r.review.nextProbe, null);
  assert.equal(r.review.recited, false);
  const many = JSON.parse(fakeReview());
  many.fix = ['a', 'b', 'c', 'd'];
  many.gap = 'none';
  many.study = 'Read X';
  many.recited = true;
  const r2 = parseReview(JSON.stringify(many), 2, true);
  assert.equal(r2.review.fix.length, 3);
  assert.equal(r2.review.gap, null);
  assert.equal(r2.review.study, null);
  assert.equal(r2.review.recited, true);
  assert.equal(r2.review.nextProbe, 'What would you do differently next time?');
  assert.throws(() => parseReview(JSON.stringify({ ...many, verdict: 'great' }), 1, false));
});

test('enrich prompt and parser', () => {
  assert.ok(buildEnrichPrompt('p', q, null, ['fact one']).includes('fact one'));
  const e = parseEnrich(fakeEnrich());
  assert.deepEqual(
    e.probes.map((p) => p.level),
    [1, 2, 3],
  );
  assert.throws(() => parseEnrich('{"intent":""}'));
});

test('flow limits match the plan', () => {
  assert.equal(FLOW_LIMITS.opening.depthMax, 0);
  assert.equal(FLOW_LIMITS.cv.depthMax, 3);
  assert.equal(FLOW_LIMITS.scenario.depthMax, 4);
});

test('server schedule gives the same result as the app', () => {
  const now = new Date(2026, 11, 5, 10).getTime();
  const today = dayOf(now);
  const marks: Mark[] = ['none', 'not-yet', 'almost', 'ready'];
  const verdicts: Verdict[] = ['not-yet', 'almost', 'ready'];
  for (const mark of marks)
    for (const verdict of verdicts)
      for (const cold of [true, false])
        for (const lastReadyDay of [null, today])
          for (const readyStep of [0, 1, 2] as const)
            for (const date of [null, '2026-12-08', '2027-01-30']) {
              const s = { mark, readyStep, lastReadyDay, tries: 2 };
              assert.deepEqual(applyVerdictOn(s, verdict, cold, now, today, date), applyVerdict(s, verdict, cold, now, date), `${mark} ${verdict} ${cold} ${lastReadyDay} ${readyStep} ${date}`);
            }
});

test('day checks', () => {
  assert.equal(isDayId('2026-12-05'), true);
  assert.equal(isDayId('2026-02-30'), false);
  assert.equal(isDayId('today'), false);
  // 2026-12-05 02:00 in Vietnam is still the day before (day starts at 04:00).
  assert.equal(vnDay(Date.UTC(2026, 11, 4, 19)), '2026-12-04');
  assert.equal(vnDay(Date.UTC(2026, 11, 4, 21)), '2026-12-05');
});

test('client time limits match the server', () => {
  for (const [flow, sec] of Object.entries(FLOW_TIME_SEC)) assert.equal(sec, FLOW_LIMITS[flow as keyof typeof FLOW_LIMITS].timeSec, flow);
});

test('sendBlockers joins internal data and blocklist hits without repeats', () => {
  const find = (t: string) => (t.includes('10.0.0.1') ? ['10.0.0.1'] : []);
  assert.deepEqual(sendBlockers('At Acme the host 10.0.0.1 failed', ['acme'], find), ['10.0.0.1', 'acme']);
  assert.deepEqual(sendBlockers('Acmeville is fine', ['acme'], find), []);
});

test('audio and short modes change the prompt', () => {
  const base = {
    persona: '',
    question: q,
    cvLine: null,
    facts: [],
    turns: [
      { role: 'q' as const, text: q.text },
      { role: 'a' as const, text: '(the audio below)' },
    ],
    previous: null,
    debate: [],
    current: null,
    action: 'answer' as const,
  };
  const audio = buildReviewPrompt({ ...base, audio: true });
  const withJd = buildReviewPrompt({ ...base, jdMust: ['Kubernetes in production'] });
  assert.match(withJd, /must-haves \(from the public job description\)/);
  assert.match(withJd, /Kubernetes in production/);
  assert.doesNotMatch(buildReviewPrompt(base), /public job description/);
  assert.ok(audio.includes('word for word'));
  assert.ok(audio.includes('IMDSv2'));
  assert.ok(!audio.includes('Set "transcript" to ""'));
  const text = buildReviewPrompt(base);
  assert.ok(text.includes('Set "transcript" to ""'));
  const short = buildReviewPrompt({ ...base, short: true });
  assert.ok(short.includes('Time limit for one answer: 30 seconds.'));
  assert.ok(short.includes('30-second headline'));
  assert.equal(parseReview(fakeReview(), 1, false).transcript.startsWith('Um,'), true);
});

test('server speech numbers match the app', () => {
  for (const [t, s] of [
    ['Um so I uh built the runsheet', 6],
    ['', 0],
    ['[unclear] one two three', 3],
  ] as const) {
    assert.deepEqual(serverSpeech(t, s), appSpeech(t, s), t);
  }
});

test('mock curveball and summary', () => {
  assert.equal(serverSlot(7), clientSlot(7));
  assert.ok(buildCurveballPrompt('p', ['fact a'], ['Tell me about yourself.']).includes('Tell me about yourself.'));
  const cb = parseCurveball(fakeCurveball());
  assert.equal(cb.flow, 'sre-core');
  assert.deepEqual(
    cb.probes.map((p) => p.level),
    [1, 2],
  );
  assert.equal(parseCurveball(JSON.stringify({ ...JSON.parse(fakeCurveball()), flow: 'cv' })).flow, 'sre-core');
  assert.throws(() => parseCurveball('{"text":""}'));
  const p = buildSummaryPrompt('p', [{ question: 'Q1', verdict: 'almost', misses: ['no number'], honesty: [], seconds: 90 }]);
  assert.ok(p.includes('Q1') && p.includes('no number') && p.includes('90 s'));
  assert.equal(parseSummary(fakeSummary()).practise.length, 2);
  assert.equal(isMockMinutes(45), true);
  assert.equal(isMockMinutes(40), false);
});

test('drill score maps to a prep verdict', () => {
  assert.equal(verdictOfDrill(null), null);
  assert.equal(verdictOfDrill(85), 'ready');
  assert.equal(verdictOfDrill(60), 'almost');
  assert.equal(verdictOfDrill(30), 'not-yet');
});

test('reviewText joins every text field of a review for the scan', () => {
  const t = reviewText({ hits: ['a'], misses: ['b'], fix: ['c'], keep: 'd', nextProbe: 'e', study: null, outline: ['f'], language: ['g'] });
  for (const w of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) assert.ok(t.split('\n').includes(w), w);
  assert.equal(reviewText({}), '');
});
