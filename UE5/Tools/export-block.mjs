// Run with Node from any directory. Three.js is needed only at export time.
import assert from 'node:assert/strict';
import {mkdir, readFile, writeFile} from 'node:fs/promises';
import * as T from 'three';
import {buildApartment} from '../../src/building.js';
import {buildBlock} from '../../src/block.js';
import {scenery} from '../../src/street.js';

const destination = new URL('../Content/City/', import.meta.url);
const materialSource = await readFile(new URL('../../src/materials.json', import.meta.url), 'utf8');
const materials = JSON.parse(materialSource);
const parts = [], groups = new Map();
const scene = new T.Scene();
const cm = n => Math.round(n * 100000) / 1000;
const vector = ({x,y,z}) => new T.Vector3(-z,x,y);
const pos = v => vector(v).toArray().map(cm);
const hex = value => '#' + new T.Color(value).getHexString();
const sourceRotation = ({rx=0,ry=0,rz=0}) => new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz,'YXZ'));
const signFace = new T.Quaternion(0,0,1,0);
const forward = part => new T.Vector3(1,0,0).applyQuaternion(new T.Quaternion(...part.q));
let section;

function add(shape, center, size, color, opts, rotation=sourceRotation(opts)) {
  // P(x,y,z)=(-z,x,y) changes handedness: transform axial vectors with -P.
  const q = new T.Quaternion(rotation.z, -rotation.x, -rotation.y, rotation.w);
  if (shape==='sign') q.multiply(signFace); // Three fronts are +Z, UE text fronts are +X.
  const name = opts.group ?? section + '-' + parts.length;
  if (!groups.has(name)) groups.set(name, {kind:'', parts:[]});
  const group = groups.get(name);
  if (opts.kind) group.kind=opts.kind;
  if (opts.attachedTo) group.attachedTo=opts.attachedTo;
  const part = {
    shape, p:pos(center), size:size.map(cm), q:q.toArray().map(n=>+n.toFixed(8)),
    color:hex(color), group:name, solid:!!opts.solid, kind:''
  };
  if (opts.texture) part.texture=opts.texture;
  if (opts.opacity!==undefined) part.opacity=opts.opacity;
  group.parts.push(part);
  parts.push(part);
  return {part,group};
}

const world = {
  scene,
  box(x,y,z,w,h,d,color,opts={}) {
    return add('box',{x,y,z},[d,w,h],color,opts);
  },
  cyl(x,y,z,top,bottom,h,color,opts={}) {
    const diameter=2*Math.max(top,bottom);
    return add('cylinder',{x,y,z},[diameter,diameter,h],color,opts);
  },
  sign(x,y,z,w,h,text,fg,bg,opts={}) {
    const rotation=sourceRotation(opts);
    const center=new T.Vector3(x,y,z);
    const normal=new T.Vector3(0,0,1).applyQuaternion(rotation);
    const data=add('sign',center.clone().addScaledVector(normal,.006),[.01,w,h],fg,opts,rotation);
    data.part.text=text.replaceAll('Ⓣ','T');
    if (bg && bg!=='transparent') {
      add('box',center,[.006,w,h],bg,{...opts,group:data.part.group,solid:false},rotation);
    }
    return data;
  }
};

// Canvas calls in the source generate browser-only texture pixels. The exporter
// reads the corresponding UV tiles and transforms instead, with no DOM or GPU.
const skip = () => {};
const gradient = () => ({addColorStop:skip});
const draw = {save:skip, restore:skip, translate:skip, fillRect:skip, rect:skip,
  beginPath:skip, clip:skip, createRadialGradient:gradient, createLinearGradient:gradient};
globalThis.document = {createElement(tag) {
  assert.equal(tag,'canvas');
  return {getContext:()=>draw};
}};
try {
  for (const [name,build] of [['apartment',buildApartment],['block',buildBlock],['street',scenery]]) {
    section=name;
    build(world);
  }
} finally {
  delete globalThis.document;
}

// Source facade panels are four consecutive vertices. Replace the atlas with
// individual windows nearby, ribbon glazing farther away and skyline bands.
section='facade';
const {position,uv}=scene.getObjectByName('Street facades').geometry.attributes;
assert.equal(position.count%4,0);
const vertex=i=>new T.Vector3().fromBufferAttribute(position,i);
for (let i=0; i<position.count; i+=4) {
  const lower=vertex(i), right=vertex(i+1), upper=vertex(i+2);
  const across=right.clone().sub(lower).normalize();
  const out=new T.Vector3(-across.z,0,across.x);
  const width=lower.distanceTo(right), height=upper.y-lower.y;
  const center=lower.clone().lerp(right,.5);
  const tile=Math.floor(uv.getX(i)*4)+(3-Math.floor(uv.getY(i)*4))*4;
  const near=Math.hypot(center.x,center.z)<34;
  const ry=Math.atan2(out.x,out.z);
  const pane=(u,v,w,h,tint,d=.04)=>{
    const p=center.clone().addScaledVector(across,u*width).addScaledVector(out,d*.45);
    world.box(p.x,p.y+height*v,p.z,w*width,h*height,d,tint,{ry});
  };
  if (tile>=12) {
    pane(0,.5,.986,.98,'#294250');
    if (near) for (let j=-2;j<=2;j++) pane(j*.198,.55,.176,.75,'#496176',.067);
  } else if (tile<8) {
    for (let j=0;j<4;j++) {
      const y=(j+.5)/4;
      if (!near) { pane(0,y,.94,.137,'#3e4e5a'); continue; }
      for (let k=0;k<4;k++) {
        const u=(k-1.5)/4;
        pane(u,y,.122,.157,(i/4+3*j+5*k)%11===0?'#b59c75':'#314659');
        pane(u,y-.082,.147,.013,'#d2bf9f',.12);
      }
    }
  } else if (out.dot(center)<0) {
    // Only the skyline faces visible from the playable block need geometry.
    for (let j=0;j<5;j++) pane(0,(j+.5)/5,.94,.117,'#526b80',.14);
  }
}

// Sample the existing seeded foliage and keep it attached to its trunk.
for (const [group, record] of groups) {
  if (!record.extra) continue;
  for (const mesh of record.extra.children) {
    if (!mesh.isInstancedMesh) continue;
    const matrix=new T.Matrix4(), p=new T.Vector3(), q=new T.Quaternion(), s=new T.Vector3();
    const tint=new T.Color();
    for (let i=0;i<mesh.count;i+=3) {
      mesh.getMatrixAt(i,matrix);
      matrix.decompose(p,q,s);
      mesh.getColorAt(i,tint);
      const quantized=tint.getHexString().replace(/../g,byte=>
        (Math.min(255,Math.round(parseInt(byte,16)/24)*24)).toString(16).padStart(2,'0'));
      add('cylinder',p,[s.z*1.84,s.x*1.84,s.y*1.86],'#'+quantized,{group},q);
    }
  }
}

for (const [name,group] of groups) {
  assert.ok(!group.kind || Object.hasOwn(materials,group.kind),name);
  if (group.attachedTo) assert.ok(groups.has(group.attachedTo) && group.attachedTo!==name,name);
  for (const part of group.parts) {
    part.kind=group.kind;
    if (group.attachedTo) part.attachedTo=group.attachedTo;
    assert.ok(part.size.every(n=>n>0 && Number.isFinite(n)),name);
    assert.ok(part.p.every(Number.isFinite),name);
    assert.ok(Math.abs(Math.hypot(...part.q)-1)<1e-6,name);
    assert.match(part.color,/^#[a-f0-9]{6}$/);
    if (part.shape==='sign') assert.ok(part.text.trim(),name);
  }
}

// Detect both swapped units and a reversed stair direction before writing.
for (let i=0; i<20; i++) {
  const step=groups.get('orchard-step-'+i).parts.find(p=>p.solid);
  assert.deepEqual(step.size,[33,270,20.6]);
  assert.equal(step.p[0],396.5+33*i);
  assert.ok(Math.abs(step.p[2]+step.size[2]/2-19*(i+1))<.001);
}
const rails=parts.filter(p=>p.group.startsWith('orchard-rail') && p.size[0]>100);
assert.equal(rails.length,20);
for (const rail of rails) {
  const axis=forward(rail);
  assert.ok(Math.abs(axis.z/axis.x-19/33)<1e-6,'Stair handrail slope mismatch');
}
const storefront=parts.find(p=>p.text==='ORCHARD  DELI');
assert.ok(storefront && forward(storefront).x<-.999,'Shop sign must face the street');
// A straight standing-player clearance check between the curb and first stair.
const passage=new T.Box3(new T.Vector3(-330,68,11), new T.Vector3(377,132,180));
for (const part of parts.filter(p=>p.solid)) {
  const transform=new T.Matrix4().compose(new T.Vector3(...part.p),new T.Quaternion(...part.q),
    new T.Vector3(...part.size));
  const box=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5)).applyMatrix4(transform);
  assert.ok(!passage.intersectsBox(box),'Entry blocked by '+part.group);
}
assert.equal([...groups.keys()].filter(g=>g.startsWith('car')).length,6);
assert.equal([...groups.keys()].filter(g=>g.startsWith('tree')).length,7);
assert.deepEqual(new Set(parts.map(p=>p.kind).filter(Boolean)),new Set(Object.keys(materials)));
const block='{"version":1,"parts":[\n'+parts.map(p=>JSON.stringify(p)).join(',\n')+'\n]}\n';
const outputs=[['Block.json',block],['Materials.json',materialSource]];
const check=process.argv.includes('--check');
if (!check) await mkdir(destination,{recursive:true});
for (const [filename,data] of outputs) {
  const path=new URL(filename,destination);
  if (!check) await writeFile(path,data,'utf8');
  const stored=await readFile(path,'utf8');
  assert.ok(stored.replaceAll('\r\n','\n')===data.replaceAll('\r\n','\n'),filename+' differs from the current export');
}
console.log(JSON.stringify({parts:parts.length, groups:groups.size,
  breakable:[...groups.values()].filter(g=>g.kind).length,
  solid:parts.filter(p=>p.solid).length, signs:parts.filter(p=>p.text).length}));
