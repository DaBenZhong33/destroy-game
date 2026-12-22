import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {Matrix4,Vector3} from 'three/webgpu';
import {bladePart} from '../src/game/world/blade.ts';

const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const url = pathToFileURL('纽约街角-预览.html');
url.hash = backend==='webgpu' ? 'check' : 'check&webgl';
const {id} = bladePart;
const volume = b=>b.width*b.height*b.depth;
const ticks = async (page,n)=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n);
const ready = async page=>{
  const canvas = await page.waitForSelector('canvas[data-ready=true]',{timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'),backend);
  if (backend==='webgpu') assert.equal(await canvas.getAttribute('data-fallback'),'false');
};

async function state(page) {
  return page.evaluate(id=>{
    const pieces = [...preview.debris].filter(d=>d.boxes.some(b=>b.id===id));
    const boxes = pieces.flatMap(d=>d.boxes.map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth})));
    const d = pieces[0];
    return {tick:preview.tick, sign:preview.sign, strike:preview.lastStrike, target:preview.target(0),
      fixed:preview.surfaces.filter(b=>b.id===id).length, count:pieces.length, boxes,
      volume:boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0),
      matrix:d?.matrix.elements, center:d?.worldCenter, colliders:d?.body.numColliders(),
      neighbors:{missing:[...preview.missing].filter(k=>k!==id), cuts:[...preview.cuts.keys()],
        otherBodies:preview.debris.size-pieces.length}};
  },id);
}

function verify(s,previous) {
  assert.equal(s.count,1,'灯牌切削后未保留唯一残骸');
  assert.ok(!s.sign.detached && !s.fixed,'独立牌或挂载副本未移除');
  assert.equal(s.boxes.length,s.colliders,'碰撞盒数量与剩余材料不符');
  assert.ok(s.volume>0 && s.volume<previous-1e-7,`材料未减少：${previous} -> ${s.volume}`);
  assert.deepEqual(s.neighbors,{missing:[],cuts:[],otherBodies:0},'误伤了邻近部件');
}

function pixels(image,prior) {
  const {width,height,data} = image;
  let red = 0, changed = 0;
  for (let y=height/2-130;y<height/2+130;y++) for (let x=width/2-85;x<width/2+85;x++) {
    const i = 4*(width*y+x);
    if (data[i]>90 && data[i]>2*data[i+1] && data[i]>2*data[i+2]) red++;
    if (prior && Math.abs(data[i]-prior.data[i])>22) changed++;
  }
  assert.ok(red>600,`灯牌未出现在准星附近：${red}`);
  if (prior) assert.ok(changed>500,`下落前后画面无明显变化：${changed}`);
  return {red,changed};
}

async function check(page,touch) {
  await page.goto(url.href);
  await ready(page);
  const label = `${backend}-${touch?'touch':'desktop'}`;
  const shot = async stage=>PNG.sync.read(await page.screenshot({path:`checks/moving/${label}-${stage}.png`}));
  const session = await page.context().newCDPSession(page);
  const center = async selector=>{
    const {x,y,width,height} = await page.locator(selector).boundingBox();
    return {x:x+width/2,y:y+height/2};
  };
  const use = touch && await center('#use');
  const hold = down=>touch ? session.send('Input.dispatchTouchEvent',{
    type:down?'touchStart':'touchEnd',touchPoints:down?[{...use,id:1}]:[],
  }) : down ? page.keyboard.down('KeyF') : page.keyboard.up('KeyF');
  const hit = ()=>touch ? page.touchscreen.tap(use.x,use.y) : page.keyboard.press('KeyF');
  const tool = async i=>{
    if (!touch) return page.keyboard.press('Digit'+(i+1));
    const {x,y} = await center(`[data-tool="${i}"]`);
    await page.touchscreen.tap(x,y);
  };
  const click = selector=>touch ? page.tap(selector) : page.click(selector);
  const aim = p=>page.evaluate(p=>{Object.assign(preview.player,p);},p);
  const lookAt = async point=>{
    const p = await page.evaluate(()=>preview.player);
    const x=p.x-point.x, z=p.z-point.z;
    await aim({yaw:Math.atan2(x,z),pitch:Math.atan2(point.y-p.y-1.64,Math.hypot(x,z))});
    await ticks(page,5);
  };
  const settle = async ()=>{
    await ticks(page,15);
    await page.waitForFunction(()=>preview.stats().stable);
    return state(page);
  };

  // 只调整观察机位。摘下、抬到街面上方、放手均走正式输入和物理系统。
  await aim({x:-4.85,y:0,z:2.9,grounded:true,vy:0});
  await ticks(page,25);
  await lookAt(bladePart);
  await tool(2);
  const mounted = await page.evaluate(()=>preview.target(2));
  assert.ok(mounted?.allowed && mounted.id===id,JSON.stringify(mounted));
  await hold(true);
  await page.waitForFunction(()=>preview.sign.held);
  await aim({yaw:Math.PI/2,pitch:.54});
  await ticks(page,80);
  const carried = await state(page);
  assert.ok(carried.sign.held && carried.sign.z<3.1 && !carried.fixed && !carried.count);
  const held = await shot('carried');
  pixels(held);

  // 限制在落锤窗口内控时。即使一次渲染补多步，也要在落点对应的物理步读姿态。
  await page.evaluate(()=>new Promise(resolve=>{
    const next = window.requestAnimationFrame;
    const queue = [];
    window.requestAnimationFrame = frame=>queue.push(frame);
    next(now=>{
      window.advance = steps=>{
        for (let i=0;i<steps;i++) {
          now+=1000/60;
          for (const frame of queue.splice(0)) frame(now);
        }
      };
      window.resumeFrames = ()=>{
        window.requestAnimationFrame = next;
        for (const frame of queue) next(frame);
        delete window.advance;
        delete window.resumeFrames;
      };
      resolve();
    });
  }));
  await hold(false);
  await tool(0);
  async function advance(steps) {
    const tick = ()=>page.evaluate(()=>preview.tick);
    const goal = await tick()+steps;
    await page.evaluate(n=>window.advance(n),steps);
    assert.equal(await tick(),goal,'未能逐步推进到指定的物理步');
  }
  await advance(15);
  async function airborne(kind,previous) {
    const start = await state(page);
    assert.ok(start.target?.allowed && start.target.kind===kind && start.target.id===id,JSON.stringify(start.target));
    const local = p=>new Vector3().copy(p).applyMatrix4(new Matrix4().fromArray(start.matrix).invert());
    const old = kind==='blade' ? start.target.point.y-start.sign.y+bladePart.y : local(start.target.point).y;
    await hit();
    await advance(4);
    const end = await state(page);
    assert.equal(end.tick,start.tick+4);
    assert.equal(end.strike?.tick,start.tick+3,JSON.stringify({start:start.tick,hit:end.strike,target:end.target}));
    verify(end,previous);
    assert.equal(end.strike?.kind,kind);
    assert.equal(end.strike?.id,id);
    const actual = new Vector3().copy(end.strike.point).applyMatrix4(new Matrix4().fromArray(end.matrix).invert());
    assert.ok(actual.distanceTo(end.strike.local)<.001,'命中坐标未跟随落锤时的刚体变换');
    assert.ok(actual.y-old>.1 && end.center.y>1.3,'命中了起锤时的位置或未在空中落锤');
    return end;
  }
  const first = await airborne('blade',volume(bladePart));
  const motion = pixels(await shot('falling'),held);
  await aim({pitch:-.12});
  await advance(6);
  const second = await airborne('debris',first.volume);
  await page.evaluate(()=>window.resumeFrames());
  const landed = await settle();
  await lookAt(landed.center);
  await shot('landed');
  await hit();
  const chipped = await settle();
  verify(chipped,second.volume);
  assert.equal(chipped.strike?.kind,'debris');
  assert.ok(chipped.strike.tick>=landed.tick,'落地后未能继续敲击');

  await tool(2);
  await hold(true);
  await page.waitForFunction(()=>preview.stats().held);
  await aim({yaw:1.1,pitch:.18});
  await ticks(page,60);
  const moved = await state(page);
  assert.ok(Math.abs(moved.center.z-chipped.center.z)>.8 && moved.center.y>1.6,'残骸未随夹爪搬运');
  await shot('moved');
  await hold(false);
  await tool(0);
  const rest = await settle();
  await lookAt(rest.center);
  const saved = await state(page);
  assert.equal(saved.target?.id,id);
  await click('#pause');
  await click('#save-backup');
  await page.waitForFunction(()=>document.querySelector('#save-message').textContent==='已备份当前进度');
  await page.reload();
  await ready(page);
  await ticks(page,20);
  const reopened = await state(page);
  assert.deepEqual(reopened.boxes,saved.boxes);
  assert.ok(reopened.matrix.every((v,i)=>Math.abs(v-saved.matrix[i])<1e-5),'重开后残骸姿态偏移');
  assert.equal(reopened.target?.kind,'debris');
  assert.ok(Math.abs(reopened.target.distance-saved.target.distance)<.001,'重开后缺口深度改变');
  await shot('reopened');
  await hit();
  const final = await settle();
  verify(final,saved.volume);
  assert.equal(final.strike?.id,id);
  await shot('continued');
  console.log(label,{motion,volumes:[first,second,chipped,saved,final].map(s=>s.volume)});
  await session.detach();
}

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const [width,height] of [[1280,720],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<height,offline:true});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if (m.type()==='error') errors.push(m.text());});
    await check(page,width<height);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally {
  await browser.close();
}
