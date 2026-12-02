// Types for /explain/ (PLAN-explain.md 6.1). Keep in step with firestore.rules.template.

export type ExplainAudience = 'dev-qe' | 'pm' | 'business' | 'exec-audit';
export type ExplainChannel = 'slack' | 'email' | 'call-script' | 'cr-risk';
export type AnalogyCategory = 'payments' | 'network-tls' | 'k8s-compute' | 'data-cache' | 'delivery-security';

export type ExplainFrame = {
  id: string;
  /** Short letters of the steps, e.g. I-S-A-N. */
  code: string;
  name: string;
  whenToUse: string;
  audiences: readonly ExplainAudience[];
  steps: readonly string[];
  template: string;
  badExample: string;
  goodExample: string;
};

export type AudienceLens = {
  id: ExplainAudience;
  careAbout: readonly string[];
  leadWith: string;
  swaps: readonly { tech: string; plain: string }[];
  written: string;
  spoken: string;
};

export type Analogy = {
  id: string;
  term: string;
  category: AnalogyCategory;
  plain: string;
  analogy: string;
  forDevQe: string;
  forBusiness: string;
};

/** users/{uid}/analogies/{id}; id is the doc id, not a stored field. */
export type PersonalAnalogy = {
  id: string;
  term: string;
  category: AnalogyCategory;
  plain: string;
  analogy: string;
  createdAt: number;
  updatedAt: number;
};

/** Same shape as functions/src/explain.ts ExplainRewriteResult. */
export type ExplainRewriteResult = {
  oneLineLead: string;
  rewrite: string;
  jargonLeaks: { term: string; why: string; swap: string }[];
  audienceWorries: string[];
  missing: string[];
};

/** users/{uid}/explainRewrites/{id}, written by Functions only (P2). The raw draft is never stored. */
export type ExplainRewriteDoc = ExplainRewriteResult & {
  id: string;
  audience: ExplainAudience;
  channel: ExplainChannel;
  createdAt: number;
};
