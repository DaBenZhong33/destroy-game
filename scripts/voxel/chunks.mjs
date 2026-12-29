import { components } from './grid.mjs';

const key = (x, y, z) => [x, y, z].join(',');

export function chunkIndex(cells, size = 16) {
  if (!Number.isSafeInteger(size) || size < 1) throw Error('Invalid chunk size');
  const blocks = new Map();
  const owners = new Map();
  const blockKey = ({ x, y, z }) =>
    key(Math.floor(x / size), Math.floor(y / size), Math.floor(z / size));

  for (const cell of cells) {
    const index = blockKey(cell);
    if (!blocks.has(index)) blocks.set(index, { cells: new Map(), nodes: [] });
    const block = blocks.get(index);
    const id = key(cell.x, cell.y, cell.z);
    if (block.cells.has(id)) throw Error('Overlapping cells: ' + id);
    block.cells.set(id, cell);
  }

  function link(node, id) {
    const other = owners.get(id);
    if (!other) return;
    node.links.add(other);
    other.links.add(node);
  }

  function rebuild(dirty) {
    // Publish every new local component before reconnecting shared faces.
    for (const index of dirty) {
      const block = blocks.get(index);
      for (const old of block.nodes) {
        for (const neighbor of old.links) neighbor.links.delete(old);
        for (const c of old.cells) owners.delete(key(c.x, c.y, c.z));
      }
      if (!block.cells.size) {
        blocks.delete(index);
        continue;
      }
      block.nodes = components(block.cells.values()).map(group => {
        const node = { cells: group, links: new Set(), anchored: group.some(c => c.anchor) };
        for (const c of group) owners.set(key(c.x, c.y, c.z), node);
        return node;
      });
    }
    for (const index of dirty) {
      for (const node of blocks.get(index)?.nodes ?? []) {
        for (const { x, y, z } of node.cells) {
          if (x % size === 0) link(node, key(x - 1, y, z));
          if (y % size === 0) link(node, key(x, y - 1, z));
          if (z % size === 0) link(node, key(x, y, z - 1));
          if ((x + 1) % size === 0) link(node, key(x + 1, y, z));
          if ((y + 1) % size === 0) link(node, key(x, y + 1, z));
          if ((z + 1) % size === 0) link(node, key(x, y, z + 1));
        }
      }
    }
  }

  rebuild(new Set(blocks.keys()));
  return function cut(removed = []) {
    const dirty = new Set();
    for (const c of removed) {
      const index = blockKey(c);
      if (blocks.get(index)?.cells.delete(key(c.x, c.y, c.z))) dirty.add(index);
    }
    rebuild(dirty);
    const groups = [];
    const seen = new Set();
    for (const block of blocks.values()) {
      for (const seed of block.nodes) {
        if (seen.has(seed)) continue;
        const queue = [seed];
        seen.add(seed);
        const group = { parts: [], anchored: false, count: 0 };
        for (const node of queue) {
          group.parts.push(node.cells);
          group.anchored ||= node.anchored;
          group.count += node.cells.length;
          for (const next of node.links) {
            if (seen.has(next)) continue;
            seen.add(next);
            queue.push(next);
          }
        }
        groups.push(group);
      }
    }
    return { groups, rebuilt: dirty.size };
  };
}
