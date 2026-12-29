const key = (x, y, z) => [x, y, z].join(',');

// One aligned assembly per call. Reject overlaps instead of losing a cell.
export function components(cells) {
  return linkedComponents(cells);
}

export function linkedComponents(cells, linked) {
  const pending = new Map();
  for (const cell of cells) {
    const { x, y, z } = cell;
    if (![x, y, z].every(Number.isSafeInteger)) throw Error('Off-grid cell');
    const id = key(x, y, z);
    if (pending.has(id)) throw Error('Overlapping cells: ' + id);
    pending.set(id, cell);
  }
  const groups = [];
  for (const [id, seed] of pending) {
    pending.delete(id);
    const group = [seed];
    for (const cell of group) {
      const { x, y, z } = cell;
      for (const d of [-1, 1]) {
        for (const next of [key(x + d, y, z), key(x, y + d, z), key(x, y, z + d)]) {
          const neighbor = pending.get(next);
          if (neighbor && (!linked || linked(cell,neighbor))) {
            pending.delete(next);
            group.push(neighbor);
          }
        }
      }
    }
    groups.push(group);
  }
  return groups;
}
