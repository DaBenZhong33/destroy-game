import * as T from 'three';
import {carve} from '../../src/game/destruction/fracture.ts';
import {pixelPitch} from '../../src/game/interior/triptych.ts';

function sheet(size) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d');
}

// 可平铺的米制表面；固定种子只影响纹理，不改变实体或布局。
function pattern(kind) {
  const c = sheet(512);
  let seed = 1;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const box = (x,y,w,h,color) => { c.fillStyle=color; c.fillRect(x,y,w,h); };
  box(0,0,512,512,'#fcfbf9');
  if (kind==='window') {
    const sky = c.createLinearGradient(0,0,0,512);
    sky.addColorStop(0,'#77b9da');
    sky.addColorStop(.65,'#fffbe8');
    box(0,0,512,512,sky);
    for (let layer=0; layer<2; layer++) for (let x=0; x<512;) {
      const w = 54+Math.floor(rand()*62);
      const y = 124+layer*132+Math.floor(rand()*154);
      box(x,y,w,512,layer ? '#a5bbc2' : '#bed2d9');
      box(x,y,w*.18,512,'#61798a33');
      for (let j=y+14; j<512; j+=28) for (let i=x+12; i<x+w-12; i+=18) {
        box(i,j,10,17,rand()>.18?'#52697555':'#fff5cc88');
      }
      x+=w;
    }
    c.strokeStyle='#39444b'; c.lineWidth=18; c.strokeRect(0,0,512,512);
    box(0,230,512,9,'#33474f');
    return c.canvas;
  }
  if (kind==='plank' || kind==='parquet' || kind==='wood') {
    c.strokeStyle='#5e432a80';
    const board = (x,y,w,h) => {
      box(x,y,w,h,'rgba(120,78,29,'+rand()*.16+')');
      if (kind!=='wood') c.strokeRect(x,y,w,h);
      for(let i=0; i<50; i++) box(x+rand()*w*.35,y+rand()*h,rand()*w*.6,.8,'#7c4e2530');
    };
    if (kind==='parquet') {
      for (let i=0; i<4; i++) for(let j=0; j<4; j++) {
        c.save();
        c.translate(i*128+64,j*128+64);
        if ((i+j)%2) c.rotate(Math.PI/2);
        for(let k=-2; k<2; k++) board(-64,k*32,128,32);
        c.restore();
      }
    } else for(let j=0; j<8; j++) {
      const shift = Math.floor(rand()*256);
      for(let i=-1; i<2; i++) board(i*256+shift,j*64,256,64);
    }
  } else if (kind==='tile' || kind==='terrazzo') {
    c.strokeStyle='#715b4566'; c.lineWidth=2;
    for(let i=0; i<4; i++) for(let j=0; j<4; j++) c.strokeRect(i*128,j*128,128,128);
    if (kind==='terrazzo') for(let i=0; i<3600; i++) {
      c.save();
      c.translate(rand()*512,rand()*512);
      c.rotate(rand()*Math.PI);
      box(0,0,1+rand()*8,1+rand()*4,['#54747677','#9a795788','#4d4a4577'][i%3]);
      c.restore();
    }
  }
  for(let i=0; i<65000; i++) box(rand()*512,rand()*512,1.5,1.5,'#392d210d');
  return c.canvas;
}

const patterns = new Map();
function texture(kind) {
  if (!patterns.has(kind)) patterns.set(kind,pattern(kind));
  return patterns.get(kind);
}

// 阴影只画入板面材质，几何仍逐块取自 V2.11；井道与楼梯不铺新地板。
function floorMap(plan, span, x0, z0) {
  const c = sheet(1024), k = 1024/span;
  const tile = texture(plan.style.pattern);
  c.scale(k,k);
  for(let i=0;i<span;i+=3) for(let j=0;j<span;j+=3) c.drawImage(tile,i,j,3,3);
  c.translate(-x0,-z0);
  c.fillStyle='#2c241f26'; c.shadowColor='#1b110dbb'; c.shadowBlur=10;
  for (const {bounds:r} of plan.items) c.fillRect(r.x0,r.z0,r.x1-r.x0,r.z1-r.z0);
  for (const p of plan.parts) if (p.kind==='wall' && p.y-p.height/2<plan.base+.1) {
    c.fillRect(p.x-p.width/2,p.z-p.depth/2,p.width,p.depth);
  }
  return c.canvas;
}

const cube = new T.BoxGeometry();
const {position:pos,normal,uv} = cube.attributes;

// 每层挂画共享一批实例。点击时只重建命中层，保留原始户型供重置。
function paintings(group,plans) {
  const batches=new Map(), remaining=new Map();
  const material=new T.MeshLambertMaterial();
  function rebuild(plan) {
    const old=batches.get(plan);
    if (old) {
      group.remove(old);
      old.dispose();
    }
    const panels=plan.parts.filter(p=>p.profile);
    const boxes=p=>remaining.get(p)??p.profile;
    const count=panels.reduce((n,p)=>n+boxes(p).length,0);
    const mesh=new T.InstancedMesh(cube,material,count);
    const matrix=new T.Matrix4(), color=new T.Color();
    const owners=[];
    for (const p of panels) for (const b of boxes(p)) {
      const i=owners.length;
      mesh.setMatrixAt(i,matrix.makeScale(b.width,b.height,b.depth).setPosition(b.x,b.y,b.z));
      mesh.setColorAt(i,color.setHex(b.color));
      owners.push(p);
    }
    mesh.userData={plan,owners};
    batches.set(plan,mesh);
    group.add(mesh);
  }
  plans.forEach(rebuild);
  return {
    chip(ray) {
      const hit=ray.intersectObject(group)[0];
      if (!hit?.object.userData.owners) return false;
      const {plan,owners}=hit.object.userData;
      const panel=owners[hit.instanceId];
      const cut={...hit.point,radius:.06};
      remaining.set(panel,carve(panel,[cut],pixelPitch,undefined,remaining.get(panel)));
      rebuild(plan);
      return true;
    },
    restore() {
      if (!remaining.size) return;
      remaining.clear();
      plans.forEach(rebuild);
    },
    dispose() {
      for (const mesh of batches.values()) {
        group.remove(mesh);
        mesh.dispose();
      }
      material.dispose();
    },
  };
}

// 每种表面一个批次。按面选材，楼板下表面使用下层天花色。
export function buildingMesh(record,plans) {
  const batches = new Map();
  const group = new T.Group();
  const min = (i) => Math.min(...record.members.map(p=>p.box[i]-p.box[i+3]/2));
  const max = (i) => Math.max(...record.members.map(p=>p.box[i]+p.box[i+3]/2));
  const x0=min(0),z0=min(2),w=max(0)-x0,d=max(2)-z0,span=Math.max(w,d);
  function face(box, side, kind, tint) {
    if (!batches.has(kind)) batches.set(kind,{positions:[], normals:[], colors:[], uvs:[], indices:[]});
    const b=batches.get(kind), start=b.positions.length/3;
    const [x,y,z,width,height,depth]=box;
    const color=new T.Color(tint);
    for (let i=side*4;i<side*4+4;i++) {
      const a=x+width*pos.getX(i), t=y+height*pos.getY(i), c=z+depth*pos.getZ(i);
      b.positions.push(a,t,c);
      b.normals.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      const shade = kind==='wall' && pos.getY(i)<0 && height>1.5 ? .76 : 1;
      b.colors.push(color.r*shade,color.g*shade,color.b*shade);
      if (typeof kind==='number') b.uvs.push((a-x0)/span,1-(c-z0)/span);
      else if (kind==='window') b.uvs.push(uv.getX(i),uv.getY(i));
      else b.uvs.push((side<2?c:a)/2,(side===2||side===3?c:t)/2);
    }
    for (let i=0;i<6;i++) b.indices.push(start+cube.index.getX(i));
  }
  for (const {role,box,level} of record.members) {
    if (role==='trim'||role==='foundation') continue;
    const plan=plans[level-1], {style}=plan;
    for(let side=0;side<6;side++) {
      if (role==='ground'||role==='slab'||role==='roof') {
        if (side===2 && role!=='roof') face(box,side,level,style.floor);
        else if (side===3) face(box,side,'wall',plans[role==='roof'?level-1:Math.max(0,level-2)].style.ceiling);
        else face(box,side,'wall',style.trim);
      } else if (role==='window') face(box,side,'window',0xffffff);
      else if (role==='door') face(box,side,'wood',0x815034);
      else face(box,side,'wall',role==='column'?style.accent:style.wall);
    }
  }
  for (const plan of plans) for(const p of plan.parts) {
    if (p.profile) continue;
    const {x,y,z,width,height,depth,color,kind,material}=p;
    for(let side=0;side<6;side++) {
      const surface = kind==='wall' ? 'wall' : material==='wood' ? 'wood' : 'solid';
      const tread = kind==='step' && side===2;
      face([x,y,z,width,height,depth],side,tread?'wood':surface,tread?plan.style.floor:color);
    }
  }
  for (const [kind,b] of batches) {
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(b.positions,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(b.normals,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(b.colors,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(b.uvs,2));
    geometry.setIndex(b.indices);
    const material = kind==='window' ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial();
    material.vertexColors=true;
    if (kind!=='solid') {
      const image=typeof kind==='number'?floorMap(plans[kind-1],span,x0,z0):texture(kind);
      const map=new T.CanvasTexture(image);
      map.colorSpace=T.SRGBColorSpace;
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.anisotropy=4;
      material.map=map;
    }
    group.add(new T.Mesh(geometry,material));
  }
  const art=paintings(group,plans);
  return {group,x0,z0,w,d,span,art,dispose() {
    art.dispose();
    for (const mesh of group.children) {
      mesh.geometry.dispose();
      mesh.material.map?.dispose();
      mesh.material.dispose();
    }
  }};
}
