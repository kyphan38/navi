import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ASK_BUDGET_MS, CALL_MS, nextCallMs } from '../functions/src/askBudget.ts';

test('nextCallMs: first try gets its own limit, capped by the budget', () => {
  assert.equal(nextCallMs(0, 0), CALL_MS);
  assert.equal(nextCallMs(0, 0, 150_000), 150_000);
  assert.equal(nextCallMs(0, 0, 400_000), ASK_BUDGET_MS);
  assert.equal(nextCallMs(0, ASK_BUDGET_MS), null);
});

test('nextCallMs: a retry only runs with enough time left, and never past the budget', () => {
  // Default calls: the retry after a fast broken answer gets the full limit.
  assert.equal(nextCallMs(1, 5_000), CALL_MS);
  // After a slow 145 s call, 15 s is left: no retry.
  assert.equal(nextCallMs(1, 145_000, 145_000), null);
  // After 100 s, 60 s is left.
  assert.equal(nextCallMs(1, 100_000, 145_000), 60_000);
  // The budget stays under the app's 175 s wait.
  assert.ok(ASK_BUDGET_MS < 175_000);
});
