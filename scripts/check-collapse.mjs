import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {prepare,record} from './capture.mjs';
import {holdFrames} from './fixed-frames.mjs';

const film = process.argv.includes('--record'), compat = process.argv.includes('--webgl');
const dir = 'checks/collapse';
await mkdir(dir,{recursive:true});
const browser = await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']});
const page = await browser.newPage({offline:true,viewport:{width:1280,height:720}});
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
let fixed = false;
const wait = ms => fixed ? page.evaluate(ms=>window.advance(Math.round(ms*.06)),ms) : page.waitForTimeout(ms);
const press = key => page.keyboard.press(key);
const state = () => page.evaluate(() => {
  const g = window.preview;
  const pieces = [...g.debris].filter(d=>d.level<4 && d.boxes.some(b=>b.kind==='wall' || b.kind==='floor'));
  const drop = blocks => Math.max(0,...blocks.map(d=>d.center.y-d.body.translation().y));
  return {zones:[...g.supports.failed], retained:g.supports.retained.size,
    cuts:g.cuts.size, x:g.player.x, pieces:pieces.length,
    drop:drop(pieces), upperDrop:drop(pieces.filter(d=>d.center.y>4)), ...g.stats()};
});
const reset = async () => {
  await page.evaluate(()=>window.preview.rebuild());
  const g = await state();
  assert.equal(g.bodies+g.cuts+g.zones.length+g.retained,0,await page.locator('#save-message').textContent());
};
async function setup(x,z,yaw,pitch) {
  await page.evaluate(p => Object.assign(window.preview.player,p),{x,y:0,z,yaw,pitch,vy:0,grounded:true});
  await press('2');
  await wait(550);
}
async function aim(pitch,yaw,ms=350) {
  await page.evaluate(async ([pitch,yaw,ms])=>{
    const p = window.preview.player, a=p.pitch, b=p.yaw;
    if (window.advance) {
      window.advance(Math.round(ms*.06),t=>{
        const w=t*t*(3-2*t);
        p.pitch=a+(pitch-a)*w;
        p.yaw=b+(yaw-b)*w;
      });
      return;
    }
    const start = performance.now();
    while (true) {
      await new Promise(requestAnimationFrame);
      const t = Math.min(1,(performance.now()-start)/ms), w = t*t*(3-2*t);
      p.pitch = a+(pitch-a)*w;
      p.yaw = b+(yaw-b)*w;
      if (t>=1) return;
    }
  },[pitch,yaw,ms]);
}
async function play(name,fn) {
  if (!film) return fn();
  const result = await record(page,dir+'/'+name+'.mp4',fn);
  console.log(result);
  assert.ok(result.audio && result.captured > 100);
}
async function measure() {
  await page.evaluate(()=>{
    const start=performance.now(), heap=()=>performance.memory.usedJSHeapSize;
    let peak=heap(), previous=start, max=0, bodies=0, frames=0, id;
    const initial=peak;
    function frame() {
      const time=performance.now();
      max=Math.max(max,time-previous);
      previous=time;
      frames++;
      peak=Math.max(peak,heap());
      bodies=Math.max(bodies,window.preview.stats().bodies);
      id=requestAnimationFrame(frame);
    }
    id=requestAnimationFrame(frame);
    window.report=()=>{
      cancelAnimationFrame(id);
      return {seconds:(previous-start)/1000,fps:frames*1000/(previous-start),maxMs:max,bodies,
        heapBytes:{initial,peak,end:heap()}};
    };
  });
}
// 只设拍摄起点和转头角度，实际命中、遮挡、掉落均由游戏逐帧处理。
async function strike(x,y,z,delay=510) {
  const p = await page.evaluate(()=>window.preview.player);
  const yaw = Math.atan2(p.x-x,p.z-z);
  const pitch = Math.atan2(y-p.y-1.64,Math.hypot(p.x-x,p.z-z));
  await aim(pitch,yaw + Math.round((p.yaw-yaw)/(2*Math.PI))*2*Math.PI);
  await press('f');
  await wait(delay);
  return state();
}

async function east(interrupt=false) {
  await setup(-4.3,14.2,1.25,0);
  await play('east',async ()=>{
    await wait(500);
    const first=await strike(-7.65,.9,15);
    assert.ok(first.cuts && !first.zones.length,JSON.stringify(first));
    // 先让窗框落定，否则第二次脉冲会随帧率击中不同的移动残件。
    await page.waitForFunction(()=>preview.stats().stable,null,{timeout:12000});
    await measure();
    let second=await strike(-7.65,.9,13.45,230);
    for (const [z,y] of [[16.35,.9],[17.8,.9],[15.4,2.8],[13.5,2.8],[18.95,.9]]) {
      if (second.zones.length) break;
      const hit=await page.evaluate(()=>preview.lastStrike);
      assert.ok(hit?.allowed && hit.distance<=8,JSON.stringify(hit));
      second=await strike(-7.65,y,z,230);
    }
    assert.ok(second.zones.includes(7) && second.active>0,JSON.stringify(second));
    if (interrupt) {
      await page.evaluate(()=>window.report());
      await reset();
      await wait(900);
      assert.equal((await state()).bodies,0);
      return;
    }
    await aim(.2,Math.PI/2,600);
    await wait(2300);
    const local = await state();
    await aim(-.19,Math.PI/2,800);
    await wait(2350);
    const end=await state();
    console.log('东侧局部断开',end,await page.evaluate(()=>window.report()));
    assert.deepEqual(end.zones,local.zones);
    assert.equal(end.retained,local.retained);
    assert.ok(end.zones.length<4 && end.pieces>0 && end.drop>.05 && end.impacts>0,JSON.stringify(end));
  });
}

async function front() {
  await setup(-12.4,4.3,2.61,0);
  // 门厅侧移时多走一步就会改变纵墙射线。录像使用真实时间，回归以物理步重放。
  if (!film) {
    await holdFrames(page);
    fixed=true;
  }
  await play('front',async ()=>{
    await wait(600);
    const first=await strike(-14.62,.94,7.7);
    assert.ok(first.cuts && !first.zones.length,JSON.stringify(first));
    if (!fixed) await measure();
    const middle=await strike(-14.48,.94,9.75);
    const right=await strike(-14.48,.94,11.1,230);
    await aim(.34,3.18,750);
    await wait(950);
    await page.keyboard.down('d');
    await wait(780);
    await page.keyboard.up('d');
    await strike(-16.93,1.1,7.7);
    await strike(-16.88,1.1,9.7);
    await strike(-16.88,1.1,11.1);
    const left=await strike(-16.9,3.8,7.7);
    await strike(-15.75,4.2,7.7);
    await strike(-14.1,4.1,7.7);
    await strike(-12.1,4.1,7.7);
    await strike(-10.1,4.1,7.7);
    await aim(.32,3.18,500);
    await page.keyboard.down('s');
    await aim(.32,3.18,950);
    await page.keyboard.up('s');
    await wait(2350);
    const report=fixed ? {ticks:await page.evaluate(()=>preview.tick)} : await page.evaluate(()=>window.report());
    await aim(.06,3.15,950);
    await wait(1500);
    const end=await state();
    console.log('门厅纵墙与临街跨',middle.zones,right.zones,left.zones,end,report);
    assert.ok(middle.zones.length<end.zones.length && end.pieces>middle.pieces);
    assert.ok(end.zones.includes(2) && end.zones.length>=3 && end.zones.length<24,JSON.stringify(end));
    assert.ok(end.pieces>=5 && end.upperDrop>1 && end.impacts>0 && end.splits+end.secondary>0,JSON.stringify(end));
  });
  if (fixed) {
    await page.evaluate(()=>window.resumeFrames());
    fixed=false;
  }
}
async function opening() {
  await setup(-5.35,15.65,Math.PI/2,.32);
  await play('opening',async ()=>{
    await press('1');
    await wait(650);
    await press('f');
    await wait(650);
    const small = await state();
    assert.ok(small.cuts && !small.zones.length,JSON.stringify(small));
    await press('2');
    await aim(.02,Math.PI/2,450);
    await press('f');
    await wait(1100);
    assert.ok((await state()).cuts>0);
    await aim(-.53,Math.PI/2,480);
    await press('f');
    await wait(980);
    await aim(.02,Math.PI/2);
    await page.keyboard.down('w');
    await wait(380);
    await press('Space');
    await wait(1050);
    if ((await state()).x>=-8) {
      await press('Space');
      await wait(850);
    }
    await page.keyboard.up('w');
    await aim(.03,2.55,940);
    await wait(610);
    const end = await state();
    console.log('进入底商',end);
    assert.ok(end.x < -8 && !end.zones.length,JSON.stringify(end));
  });
}

try {
  if (film) await prepare(page);
  await page.goto(pathToFileURL('纽约街角-预览.html').href+'#check&low'+(compat?'&webgl':''));
  await page.waitForSelector('canvas[data-ready=true]');
  const canvas=await page.locator('canvas').evaluate(c=>({...c.dataset,width:c.width,height:c.height}));
  console.log(canvas);
  assert.equal(canvas.backend,compat?'webgl2':'webgpu');
  const only = process.argv.find(arg=>arg.startsWith('--only='))?.split('=')[1];
  const scenarios = {front,east,opening};
  if (only) assert.ok(Object.hasOwn(scenarios,only));
  for (const [name,run] of Object.entries(scenarios)) {
    if (only && name!==only) continue;
    if (name==='east' && !film) await east(true);
    await run();
    await reset();
  }
  assert.deepEqual(errors,[]);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
