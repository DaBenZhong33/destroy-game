import { entrances, type ApartmentPart } from './apartment.ts';

export function buildShell(): ApartmentPart[] {
  const parts: ApartmentPart[] = [];
  function panel(id: string, x: number, y: number, z: number, width: number, height: number,
                 depth: number, material: ApartmentPart['material'] = 'brick') {
    parts.push({id: 'shell/' + id, x, y, z, width, height, depth, material,
      kind: material === 'glass' ? 'fixture' : 'wall', color: material === 'glass' ? 0xb7e6eb : 0xc47756 });
  }
  // 一层沿街分为砖基、橱窗和过梁；入口不再用门板遮住通行空间。
  let left = -22.65;
  for (const [name, x, half] of [['laundry', entrances.laundry, .6], ['lobby', entrances.lobby, .7],
                                 ['deli', entrances.deli, .6], ['end', -7.65, 0]] as const) {
    const right = x - half, w = right - left;
    const mid = (left + right) / 2;
    if (w > 2) {
      panel(name + '/sill', mid, .31, 7.8, w, .32, .2);
      const count = Math.ceil(w / 1.9);
      for (let i = 0; i < count; i++) {
        panel(name + '/pane/' + i, left + (i + .5) * w / count, 1.485, 7.76, w / count, 2.03, .04, 'glass');
      }
    } else panel(name + '/pier', mid, 1.325, 7.8, w, 2.35, .2);
    left = x + half;
  }
  panel('front', -15.15, 5.035, 7.8, 15, 5.07, .2);
  panel('back', -15.15, 3.86, 19.6, 15, 7.42, .2);
  panel('west', -22.55, 3.86, 13.7, .2, 7.42, 11.6);
  panel('east', -7.75, 3.86, 16.1, .2, 7.42, 6.8);
  panel('east/top', -7.75, 5.035, 10.3, .2, 5.07, 4.8);
  panel('east/sill', -7.75, .31, 10.3, .2, .32, 4.8);
  for (let i = 0; i < 3; i++) panel('east/pane/' + i, -7.71, 1.485, 8.7 + 1.6 * i, .04, 2.03, 1.6, 'glass');
  panel('threshold', -15.15, .069, 7.34, 15, .162, .72, 'concrete');
  panel('canopy', -8.28, 2.76, 6.68, 1.52, .04, 1.8, 'glass');
  return parts;
}
