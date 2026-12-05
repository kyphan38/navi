// Interview prep mock (PLAN-prep.md section 4): the curveball question and the end summary.
// Pure file: the root test suite imports it.

import { PLAIN_ENGLISH } from './style.ts';
import type { Flow, Probe } from './prep.ts';

export const MOCK_MINUTES = [30, 45, 60] as const;
export type MockMinutes = (typeof MOCK_MINUTES)[number];
export const isMockMinutes = (v: unknown): v is MockMinutes => v === 30 || v === 45 || v === 60;

/** Where the curveball goes in the run (0-based): the middle, never first. Same as src/lib/prep-mock.ts. */
export const curveballSlot = (n: number) => Math.floor(n / 2);

const list = (items: string[]) => (items.length ? items.map((x) => `- ${x}`).join('\n') : '- (none)');
const STR_LIST = { type: 'array', items: { type: 'string' } };

export const CURVEBALL_SCHEMA = {
  type: 'object',
  properties: {
    text: { type: 'string' },
    intent: { type: 'string' },
    flow: { type: 'string', enum: ['mindset', 'sre-core', 'scenario'] },
    checklist: STR_LIST,
    probes: STR_LIST,
  },
  required: ['text', 'intent', 'flow', 'checklist', 'probes'],
};

export function buildCurveballPrompt(persona: string, facts: string[], asked: string[]): string {
  return `${PLAIN_ENGLISH}

You are the interviewer in a mock interview. Persona: ${persona || 'A fair senior engineer.'}
Facts about the candidate's real work (the only true facts):
${list(facts)}
Questions already in this mock:
${list(asked)}

Write ONE curveball question: about something the facts show the candidate has NOT done yet, for example running Kubernetes in production, being on-call, or owning a real SLO.
The aim is to practise a gap-bridge answer: say honestly "I have not done it", then show a good approach.
Do not repeat a question above. Make it sound like a real interviewer, 1-2 sentences.
- "intent": why an interviewer asks it, 1 sentence.
- "flow": "mindset", "sre-core" or "scenario".
- "checklist": 3-4 points a strong gap-bridge answer covers.
- "probes": 2 follow-up questions, the second one harder.

Return JSON: "text", "intent", "flow", "checklist", "probes".`;
}

export type Curveball = { text: string; intent: string; flow: Flow; checklist: string[]; probes: Probe[] };

export function parseCurveball(text: string): Curveball {
  const d = JSON.parse(text) as Record<string, unknown>;
  const s = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const arr = (v: unknown, n: number) =>
    (Array.isArray(v) ? v : [])
      .map((x) => s(x, 300))
      .filter(Boolean)
      .slice(0, n);
  const q = s(d.text, 1000);
  if (!q) throw new Error('No question');
  const flow: Flow = d.flow === 'mindset' || d.flow === 'scenario' ? d.flow : 'sre-core';
  const probes = arr(d.probes, 2).map((t, i) => ({ level: (i + 1) as 1 | 2, text: t }));
  return { text: q, intent: s(d.intent, 1000), flow, checklist: arr(d.checklist, 6), probes };
}

export const fakeCurveball = () =>
  JSON.stringify({
    text: 'You have not run Kubernetes in production. How would you debug a pod that keeps restarting?',
    intent: 'To see how you handle a gap honestly.',
    flow: 'sre-core',
    checklist: ['Say it plainly', 'Logs and events first', 'Probes and limits'],
    probes: ['What would you check next?', 'How would you stop it happening again?'],
  });

export type MockItem = { question: string; verdict: string | null; misses: string[]; honesty: string[]; seconds: number | null };

export const SUMMARY_SCHEMA = {
  type: 'object',
  properties: { overall: { type: 'string' }, practise: STR_LIST },
  required: ['overall', 'practise'],
};

export function buildSummaryPrompt(persona: string, items: MockItem[]): string {
  const rows = items
    .map(
      (it, i) =>
        `${i + 1}. ${it.question}\n   verdict: ${it.verdict ?? 'not answered'}${it.seconds !== null ? `, ${it.seconds} s` : ''}\n   missed: ${it.misses.join('; ') || '-'}\n   check the facts: ${it.honesty.join('; ') || '-'}`,
    )
    .join('\n');
  return `${PLAIN_ENGLISH}

You ran a mock interview. Persona: ${persona || 'A fair senior engineer.'}
Each question with its review:
${rows}

Write:
- "overall": 2-3 honest sentences: how ready the candidate is, the biggest strength and the biggest risk.
- "practise": 2-3 concrete things to practise before the real interview, most important first.
Do not praise to be nice. Mention any claim beyond the facts first.

Return JSON: "overall", "practise".`;
}

export function parseSummary(text: string): { overall: string; practise: string[] } {
  const d = JSON.parse(text) as Record<string, unknown>;
  const overall = typeof d.overall === 'string' ? d.overall.trim().slice(0, 1200) : '';
  if (!overall) throw new Error('No summary');
  const practise = (Array.isArray(d.practise) ? d.practise : [])
    .map((x) => (typeof x === 'string' ? x.trim().slice(0, 300) : ''))
    .filter(Boolean)
    .slice(0, 3);
  return { overall, practise };
}

export const fakeSummary = () =>
  JSON.stringify({ overall: 'Solid on your own work. Weak on gaps you have not covered.', practise: ['Say the impact first.', 'Practise one gap-bridge answer.'] });
