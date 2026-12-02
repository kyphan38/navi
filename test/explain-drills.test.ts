import assert from 'node:assert/strict';
import { test } from 'node:test';

import { DRILLS, EXPLAIN_TYPES, TECH_AI, isExplainType } from '../functions/src/drill/catalog.ts';
import { TALK_DRILLS } from '../functions/src/drill/catalog-talk.ts';
import { ownDrillPath, scenarioFromDrill } from '../functions/src/drill/from-drill.ts';
import { PUSHBACK_REVEAL, buildAnswerPrompt, buildFinishPrompt, buildStartPrompt } from '../functions/src/drill/prompts.ts';
import { AUDIENCES, READERS } from '../functions/src/explain.ts';

const profile = { role: 'DevOps engineer', years: 2, context: 'payment app', focus: 'reliability' };

test('explain drills are comms drills with all levels and their own topics', () => {
  for (const t of EXPLAIN_TYPES) {
    assert.equal(DRILLS[t].group, 'comms');
    assert.deepEqual([...DRILLS[t].levels], ['easy', 'medium', 'hard']);
    assert.ok(DRILLS[t].topics.length >= 5, t);
    assert.ok(DRILLS[t].criteria.includes('comms'), t);
  }
  assert.ok(isExplainType('explain-pushback'));
  assert.ok(!isExplainType('three-audiences'));
});

test('start prompt names the reader for explain drills only', () => {
  const p = buildStartPrompt(profile, 'explain-translate', 'easy', 'a TLS certificate expired', '', 'work', 'business');
  assert.ok(p.includes(READERS.business));
  assert.match(p, /keep the same reader in every round/);
  const other = buildStartPrompt(profile, 'incident', 'easy', 'x', '', 'work', 'business');
  assert.ok(!other.includes(READERS.business));
  assert.ok(!buildStartPrompt(profile, 'explain-pushback', 'easy', 'x').includes('The reader in this drill'));
});

test('a past drill becomes the scenario with its own lead', () => {
  const p = buildStartPrompt(profile, 'explain-pushback', 'medium', 'pool full', 'Topic: pool full\nBrief text', 'drill', 'pm');
  assert.match(p, /already solved this technical drill/);
  assert.match(p, /Brief text/);
});

test('ownDrillPath stays under the caller drills; bad ids are refused', () => {
  assert.equal(ownDrillPath('u1', 'abc123'), 'users/u1/drills/abc123');
  for (const bad of ['../x', 'a/b', '', 'a'.repeat(41), 'a.b', 12, null, undefined]) assert.equal(ownDrillPath('u1', bad), null, String(bad));
});

test('scenarioFromDrill: done drills only, topic first, capped', () => {
  assert.equal(scenarioFromDrill({ status: 'active', brief: 'x' }), null);
  assert.equal(scenarioFromDrill({ status: 'done', brief: '  ' }), null);
  assert.equal(scenarioFromDrill(undefined), null);
  assert.equal(scenarioFromDrill({ status: 'done', topic: 'DNS', brief: 'It broke.' }), 'Topic: DNS\nIt broke.');
  assert.equal(scenarioFromDrill({ status: 'done', brief: 'x'.repeat(3000) })!.length, 2000);
  assert.equal(scenarioFromDrill({ status: 'done', type: 'explain-translate', brief: 'x' }), null);
});

test('pushback rounds reveal the reader talking back; other drills do not', () => {
  const key = { truth: 't', seniorPath: 's', rubric: 'r', outline: ['a', 'b', 'c'] };
  const rounds = [{ prompt: 'Explain it', kind: 'message' as const, options: [], hint: '', answer: 'x' }];
  assert.ok(buildAnswerPrompt(profile, 'explain-pushback', 'easy', 'b', key, rounds).includes(PUSHBACK_REVEAL));
  assert.ok(!buildAnswerPrompt(profile, 'explain-translate', 'easy', 'b', key, rounds).includes(PUSHBACK_REVEAL));
});

test('every audience has reader text; the two catalog files share no type', () => {
  assert.deepEqual(Object.keys(READERS).sort(), [...AUDIENCES].sort());
  const talk = new Set(Object.keys(TALK_DRILLS));
  assert.deepEqual(Object.keys(TECH_AI).filter((t) => talk.has(t)), []);
  assert.equal(Object.keys(DRILLS).length, Object.keys(TECH_AI).length + talk.size);
});

test('rounds and finish keep the reader from the hidden key', () => {
  const key = { truth: 't', seniorPath: 's', rubric: 'r', outline: ['a'], audience: 'pm' as const };
  const rounds = [{ prompt: 'p', kind: 'message' as const, options: [], hint: '', answer: 'x' }];
  assert.ok(buildAnswerPrompt(profile, 'explain-translate', 'easy', 'b', key, rounds).includes(READERS.pm));
  assert.ok(buildFinishPrompt(profile, 'explain-pushback', 'easy', 'b', key, rounds).includes(READERS.pm));
  assert.ok(!buildFinishPrompt(profile, 'incident', 'easy', 'b', key, rounds).includes(READERS.pm));
});
