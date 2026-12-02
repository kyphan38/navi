// An explain drill can reuse a technical drill the learner already did (PLAN-explain.md P3).
// Pure file: the root test suite imports it.

const DRILL_ID = /^[A-Za-z0-9]{1,40}$/;

/** Path of the caller's own drill, or null for a bad id. Never reads outside users/{uid}/drills. */
export function ownDrillPath(uid: string, id: unknown): string | null {
  if (typeof id !== 'string' || !DRILL_ID.test(id)) return null;
  return `users/${uid}/drills/${id}`;
}

/** The situation of a done drill as a scenario for a new one; null when it is not done, has no brief, or is an explain drill. */
export function scenarioFromDrill(d: { status?: unknown; type?: unknown; topic?: unknown; brief?: unknown } | undefined): string | null {
  if (!d || d.status !== 'done' || typeof d.brief !== 'string' || !d.brief.trim()) return null;
  if (typeof d.type === 'string' && d.type.startsWith('explain-')) return null;
  const topic = typeof d.topic === 'string' ? d.topic.trim() : '';
  return `${topic ? `Topic: ${topic}\n` : ''}${d.brief.trim()}`.slice(0, 2000);
}
