// Interview prep (PLAN-prep.md). Shapes shared by the app, pure logic and tests.

export const FLOWS = ['opening', 'cv', 'mindset', 'sre-core', 'scenario', 'behavioral', 'motivation', 'reverse'] as const;
export type Flow = (typeof FLOWS)[number];

export type Mark = 'none' | 'not-yet' | 'almost' | 'ready';
export type Verdict = 'not-yet' | 'almost' | 'ready';
export type Probe = { level: 1 | 2 | 3; text: string };

/** One CV bullet. `hash` comes from `hashText(text)`. */
export type CvBullet = { id: string; section: string; text: string; hash: string };

/** users/{uid}/prep/source: one doc for every set. */
export type PrepSource = { version: string; cv: CvBullet[]; facts: string[]; importedAt: number };
/** users/{uid}/prep/settings. internalShare is a percent in INTERNAL_SHARES. */
export type PrepSettings = { internalShare: number };

/** Drill types a scenario question can run as (PLAN-prep.md 9b, T7). */
export const PREP_DRILLS = ['incident', 'cost', 'tradeoff', 'security-review', 'failure-mode', 'capacity', 'war-room', 'logs'] as const;
export type PrepDrill = (typeof PREP_DRILLS)[number];

export type SetStatus = 'active' | 'paused' | 'closed';

/** One must-have of a job description. `qids` link pack or base questions; their marks show coverage. */
export type JdMust = { id: string; text: string; have: 'yes' | 'partial' | 'no'; qids: string[]; study: string | null };

/** The job a target pack prepares for. Public text only: no internal notes. */
export type PrepJd = { company: string; role: string; url: string; must: JdMust[]; brief: string[] };

/** users/{uid}/prepSets/{setId}. `status` and `jd` are optional on older docs: read with setStatus / `jd ?? null`. */
export type PrepSet = {
  title: string;
  target: 'internal' | 'external';
  persona: string;
  interviewDate: string | null; // day id, "2027-01-05"
  status?: SetStatus; // owned by the app, like interviewDate
  jd?: PrepJd | null; // set only on a target pack
};

/** users/{uid}/prepQuestions/{qid}. The id is the stable slug from the seed. */
export type PrepQuestion = {
  setId: string;
  flow: Flow;
  order: number;
  cvRef: string | null;
  cvHash: string | null;
  text: string;
  intent: string;
  goodSignals: string[];
  redFlags: string[];
  checklist: string[];
  stories: string[];
  probes: Probe[];
  status: 'active' | 'stale' | 'retired';
  origin: 'seed' | 'manual' | 'real';
  context: string;
  pinned: string[] | null;
  revealedDay: string | null;
  studyNote: string | null;
  studiedAt: number | null;
  mark: Mark;
  tries: number;
  lastAt: number | null;
  nextAt: number | null;
  lastReadyDay: string | null;
  readyStep: 0 | 1 | 2;
  drillType?: PrepDrill; // scenario only; incident when missing
};

export type PrepReview = {
  hits: string[];
  misses: string[];
  intentMet: boolean;
  honesty: string[];
  keep: string;
  fix: string[];
  improved: string[];
  stillMissing: string[];
  outline: string[];
  nextProbe: string | null;
  verdict: Verdict;
  gap: 'knowledge' | 'delivery' | null;
  study: string | null;
  directStart: boolean;
  recited: boolean;
  language: string[];
  cold: boolean;
};

export type PrepTurn = {
  role: 'q' | 'probe' | 'a';
  level?: 1 | 2 | 3;
  text: string;
  seconds?: number;
  wpm?: number;
  fillers?: number;
  review?: PrepReview;
};

/** users/{uid}/prepAttempts/{id}. Written by Functions only. */
export type PrepAttempt = {
  qid: string;
  setId: string;
  mockId: string | null;
  turns: PrepTurn[];
  verdict: Verdict | null;
  debate: { by: 'me' | 'coach'; text: string }[];
  day: string;
  createdAt: number;
};

/** The seed file made outside the app (~/ws/cv/prep-seed.json). */
export type SeedQuestion = {
  id: string;
  set: string;
  flow: Flow;
  cvRef: string | null;
  text: string;
  intent?: string;
  goodSignals?: string[];
  redFlags?: string[];
  checklist?: string[];
  probes?: Probe[];
  stories?: string[];
  drillType?: PrepDrill;
};
export type PrepSeed = {
  version: string;
  cv: { id: string; section: string; text: string }[];
  facts: string[];
  blocklist: string[];
  sets: (PrepSet & { id: string })[];
  questions: SeedQuestion[];
};

/** users/{uid}/prepMocks/{id}. Written by Functions only. `qids` holds the curveball too. */
export type PrepMock = {
  setId: string;
  minutes: 30 | 45 | 60;
  qids: string[];
  curveball: string;
  status: 'active' | 'done';
  summary: { overall: string; practise: string[] } | null;
  createdAt: number;
  doneAt: number | null;
};
