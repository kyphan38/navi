// Links from /explain/ to noda Talk (PLAN-explain.md P4). Text rides in the URL fragment (#),
// which the browser never sends to a server, so it stays out of access logs and Referer.

import { findInternalData } from '@/lib/internal-data';
import type { ExplainAudience } from '@/types/explain';

export const NODA_TALK = 'https://noda.kyphan38.com/talk/';
/** Total link length, after encoding. */
export const MAX_LINK = 2000;
const MAX_TITLE = 80;

/** Opens the matching explain-* preset in noda. */
export const presetLink = (audience: ExplainAudience): string => `${NODA_TALK}#preset=explain-${audience}`;

/**
 * A new noda topic from a draft. Null when the text holds internal data.
 * Notes are cut before encoding until the whole link fits MAX_LINK.
 */
export function draftLink(title: string, notes: string): string | null {
  if (findInternalData(`${title}\n${notes}`).length) return null;
  const head = `${NODA_TALK}#draftTitle=${encodeURIComponent([...title.trim()].slice(0, MAX_TITLE).join(''))}&draftNotes=`;
  // Code points, so a cut never splits an emoji or a Vietnamese letter pair.
  let chars = [...notes.trim()];
  let link = head + encodeURIComponent(chars.join(''));
  while (link.length > MAX_LINK && chars.length) {
    const over = link.length - MAX_LINK;
    // An encoded char takes 1 to 12 places: drop at least one, more when far over.
    chars = chars.slice(0, Math.max(0, chars.length - Math.max(1, Math.floor(over / 12))));
    link = head + encodeURIComponent(chars.join(''));
  }
  return link;
}
