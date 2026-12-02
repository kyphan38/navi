// Rewrite My Draft + jargon leak check (PLAN-explain.md 3). Pure file: the root test suite imports it.

import { PLAIN_ENGLISH, SAFE_DATA } from './style.ts';

export const AUDIENCES = ['dev-qe', 'pm', 'business', 'exec-audit'] as const;
export const CHANNELS = ['slack', 'email', 'call-script', 'cr-risk'] as const;
export type ExplainAudience = (typeof AUDIENCES)[number];
export type ExplainChannel = (typeof CHANNELS)[number];

export const DRAFT_MIN = 10;
export const DRAFT_MAX = 2000;
/** History size in users/{uid}/explainRewrites; older docs are deleted after each write. */
export const KEEP_REWRITES = 20;

export type ExplainRewriteResult = {
  oneLineLead: string;
  rewrite: string;
  jargonLeaks: { term: string; why: string; swap: string }[];
  audienceWorries: string[];
  missing: string[];
};

/** Who each reader is and what they care about; the rewrite and the explain drills use it. */
export const READERS: Record<ExplainAudience, string> = {
  'dev-qe': 'app developers or QE. They know app code, APIs and tests. They often do not know AWS, Kubernetes, Terraform, networking or IAM. They want: which API or test is hit, infra or app code, a workaround, and when to run again. Words like API, test, staging, deploy and logs are fine for them.',
  pm: 'a project or delivery manager. They know timelines, scope and team links, not tech. They want: is the timeline late, what is blocked, who must decide, options, and the next update time.',
  business: 'business, banking ops or customer service people. They know payments, settlement, cut-off times and customers, not IT. They want: are customers hit, are money and data safe, what to tell customers, and how long. Every infra word is jargon for them (pod, TLS, NAT, connection pool, rollback, idempotency, 502/504).',
  'exec-audit': 'a manager, executive, compliance officer or auditor. They want: how much is affected, money or rule risk, the undo plan, proof of control, and any decision to approve. CLI logs and minute-by-minute debug are noise for them.',
};

const SHAPE: Record<ExplainChannel, string> = {
  slack: 'a Slack message: 3-5 short lines, each on its own line, no greeting.',
  email: 'an email with 3 clear parts, each starting with a short label (for example "Impact:", "What we do:", "Next update:").',
  'call-script': 'words to say out loud on a call: 90-130 words, natural spoken sentences, 45-60 seconds to read.',
  'cr-risk': 'the risk part of a change request: short bullet lines starting with "- " (risk, impact if it fails, undo plan, check after).',
};

export const REWRITE_SCHEMA = {
  type: 'object',
  properties: {
    oneLineLead: { type: 'string' },
    rewrite: { type: 'string' },
    jargonLeaks: {
      type: 'array',
      items: { type: 'object', properties: { term: { type: 'string' }, why: { type: 'string' }, swap: { type: 'string' } }, required: ['term', 'why', 'swap'] },
    },
    audienceWorries: { type: 'array', items: { type: 'string' } },
    missing: { type: 'array', items: { type: 'string' } },
  },
  required: ['oneLineLead', 'rewrite', 'jargonLeaks', 'audienceWorries', 'missing'],
};

export function buildRewritePrompt(draft: string, audience: ExplainAudience, channel: ExplainChannel): string {
  return `${PLAIN_ENGLISH}
${SAFE_DATA}

A DevOps engineer at a bank (payments on AWS) wrote a draft for people outside DevOps.
Help them say it so the reader gets it at once.

The reader is ${READERS[audience]}
The draft is for ${SHAPE[channel]}

Rules for the rewrite:
- Start with the impact or the conclusion, not the infra cause.
- For a payment problem, say clearly if money and data are safe, or what is at risk. Do not invent this: if the draft does not say, write a placeholder like <are payments safe?>.
- Give a next update time instead of a guessed fix time. Keep times and numbers from the draft; never invent new facts.
- Say what the reader must do next, or that they need to do nothing.
- Swap every term this reader would not know for plain words. Here, plain words win over keeping the technical term.
- Keep names, numbers and times as written in the draft. Do not add real-looking hosts, IPs or ids.

The draft:
"""
${draft}
"""

Return JSON:
- "oneLineLead": one sentence the reader should hear in the first 10 seconds.
- "rewrite": the full rewrite in the shape above. Use "\\n" for new lines.
- "jargonLeaks": every term from the draft this reader may not understand or may worry about. Each item: "term" (as written in the draft), "why" (one short sentence: why this reader gets lost or worried), "swap" (plain words to use instead). Empty list when there are none. Do not list words this reader already knows.
- "audienceWorries": 2-3 questions this reader will think of right after reading.
- "missing": 0-4 important points the draft leaves out (for example a safety line, the next update time, what they must do, or a guessed fix time that should go).`;
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, max) : []);

export function parseRewrite(text: string): ExplainRewriteResult {
  const d = JSON.parse(text) as Record<string, unknown>;
  const oneLineLead = str(d.oneLineLead, 400);
  const rewrite = str(d.rewrite, 3000);
  if (!oneLineLead || !rewrite) throw new Error('Missing parts');
  const seen = new Set<string>();
  const jargonLeaks = (Array.isArray(d.jargonLeaks) ? d.jargonLeaks : [])
    .map((x) => {
      const r = (x ?? {}) as Record<string, unknown>;
      return { term: str(r.term, 120), why: str(r.why, 300), swap: str(r.swap, 200) };
    })
    .filter((l) => {
      const key = l.term.toLowerCase();
      if (!l.term || !l.swap || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
  return { oneLineLead, rewrite, jargonLeaks, audienceWorries: list(d.audienceWorries, 3, 300), missing: list(d.missing, 4, 300) };
}

export function fakeRewrite(): string {
  return JSON.stringify({
    oneLineLead: 'About 3% of card payments are failing, and no one is charged twice.',
    rewrite: 'About 3% of card payments fail since 10:05.\nNo customer is charged twice and no data is lost.\nWe are undoing this morning\'s change.\nNext update: 10:45.',
    jargonLeaks: [
      { term: 'DB pool', why: 'Business readers do not know what a pool is and may think data is lost.', swap: 'the system is too busy to take new payments' },
      { term: 'rollback', why: 'It sounds like money is being reversed.', swap: 'undo this morning\'s change' },
    ],
    audienceWorries: ['Do we need to tell customers?', 'Will failed payments go through later?'],
    missing: ['Say if customers need to try again.'],
  });
}

/** Ids to delete so only the newest `keep` remain. Input sorted newest first. */
export function idsToTrim(newestFirst: readonly { id: string }[], keep = KEEP_REWRITES): string[] {
  return newestFirst.slice(keep).map((d) => d.id);
}
