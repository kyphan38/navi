// Motion helpers with no React, so `node --test` can cover them.

export { reducedMotion, leavingItems, sheetShouldClose, dragOffset } from '@/shared/motion/motion';

/**
 * Which rows a live update added or removed. More than `maxDelta` changes means the list was
 * swapped (another filter, a big import), not edited, so it returns null and nothing animates.
 */
export function rowChanges(prevIds: string[], nextIds: string[], maxDelta = 3): { added: string[]; removed: string[] } | null {
  const before = new Set(prevIds);
  const after = new Set(nextIds);
  const added = nextIds.filter((id) => !before.has(id));
  const removed = prevIds.filter((id) => !after.has(id));
  return added.length + removed.length > maxDelta ? null : { added, removed };
}
