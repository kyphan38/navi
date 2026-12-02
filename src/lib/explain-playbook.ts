// Playbook for /explain/ (PLAN-explain.md 2): fixed frames, audience lenses and the
// 5-second check. Pure, no AI. The analogy bank lives in explain-analogies.ts.

import { findInternalData } from '@/lib/internal-data';
import type { Analogy, AnalogyCategory, AudienceLens, ExplainAudience, ExplainFrame } from '@/types/explain';

export const AUDIENCES: readonly { id: ExplainAudience; label: string }[] = [
  { id: 'dev-qe', label: 'dev/qe' },
  { id: 'pm', label: 'pm' },
  { id: 'business', label: 'business' },
  { id: 'exec-audit', label: 'exec/audit' },
];

export const CATEGORIES: readonly { id: AnalogyCategory; label: string }[] = [
  { id: 'payments', label: 'payments' },
  { id: 'network-tls', label: 'network' },
  { id: 'k8s-compute', label: 'compute' },
  { id: 'data-cache', label: 'data' },
  { id: 'delivery-security', label: 'delivery' },
];

const ALL: readonly ExplainAudience[] = ['dev-qe', 'pm', 'business', 'exec-audit'];

export const FRAMES: readonly ExplainFrame[] = [
  {
    id: 'incident-update', code: 'I-S-A-N', name: 'Incident update',
    whenToUse: 'A live problem; people need to know what it means for them.',
    audiences: ALL,
    steps: ['Impact: who is affected and how', 'Safety: are money and data safe', 'Action: what we are doing now', 'Next update: a time, not a guessed fix time'],
    template: 'Impact: <who is affected and how>.\nSafety: <money and data are safe, or what is at risk>.\nAction: <what we are doing now>.\nNext update: <time>, or sooner if it changes.',
    badExample: 'We see 504s from the payment gateway because the DB pool is exhausted after the v42 deploy. Investigating.',
    goodExample: 'Impact: about 3% of card payments fail since 10:05.\nSafety: no double charges and no data loss.\nAction: we are undoing this morning\'s change.\nNext update: 10:45, or sooner.',
  },
  {
    id: 'infra-for-dev', code: 'S-B-O-N', name: 'Infra issue for Dev/QE',
    whenToUse: 'Their app, pipeline or tests fail because of infra.',
    audiences: ['dev-qe'],
    steps: ['Symptom: the error they see', 'Boundary: infra or app code', 'Owner and action: what DevOps is doing', 'Next step for them: wait, retry or change something'],
    template: 'Symptom: <what you see>.\nBoundary: this is <infra / app>, not your code.\nAction: we are <doing X>.\nYour next step: <wait / retry after time / change Y>.',
    badExample: 'The NAT GW in the private subnet is saturated so egress is dropping.',
    goodExample: 'Symptom: calls to the card partner time out in staging.\nBoundary: this is our network, not your code.\nAction: we are adding a second exit path.\nYour next step: pause these tests until 15:00, then rerun.',
  },
  {
    id: 'pushback', code: 'R-T-S', name: 'Push back on a risky request',
    whenToUse: 'Someone wants a change now and it is not safe yet.',
    audiences: ['pm', 'business', 'exec-audit'],
    steps: ['Risk: in money, customer or business words', 'Trade-off: the cost of doing it now', 'Safer path: another way, with a time'],
    template: 'Risk: if we do this now, <customer or money impact>.\nTrade-off: going now saves <X> but risks <Y>.\nSafer path: <option> by <time or date>.',
    badExample: 'We can\'t deploy today, the Terraform plan has drift and the change window is closed.',
    goodExample: 'Risk: a release today could stop card payments during peak hours.\nTrade-off: going now saves one day but risks an outage at month end.\nSafer path: release Thursday 22:00 in the planned window, with a 5-minute undo plan.',
  },
  {
    id: 'postmortem', code: 'W-G-P', name: 'Postmortem / RCA',
    whenToUse: 'After an incident, for a written report or review meeting.',
    audiences: ['pm', 'exec-audit'],
    steps: ['What happened: a short story in plain words', 'Gap: why our checks did not catch it, no blame', 'Prevention: an automatic change, an owner, a date'],
    template: 'What happened: <short story, plain words>.\nGap: <why our checks did not catch it>.\nPrevention: <automatic change, owner, date>.',
    badExample: 'Root cause: cert-manager failed to renew due to a misconfigured ClusterIssuer; on-call missed the alert.',
    goodExample: 'What happened: a security pass for one partner link expired, so 2% of payments failed for 40 minutes.\nGap: the renewal was automatic, but nothing warned us when it failed.\nPrevention: an alert 14 days before any expiry, owned by DevOps, live by 15 Dec.',
  },
  {
    id: 'cost-capacity', code: 'D-B-A', name: 'Cloud cost or capacity',
    whenToUse: 'Cost went up, or the system needs more room.',
    audiences: ['pm', 'exec-audit'],
    steps: ['Driver: which part costs more or is busier', 'Business reason: the traffic or feature behind it', 'Action: how we save without less stability'],
    template: 'Driver: <which part costs more or is busier>.\nBusiness reason: <traffic or feature behind it>.\nAction: <how we save without less stability>.',
    badExample: 'EKS node costs went up 30% because of over-provisioned m5.2xlarge and missing Karpenter consolidation.',
    goodExample: 'Driver: server cost went up 30% this month.\nBusiness reason: the new card promo doubled peak traffic.\nAction: use smaller servers at night when traffic is low; this saves about 15% with no risk to payments.',
  },
  {
    id: 'spoken-60s', code: 'H-I-N-Q', name: '60-second spoken call',
    whenToUse: 'You speak first on a call or in a standup.',
    audiences: ALL,
    steps: ['Headline: one sentence, the conclusion first', 'Impact and safety: one or two sentences', 'Now and next update: one sentence', 'Question check'],
    template: 'Headline: <one-line conclusion>.\nImpact and safety: <who is affected; are money and data safe>.\nNow and next: <what we do now; next update time>.\nAny questions on customer impact or timeline?',
    badExample: 'So, um, around 10 we saw some alerts on the pods, then we checked the logs and the connection pool...',
    goodExample: 'Short version: some card payments are failing, and a fix is in progress.\nAbout 3% of payments fail; no one is charged twice and no data is lost.\nWe are undoing this morning\'s change now; next update at 10:45.\nAny questions on customer impact or timeline?',
  },
];

// Same sample incident for every lens: payments fail after a morning change.
export const LENSES: readonly AudienceLens[] = [
  {
    id: 'dev-qe',
    careAbout: ['Which API or test is affected', 'Infra problem or app code', 'When to retry, and what to do now'],
    leadWith: 'Your failing checkout tests are an infra issue, not your code.',
    swaps: [
      { tech: 'NAT gateway', plain: 'the shared exit to the internet' },
      { tech: 'IAM role', plain: 'the access rights of your service' },
      { tech: 'security group', plain: 'the network rule for your service' },
      { tech: 'Terraform apply', plain: 'our infra change' },
      { tech: 'TLS cert', plain: 'the security certificate' },
    ],
    written: 'Checkout API calls fail about 3% of the time since 10:05. It is the database link, not your code. We are undoing this morning\'s infra change. Please pause checkout tests until 10:45, then rerun.',
    spoken: 'Quick one: checkout calls fail sometimes, and it is on our side, not your code. Please pause those tests until 10:45.',
  },
  {
    id: 'pm',
    careAbout: ['Is the timeline at risk', 'What is blocked, and who decides', 'Options and the next update'],
    leadWith: 'Today\'s payment issue may move the release by one day.',
    swaps: [
      { tech: 'rollback', plain: 'undo the change' },
      { tech: 'root cause analysis', plain: 'finding why it happened' },
      { tech: 'hotfix', plain: 'a quick fix' },
      { tech: 'deploy', plain: 'release' },
      { tech: 'blast radius', plain: 'how many users are affected' },
    ],
    written: 'Impact on plan: the Friday release may move to Monday. Blocker: a payment issue since 10:05, fix in progress. Decision needed: go Friday with a small risk, or Monday with none. Next update: 10:45.',
    spoken: 'Headline: Friday may move to Monday. I need your decision on the risk by 3 pm.',
  },
  {
    id: 'business',
    careAbout: ['Are customers affected', 'Are money and data safe', 'What to tell customers, and when it ends'],
    leadWith: 'Some card payments are failing; no one is charged twice.',
    swaps: [
      { tech: 'pod', plain: 'part of the system' },
      { tech: 'rollback', plain: 'undo today\'s change' },
      { tech: 'connection pool', plain: 'how many requests the system can take' },
      { tech: '502/504 errors', plain: 'failed or slow payments' },
      { tech: 'idempotency', plain: 'protection against double charges' },
      { tech: 'TLS', plain: 'the secure link' },
    ],
    written: 'About 3% of card payments fail since 10:05. No customer is charged twice and no data is lost. We are undoing this morning\'s change. Customers can try again in a few minutes. Next update: 10:45.',
    spoken: 'Some card payments are failing, but no one is charged twice. Customers can try again soon. Next update at 10:45.',
  },
  {
    id: 'exec-audit',
    careAbout: ['How much is affected, and money risk', 'Controls and the undo plan', 'Any decision or approval needed'],
    leadWith: 'Impact is small, no money was lost, and our controls worked.',
    swaps: [
      { tech: 'MTTR', plain: 'time to recover' },
      { tech: 'change ticket', plain: 'the approved change record' },
      { tech: 'runbook', plain: 'the written recovery steps' },
      { tech: 'SLO breach', plain: 'we missed our service target' },
      { tech: 'blast radius', plain: 'how much is affected' },
    ],
    written: 'Impact: 3% of card payments failed for 40 minutes; no double charges, no data loss. Control: the change had an approved record and a tested undo plan, used at 10:20. Follow-up: a load check before each release, owned by DevOps, by 15 Dec. No approval needed now.',
    spoken: 'Bottom line: small impact, no money lost, controls worked. Full report by Friday.',
  },
];

export const CHECKLIST: readonly string[] = [
  'The first line says the impact or the conclusion.',
  'Every hard term is explained or swapped.',
  'For a payment issue: it says if money and data are safe.',
  'It gives a next update time, not a guessed fix time.',
  'The reader knows what to do next, or that they need to do nothing.',
];

/** Frames for one audience, or all of them. */
export function framesFor(audience: ExplainAudience | 'all'): readonly ExplainFrame[] {
  return audience === 'all' ? FRAMES : FRAMES.filter((f) => f.audiences.includes(audience));
}

export function lensOf(audience: ExplainAudience): AudienceLens {
  return LENSES.find((l) => l.id === audience)!;
}

type Searchable = Pick<Analogy, 'term' | 'category' | 'plain' | 'analogy'>;

/** Keeps items in a category (or all) whose words contain every word of the query. */
export function filterAnalogies<T extends Searchable>(items: readonly T[], q: string, category: AnalogyCategory | 'all'): T[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((a) => {
    if (category !== 'all' && a.category !== category) return false;
    const hay = `${a.term} ${a.plain} ${a.analogy}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const ANALOGY_LIMITS = { term: 120, plain: 300, analogy: 500 } as const;

export type AnalogyInput = { term: string; category: AnalogyCategory; plain: string; analogy: string };

/** Trims and checks a personal analogy before it is saved (same limits as firestore.rules). */
export function checkAnalogy(input: AnalogyInput): { ok: true; value: AnalogyInput } | { ok: false; error: string } {
  const value = { term: input.term.trim(), category: input.category, plain: input.plain.trim(), analogy: input.analogy.trim() };
  if (!value.term || !value.analogy) return { ok: false, error: 'Add a term and an analogy.' };
  if (!CATEGORIES.some((c) => c.id === value.category)) return { ok: false, error: 'Pick a group.' };
  for (const k of ['term', 'plain', 'analogy'] as const) {
    if (value[k].length > ANALOGY_LIMITS[k]) return { ok: false, error: `The ${k} is too long (max ${ANALOGY_LIMITS[k]}).` };
  }
  const found = findInternalData(`${value.term}\n${value.plain}\n${value.analogy}`);
  if (found.length) return { ok: false, error: `Remove ${found.join(', ')} first.` };
  return { ok: true, value };
}
