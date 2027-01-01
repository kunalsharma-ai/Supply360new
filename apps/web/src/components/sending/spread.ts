/**
 * Shares a number of people over quotas in proportion to what each needs, never more than can be invited there. What
 * does not fit in one goes to the others.
 */
export function spread(total: number, cells: { weight: number; most: number }[]): number[] {
  const out = cells.map(() => 0);
  let left = Math.min(
    total,
    cells.reduce((a, c) => a + c.most, 0),
  );
  while (left > 0) {
    const open = cells.map((c, i) => i).filter((i) => out[i]! < cells[i]!.most);
    const sum = open.reduce((a, i) => a + Math.max(1, cells[i]!.weight), 0);
    const now = left;
    for (const i of open) {
      const part = Math.ceil((now * Math.max(1, cells[i]!.weight)) / sum);
      const n = Math.min(part, cells[i]!.most - out[i]!, left);
      out[i]! += n;
      left -= n;
    }
  }
  return out;
}
