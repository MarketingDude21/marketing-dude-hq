// Content Creator scans exactly the photos or videos the agent picked.

/** How many photos or videos one Content Creator scan takes. */
export const MAX_SCAN_PICKS = 3;

/**
 * Narrows a pool to the agent's picks, in the order they picked them.
 * With no picks given (the monthly run), it takes the first `max` of the pool.
 */
export function chosenOnly<T extends { id: string }>(pool: T[], chosenIds: string[] | undefined, max: number): T[] {
  if (!chosenIds) return pool.slice(0, max);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const out: T[] = [];
  for (const id of chosenIds) {
    const hit = byId.get(id);
    if (hit && !out.includes(hit)) out.push(hit);
    if (out.length >= max) break;
  }
  return out;
}

/** Adds or removes one pick; a full selection ignores further adds. */
export function togglePick(picked: string[], id: string, max: number): string[] {
  if (picked.includes(id)) return picked.filter((p) => p !== id);
  return picked.length >= max ? picked : [...picked, id];
}
