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

/** users/{uid}/prepSets/{setId} */
export type PrepSet = {
  title: string;
  target: 'internal' | 'external';
  persona: string;
  interviewDate: string | null; // day id, "2027-01-05"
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
