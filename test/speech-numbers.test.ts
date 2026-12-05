import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countFillers, speechNumbers, wordsPerMinute } from '@/lib/speech-numbers';

test('wordsPerMinute calculates rounded wpm and ignores [unclear]', () => {
  assert.equal(wordsPerMinute('one two three four five six', 3), 120);
  assert.equal(wordsPerMinute('one [unclear] two [UNCLEAR] three', 2), 90);
  assert.equal(wordsPerMinute('one two three', 7), 26);
  assert.equal(wordsPerMinute('   ', 10), 0);
});

test('wordsPerMinute returns 0 when seconds is 0 or negative', () => {
  assert.equal(wordsPerMinute('hello world from navi', 0), 0);
  assert.equal(wordsPerMinute('hello world from navi', -5), 0);
});

test('countFillers counts noda filler words regardless of case and punctuation', () => {
  assert.equal(countFillers('Um, I think uh we should, erm, check ah... hmm, mm! Uhm yes.'), 7);
  assert.equal(countFillers('uhhh ummm ahhh hmmm mmmm er'), 6);
  assert.equal(countFillers('I like umbrella charts and summary metrics.'), 0);
  assert.equal(countFillers(''), 0);
});

test('speechNumbers combines word count, wpm, and fillers', () => {
  assert.deepEqual(speechNumbers('Um I led [unclear] the migration uh in Q3.', 4), {
    words: 8,
    wpm: 120,
    fillers: 2,
  });
  assert.deepEqual(speechNumbers('uh hello', 0), {
    words: 2,
    wpm: 0,
    fillers: 1,
  });
});
