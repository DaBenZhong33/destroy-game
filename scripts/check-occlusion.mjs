import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {pitch} from '../src/game/engine/pitch.ts';

const url = pathToFileURL('纽约街角-预览.html');
const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const sync = process.argv.includes('--sync');
url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
if (sync) url.hash += '&sync';
const wall = 'shell/east@11', blade = '120/blade', neighbor = 'shell/window/east/2/lower';
// 站在东侧人行道，灯牌直立在两扇窗之间的实墙后。墙厚 20 厘米，每次精凿移除一层。
const wallLayers = Math.round(.2/pitch);
const save = {
  player:{x:-5.35,y:.15,z:15.85,yaw:Math.PI/2,pitch:0},
  sign:{detached:true,held:false,sleeping:true,x:-8.25,y:1.13,z:15.85,qx:0,qy:0,qz:0,qw:1},
};

async function ticks(page, n) {
  const start = await page.evaluate(()=>preview.tick);
  await page.waitForFunction(end=>preview.tick>=end,start+n);
}

async function load(page) {
  await page.evaluate(({player,sign})=>preview.placeSign(player,sign),save);
  await ticks(page,36);
}

function state(page) {
  return page.evaluate(({wall,blade,neighbor})=>{
    const g = preview;
    const volume = boxes=>boxes.reduce((sum,b)=>sum+b.width*b.height*b.depth,0);
    const fixed = id=>volume(g.surfaces.filter(b=>b.id===id));
    const loose = id=>volume([...g.debris].flatMap(d=>d.boxes.filter(b=>b.id===id)));
    return {targets:[0,1,2].map(tool=>g.target(tool)),wall:fixed(wall)+loose(wall),
      blade:fixed(blade)+loose(blade)+(g.sign.detached ? .23*1.96*1.12 : 0),
      fragmented:!g.sign.detached && g.missing.has(blade) && g.remnants.get(blade)?.length===0 &&
        g.supports.retained.get(blade)?.length===0 && !fixed(blade) && loose(blade)>0,
      neighbor:fixed(neighbor),sign:g.sign,voxels:g.stats().voxels,held:g.stats().held,
      ready:document.querySelector('#reticle').classList.contains('ready')};
  },{wall,blade,neighbor});
}

function checkTargets(targets, layers) {
  for (const [tool,t] of targets.entries()) {
    const behind = layers===wallLayers;
    const x = behind ? -8.25+.115 : -7.65-layers*pitch;
    const context = JSON.stringify({tool,layers,t});
    assert.equal(t?.id,behind ? blade : wall,context);
    assert.equal(t.kind,behind ? 'blade' : 'fixed',context);
    assert.equal(t.allowed,behind || tool!==2,context);
    assert.ok(Math.abs(t.point.x-x)<1e-4 && Math.abs(t.distance-(save.player.x-x))<1e-4,context);
  }
}

function changed(before, after, radius) {
  const {width,height,data} = before;
  let count=0;
  for (let y=-radius;y<radius;y++) for (let x=-radius;x<radius;x++) {
    const i = ((height/2+y)*width+width/2+x)*4;
    if ([0,1,2].some(c=>Math.abs(data[i+c]-after.data[i+c])>24)) count++;
  }
  return count;
}

async function check(page, touch) {
  const name = backend+'-'+(touch?'touch':'keyboard');
  const canvas = page.locator('canvas');
  const shot = async stage=>PNG.sync.read(await canvas.screenshot({
    style:'#reticle{visibility:hidden!important}',path:'checks/occlusion/'+name+'-'+stage+'.png'}));
  const select = async tool=>{
    if (touch) await page.locator('[data-tool="'+tool+'"]').tap();
    else await page.keyboard.press('Digit'+(tool+1));
    await ticks(page,3);
  };
  const chisel = async ()=>{
    const {width,height} = page.viewportSize();
    if (touch) await page.tap('#fine');
    else await page.mouse.click(width/2,height/2,{button:'right'});
    await ticks(page,18);
    return state(page);
  };
  await page.goto(url.href);
  await page.waitForSelector('canvas[data-ready=true]',{timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'),backend);
  assert.equal(await canvas.getAttribute('data-physics'),sync ? 'main' : 'worker');
  await load(page);
  await select(2);
  const before = await state(page);
  assert.ok(before.wall>0 && before.neighbor>0);
  assert.equal(before.blade,.23*1.96*1.12,'已脱落灯牌仍在固定件中重复计量');
  checkTargets(before.targets,0);
  assert.equal(before.ready,false,'夹爪不能提示墙后目标');
  if (touch) await page.tap('#use');
  else await page.keyboard.down('KeyF');
  await ticks(page,18);
  const blocked = await state(page);
  if (!touch) await page.keyboard.up('KeyF');
  assert.equal(blocked.held,false);
  assert.deepEqual(blocked.sign,before.sign,'隔墙抓取改变了灯牌');
  await select(0);
  assert.equal((await state(page)).ready,true,'锤子应提示可破坏墙体');
  const intact = await shot('before');
  let current = before;
  for (let i=1;i<=wallLayers;i++) {
    current = await chisel();
    checkTargets(current.targets,i);
    assert.equal(current.voxels,i,'精凿每锤只能移除一格');
    assert.ok(Math.abs(before.wall-current.wall-i*pitch**3)<1e-7,'墙体损失体积异常');
    assert.deepEqual(current.sign,before.sign,'贯通前灯牌姿态改变');
    assert.equal(current.blade,before.blade,'贯通前灯牌材料改变');
    assert.equal(current.neighbor,before.neighbor,'精凿误伤相邻窗户');
  }
  const hole = changed(intact,await shot('through'),36);
  assert.ok(hole>90,'墙上没有可见的贯通孔：'+hole);
  await select(2);
  assert.equal((await state(page)).ready,true,'贯通后夹爪应提示灯牌');
  await select(0);
  const rear = await chisel();
  assert.equal(rear.voxels,wallLayers+1);
  assert.ok(rear.fragmented,'精凿脱落灯牌后未完整转交残骸系统');
  assert.equal(rear.wall,current.wall,'打到背后时墙面继续损失材料');
  assert.ok(rear.blade>0 && rear.blade<before.blade,'穿孔后精凿未打中灯牌');
  assert.equal(rear.neighbor,before.neighbor);
  await shot('rear');

  await load(page);
  await select(1);
  checkTargets((await state(page)).targets,0);
  if (touch) await page.tap('#use');
  else await page.keyboard.press('KeyF');
  await ticks(page,36);
  const blast = await state(page);
  assert.ok(blast.fragmented,'共振脱落灯牌后未完整转交残骸系统');
  assert.ok(blast.wall<current.wall && blast.blade<before.blade,'共振未从完整墙面穿透至灯牌');
  assert.equal(blast.neighbor,before.neighbor,'范围外窗户损失材料');
  const crater = changed(intact,await shot('blast'),80);
  assert.ok(crater>3000,'共振破口不可见：'+crater);
  console.log(name,{hole,crater,wall:blast.wall,blade:blast.blade});
}

await mkdir('checks/occlusion',{recursive:true});
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  for (const touch of [false,true]) {
    const page = await browser.newPage({viewport:touch?{width:390,height:844}:{width:960,height:540},
      hasTouch:touch,offline:true,reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{ if (msg.type()==='error') errors.push(msg.text()); });
    try {
      await check(page,touch);
      assert.deepEqual(errors,[]);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
