import * as T from 'three/webgpu';
import archive from '../../../data/nyc/archive.json' with {type:'json'};
import type { City } from './types.ts';
import type { ApartmentPart as Part } from '../world/apartment.ts';
import type { VisibleWorld } from '../world/state.ts';
import { streetArea } from '../gameplay/walk.ts';
import { isSample } from './types.ts';

export function roadOutline(city: City): [number, number][] {
  const {limit,roadHalf: half} = streetArea(city.layout);
  return [
    [-limit,-half],[-half,-half],[-half,-limit],[half,-limit],[half,-half],[limit,-half],
    [limit,half],[half,half],[half,limit],[-half,limit],[-half,half],[-limit,half],[-limit,-half],
  ];
}

// 十厘米采样原街道多边形。扫描线只访问穿过当前行的边，之后合并相同材质的连续区域。
export function roadTiles(city: City) {
  const {limit,roadHalf: half} = streetArea(city.layout), size = limit * 20;
  const apartment = !isSample(city.layout);
  const grid = new Uint8Array(size * size).fill(1);
  const index = (n: number) => Math.min(size, Math.max(0, Math.ceil((n + limit) * 10 - .5)));
  function fill(rings: number[][][], value: number) {
    const rows: number[][] = Array.from({length: size}, () => []);
    for (const ring of rings) for (let i = 1; i < ring.length; i++) {
      const [x,z] = ring[i - 1], [u,v] = ring[i];
      const end = index(Math.max(z,v));
      for (let j = index(Math.min(z,v)); j < end; j++) {
        rows[j].push(index(x + ((j+.5)/10-limit-z)*(u-x)/(v-z)));
      }
    }
    rows.forEach((row,j) => {
      row.sort((a,b) => a-b);
      for (let i = 1; i < row.length; i += 2) grid.fill(value, j*size+row[i-1], j*size+row[i]);
    });
  }
  for (const {rings} of city.sidewalks) fill(rings, 2);
  for (const {points} of city.curbs) for (let i = 1; i < points.length; i++) {
    const [x,z] = points[i-1], dx = points[i][0]-x, dz = points[i][1]-z;
    const steps = Math.ceil(Math.hypot(dx,dz)*30);
    for (let k = 0; k < steps; k++) {
      const u = x+dx*k/steps, v = z+dz*k/steps;
      if (Math.max(Math.abs(u),Math.abs(v)) > limit) continue;
      for (let j = index(v-.09); j < index(v+.09); j++) grid.fill(3,j*size+index(u-.09),j*size+index(u+.09));
    }
  }
  // 实楼首层自带地坪。按外环逐格退让，保留凹入入口与退界处的人行道。
  if (!apartment) {
    const ids = new Set(archive.buildings.map(b => b.id));
    for (const {id, rings} of city.buildings) if (ids.has(id)) fill(rings, 0);
  }
  // 120 号首层楼板和门槛已有独立的可拆实体。
  const edgeX = (i: number) => apartment && i === index(-22.65) ? -22.65 : apartment && i === index(-7.65) ? -7.65 : i/10-limit;
  const edgeZ = (j: number) => apartment && j === index(6.98) ? 6.98 : j/10-limit;
  for (let j = 0; j < size; j++) {
    if (j < index(-half) || j >= index(half)) {
      grid.fill(0, j*size, j*size+index(-half));
      grid.fill(0, j*size+index(half), (j+1)*size);
    }
    if (apartment && j >= index(6.98) && j < index(19.7)) grid.fill(0,j*size+index(-22.65),j*size+index(-7.65));
  }
  const parts: Part[] = [];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const type = grid[j*size+i];
    if (!type) continue;
    let right = i+1, end = j+1;
    while (right < Math.min(size,i+40) && grid[j*size+right] === type) right++;
    extend: while (end < Math.min(size,j+40-j%40)) {
      for (let k = i; k < right; k++) if (grid[end*size+k] !== type) break extend;
      grid.fill(0, end*size+i, end*size+right);
      end++;
    }
    const x0 = edgeX(i), x1 = edgeX(right), z0 = edgeZ(j), z1 = edgeZ(end);
    const height = type === 1 ? .3 : .45;
    parts.push({id:`road/${type}/${i}:${j}`, kind:'fixture', material:'concrete',
      color: type === 1 ? 0x515153 : type === 2 ? 0xafaaa0 : 0xb9b5aa,
      x:(x0+x1)/2, y:height/2-.3, z:(z0+z1)/2, width:x1-x0, height, depth:z1-z0});
    i = right-1;
  }
  return parts;
}

export type Stamp = {x:number; z:number; width:number; depth:number; turn:boolean; cover:boolean; grate?:boolean};
type Paint = {asphalt:T.Texture; concrete:T.Texture; paint:T.Texture; cover:T.Texture; stamps:Stamp[]};
export const roads = new WeakMap<T.Scene, Paint>();

function batch(scene: T.Scene, map: T.Texture | null, name: string) {
  const mesh = new T.Mesh(new T.BufferGeometry(),new T.MeshLambertMaterial({map,vertexColors:true,alphaTest:.5}));
  mesh.name = name;
  mesh.receiveShadow = true;
  scene.add(mesh);
  const pos: number[] = [], uv: number[] = [], colors: number[] = [], indices: number[] = [];
  function quad(x:number,y:number,z:number, ux:number,uz:number,vy:number,vz:number,
                u:number,v:number,du:number,dv:number, shade = 1, turn = false) {
    const i = pos.length / 3;
    pos.push(x,y,z, x+ux,y,z+uz, x+ux,y+vy,z+uz+vz, x,y+vy,z+vz);
    if (turn) uv.push(u,v,u,v+dv,u+du,v+dv,u+du,v);
    else uv.push(u,v,u+du,v,u+du,v+dv,u,v+dv);
    for (let j=0;j<4;j++) colors.push(shade,shade,shade);
    indices.push(i,i+1,i+2, i,i+2,i+3);
  }
  function flush() {
    mesh.geometry.dispose();
    const g = mesh.geometry = new T.BufferGeometry();
    mesh.visible = !!pos.length;
    if (!pos.length) return;
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(indices);
    g.computeVertexNormals();
    pos.length = uv.length = colors.length = indices.length = 0;
  }
  return {quad,flush};
}

export function roadView(scene: T.Scene, world: VisibleWorld) {
  const textures = roads.get(scene);
  if (!textures) return () => {};
  const {asphalt,concrete,paint,cover,stamps} = textures;
  const tar = batch(scene,asphalt,'沥青地块'), slab = batch(scene,concrete,'人行道地块');
  const stripes = batch(scene,paint,'地面标线'), lids = batch(scene,cover,'井盖');
  const grates = batch(scene,null,'树池与铸铁格栅');
  const absent: Part[] = [];
  function remaining(part: Part) {
    return world.missing.has(part.id) ? absent : world.remnants.get(part.id);
  }
  const tiles = world.blueprint.parts.filter(p => p.id.startsWith('road/')).map(p => ({
    p, last: undefined as Part[] | undefined,
    decals: stamps.filter(s => Math.abs(s.x-p.x)*2 < s.width+p.width && Math.abs(s.z-p.z)*2 < s.depth+p.depth),
  }));
  let ready = false;
  return () => {
    if (ready && !tiles.some(t => t.last !== remaining(t.p))) return;
    ready = true;
    for (const tile of tiles) {
      const {p} = tile;
      tile.last = remaining(p);
      const road = p.id.startsWith('road/1/'), curb = p.id.startsWith('road/3/');
      const surface = road ? tar : slab;
      for (const b of tile.last ?? [p]) {
        const w=b.width, d=b.depth, h=b.height, x=b.x-w/2, z=b.z-d/2, y=b.y-h/2;
        const intact = y+h >= p.y+p.height/2-1e-6;
        surface.quad(x,y+h,z+d,w,0,0,-d,x,-(z+d),w,d,intact ? curb ? 1.23 : 1 : .51);
        surface.quad(x,y,z+d,w,0,h,0,x,y,w,h,.65);
        surface.quad(x+w,y,z,-w,0,h,0,x+w,y,-w,h,.65);
        surface.quad(x,y,z,0,d,h,0,z,y,d,h,.65);
        surface.quad(x+w,y,z+d,0,-d,h,0,z+d,y,-d,h,.65);
        if (!intact) continue;
        // 标线和井盖按剩余顶面截取，裁掉的部分不会悬浮在坑口。
        for (const s of tile.decals) {
          if (road !== (s.grate === undefined)) continue;
          const left=s.x-s.width/2, front=s.z-s.depth/2;
          const x0=Math.max(x,left), x1=Math.min(x+w,left+s.width);
          const z0=Math.max(z,front), z1=Math.min(z+d,front+s.depth);
          if (x1<=x0 || z1<=z0) continue;
          if (!road) {
            grates.quad(x0,s.grate ? .177 : .164,z1,x1-x0,0,0,z0-z1,0,0,1,1,s.grate ? .037 : .077);
            continue;
          }
          const u=(x0-left)/s.width, v=(z1-front)/s.depth, du=(x1-x0)/s.width, dv=(z1-z0)/s.depth;
          (s.cover ? lids : stripes).quad(x0,s.cover ? .009 : .006,z1,x1-x0,0,0,z0-z1,
            s.turn ? 1-v : u,s.turn ? u : 1-v,s.turn ? dv : du,s.turn ? du : dv,1,s.turn);
        }
      }
    }
    for (const item of [tar,slab,stripes,lids,grates]) item.flush();
  };
}
