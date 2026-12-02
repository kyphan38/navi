import assert from 'node:assert/strict';
import { test } from 'node:test';

import { claimAiJob, completeAiJob, failAiJob, type AiJobDoc } from '../functions/src/aiJobs.ts';

function makeFakeDb(initial: Record<string, AiJobDoc> = {}) {
  const docs = new Map<string, AiJobDoc>(Object.entries(initial));
  const db = {
    collection: (c: string) => ({
      doc: (id: string) => {
        const path = `${c}/${id}`;
        return {
          path,
          collection: (c2: string) => ({
            doc: (id2: string) => ({ path: `${path}/${c2}/${id2}` }),
          }),
        };
      },
    }),
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const tx = {
        async get(ref: { path: string }) {
          const d = docs.get(ref.path);
          return { exists: d !== undefined, data: () => d };
        },
        set(ref: { path: string }, data: AiJobDoc) {
          docs.set(ref.path, data);
        },
      };
      return fn(tx);
    },
  };
  return { db: db as unknown as Parameters<typeof claimAiJob>[0], docs };
}

test('aiJobs claim, complete, and C1 stale runId rejection', async () => {
  const { db, docs } = makeFakeDb();
  const ref = { path: 'users/u1/aiJobs/test' } as unknown as Parameters<typeof claimAiJob>[1];

  const first = await claimAiJob(db, ref, { kind: 'bragDoc', ttlMs: 60_000, inputHash: 'h1' });
  assert.equal(first.action, 'claimed');
  if (first.action !== 'claimed') return;

  // Concurrent active pending job returns already-pending.
  const second = await claimAiJob(db, ref, { kind: 'bragDoc', ttlMs: 60_000, inputHash: 'h1' });
  assert.equal(second.action, 'already-pending');

  // Force expiry so a retry can claim a new runId.
  const current = docs.get(ref.path)!;
  docs.set(ref.path, { ...current, expiresAt: Date.now() - 1000 });
  const retry = await claimAiJob(db, ref, { kind: 'bragDoc', ttlMs: 60_000, inputHash: 'h1' });
  assert.equal(retry.action, 'claimed');
  if (retry.action !== 'claimed') return;
  assert.notEqual(retry.runId, first.runId);

  // Stale first run cannot overwrite or fail the retry run.
  const staleComplete = await completeAiJob(db, ref, first.runId, { kind: 'bragDoc', result: 'stale' });
  assert.equal(staleComplete, false);
  const staleFail = await failAiJob(db, ref, first.runId, 'late timeout');
  assert.equal(staleFail, false);
  assert.equal(docs.get(ref.path)?.status, 'pending');

  // Active retry run succeeds cleanly.
  const ok = await completeAiJob(db, ref, retry.runId, { kind: 'bragDoc', result: 'fresh' });
  assert.equal(ok, true);
  assert.equal(docs.get(ref.path)?.status, 'done');
  assert.equal(docs.get(ref.path)?.result, 'fresh');
});
