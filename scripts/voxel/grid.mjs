// Integer coordinates only. Each axis spans one radix so adjacent rows cannot alias.
export function gridKey(x, y, z) {
  if (x >= -512 && x < 512 && y >= -512 && y < 512 && z >= -512 && z < 512) {
    return (x * 1024 + y) * 1024 + z;
  }
  return `${x},${y},${z}`;
}

// One aligned assembly per call. Reject overlaps instead of losing a cell.
export function components(cells) {
  return linkedComponents(cells);
}

export function linkedComponents(cells, linked) {
  const pending = new Map();
  for (const cell of cells) {
    const { x, y, z } = cell;
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y) || !Number.isSafeInteger(z)) {
      throw Error('Off-grid cell');
    }
    const id = gridKey(x, y, z);
    if (pending.has(id)) throw Error(`Overlapping cells: ${x},${y},${z}`);
    pending.set(id, cell);
  }
  function visit(group, cell, next) {
    const neighbor = pending.get(next);
    if (neighbor && (!linked || linked(cell, neighbor))) {
      pending.delete(next);
      group.push(neighbor);
    }
  }
  const groups = [];
  for (const [id, seed] of pending) {
    pending.delete(id);
    const group = [seed];
    for (const cell of group) {
      const { x, y, z } = cell;
      for (let d = -1; d <= 1; d += 2) {
        visit(group, cell, gridKey(x + d, y, z));
        visit(group, cell, gridKey(x, y + d, z));
        visit(group, cell, gridKey(x, y, z + d));
      }
    }
    groups.push(group);
  }
  return groups;
}
