import assert from 'node:assert/strict';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';

const url = pathToFileURL('纽约街角-预览.html');
const webgl = process.argv.includes('--webgl');
url.hash = webgl ? 'check&low&webgl' : 'check&low';
const backend = webgl ? 'webgl2' : 'webgpu';
await mkdir('checks',{recursive:true});
const dir = await mkdtemp('checks/endurance-');

const ticks = async (page,n) => page.waitForFunction(end=>preview.tick>=end,
  await page.evaluate(()=>preview.tick)+n);

function state(page) {
  return page.evaluate(()=>{
    const box = b=>[b.id,b.material,b.x,b.y,b.z,b.width,b.height,b.depth];
    const {cuts,missing,surfaces,supports,debris} = preview;
    return {
      cuts:[...cuts], missing:[...missing].sort(), failed:[...supports.failed],
      retained:[...supports.retained].map(([id,boxes])=>[id,boxes.map(box)]),
      remaining:surfaces.filter(b=>cuts.has(b.id) || supports.retained.has(b.id)).map(box).sort(),
      surfaceCount:surfaces.length,
      pieces:[...debris].map(d=>{
        const p = d.body.translation(), q = d.body.rotation();
        if (d.body.numColliders()!==d.boxes.length) throw new Error('碰撞盒数量与材料不符');
        const colliders = d.boxes.flatMap((_,i)=>{
          const c = d.body.collider(i), t = c.translation(), r = c.rotation(), h = c.halfExtents();
          return [t.x,t.y,t.z,r.x,r.y,r.z,r.w,h.x,h.y,h.z];
        });
        return {level:d.level,boxes:d.boxes.map(box),pose:[p.x,p.y,p.z,q.x,q.y,q.z,q.w,...colliders]};
      }),
    };
  });
}

function compare({pieces,...world},{pieces:saved,...expected}) {
  assert.deepEqual(world,expected,'固定件、切口或支撑状态改变');
  assert.equal(pieces.length,saved.length);
  for (const [i,d] of pieces.entries()) {
    assert.equal(d.level,saved[i].level);
    assert.deepEqual(d.boxes,saved[i].boxes);
    assert.ok(d.pose.every((x,j)=>Math.abs(x-saved[i].pose[j])<.0001),'刚体或碰撞盒位姿改变：'+i);
  }
}

function difference(a,b) {
  // 排除顶部存档提示与底部触控栏，只比对建筑所在区域。
  const top = Math.floor(a.height*.15), bottom = Math.floor(a.height*.73);
  let pixels = 0;
  for (let i=top*a.width*4;i<bottom*a.width*4;i+=4) {
    if (Math.abs(a.data[i]-b.data[i])>24 || Math.abs(a.data[i+1]-b.data[i+1])>24 ||
        Math.abs(a.data[i+2]-b.data[i+2])>24) pixels++;
  }
  return pixels/(a.width*(bottom-top));
}

async function check(page,width,height) {
  const touch = width<height;
  const press = selector=>touch ? page.locator(selector).tap() : page.locator(selector).click();
  const hit = ()=>touch ? press('#use') : page.keyboard.press('KeyF');
  const ready = ()=>page.locator('canvas[data-ready=true]').waitFor({timeout:60000});
  const message = text=>page.waitForFunction(msg=>!document.querySelector('#save-backup').disabled &&
    document.querySelector('#save-message').textContent===msg,text);
  const backup = async()=>{
    await press('#pause');
    await press('#save-backup');
    await message('已备份当前进度');
    await press('#resume');
  };
  const shot = async name=>{
    const path = dir+'/'+backend+'-'+width+'-'+name+'.png';
    const png = PNG.sync.read(await page.locator('canvas').screenshot({path}));
    assert.equal(png.width*png.height,width*height);
    assert.ok(new Set(png.data).size>160,'画面为空或色彩不足');
    return png;
  };
  const overview = async()=>{
    await page.evaluate(()=>Object.assign(preview.player,{
      x:1,y:0,z:11.8,yaw:Math.atan2(8.65,-3.2),pitch:.08,grounded:true,vy:0,
    }));
    await ticks(page,12);
  };
  const collapse = async interrupt=>{
    await page.evaluate(()=>Object.assign(preview.player,{
      x:-3.8,y:.15,z:15,yaw:Math.PI/2,pitch:.15,grounded:true,vy:0,
    }));
    if (touch) await press('[data-tool="1"]');
    else await page.keyboard.press('Digit2');
    for (const aim of [[15,.9],[13.45,.9],[16.35,.9],[17.8,.9],[15.4,2.8],[13.5,2.8],[18.95,.9]]) {
      await page.evaluate(([z,y])=>{
        const p = preview.player;
        p.yaw = Math.atan2(p.x+7.65,p.z-z);
        p.pitch = Math.atan2(y-p.y-1.64,Math.hypot(p.x+7.65,p.z-z));
      },aim);
      await hit();
      await ticks(page,8);
      // 在同一次页面调用中确认墙板在动并请求重建，避免等待点击期间落地。
      const started = await page.evaluate(async interrupt=>{
        const falling = [...preview.debris].some(d=>!d.body.isFixed() && !d.body.isSleeping() &&
          d.boxes.some(b=>b.kind==='wall' || b.kind==='floor'));
        if (!falling || !preview.supports.retained.size || preview.stats().stable) return false;
        if (interrupt) await preview.rebuild();
        return true;
      },interrupt);
      if (started) return;
      await ticks(page,12);
    }
    assert.fail('未产生运动中的失托墙板');
  };

  await page.goto(url.href);
  await ready();
  const info = await page.locator('canvas').evaluate(el=>({...el.dataset}));
  assert.equal(info.backend,backend);
  if (!webgl) assert.equal(info.fallback,'false');
  const pristine = await state(page);
  const pane = 'shell/east/pane/0', neighbor = 'shell/east/pane/1';
  const volume = id=>page.evaluate(id=>preview.surfaces.filter(b=>b.id===id)
    .reduce((sum,b)=>sum+b.width*b.height*b.depth,0),id);
  const untouched = await volume(neighbor);
  assert.ok(untouched>0);
  for (const z of [8.4,8.94]) {
    await page.evaluate(z=>Object.assign(preview.player,{
      x:-6.25,y:.15,z,yaw:Math.PI/2,pitch:0,grounded:true,vy:0,
    }),z);
    const prior = await volume(pane);
    await hit();
    await ticks(page,14);
    const after = await volume(pane);
    assert.ok(after>0 && after<prior,'连续凿玻璃未局部减材');
    assert.equal(await volume(neighbor),untouched,'误伤相邻玻璃');
    assert.ok(await page.evaluate(({pane,z})=>!preview.surfaces.some(b=>b.id===pane &&
      Math.abs(b.y-1.79)<=b.height/2 && Math.abs(b.z-z)<=b.depth/2),{pane,z}),'精确缺口未打通');
  }
  await backup();
  const chipped = await state(page);
  await collapse(true);
  await message('街区已重建');
  compare(await state(page),pristine);
  await press('#pause');
  await press('#save-undo');
  await message('已恢复进度');
  compare(await state(page),chipped);
  await press('#resume');
  await overview();
  const before = await shot('before');
  await collapse(false);
  await overview();
  await page.waitForFunction(()=>preview.stats().stable,null,{timeout:60000});
  await backup();
  const fallen = await state(page);
  assert.ok(fallen.pieces.length>1 && fallen.failed.length>0 && fallen.retained.length>0);
  await page.reload();
  await ready();
  await message('已恢复上次进度');
  await ticks(page,12);
  compare(await state(page),fallen);
  const loaded = await shot('loaded');
  const changed = difference(before,loaded);
  assert.ok(changed>.005,'恢复后画面没有明显的破坏痕迹：'+changed);
  await press('#pause');
  for (let i=0;i<10;i++) {
    const generation = await page.evaluate(()=>preview.generation);
    await press('#rebuild');
    await message('街区已重建');
    assert.ok(await page.evaluate(g=>preview.generation>g,generation));
    compare(await state(page),pristine);
    await press(i===0 ? '#save-restore' : '#save-undo');
    await message('已恢复进度');
    compare(await state(page),fallen);
  }
  await press('#resume');
  await ticks(page,60);
  compare(await state(page),fallen);
  const drift = difference(loaded,await shot('restored'));
  assert.ok(drift<.005,'十次重建后画面漂移：'+drift);
  console.log(backend,width,'坍塌中重建、手动恢复及十次重建通过',
    {pieces:fallen.pieces.length,cuts:fallen.cuts.length,changed,drift});
}

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  console.log('耐久截图',dir);
  for (const [width,height] of [[1280,720],[390,844]]) {
    const page = await browser.newPage({viewport:{width,height},hasTouch:width<height,offline:true});
    const errors = [];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if (m.type()==='error') errors.push(m.text());});
    page.on('request',r=>{if (/^https?:/.test(r.url())) errors.push(r.url());});
    try {
      await check(page,width,height);
      assert.deepEqual(errors,[]);
    } catch (error) {
      console.error(errors,await page.evaluate(()=>({stats:window.preview?.stats(),player:window.preview?.player,
        message:document.querySelector('#save-message')?.textContent})));
      throw error;
    } finally { await page.close(); }
  }
} finally { await browser.close(); }
