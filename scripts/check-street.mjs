import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {pitch} from '../src/game/engine/pitch.ts';
import {bedrock} from '../src/game/destruction/assemblies.ts';

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
async function run(width,height) {
  const touch = width<height;
  const page = await browser.newPage({offline:true,viewport:{width,height},hasTouch:touch});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{ if (m.type()==='error') errors.push(m.text()); });
  const url = pathToFileURL('纽约街角-预览.html');
  url.hash = touch ? 'check&webgl' : 'check';
  const ready = ()=>page.waitForSelector('canvas[data-ready=true]');
  const wait = async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n);
  const pose = async (x,y,z,yaw,pitch)=>{
    await page.evaluate(p=>Object.assign(preview.player,p),{x,y,z,yaw,pitch,vy:0,grounded:true});
    await wait(24);
  };
  const strike = async ()=>{
    if (touch) await page.locator('#use').tap();
    else await page.keyboard.press('f');
    await wait(10);
  };
  const shot = async name=>{
    const png = PNG.sync.read(await page.locator('canvas').screenshot({path:`checks/street/${width}-${name}.png`}));
    assert.ok(new Set(png.data).size>120);
    return png.data;
  };
  const changed = (a,b)=>{
    let count=0;
    for (let i=0;i<a.length;i+=4) if (Math.abs(a[i]-b[i])>18) count++;
    assert.ok(count>300,'画布没有呈现破坏');
    return count;
  };
  const hits = prefix=>page.evaluate(s=>[...preview.cuts.keys()].filter(id=>id.startsWith(s)),prefix);
  async function checkTaxiShape() {
    // 正对后门，轮毂在画面左侧，避开挥锤、准星和触屏摇杆。精凿入口是鼠标右键。
    await pose(-16.86,0,-.4,Math.PI,-.38);
    const door = await page.evaluate(()=>preview.target(0));
    assert.ok(door?.allowed && door.id.startsWith('prop/car:taxi/'),JSON.stringify(door));
    const volume = ()=>page.evaluate(id=>preview.surfaces.filter(p=>p.id===id)
      .reduce((v,p)=>v+p.width*p.height*p.depth,0),door.id);
    const intact = await volume();
    const before = await shot('taxi-door');
    await page.mouse.click(width/2,height/2,{button:'right'});
    await wait(48);
    const after = await shot('taxi-door-cut');
    assert.deepEqual(await hits('prop/car:taxi/'),[door.id]);
    assert.ok(await page.evaluate(id=>preview.cuts.get(id)?.length===1 && preview.cuts.get(id)[0].single,door.id));
    assert.ok(await volume()<intact,'车门精凿没有移除材料');
    // 两种视野下投影的银色轮毂中心；取样包含轮芯、外缘和轮胎。
    const [cx,cy,r] = touch ? [48,463,44] : [458,411,54];
    let changed=0, min=255, max=0;
    for (let y=cy-r;y<cy+r;y++) for (let x=cx-r;x<cx+r;x++) {
      const i=(y*width+x)*4;
      min=Math.min(min,before[i]);
      max=Math.max(max,before[i]);
      if ([0,1,2].some(c=>Math.abs(before[i+c]-after[i+c])>18)) changed++;
    }
    const ratio=changed/(4*r*r);
    assert.ok(max-min>40,'轮毂取样区域没有可见明暗层次');
    assert.ok(ratio<.005,'首次精凿车门改变了未受击轮毂的轮廓：'+ratio);
    console.log(width,'车门精凿后轮毂变化比例',ratio);
    await page.evaluate(()=>preview.rebuild());
  }
  try {
    await page.goto(url.href);
    await ready();
    console.log(width,await page.evaluate(()=>[preview.surfaces.length,preview.stats()]));
    if (!touch) {
      await pose(-18.14,.15,9.76,-Math.PI/2,0);
      await page.mouse.click(width/2,height/2,{button:'right'});
      await wait(12);
      assert.equal(await page.evaluate(()=>preview.stats().voxels),1);
      await shot('single');
      assert.equal(await page.evaluate(()=>[...preview.cuts.values()][0][0].single),true);
      await page.mouse.down({button:'right'});
      await wait(18);
      await page.mouse.up({button:'right'});
      assert.ok(await page.evaluate(()=>preview.stats().voxels)>=2);
      await shot('through');
    }
    await checkTaxiShape();
    await pose(-17.88,0,1.11,Math.PI,-.2);
    const taxi = await shot('taxi');
    await strike();
    assert.ok((await hits('prop/car:taxi/')).length);
    console.log('车窗变化像素',changed(taxi,await shot('taxi-cut')));
    await pose(9,.15,5.4,Math.PI,-.1);
    const shop = await shot('shop');
    await strike();
    assert.ok((await hits('front/')).length);
    console.log('橱窗变化像素',changed(shop,await shot('shop-cut')));
    await page.evaluate(()=>preview.rebuild());
    await page.keyboard.press('2');
    await pose(0,0,2.6,0,-Math.PI/4);
    const ground = ()=>page.evaluate(()=>preview.ground(0,.9));
    const street = await shot('street');
    await strike();
    assert.ok((await hits('road/')).length);
    const shallow = await ground();
    assert.ok(Math.abs(shallow+pitch)<1e-6,'共振首击应只凿入一格：'+shallow);
    await wait(75);
    changed(street,await shot('shallow'));
    assert.equal(await ground(),shallow,'等待后路坑深度改变');
    await page.keyboard.press('2');
    const layers = Math.round(-bedrock/pitch);
    for (let count=2;count<=layers;count++) {
      await strike();
      const depth = await ground();
      assert.ok(Math.abs(depth+count*pitch)<1e-6,'未在坑底继续挖深：'+depth);
    }
    assert.equal(await ground(),bedrock);
    await strike();
    assert.equal(await ground(),bedrock,'共振穿过了基底');
    console.log(width,'共振首击坑深（米）',-shallow,layers,'击到达基底，再击未穿底');
    await wait(75);
    await shot('crater');
    // 中心穿透不等于整个脚印都能落地。后退 60 厘米，沿近侧坑沿继续扩挖。
    await pose(0,0,3.2,0,-Math.PI/4);
    for (let i=0;i<4;i++) await strike();
    await page.keyboard.down('w');
    await page.waitForFunction(()=>preview.player.grounded && preview.player.y===-.3);
    await page.keyboard.up('w');
    await wait(12);
    assert.equal(await page.evaluate(()=>preview.player.y),-.3);
    await pose(-14.75,0,-1.9,0,-.09);
    await strike();
    await page.waitForFunction(()=>[...preview.debris].some(d=>d.boxes.some(b=>b.id.startsWith('prop/tree:'))));
    await shot('tree');
    await wait(140);
    await shot('fallen');
    console.log('树干断开',await page.evaluate(()=>preview.stats()));
    await page.evaluate(()=>preview.rebuild());
    assert.equal(await page.evaluate(()=>preview.cuts.size+preview.missing.size+preview.debris.size),0);
    assert.equal(await ground(),0);
    assert.deepEqual(errors,[]);
  } finally {
    if (errors.length) console.error(errors);
    await page.close();
  }
}
try {
  await run(1280,720);
  await run(390,844);
} finally {
  await browser.close();
}
