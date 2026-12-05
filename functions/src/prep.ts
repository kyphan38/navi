// Interview prep (PLAN-prep.md section 6): review prompt, schema, parser and fakes.
// Pure file: the root test suite imports it. Shapes mirror src/types/prep.ts.

import { PLAIN_ENGLISH } from "./style.ts";

export const PREP_ACTIONS = [
  "answer",
  "again",
  "deeper",
  "pushback",
  "rereview",
] as const;
export type PrepAction = (typeof PREP_ACTIONS)[number];
export const isPrepAction = (v: unknown): v is PrepAction =>
  typeof v === "string" && (PREP_ACTIONS as readonly string[]).includes(v);

export type Verdict = "not-yet" | "almost" | "ready";
export type Flow =
  | "opening"
  | "cv"
  | "mindset"
  | "sre-core"
  | "scenario"
  | "behavioral"
  | "motivation"
  | "reverse";
export type Probe = { level: 1 | 2 | 3; text: string };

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
  gap: "knowledge" | "delivery" | null;
  study: string | null;
  directStart: boolean;
  recited: boolean;
  language: string[];
  cold: boolean;
};
export type PrepTurn = {
  role: "q" | "probe" | "a";
  level?: 1 | 2 | 3;
  text: string;
  seconds?: number;
  wpm?: number;
  fillers?: number;
  review?: PrepReview;
};
export type Debate = { by: "me" | "coach"; text: string };

/** The question fields the prompt needs. */
export type PrepQuestionLite = {
  flow: Flow;
  text: string;
  intent: string;
  goodSignals: string[];
  redFlags: string[];
  checklist: string[];
  stories: string[];
  probes: Probe[];
  context: string;
  pinned: string[] | null;
};

/** Seconds allowed and probes allowed after the main answer, per flow (section 4). */
export const FLOW_LIMITS: Record<Flow, { timeSec: number; depthMax: number }> =
  {
    opening: { timeSec: 60, depthMax: 0 },
    cv: { timeSec: 120, depthMax: 3 },
    mindset: { timeSec: 120, depthMax: 2 },
    "sre-core": { timeSec: 120, depthMax: 2 },
    behavioral: { timeSec: 120, depthMax: 2 },
    motivation: { timeSec: 120, depthMax: 2 },
    scenario: { timeSec: 600, depthMax: 4 },
    reverse: { timeSec: 0, depthMax: 0 },
  };

export const probeCount = (turns: PrepTurn[]) =>
  turns.filter((t) => t.role === "probe").length;

export type PrepPromptInput = {
  persona: string;
  question: PrepQuestionLite;
  cvLine: string | null;
  facts: string[];
  turns: PrepTurn[]; // the attempt so far; the last turn is the answer to review
  previous: { misses: string[]; fix: string[] } | null; // the last attempt on another try
  debate: Debate[]; // for pushback: the whole talk, the last entry is the owner's
  current: PrepReview | null; // for pushback: the review being disputed
  action: PrepAction;
  audio?: boolean; // the last answer is an audio part after this prompt
  short?: boolean; // the 30-second headline version of a cv answer
  jdMust?: string[]; // target pack: must-haves of the public job description this question is for
};

/** Seconds for the headline version of a cv answer (section 4: two lengths). */
export const SHORT_SEC = 30;

// Tech words a speech model often spells wrong. Words from the question and facts are added too.
const GLOSSARY = [
  "SRE",
  "SLI",
  "SLO",
  "SLA",
  "error budget",
  "burn rate",
  "IMDSv2",
  "KMS",
  "IAM",
  "EC2",
  "ALB",
  "NLB",
  "Vault",
  "Tomcat",
  "keystore",
  "Kubernetes",
  "Terraform",
  "Jenkins",
  "GitLab",
  "on-call",
  "runbook",
  "runsheet",
  "cutover",
  "blue-green",
  "canary",
  "rollback",
  "SSO",
  "TVT",
];

const AUDIO = `The candidate's last answer is the audio file after this prompt. First write "transcript": exactly what they said, word for word. Keep "um", "uh", repeats and false starts. Do not fix grammar. Mark words you cannot hear as [unclear].
Spell technical terms like this when you hear them: ${GLOSSARY.join(", ")}, and any term from the question, CV line and facts above.
Then review the answer in that transcript.`;

const SHORT = `This is the short version: a ${SHORT_SEC}-second headline. Judge if it gives the point, the candidate's part and one result. Do not ask for more detail in "fix"; a follow-up can ask for detail.`;

const list = (items: string[]) =>
  items.length ? items.map((x) => `- ${x}`).join("\n") : "- (none)";

function transcript(turns: PrepTurn[]): string {
  return turns
    .map((t) => {
      if (t.role === "q") return `Interviewer (main question): ${t.text}`;
      if (t.role === "probe")
        return `Interviewer (follow-up, level ${t.level ?? 1}): ${t.text}`;
      return `Candidate${t.seconds ? ` (${t.seconds} s)` : ""}: ${t.text}`;
    })
    .join("\n");
}

const RULES = `Rules for the review:
- Be honest. Do not praise to be nice. A weak answer gets "not-yet".
- Judge only the LAST candidate answer, using the turns before it as context.
- "honesty": list every claim that goes beyond the boundary facts: a wrong number, a bigger scope than the facts say, or saying they did work the facts do not show (for example Kubernetes in production, owning SLOs, on-call). Empty if none.
- Gap-bridge: if the candidate says plainly they have not done something and then gives a good approach, that can be "ready". Saying "I have not done it" is not a weakness.
- "outline": 3-6 short points for a better answer, in plain words close to the candidate's own. Use only the boundary facts and the CV line. Never invent numbers, tools or results. Not a script to memorize.
- "gap": "knowledge" when they do not know the concept (then "study": one thing to read or try, one sentence; otherwise ""); "delivery" when they know it but said it badly; "none" when the answer is good.
- "directStart": true when the first sentence answers the question directly.
- "recited": true only when the answer is mostly the pinned keywords read out with little thought. False when there are no pinned keywords.
- "fix": at most 3 items. If the answer took longer than the time limit, one item says so.
- "language": at most 2 tips to say something more clearly in simple English. Do not correct every grammar mistake.
- "improved" and "stillMissing": compare with the last try's misses and fixes. Empty lists when there was no last try.
- "nextProbe": one follow-up question a real interviewer would ask next, or "" when no more follow-ups are allowed.
- "verdict": "ready" means a real interviewer would be satisfied; "almost" means one clear gap; "not-yet" otherwise.`;

const PUSHBACK = `The candidate disagrees with your last review. Their words are the last "me" entry below.
- If their point brings new, true context that fits the boundary facts, update the review and say what changed.
- If it conflicts with the boundary facts, refuse and name the fact.
- Never change the verdict only because they disagree. Change it only when the new context makes the answer better.
- "reply": 2-4 sentences to the candidate. End with one tough follow-up question an interviewer could ask about this point.
- "changed": true only when the verdict or a main point of the review changed.`;

export function buildReviewPrompt(input: PrepPromptInput): string {
  const {
    persona,
    question: q,
    cvLine,
    facts,
    jdMust,
    turns,
    previous,
    debate,
    current,
    action,
  } = input;
  const limits = FLOW_LIMITS[q.flow];
  const timeSec = input.short ? SHORT_SEC : limits.timeSec;
  const probesLeft = Math.max(0, limits.depthMax - probeCount(turns));
  return `${PLAIN_ENGLISH}

You are an interview coach. You review one practice answer for a real interview.
Interviewer persona: ${persona || "A fair senior engineer."}

Question group: ${q.flow}. Time limit for one answer: ${timeSec} seconds.
Main question: ${q.text}
Why the interviewer asks it: ${q.intent || "(not given: work it out from the question)"}
Good signals:
${list(q.goodSignals)}
Red flags:
${list(q.redFlags)}
Checklist of points a strong answer covers:
${list(q.checklist)}
Planned follow-ups: ${q.probes.length ? q.probes.map((p) => `[L${p.level}] ${p.text}`).join(" | ") : "(none)"}
${q.stories.length ? `Stories that fit: ${q.stories.join("; ")}\n` : ""}${cvLine ? `The CV line this question is about: ${cvLine}\n` : ""}${q.context ? `Extra context from the candidate: ${q.context}\n` : ""}${q.pinned?.length ? `Pinned keywords: ${q.pinned.join(", ")}\n` : ""}
Boundary facts (the only true facts about the candidate's work; anything beyond them is a claim to check):
${list(facts)}
${jdMust?.length ? `\nThis is practice for one job. Its must-haves (from the public job description):\n${list(jdMust)}\nWhen the answer could show one of them and does not, say so in fix. Never let it claim a must-have the facts do not show: an honest gap with a good approach is fine.\n` : ""}
${previous ? `Last try on this question missed:\n${list(previous.misses)}\nand was told to fix:\n${list(previous.fix)}\n` : ""}The practice so far:
${transcript(turns)}

Follow-ups still allowed after this answer: ${probesLeft}.
${input.short ? `\n${SHORT}\n` : ""}${input.audio ? `\n${AUDIO}\n` : ""}
${RULES}
${action === "pushback" ? `\n${PUSHBACK}\n\n${current ? `Your last review: verdict ${current.verdict}.\nCheck the facts:\n${list(current.honesty)}\nMissed:\n${list(current.misses)}\nFix:\n${list(current.fix)}\nKeep: ${current.keep || "(none)"}\n\n` : ""}The talk about the review:\n${debate.map((d) => `${d.by}: ${d.text}`).join("\n")}\n` : ""}
Return JSON with every field of the schema.${action === "pushback" ? "" : ' Set "reply" to "" and "changed" to false.'}${input.audio ? "" : ' Set "transcript" to "".'}`;
}

const STR_LIST = { type: "array", items: { type: "string" } };

export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    hits: STR_LIST,
    misses: STR_LIST,
    intentMet: { type: "boolean" },
    honesty: STR_LIST,
    keep: { type: "string" },
    fix: STR_LIST,
    improved: STR_LIST,
    stillMissing: STR_LIST,
    outline: STR_LIST,
    nextProbe: { type: "string" },
    verdict: { type: "string", enum: ["not-yet", "almost", "ready"] },
    gap: { type: "string", enum: ["knowledge", "delivery", "none"] },
    study: { type: "string" },
    directStart: { type: "boolean" },
    recited: { type: "boolean" },
    language: STR_LIST,
    reply: { type: "string" },
    changed: { type: "boolean" },
    transcript: { type: "string" },
  },
  required: [
    "transcript",
    "hits",
    "misses",
    "intentMet",
    "honesty",
    "keep",
    "fix",
    "improved",
    "stillMissing",
    "outline",
    "nextProbe",
    "verdict",
    "gap",
    "study",
    "directStart",
    "recited",
    "language",
    "reply",
    "changed",
  ],
};

export type ParsedReview = {
  review: Omit<PrepReview, "cold">;
  reply: string;
  changed: boolean;
  transcript: string;
};

/** Parse and clamp the model's review; `probesLeft` = 0 drops any follow-up. */
export function parseReview(
  text: string,
  probesLeft: number,
  hasPinned: boolean,
): ParsedReview {
  const d = JSON.parse(text) as Record<string, unknown>;
  const s = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  const arr = (v: unknown, n: number, max = 300) =>
    (Array.isArray(v) ? v : [])
      .map((x) => s(x, max))
      .filter(Boolean)
      .slice(0, n);
  const verdict =
    d.verdict === "ready" || d.verdict === "almost" || d.verdict === "not-yet"
      ? d.verdict
      : null;
  if (!verdict) throw new Error("No verdict");
  const gap = d.gap === "knowledge" || d.gap === "delivery" ? d.gap : null;
  const probe = s(d.nextProbe, 400);
  const study = s(d.study, 400);
  return {
    review: {
      hits: arr(d.hits, 6),
      misses: arr(d.misses, 6),
      intentMet: d.intentMet === true,
      honesty: arr(d.honesty, 5),
      keep: s(d.keep, 300),
      fix: arr(d.fix, 3),
      improved: arr(d.improved, 5),
      stillMissing: arr(d.stillMissing, 5),
      outline: arr(d.outline, 6),
      nextProbe: probesLeft > 0 && probe ? probe : null,
      verdict,
      gap,
      study: gap === "knowledge" && study ? study : null,
      directStart: d.directStart === true,
      recited: hasPinned && d.recited === true,
      language: arr(d.language, 2),
    },
    reply: s(d.reply, 1200),
    changed: d.changed === true,
    transcript: s(d.transcript, 6000),
  };
}

export const fakeReview = () =>
  JSON.stringify({
    hits: ["Said the impact first."],
    misses: ["No number for the result."],
    intentMet: true,
    honesty: [],
    keep: "Clear first sentence.",
    fix: ["Add one number."],
    improved: [],
    stillMissing: [],
    outline: ["What it was", "What I did", "The result"],
    nextProbe: "What would you do differently next time?",
    verdict: "almost",
    gap: "delivery",
    study: "",
    directStart: true,
    recited: false,
    language: [],
    reply: "",
    changed: false,
    transcript:
      "Um, I built a test suite that Dev and QA run after each release.",
  });

// ------------------------------------------------------------------ enrich

export const ENRICH_SCHEMA = {
  type: "object",
  properties: {
    intent: { type: "string" },
    goodSignals: STR_LIST,
    redFlags: STR_LIST,
    checklist: STR_LIST,
    probes: STR_LIST,
  },
  required: ["intent", "goodSignals", "redFlags", "checklist", "probes"],
};

export function buildEnrichPrompt(
  persona: string,
  q: Pick<PrepQuestionLite, "flow" | "text">,
  cvLine: string | null,
  facts: string[],
): string {
  return `${PLAIN_ENGLISH}

You help a candidate prepare for one interview question.
Interviewer persona: ${persona || "A fair senior engineer."}
Question group: ${q.flow}
Question: ${q.text}
${cvLine ? `The CV line it is about: ${cvLine}\n` : ""}Boundary facts about the candidate (do not add facts that are not here):
${list(facts)}

Write:
- "intent": 1-2 sentences on why an interviewer asks this.
- "goodSignals": 3-4 things a strong answer shows.
- "redFlags": 2-3 things that hurt the answer.
- "checklist": 3-5 short points to cover.
- "probes": 3 follow-up questions, from easy to hard (the last one is a skeptical, deep question).

Return JSON: "intent", "goodSignals", "redFlags", "checklist", "probes".`;
}

export type Enriched = {
  intent: string;
  goodSignals: string[];
  redFlags: string[];
  checklist: string[];
  probes: Probe[];
};

export function parseEnrich(text: string): Enriched {
  const d = JSON.parse(text) as Record<string, unknown>;
  const s = (v: unknown, max: number) =>
    typeof v === "string" ? v.trim().slice(0, max) : "";
  const arr = (v: unknown, n: number) =>
    (Array.isArray(v) ? v : [])
      .map((x) => s(x, 300))
      .filter(Boolean)
      .slice(0, n);
  const intent = s(d.intent, 1000);
  if (!intent) throw new Error("No intent");
  const probes = arr(d.probes, 3).map((text, i) => ({
    level: (i + 1) as 1 | 2 | 3,
    text,
  }));
  return {
    intent,
    goodSignals: arr(d.goodSignals, 6),
    redFlags: arr(d.redFlags, 6),
    checklist: arr(d.checklist, 8),
    probes,
  };
}

export const fakeEnrich = () =>
  JSON.stringify({
    intent: "To see if you can explain your own work clearly.",
    goodSignals: ["Clear scope", "One number"],
    redFlags: ["Claims team work as own"],
    checklist: ["What", "Why", "Result"],
    probes: ["Why that way?", "What failed?", "How would you prove it worked?"],
  });

/** Every text field of a review, for the internal-data scan. */
export function reviewText(r: Partial<PrepReview>): string {
  const lists = [r.hits, r.misses, r.honesty, r.fix, r.improved, r.stillMissing, r.outline, r.language];
  return [...lists.flatMap((l) => (Array.isArray(l) ? l : [])), r.keep, r.nextProbe, r.study]
    .filter((x): x is string => typeof x === "string")
    .join("\n");
}
