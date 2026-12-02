import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MAX_LINK, NODA_TALK, draftLink, presetLink, shortTitle } from '@/lib/noda-link';
import { AUDIENCES } from '@/lib/explain-playbook';

test('presetLink: one explain-* preset per audience, in the fragment', () => {
  assert.deepEqual(
    AUDIENCES.map((a) => presetLink(a.id)),
    ['dev-qe', 'pm', 'business', 'exec-audit'].map((id) => `${NODA_TALK}#preset=explain-${id}`),
  );
});

test('draftLink: text goes in the fragment and decodes back', () => {
  const link = draftLink('Payments are slow', 'No duplicate charges.\nRollback takes 4 min & we watch it.');
  assert.ok(link);
  const url = new URL(link);
  assert.equal(url.search, '');
  const p = new URLSearchParams(url.hash.slice(1));
  assert.equal(p.get('draftTitle'), 'Payments are slow');
  assert.equal(p.get('draftNotes'), 'No duplicate charges.\nRollback takes 4 min & we watch it.');
});

test('draftLink: refuses internal data', () => {
  assert.equal(draftLink('Card 4111 1111 1111 1111 failed', ''), null);
  assert.equal(draftLink('Outage', 'host 10.20.3.4 is down'), null);
});

test('draftLink: long or multi-byte notes are cut to fit after encoding', () => {
  for (const ch of ['a', 'ệ', '😀', 'a %']) {
    const link = draftLink('T', ch.repeat(3000));
    assert.ok(link && link.length <= MAX_LINK, `${ch}: ${link?.length}`);
    assert.ok(link.length > MAX_LINK - 13, `${ch}: cut too much (${link.length})`);
    // Still valid to decode: no split surrogate pair.
    assert.doesNotThrow(() => decodeURIComponent(new URL(link).hash.split('draftNotes=')[1]));
  }
});

test('shortTitle: cuts at a space, never in a word', () => {
  const t = 'TEST: Checkout payments were slow for 4 minutes, and they are working normally now.';
  assert.equal(shortTitle(t), 'TEST: Checkout payments were slow for 4 minutes, and they are working normally');
  assert.equal(shortTitle('Short title'), 'Short title');
  assert.equal(shortTitle('x'.repeat(100)).length, 80);
  // Emoji count as one character each.
  assert.equal([...shortTitle('\u{1F600}'.repeat(30) + ' ' + 'word '.repeat(20))].length <= 80, true);
  assert.equal(shortTitle('.'.repeat(100)).length, 80);
});
