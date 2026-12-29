import * as T from 'three/webgpu';
import type { ApartmentPart } from '../world/apartment';
import { structural } from '../destruction/structure';
import { interiorPart } from '../interior/identity';

type Paint = (ctx: CanvasRenderingContext2D) => void;
type Batch = { geometry: T.BufferGeometry; material: T.Material; ids: string[]; matrices: T.Matrix4[]; colors: number[] };

function painted(draw: Paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  draw(canvas.getContext('2d')!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  return map;
}

function boards(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#645440';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12; i++) {
    const y = i * 512 / 12;
    const split = (i * 181) % 512;
    for (const [x, end] of [[0, split], [split, 512]]) {
      if (x === end) continue;
      ctx.fillStyle = `hsl(33, 38%, ${78 + (i * 101 + x) % 14}%)`;
      ctx.fillRect(x, y, end - x - 1, 41.4);
    }
    ctx.strokeStyle = '#64482428';
    for (let j = 0; j < 12; j++) {
      const base = y + 3 + 3.1 * j;
      ctx.beginPath();
      ctx.moveTo(0, base);
      ctx.bezierCurveTo(164, base + i % 4, 270, base - j % 7, 512, base);
      ctx.stroke();
    }
  }
}

function tile(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#938b7f';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    ctx.fillStyle = (i + j) % 2 ? '#e8e9df' : '#fffdf6';
    ctx.fillRect(i * 128 + 1, j * 128 + 1, 126, 126);
    ctx.fillStyle = '#665d5328';
    for (let k = 0; k < 160; k++) ctx.fillRect(i * 128 + k * 53 % 128, j * 128 + k * k * 97 % 127, 1.9, 1.9);
  }
}

function parquet(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle='#715940';
  ctx.fillRect(0,0,512,512);
  for(let i=0;i<6;i++) for(let j=0;j<6;j++) {
    ctx.save();
    ctx.translate((i+.5)*512/6,(j+.5)*512/6);
    if ((i+j)%2) ctx.rotate(Math.PI/2);
    for(let k=0;k<4;k++) {
      ctx.fillStyle=['#eee0cc','#fff3dd','#edcfaf','#fbe5c8'][(i+j*3+k)%4];
      ctx.fillRect(-42,-42+k*512/24,84,20.5);
    }
    ctx.restore();
  }
}

function terrazzo(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle='#f5f2eb';
  ctx.fillRect(0,0,512,512);
  let seed=83;
  const rand=()=> (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  for(let i=0;i<4800;i++) {
    const x=rand()*512,y=rand()*512,r=rand()*4+1;
    ctx.fillStyle=['#fff','#b5bbb1','#c69978','#96998a'][i%4];
    ctx.beginPath();
    ctx.moveTo(x-r,y);
    ctx.lineTo(x+r,y-r);
    ctx.lineTo(x,y+r);
    ctx.fill();
  }
}

// 完好画幅把同一组彩盒烘成一张逐格贴图，命中后由碎片批次接管。
function printMap(p: ApartmentPart) {
  const canvas=document.createElement('canvas'), pitch=p.pixelPitch!;
  const horizontal=p.width>p.depth;
  canvas.width=Math.round(Math.max(p.width,p.depth)/pitch);
  canvas.height=Math.round(p.height/pitch);
  const ctx=canvas.getContext('2d')!;
  for (const b of p.profile!) {
    const width=Math.round((horizontal?b.width:b.depth)/pitch), height=Math.round(b.height/pitch);
    const x=(horizontal?b.x-p.x:b.z-p.z)/pitch+(canvas.width-width)/2;
    const y=(p.y-b.y)/pitch+(canvas.height-height)/2;
    ctx.fillStyle='#'+b.color.toString(16).padStart(6,'0');
    ctx.fillRect(Math.round(x),Math.round(y),width,height);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.NearestFilter;
  return map;
}

function paintWall(ctx: CanvasRenderingContext2D) {
  const wash = ctx.createLinearGradient(0, 0, 0, 512);
  wash.addColorStop(0, '#c8c4bd');
  wash.addColorStop(0.1, '#f5f4ee');
  wash.addColorStop(0.72, '#fffdf9');
  wash.addColorStop(0.73, '#b1b4a7');
  wash.addColorStop(0.74, '#c8d1cc');
  wash.addColorStop(1, '#a8b5b0');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = '#7c756a';
  ctx.fillRect(0, 490, 512, 22);
  // 左半保留墙漆，右半只给暴露的内芯使用。固定种子使读档后的砖缝一致。
  ctx.fillStyle = '#d7c8b4';
  ctx.fillRect(256,0,256,512);
  let seed = 120;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  for (let j=0;j<40;j++) {
    const y = j*12.8;
    for (let i=0;i<15;i++) {
      const x = 256+(i-(j%2)*.5)*18;
      const shade = Math.floor(157+random()*55);
      ctx.fillStyle = 'rgb('+shade+','+Math.round(shade*.57)+','+Math.round(shade*.38)+')';
      ctx.fillRect(Math.max(x,256),y,Math.min(17.3,x+17.3-256),11.6);
      ctx.fillStyle = '#68331869';
      ctx.fillRect(Math.max(x,256),y,Math.min(17.3,x+17.3-256),1.3);
    }
  }
  for (let i=0;i<12800;i++) {
    ctx.fillStyle = i%2 ? '#51220b3b' : '#ffe9c725';
    ctx.fillRect(256+random()*256,random()*512,.8+random(),1.8);
  }
}

function washer(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#bdcacb';
  ctx.fillRect(0, 0, 512, 512);
  for (const [radius, color] of [[249, '#4e565b'], [231, '#d9dcd6'], [204, '#828c91'],
    [182, '#22282b'], [156, '#304656']] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(256, 256, radius, 0, 2 * Math.PI);
    ctx.fill();
  }
  ctx.strokeStyle = '#d6efff65';
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(256, 256, 129, 3.55, 5.4);
  ctx.stroke();
}

function cooler(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#233e42';
  ctx.fillRect(0, 0, 512, 512);
  for (let j = 0; j < 5; j++) {
    const y = 35 + 92 * j;
    for (let k = 0; k < 8; k++) {
      const x = 25 + 59 * k;
      ctx.fillStyle = ['#ab452c', '#6a8c46', '#ca9d42', '#526b84'][(j + (k >> 1)) % 4];
      ctx.fillRect(x + 15, y + 7, 16, 22);
      ctx.fillRect(x, y + 26, 46, 57);
      ctx.fillStyle = '#dddac3';
      ctx.fillRect(x, y + 39, 46, 24);
    }
    ctx.fillStyle = '#c7d0c8';
    ctx.fillRect(14, y + 84, 484, 6);
  }
  ctx.fillStyle = '#bde5ff42';
  ctx.transform(1, 0, -0.58, 1, 0, 0);
  ctx.fillRect(326, 0, 102, 512);
  ctx.fillRect(455, 0, 22, 512);
}

function label(title: string) {
  return painted(ctx => {
    ctx.fillStyle = '#193f39';
    ctx.fillRect(0, 0, 512, 512);
    ctx.strokeStyle = '#dcbd83';
    ctx.lineWidth = 9;
    ctx.strokeRect(15, 24, 482, 464);
    ctx.fillStyle = '#ffefc8';
    ctx.font = 'bold 260px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 256, 279, 432);
  });
}

function doorSign(p: ApartmentPart): string | undefined {
  if (p.id.startsWith('120/deli/prep/')) return 'PREP';
  if (p.id.startsWith('120/deli/stock/')) return 'STOCK';
  if (p.id.startsWith('120/laundry/utility/')) return 'UTILITY';
  if (p.id.startsWith('120/2b/entry/')) return '2B';
  if (p.id.startsWith('120/2a/entry/') && p.z > 17) return '2A';
  if (p.id.startsWith('120/2a/bedroom/')) return 'BEDROOM';
  if (p.id.startsWith('120/')) return 'BATH';
}

let grain: T.Texture | undefined;
export function roomSurfaces() {
  return {wood: grain ??= painted(boards), tile: painted(tile), wall: painted(paintWall)};
}

export function buildRooms(scene: T.Scene, parts: readonly ApartmentPart[]): void {
  const box = new T.BoxGeometry(), plane = new T.PlaneGeometry();
  const panel = new T.BoxGeometry();
  const {position,uv}=panel.attributes;
  for (let i=0;i<position.count;i++) uv.setXY(i,position.getX(i)+.5,position.getY(i)+.5);
  const batches = new Map<string, Batch>();
  const maps: Record<string, T.Texture> = {
    washer: painted(washer), wood: grain ??= painted(boards), cooler: painted(cooler),
  };
  function add(p: ApartmentPart, key: string, geometry: T.BufferGeometry, color: number,
               x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    let batch = batches.get(key);
    if (!batch) {
      const material = key === 'lamp' ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial({
        map: maps[key] ?? null, vertexColors: !!geometry.attributes.color,
      });
      batch = { geometry, material, ids: [], colors: [], matrices: [] };
      batches.set(key, batch);
    }
    const matrix = new T.Matrix4().makeRotationY(yaw);
    matrix.scale(new T.Vector3(w, h, d)).setPosition(x, y, z);
    batch.matrices.push(matrix);
    batch.colors.push(color);
    batch.ids.push(p.id);
  }
  for (const p of parts) {
    const { id, x, y, z, width: w, height: h, depth: d } = p;
    if (interiorPart(id)) {
      if (structural(p)) continue;
      if (p.pixelPitch) {
        const key='print/'+p.color+'/'+id.split('/').at(-1);
        maps[key] ??= printMap(p);
        add(p,key,panel,0xffffff,x,y,z,Math.max(w,d),h,Math.min(w,d),w>d?0:-Math.PI/2);
      } else {
        if (p.flooring) maps[p.flooring] ??= painted({plank:boards,tile,parquet,terrazzo}[p.flooring]);
        const key=p.flooring ?? (id.endsWith('/light/1')?'lamp':'plain');
        add(p,key,box,p.color,x,y,z,w,h,d);
      }
      continue;
    }
    if (!structural(p)) {
      const style = id.endsWith('/ceiling') ? 'lamp' : p.material === 'wood' ? 'wood' : 'plain';
      add(p, style, box, p.color, x, y, z, w, h, d);
    }
    if (id.endsWith('/slab/2a') || id.endsWith('/slab/2b') || id.endsWith('/slab/roof')) {
      const positions = id.endsWith('/roof') ? [-11.22, -19.85] : [x];
      for (const u of positions) for (const offset of [-3.2, 2.06]) {
        add(p, 'plain', box, 0x96968c, u, y - h / 2 - 0.027, z + offset, 1.54, 0.054, 0.365);
        add(p, 'lamp', box, 0xfff5dc, u, y - h / 2 - 0.062, z + offset, 1.48, 0.016, 0.311);
      }
    }
    if (id.includes('/lintel-')) {
      const sign = doorSign(p);
      if (!sign) continue;
      maps[sign] ??= label(sign);
      const side = w < d;
      for (const face of [-1, 1]) {
        const yaw = side ? face * Math.PI / 2 : face > 0 ? 0 : Math.PI;
        add(p, sign, plane, 0xffffff, x + (side ? face * 0.074 : 0), y - h / 2 + 0.261,
          z + (side ? 0 : face * 0.074), sign.length < 3 ? 0.42 : 0.81, 0.26, 1, yaw);
      }
    } else if (id.endsWith('/front') && id.includes('/washer/')) {
      add(p, 'washer', plane, 0xffffff, x + w / 2 + 0.004, y, z, d, h, 1, Math.PI / 2);
    } else if (id.endsWith('/panel') && id.includes('/washer/')) {
      for (let i = 0; i < 4; i++) add(p, 'plain', box, i ? 0xf3dcaa : 0x90bfc9,
        x + w / 2 + 0.005, y, z + i * 0.132 - 0.174, 0.01, 0.052, i ? 0.055 : 0.143);
    } else if (id.includes('/cooler/glass/')) {
      add(p, 'cooler', plane, 0xffffff, x - w / 2 - 0.004, y, z, d - 0.09, h - 0.08, 1, -Math.PI / 2);
      add(p, 'plain', box, 0xbfccb9, x - w / 2 - 0.019, y, z + 0.46, 0.038, 0.52, 0.05);
    } else if (id.endsWith('/fridge')) {
      add(p, 'plain', box, 0x4d5558, x, y + 0.32, z - d / 2 - 0.007, w, 0.027, 0.016);
      add(p, 'plain', box, 0x6b7579, x - 0.36, y - 0.055, z - d / 2 - 0.018, 0.051, 0.51, 0.04);
    } else if (id.endsWith('/register')) {
      add(p, 'lamp', box, 0x93c6a3, x, y + 0.065, z - d / 2 - 0.006, 0.34, 0.081, 0.012);
      for (let k = 0; k < 6; k++) add(p, 'plain', box, k ? 0xb3afa6 : 0xbb614a,
        x + k * 0.057 - 0.145, y + h / 2 + 0.007, z, 0.044, 0.014, 0.055);
    } else if (id.includes('/note/')) {
      for (let k = 0; k < 6; k++) add(p, 'plain', box, k ? 0x928373 : 0xb64d33,
        x - w / 2 - 0.002, y + 0.12 - k * 0.038, z, 0.004, k ? 0.006 : 0.024, k ? 0.193 : 0.122);
    } else if (id.includes('/pack/')) {
      add(p, 'plain', box, 0xf9e5b8, x, y + 0.035, z, w + 0.008, 0.063, d + 0.008);
    } else if (id.endsWith('/kitchen') || id.endsWith('/wardrobe')) {
      const cabinet = w > d;
      const facing = x < -16 ? 1 : -1;
      for (const offset of [-1, 1]) {
        add(p, 'plain', box, 0x584431, x + (cabinet ? offset * w / 4 : facing * (w / 2 + 0.013)),
          y + (cabinet ? 0.23 : 0), z + (cabinet ? -d / 2 - 0.014 : offset * 0.18),
          cabinet ? 0.28 : 0.026, cabinet ? 0.037 : 0.35, cabinet ? 0.028 : 0.064);
      }
    }
  }
  for (const [key, batch] of batches) {
    const mesh = new T.InstancedMesh(batch.geometry, batch.material, batch.ids.length);
    mesh.name = (interiorPart(batch.ids[0])?'实楼':'120')+' 室内：'+key;
    mesh.userData.partIds = batch.ids;
    mesh.castShadow = mesh.receiveShadow = batch.geometry !== plane;
    batch.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, new T.Color(batch.colors[i]));
    });
    scene.add(mesh);
  }
}
