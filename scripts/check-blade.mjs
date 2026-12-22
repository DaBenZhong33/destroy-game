import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {PerspectiveCamera, Vector3} from 'three/webgpu';
import {viewport} from '../src/game/core/viewport.ts';
import {manualBackup} from './manual-backup.mjs';

const url = pathToFileURL('纽约街角-预览.html');
const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
const id = '120/blade', volume = .23*1.96*1.12;
const mounted = {x:-6.25,y:.15,z:6.77,yaw:Math.PI/2,pitch:Math.atan2(2.17,1.655)};
const flat = {x:-3.35,y:0,z:2,yaw:Math.PI/2,pitch:-Math.atan2(1.41,1.11)};
const oldSave = {
  version:2,scene:'orchard-1',player:flat,cuts:[],damage:[],failed:[],stress:Array(24).fill(0),rubble:[],
  sign:{detached:true,held:false,sleeping:true,x:-5,y:.115,z:2,qx:0,qy:0,qz:Math.SQRT1_2,qw:Math.SQRT1_2},
};

async function ticks(page, n) {
  const now = await page.evaluate(()=>preview.tick);
  await page.waitForFunction(end=>preview.tick >= end,now+n);
}

async function place(page, fallen) {
  if (!fallen) {
    await page.evaluate(p=>Object.assign(preview.player,p,{grounded:true,vy:0}),mounted);
  } else {
    // 走真实文件导入，而非直接改显示姿态。旧档中只有独立侧招，没有破坏件或碰撞盒记录。
    await page.click('#pause');
    const chooser = page.waitForEvent('filechooser');
    await page.click('#save-import');
    await (await chooser).setFiles({name:'旧版灯牌.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(oldSave))});
    await page.waitForFunction(()=>preview.sign.detached && preview.sign.sleeping);
    await page.keyboard.press('KeyP');
    await page.locator('dialog').waitFor({state:'hidden'});
    const tops = await page.evaluate(()=>preview.surfaces.filter(p=>p.id.startsWith('road/') &&
      Math.abs(p.x+5)<p.width/2+.98 && Math.abs(p.z-2)<p.depth/2+.56).map(p=>p.y+p.height/2));
    assert.ok(tops.length && tops.every(y=>Math.abs(y)<1e-6),'应平放在沥青上，不能与人行道相交');
  }
  await ticks(page,35);
  const p = await page.evaluate(()=>preview.player);
  for (const key of ['x','y','z','pitch','yaw']) assert.ok(Math.abs(p[key]-(fallen?flat:mounted)[key])<.002,key);
}

function state(page) {
  return page.evaluate(id=>{
    const volume = boxes => boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0);
    const moving = [...preview.debris].flatMap(d=>d.boxes.filter(b=>b.id===id));
    const roads = new Set([...preview.cuts.keys(),...preview.remnants.keys(),...preview.missing]);
    return {missing:preview.missing.has(id),fixed:volume(preview.remnants.get(id)??[]),loose:volume(moving),
      detached:preview.sign.detached,ground:[...roads].filter(k=>k.startsWith('road/'))};
  },id);
}

// 两种机位都正对下方 I 字，取远离锤心的 D、E 字样中心，排除边框和背景建筑。
function inspect(image,fallen,baseline) {
  const {width,height,data} = image;
  const {fov,aspect} = viewport(width,height,1);
  const camera = new PerspectiveCamera(fov,aspect,.04,300);
  const p = fallen ? flat : mounted;
  camera.position.set(p.x,p.y+1.64,p.z);
  camera.rotation.set(p.pitch,p.yaw,0,'YXZ');
  camera.updateMatrixWorld();
  let letters=0, red=0, kept=0, changed=0;
  const gold = (rgba,i)=>rgba[i]>140 && rgba[i+1]>110 && rgba[i+2]>60 && rgba[i+1]>rgba[i]*.64;
  for (let h=.1; h<.86; h+=.01) for (let z=-.29; z<.29; z+=.01) {
    const q = (fallen ? new Vector3(-5-h,.23,2+z) : new Vector3(-7.905,4.5+h,6.77+z)).project(camera);
    assert.ok(Math.abs(q.x)<1 && Math.abs(q.y)<1,'字样超出画面');
    const i = (Math.floor((1-q.y)*height/2)*width+Math.floor((1+q.x)*width/2))*4;
    if (gold(data,i)) {
      letters++;
      if (baseline && gold(baseline.data,i)) kept++;
    } else if (data[i]>95 && data[i]>data[i+1]*2) red++;
  }
  assert.ok(letters>450 && red>650,`灯牌字样或红底丢失：${letters}/${red}`);
  if (baseline) {
    for (let y=height/2-35; y<height/2+35; y++) for (let x=width/2-35; x<width/2+35; x++) {
      const i=4*(y*width+x);
      if (Math.abs(baseline.data[i]-data[i])>15) changed++;
    }
    assert.ok(changed>25,`锤心无可见变化：${changed}`);
    assert.ok(kept > baseline.letters*.55,`未受损的字样错位：${kept}/${baseline.letters}`);
  }
  return {letters,red,kept,changed};
}

async function check(page,fallen,touch) {
  const name = `${backend}-${touch?'touch':'keyboard'}-${fallen?'fallen':'mounted'}`;
  const canvas = page.locator('canvas');
  const shot = async stage=>PNG.sync.read(await canvas.screenshot({path:`checks/blade/${name}-${stage}.png`}));
  await page.goto(url.href);
  await page.waitForSelector('canvas[data-ready=true]',{timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'),backend);
  await place(page,fallen);
  const before = await shot('before');
  before.letters=inspect(before,fallen).letters;
  let previous = volume;
  const log = [];
  for (let i=1; i<=2; i++) {
    if (touch) await page.tap('#use');
    else await page.keyboard.press('KeyF');
    await ticks(page,36);
    const image = await shot('hit'+i);
    const current = await state(page);
    assert.deepEqual(current.ground,[],'灯牌首次贯通前不应误伤地面');
    assert.equal(current.missing,fallen,'挂载和落地的破坏状态不符');
    const remaining = fallen ? current.loose : current.fixed;
    assert.ok(remaining>0 && remaining<previous-1e-7,`第 ${i} 锤未局部减少灯牌材料：${JSON.stringify(current)}`);
    assert.equal(fallen?current.fixed:current.loose,0,'侧招同时存在于静态与动态两套表示中');
    previous=remaining;
    log.push({remaining,...inspect(image,fallen,before)});
  }
  if (!touch) {
    const damaged = await state(page);
    await manualBackup(page);
    await page.reload();
    await page.waitForSelector('canvas[data-ready=true]');
    await ticks(page,24);
    assert.deepEqual(await state(page),damaged,'读档改变了侧招材料或挂载状态');
    inspect(await shot('restored'),fallen,before);
    await page.mouse.click(480,270,{button:'right'});
    await ticks(page,18);
    const chipped = await state(page);
    assert.equal(await page.evaluate(()=>preview.stats().voxels),1,'读档后精凿应该只移除一格');
    assert.ok(chipped.fixed+chipped.loose<previous && !chipped.ground.length);
    if (fallen) {
      await page.keyboard.press('Digit2');
      const target = await page.evaluate(()=>preview.target(1));
      assert.equal(target?.id,'120/blade','共振必须以落地灯牌为首个命中点');
      await page.keyboard.press('KeyF');
      await ticks(page,20);
      const blasted = await state(page);
      assert.ok(blasted.loose<chipped.loose && blasted.ground.length,'共振应同时削掉灯牌和紧邻路面');
      await shot('blast');
    } else {
      await page.keyboard.press('Digit3');
      await page.keyboard.down('KeyF');
      await page.waitForFunction(()=>preview.stats().held,null,{timeout:3000});
      const lifted = await state(page);
      assert.ok(lifted.missing && !lifted.fixed && lifted.loose===chipped.fixed,'抓取破损灯牌不应补回缺口');
      await page.keyboard.up('KeyF');
    }
  }
  await page.keyboard.press('KeyR');
  await page.waitForFunction(()=>document.querySelector('#save-message').textContent.includes('街区已重建'));
  assert.deepEqual(await state(page),{missing:false,fixed:0,loose:0,detached:false,ground:[]});
  await place(page,false);
  inspect(await shot('rebuilt'),false);
  console.log(name,log);
}

await mkdir('checks/blade',{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
const failures=[];
try {
  for (const touch of [false,true]) for (const fallen of [false,true]) {
    const page=await browser.newPage({viewport:touch?{width:390,height:844}:{width:960,height:540},hasTouch:touch,offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',msg=>{ if (msg.type()==='error') errors.push(msg.text()); });
    try {
      await check(page,fallen,touch);
      assert.deepEqual(errors,[]);
    } catch(error) {
      console.error({touch,fallen,errors},error.message);
      failures.push(error);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) throw new AggregateError(failures,'灯牌破坏回归失败');
