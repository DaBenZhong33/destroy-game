import * as T from 'three';
import {createIcons, MapPin, Boxes, RotateCcw, Volume2, VolumeX, Pause, Play, Hammer, ArrowBigUp} from 'lucide';
import {makeWorld} from './world.js';
import {scenery,daylight} from './street.js';
import {buildBlock} from './block.js';
import {buildApartment} from './building.js';
import {createGear} from './gear.js';
import {createAudio} from './audio.js';
import {createPlayer} from './player.js';
import {createDebris} from './debris.js';
import {createFractures} from './fractures.js';
import {createImpacts} from './impact.js';
import materials from './materials.json';

const $=s=>document.querySelector(s);
const canvas=$('#city'), menu=$('#menu'), reticle=$('#reticle');
const slots=[...document.querySelectorAll('#tools button')];
const icons={MapPin,Boxes,RotateCcw,Volume2,VolumeX,Pause,Play,Hammer,ArrowBigUp};
const audio=createAudio();
let notification;
function notify(text) {
  const el=$('#notification');
  el.textContent=text;el.classList.add('visible');
  clearTimeout(notification);
  notification=setTimeout(()=>el.classList.remove('visible'),1350);
}
function start() {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(66,1,.04,315);
  renderer.autoClear=false;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const {sun,sky}=daylight(scene);
  const world=makeWorld(scene);
  buildBlock(world);buildApartment(world);scenery(world);
  world.finish();
  const gear=createGear(renderer),player=createPlayer(world,camera,audio),debris=createDebris(world,audio);
  const fractures=createFractures(scene),impacts=createImpacts(world),damage=new Map();
  let recoil=0;
  let tool=0,count=0,muted=false,action=0,hold=false,cooldown=0,time=0,lockWasActive=false;
  const ray=new T.Ray(),tools=['拆解锤','共振器','引力夹爪'];
  const range=[3.25,17,8];
  const beam=new T.Mesh(new T.CylinderGeometry(.018,.05,1,8),new T.MeshBasicMaterial({
    color:0x80ebff,transparent:true,opacity:.76,depthWrite:false,blending:T.AdditiveBlending}));
  beam.visible=false;scene.add(beam);
  const axis=new T.Vector3(0,1,0),toward=new T.Vector3(),end=new T.Vector3();
  function resize(){
    const quality=$('#quality').value;
    const limit={low:760000,mid:1750000,high:3600000}[quality];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,Math.sqrt(limit/(innerWidth*innerHeight))));
    renderer.setSize(innerWidth,innerHeight,false);
    camera.aspect=innerWidth/innerHeight;
    camera.fov=66+Math.max(0,1.12-camera.aspect)*29;
    camera.updateProjectionMatrix();
    sun.castShadow=quality!=='low';sun.shadow.needsUpdate=true;
  }
  resize();window.addEventListener('resize',resize);
  $('#quality').onchange=resize;
  function cast() {
    ray.origin.copy(camera.position);camera.getWorldDirection(ray.direction);
    return world.hit(ray,range[tool]);
  }
  function strike(hit,primary){
    const group=hit.part.group,mat=materials[group.kind];
    const grabbed=tool===2;
    const force=tool===1?(primary?1.95:1.7):1;
    const level=(damage.get(group)||0)+force;
    const ratio=Math.min(1,level/mat.hardness);
    const broken=grabbed||ratio>=1;
    if(primary){
      recoil=grabbed?0:mat.hardness;
      if(grabbed)audio.hit(group.kind,tool);
      else audio.impact(group.kind,tool,ratio,broken);
      const meter=$('#damage');
      meter.hidden=broken;
      if(!broken) {
        meter.querySelector('span').textContent=mat.label;
        meter.style.setProperty('--left',(1-ratio)*100+'%');
        meter.dataset.until=String(time+.94);
      }
    }
    if(!grabbed)impacts.emit(hit,ratio,broken);
    if(broken){
      fractures.remove(group);damage.delete(group);
      if(group.attachment?.active){
        fractures.remove(group.attachment);damage.delete(group.attachment);
        world.show(group.attachment,false);
      }
      return Number(debris.breakPart(hit,grabbed));
    }
    damage.set(group,level);
    fractures.mark(hit,ratio);
    return 0;
  }
  function use(){
    if(menu.open||cooldown>0)return;
    const hit=cast();
    cooldown=[.37,.21,.24][tool];action=1;recoil=0;
    if(tool===2&&debris.catchLoose(ray,hit?hit.distance+.13:8)){
      audio.hit('metal',tool);return;
    }
    const part=hit?.part;
    if(tool===1) end.copy(hit?.point??ray.at(range[tool],toward));
    if(!part?.group.kind){audio.hit('',tool);return;}
    if(tool===2&&part.group.bounds.getSize(toward).length()>3.4){
      notify('物件过大');audio.hit('',tool);return;
    }
    const {point}=hit;
    // Collect first so a pulse cannot go through a wall that it just broke.
    const hits=new Map([[part.group,hit]]);
    if(tool===1) {
      // Sample the visible surface around the cursor; intact walls stop the brush.
      for(const [x,y] of [[0,-.84],[0,.73],[.72,0],[-.72,0]]){
        const dir=new T.Vector3(x,y,0).applyQuaternion(camera.quaternion).add(point).sub(ray.origin).normalize();
        const next=world.hit(new T.Ray(ray.origin,dir),Math.min(range[tool],hit.distance+1.05));
        if(next?.part.group.kind&&next.point.distanceTo(point)<1.35&&!hits.has(next.part.group))hits.set(next.part.group,next);
      }
    }
    let changes=0;
    for(const h of hits.values())changes+=strike(h,h===hit);
    if(changes) {
      count+=changes;$('#count').textContent=count;
      sun.shadow.needsUpdate=true;
      reticle.classList.add('hit');
      setTimeout(()=>reticle.classList.remove('hit'),95);
    }
  }
  function release(){
    hold=false;debris.release();
  }
  function select(n){
    release();tool=n;action=0;cooldown=0;
    $('#toolname').textContent=tools[tool];
    slots.forEach((btn,i)=>btn.setAttribute('aria-pressed',i===tool?'true':'false'));
    audio.select(n);
  }
  function reset(){
    release();player.spawn();debris.reset();count=0;action=cooldown=0;
    damage.clear();fractures.reset();impacts.reset();$('#damage').hidden=true;
    $('#count').textContent=0;sun.shadow.needsUpdate=true;
    audio.reset();notify('街区已重置');
  }
  function lock() {
    canvas.focus({preventScroll:true});
    if(!document.pointerLockElement&&canvas.requestPointerLock){
      try{canvas.requestPointerLock()?.catch(()=>{});}catch{}
    }
  }
  function pause(){
    if(menu.open)return;
    release();player.clear();menu.showModal();
    if(document.pointerLockElement)document.exitPointerLock();
  }
  function resume(){
    menu.close();
    if(matchMedia('(pointer:fine)').matches) lock();
  }
  slots.forEach((el,i)=>{
    el.querySelector('img').src=gear.icons[i];
    el.onclick=()=>{select(i);el.blur();};
  });
  $('#reset').onclick=e=>{reset();e.currentTarget.blur();};
  $('#restart').onclick=()=>{reset();resume();};
  $('#return').onclick=()=>{player.spawn();resume();};
  $('#pause').onclick=pause;$('#resume').onclick=resume;
  menu.oncancel=e=>{e.preventDefault();resume();};
  $('#sound').onclick=e=>{
    muted=!muted;audio.mute(muted);
    const button=e.currentTarget;
    button.title=muted?'打开声音':'关闭声音';button.setAttribute('aria-label',button.title);
    button.querySelector('svg').setAttribute('data-lucide',muted?'volume-x':'volume-2');
    createIcons({icons});button.blur();
  };
  document.addEventListener('pointerlockchange',()=>{
    const locked=document.pointerLockElement===canvas;
    if(!locked&&lockWasActive)pause();
    lockWasActive=locked;
  });
  addEventListener('blur',()=>{player.clear();release();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){player.clear();release();}});
  addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(menu.open){if(e.code==='KeyP'&&!e.repeat)resume();return;}
    audio.unlock();
    if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();
    player.keys.add(e.code);
    if(e.repeat)return;
    if(e.code==='Space') player.jump();
    if(e.code==='KeyP'||e.code==='Escape'){e.preventDefault();pause();}
    if(e.code==='KeyR')reset();
    if(e.code==='KeyF'){hold=true;use();}
    if(/^Digit[123]$/.test(e.code))select(Number(e.code.at(-1))-1);
  });
  addEventListener('keyup',e=>{player.keys.delete(e.code);if(e.code==='KeyF')release();});
  document.addEventListener('pointerdown',()=>audio.unlock(),true);
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onwheel=e=>{if(!menu.open)select((tool+(e.deltaY>0?1:2))%3);};
  let drag=null,padId=null,useId=null;
  const look=(dx,dy,rate=.0023)=>player.look(dx*rate*$('#sensitivity').value,dy*rate*$('#sensitivity').value);
  canvas.onpointerdown=e=>{
    if(menu.open)return;
    if(e.pointerType==='mouse'&&e.button===0){
      if(document.pointerLockElement!==canvas)lock();
      hold=true;use();
    }
    if(!document.pointerLockElement){
      drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      canvas.setPointerCapture(e.pointerId);
    }
  };
  document.addEventListener('mousemove',e=>{
    if(document.pointerLockElement===canvas&&!menu.open)look(e.movementX,e.movementY);
  });
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId||document.pointerLockElement||menu.open)return;
    look(e.clientX-drag.x,e.clientY-drag.y,e.pointerType==='touch'?.005:.003);
    drag.x=e.clientX;drag.y=e.clientY;
  };
  function steer(e){
    const r=$('#pad').getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2;
    const l=Math.max(Math.hypot(x,y),34);
    player.stick.x=x/l;player.stick.y=y/l;
    $('#pad span').style.transform='translate('+x/l*31+'px,'+y/l*31+'px)';
  }
  $('#pad').onpointerdown=e=>{padId=e.pointerId;e.currentTarget.setPointerCapture(padId);steer(e);};
  $('#pad').onpointermove=e=>{if(e.pointerId===padId)steer(e);};
  $('#use').onpointerdown=e=>{useId=e.pointerId;hold=true;use();};
  $('#jump').onpointerdown=player.jump;
  function endPointer(e) {
    if(drag?.id===e.pointerId)drag=null;
    if(e.pointerId===padId){
      padId=null;player.stick.x=player.stick.y=0;$('#pad span').style.transform='';
    }
    if(e.pointerId===useId||e.pointerType==='mouse'){release();useId=null;}
  }
  addEventListener('pointerup',endPointer);addEventListener('pointercancel',endPointer);
  function tick(dt) {
    time+=dt;cooldown=Math.max(0,cooldown-dt);
    action=Math.max(0,action-dt*(tool===0?3.45:5.2));
    for(let left=dt;left>0;left-=1/60)player.move(Math.min(left,1/60));
    const hit=cast();
    if(hold&&tool!==2)use();
    if(debris.held)action=.6;
    debris.tick(dt,ray);impacts.tick(dt);
    if(!$('#damage').hidden&&time>Number($('#damage').dataset.until))$('#damage').hidden=true;
    reticle.classList.toggle('target',!!hit?.part.group.kind);
    const place=player.indoor?(player.feet.y>3.4?'公寓 · 二楼':'公寓 · 一楼'):'纽约 · 下东区';
    if($('#area').textContent!==place)$('#area').textContent=place;
    beam.visible=tool===1&&action>.25;
    if(beam.visible) {
      beam.position.set(.32,-.17,-.62).applyQuaternion(camera.quaternion).add(camera.position);
      toward.copy(end).sub(beam.position);beam.position.addScaledVector(toward,.5);
      beam.scale.y=toward.length();beam.quaternion.setFromUnitVectors(axis,toward.normalize());
    }
    sky.position.copy(camera.position);
    gear.update(tool,time,player.bob,action,camera.aspect,recoil);
  }
  function draw(){
    renderer.clear();renderer.render(scene,camera);renderer.clearDepth();renderer.render(gear.scene,gear.camera);
  }
  let last=performance.now();
  function frame(now){
    const dt=Math.min(.09,Math.max(0,(now-last)/1000));last=now;
    if(!menu.open){tick(dt);draw();}
    requestAnimationFrame(frame);
  }
  tick(0);draw();$('#loading').remove();
  if(location.hash==='#check'){
    window.checkGame={player,camera,world,renderer,debris,fractures,impacts,damage,select,reset,use,tick,draw,cast,release,get score(){return count;}};
  }else requestAnimationFrame(frame);
}
createIcons({icons});
try{start();}catch(error){
  console.error(error);
  $('#loading').textContent='街区载入失败。请使用开启了 WebGL 2 硬件加速的 Chrome 或 Edge 打开。';
}
