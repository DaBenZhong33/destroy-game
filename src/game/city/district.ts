import type { City, Building } from './types.ts';

export function district(source: City): City {
  const apartment: Building = {
    id: '120', height: 7.75,
    rings: [[[-7.65, 7.7], [-22.65, 7.7], [-22.65, 19.7], [-7.65, 19.7], [-7.65, 7.7]]],
  };
  if (!source.buildings.some(b => b.id === '719052')) throw new Error('找不到西南角地块');
  return { ...source, buildings: source.buildings.map(b => b.id === '719052' ? apartment : b) };
}
