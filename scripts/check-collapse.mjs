import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {prepare,record} from './capture.mjs';

const film = process.argv.includes('--record'), compat = process.argv.includes('--webgl');
const dir = 'checks/collapse';
await mkdir(dir,{recursive:true});
const browser = await chromium.launch({channel:'chrome',args:['--enable-precise-memory-info']});
const page = await browser.newPage({offline:true,viewport:{width:1280,height:720}});
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type()==='error') errors.push(m.text()); });
const wait = ms => page.waitForTimeout(ms);
const press = key => page.keyboard.press(key);
const state = () => page.evaluate(() => {
  const g = window.preview;
  return {order:[...g.supports.failed], cuts:g.cuts.size, x:g.player.x, ...g.stats()};
});
const reset = async () => {
  await page.evaluate(()=>window.preview.rebuild());
  const g = await state();
  assert.equal(g.bodies+g.cuts+g.order.length,0);
};
async function setup(x,z,yaw,pitch) {
  await page.evaluate(p => Object.assign(window.preview.player,p),{x,y:0,z,yaw,pitch,vy:0,grounded:true});
  await press('2');
  await wait(550);
}
async function aim(pitch,yaw,ms=350) {
  await page.evaluate(async ([pitch,yaw,ms])=>{
    const p = window.preview.player, a=p.pitch, b=p.yaw;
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
async function run(east,interrupt=false) {
  const yaw = east ? 1.955 : 3.06;
  await setup(east?-1.7:-13,east?12.8:1.91,yaw,east?.1:.39);
  let order;
  await play(east?'east':'front',async ()=>{
    await wait(850);
    await press('f');
    await wait(800);
    const first=await state();
    assert.ok(first.cuts && !first.order.length,JSON.stringify(first));
    await aim(east?.38:.63,yaw);
    await measure();
    await press('f');
    await wait(230);
    if (!(await state()).order.length) {
      await aim(east?.59:.29,east?1.76:2.86);
      await press('f');
      await wait(180);
    }
    const start=await state();
    assert.ok(start.order.length>0 && start.order.length<24,JSON.stringify(start));
    if (interrupt) {
      await reset();
      await wait(900);
      assert.equal((await state()).bodies,0);
      await page.evaluate(()=>window.report());
      return;
    }
    // 停手后只退后取景，所有分离由固定步和接触触发。
    await page.keyboard.down('s');
    await aim(.26,east?1.83:3.18,1450);
    await page.keyboard.up('s');
    await wait(3200);
    const report=await page.evaluate(()=>window.report());
    await aim(.09,east?1.82:3.18,900);
    await wait(1750);
    const end=await state();
    console.log(east?'东侧':'正面',end,report);
    assert.equal(end.order.length,24);
    assert.ok(end.airborne>0 && end.splits>0 && end.impacts>0);
    order=end.order;
  });
  return order;
}
try {
  if (film) await prepare(page);
  await page.goto(pathToFileURL('纽约街角-预览.html').href+'#check&low'+(compat?'&webgl':''));
  await page.waitForSelector('canvas[data-ready=true]');
  console.log(await page.locator('canvas').evaluate(c=>({...c.dataset,width:c.width,height:c.height})));
  await setup(-4.3,13.65,Math.PI/2,.02);
  await play('opening',async ()=>{
    await wait(950);
    await press('f');
    await wait(1100);
    assert.ok((await state()).cuts>0);
    await aim(-.34,Math.PI/2,480);
    await press('f');
    await wait(980);
    await aim(.02,Math.PI/2);
    await page.keyboard.down('w');
    await wait(1650);
    await page.keyboard.up('w');
    await aim(.03,2.55,940);
    await wait(610);
    const end = await state();
    console.log('进入底商',end.x);
    assert.ok(end.x < -8 && !end.order.length);
  });
  await reset();
  if (!film) await run(true,true);
  const front = await run(false);
  await reset();
  const east = await run(true);
  assert.notEqual(front[0],east[0]);
  assert.deepEqual(errors,[]);
} finally {
  if (errors.length) console.error(errors);
  await browser.close();
}
