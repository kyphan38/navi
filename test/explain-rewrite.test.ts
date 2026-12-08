import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AUDIENCES, CHANNELS, KEEP_REWRITES, buildRewritePrompt, fakeRewrite, idsToTrim, parseRewrite } from '../functions/src/explain.ts';
import { PLAIN_ENGLISH } from '../functions/src/style.ts';
import { AUDIENCES as CLIENT_AUDIENCES } from '@/lib/explain-playbook';

test('client and server list the same audiences', () => {
  assert.deepEqual([...AUDIENCES], CLIENT_AUDIENCES.map((a) => a.id));
  assert.deepEqual([...CHANNELS], ['slack', 'email', 'call-script', 'cr-risk']);
});

test('rewrite prompt: plain English first, reader and channel rules, draft inside quotes', () => {
  const p = buildRewritePrompt('DB pool hit 100/100 after deploy v42', 'business', 'call-script');
  assert.ok(p.startsWith(PLAIN_ENGLISH));
  assert.match(p, /banking ops/);
  assert.match(p, /90-130 words/);
  assert.match(p, /"""\nDB pool hit 100\/100 after deploy v42\n"""/);
  assert.ok(!p.includes(String.fromCharCode(0x2014)));
  // Each audience and channel gets its own text.
  const prompts = new Set(AUDIENCES.flatMap((a) => CHANNELS.map((c) => buildRewritePrompt('x', a, c))));
  assert.equal(prompts.size, AUDIENCES.length * CHANNELS.length);
});

test('parseRewrite reads the fake, drops empty and repeated leaks, caps lists', () => {
  const r = parseRewrite(fakeRewrite());
  assert.ok(r.oneLineLead && r.rewrite);
  assert.equal(r.jargonLeaks.length, 2);
  const messy = parseRewrite(
    JSON.stringify({
      oneLineLead: ' Lead ',
      rewrite: 'Text',
      jargonLeaks: [{ term: 'pod', why: 'w', swap: 'part' }, { term: 'POD', why: 'again', swap: 'x' }, { term: '', why: 'w', swap: 's' }, { term: 'NAT', why: 'w', swap: '' }, null],
      audienceWorries: ['a', 'b', 'c', 'd'],
      missing: 'not a list',
    }),
  );
  assert.equal(messy.oneLineLead, 'Lead');
  assert.deepEqual(messy.jargonLeaks.map((l) => l.term), ['pod']);
  assert.equal(messy.audienceWorries.length, 3);
  assert.deepEqual(messy.missing, []);
  assert.throws(() => parseRewrite(JSON.stringify({ oneLineLead: '', rewrite: 'x' })));
});

test('idsToTrim keeps the newest 20', () => {
  const docs = Array.from({ length: 23 }, (_, i) => ({ id: `d${i}` }));
  assert.equal(KEEP_REWRITES, 20);
  assert.deepEqual(idsToTrim(docs), ['d20', 'd21', 'd22']);
  assert.deepEqual(idsToTrim(docs.slice(0, 20)), []);
});
