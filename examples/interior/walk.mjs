import * as T from 'three';
import {createElement, RotateCcw} from 'lucide';
import {generateFloor} from '../../src/game/interior/plan.ts';
import {createWalker} from '../../src/game/interior/motion.ts';
import {styles} from '../../src/game/interior/styles.ts';
import {buildingMesh} from './walk-mesh.mjs';

const el=id=>document.getElementById(id);
const records=JSON.parse(el('records').textContent);
const uses={home:'住宅',shop:'商铺',office:'办公室'};
const canvas=el('scene');
const renderer=new T.WebGLRenderer({canvas,antialias:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
const scene=new T.Scene();
scene.background=new T.Color(0xa5c9df);
const camera=new T.PerspectiveCamera(72,1,.025,95);
const sun=new T.DirectionalLight(0xffefd7,1.05);
sun.position.set(2,3,1);
const lamps=Array.from({length:5},()=>new T.PointLight(0xffe6bf,4,5));
scene.add(sun,new T.HemisphereLight(0xffffff,0xf4ece5,1.93),...lamps);
const pressed=new Set();
const stick=el('stick');
const joy={x:0,y:0};
const contains=(r,p)=>p.x>=r.x0&&p.x<=r.x1&&p.z>=r.z0&&p.z<=r.z1;
const center=r=>({x:(r.x0+r.x1)/2,z:(r.z0+r.z1)/2});
let record,plans,mesh,walker,current,yaw,pitch;
let dirty=true;

const map=el('map').getContext('2d');
const base=document.createElement('canvas').getContext('2d');
base.canvas.width=base.canvas.height=420;
function mapPlan(plan) {
  base.reset();
  const {x0,z0,w,d,span}=mesh;
  const scale=390/span;
  base.translate(210,210);
  base.scale(scale,scale);
  base.translate(-x0-w/2,-z0-d/2);
  function rect(x,z,w,d,color) {
    base.fillStyle=color;
    base.fillRect(x-w/2,z-d/2,w,d);
  }
  function bounds(r,color) {
    const {x,z}=center(r);
    rect(x,z,r.x1-r.x0,r.z1-r.z0,color);
  }
  for (const {box:[x,y,z,w,h,d],role} of record.members) {
    if ((role==='ground'||role==='slab')&&Math.abs(y+h/2-plan.base)<1e-6) rect(x,z,w+.03,d+.03,'#edf0eb');
  }
  for(const {type,bounds:r} of plan.reserved) {
    if(type==='stairs'||type==='lift') bounds(r,type==='stairs'?'#d19652':'#3d4646');
  }
  for(const p of plan.parts) if(p.kind==='wall'&&p.y-p.height/2<plan.base+.01) {
    rect(p.x,p.z,p.width,p.depth,'#264744');
  }
  for(const item of plan.items) bounds(item.bounds,'#92aca8');
}

function setFloor(plan) {
  current=plan;
  el('level').value=plan.level;
  el('target').replaceChildren(new Option(plan.level===1?'入口':'梯前',''),
    ...plan.rooms.map((room,i)=>new Option((i+1)+' · '+room.name,room.id)));
  el('location').textContent=plan.level+' 层 · '+uses[plan.use];
  el('info').textContent=plan.style.name+' · '+(el('use').value?'测试':'推断')+'户型';
  const lights=plan.rooms.map(r=>center(r.bounds));
  lights.unshift(center(plan.reserved.find(r=>r.type==='stairs').bounds));
  for(const [i,light] of lamps.entries()) {
    light.visible=!!lights[i];
    if(light.visible) light.position.set(lights[i].x,plan.top-.46,lights[i].z);
  }
  mapPlan(plan);
}

function draw() {
  const p=walker.position;
  const plan=plans.findLast(f=>f.base<=p.y+1e-6);
  if (current!==plan) setFloor(plan);
  camera.position.set(p.x,p.y+1.6,p.z);
  camera.rotation.set(pitch,-yaw,0,'YXZ');
  renderer.render(scene,camera);
  const room=plan.rooms.find(r=>contains(r.bounds,p));
  const stairs=plan.reserved.some(r=>r.type==='stairs'&&contains(r.bounds,p));
  el('room').textContent=room?.name??(stairs?'楼梯':'通道');
  map.reset();
  map.drawImage(base.canvas,0,0);
  const {x,y}=base.getTransform().transformPoint(new DOMPoint(p.x,p.z));
  map.translate(x,y);
  map.rotate(yaw);
  map.fillStyle='#167bb348';
  map.beginPath();
  map.moveTo(0,0);
  map.arc(0,0,80,-Math.PI*.7,-Math.PI*.3);
  map.fill();
  map.beginPath();
  map.moveTo(0,-21); map.lineTo(15,15); map.lineTo(0,10); map.lineTo(-15,15); map.closePath();
  map.lineWidth=5; map.strokeStyle='white'; map.stroke();
  map.fillStyle='#005f9f'; map.fill();
  Object.assign(canvas.dataset,{x:p.x,y:p.y,z:p.z,yaw,level:plan.level,ready:true});
  dirty=false;
}

function reset(roomId) {
  stop();
  const level=Number(el('level').value);
  const plan=plans[level-1];
  walker=createWalker(record,plans,level);
  const stair=plan.reserved.find(r=>r.type==='stairs').bounds;
  const p=walker.position;
  const target=center(stair);
  if (level===1) {
    const entry=center(plan.reserved.find(r=>r.type==='entry').bounds);
    target.x=p.x*2-entry.x;
    target.z=p.z*2-entry.z;
  }
  const dx=target.x-p.x, dz=target.z-p.z;
  yaw=Math.abs(dx)>Math.abs(dz)?Math.sign(dx)*Math.PI/2:dz>0?Math.PI:0;
  pitch=level===plans.length?-.55:-.19;
  const room=plan.rooms.find(r=>r.id===roomId);
  if(room) {
    // 观察点也从本层起点按所选房门的已验折线行走，不直接覆写人物位置。
    const path=plan.routes.find(route=>contains(room.door,route.at(-1)));
    if(path) for(const point of path.slice(1)) walker.move(point.x-p.x,point.z-p.z);
    const goal=center(room.bounds);
    yaw=Math.atan2(goal.x-p.x,p.z-goal.z);
    pitch=-.2;
  }
  draw();
  el('target').value=room?.id??'';
}

function load() {
  record=records[el('building').selectedIndex];
  plans=record.stories.map(s=>generateFloor(record,s.level,el('use').value||undefined,el('style').value||undefined));
  const level=Math.min(Number(el('level').value)||2,plans.length);
  el('level').replaceChildren(...plans.map(p=>new Option(p.level+' 层',p.level)));
  el('level').value=level;
  if(mesh) {
    scene.remove(mesh.group);
    mesh.dispose();
  }
  mesh=buildingMesh(record,plans);
  scene.add(mesh.group);
  const selected=plans[level-1].rooms;
  reset((selected.find(r=>r.name==='起居室')??selected[0])?.id);
}

function stop() {
  pressed.clear();
  joy.x=joy.y=0;
  stick.firstElementChild.style.transform='';
}
window.addEventListener('blur',stop);
window.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey||e.target.tagName==='SELECT') return;
  pressed.add(e.code);
});
window.addEventListener('keyup',e=>pressed.delete(e.code));
function drag(element,move,release,tap) {
  let pointer, start, origin;
  element.onpointerdown=e=>{
    if(pointer!==undefined) return;
    document.activeElement.blur();
    pointer=e.pointerId;
    element.setPointerCapture(pointer);
    start=origin=e;
  };
  element.onpointermove=e=>{
    if(e.pointerId!==pointer) return;
    if(tap && origin) {
      if(Math.hypot(e.clientX-origin.clientX,e.clientY-origin.clientY)<4) return;
      origin=undefined;
    }
    move(e.clientX-start.clientX,e.clientY-start.clientY);
    if(element===canvas) start=e;
  };
  element.onpointerup=e=>{
    if(e.pointerId===pointer&&origin&&e.button===0) tap?.(e);
  };
  element.onlostpointercapture=e=>{
    if(e.pointerId!==pointer) return;
    pointer=undefined;
    release?.();
  };
}
drag(canvas,(dx,dy)=>{
  yaw+=dx*.005;
  pitch=T.MathUtils.clamp(pitch-dy*.005,-1.45,1.45);
  dirty=true;
},undefined,e=>{
  const r=canvas.getBoundingClientRect();
  const ray=new T.Raycaster();
  ray.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
  if(mesh.art.chip(ray)) dirty=true;
});
drag(stick,(x,y)=>{
  const size=Math.max(36,Math.hypot(x,y));
  joy.x=x/size;
  joy.y=y/size;
  stick.firstElementChild.style.transform='translate('+joy.x*36+'px,'+joy.y*36+'px)';
},stop);

let last=0;
const held=key=>Number(pressed.has(key));
function frame(now) {
  const dt=Math.min(.075,(now-last)/1000);
  last=now;
  const turn=held('ArrowRight')-held('ArrowLeft');
  if(turn) {
    yaw+=turn*dt*1.8;
    dirty=true;
  }
  const f=held('KeyW')-held('KeyS')+held('ArrowUp')-held('ArrowDown')-joy.y;
  const r=held('KeyD')-held('KeyA')+joy.x;
  if (f||r) {
    const distance=dt*2.25/Math.max(1,Math.hypot(f,r));
    walker.move(distance*(f*Math.sin(yaw)+r*Math.cos(yaw)),distance*(r*Math.sin(yaw)-f*Math.cos(yaw)));
    dirty=true;
  }
  if (dirty) draw();
  requestAnimationFrame(frame);
}

function resize() {
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
  camera.aspect=canvas.clientWidth/canvas.clientHeight;
  camera.fov=camera.aspect<1?88:60;
  camera.updateProjectionMatrix();
  dirty=true;
}
for (const {id} of records) el('building').add(new Option(id,id));
el('building').value='b719052-v1';
for (const style of Object.values(styles)) el('style').add(new Option(style.name,style.id));
for(const pick of document.querySelectorAll('select')) pick.onchange=()=>{
  pick.blur();
  if(pick.id==='target') reset(pick.value);
  else if(pick.id==='level') reset();
  else load();
};
el('reset').append(createElement(RotateCcw));
el('reset').onclick=()=>{
  mesh.art.restore();
  reset();
};
window.addEventListener('resize',resize);
resize();
load();
requestAnimationFrame(frame);
