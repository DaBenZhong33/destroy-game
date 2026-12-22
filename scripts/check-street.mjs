import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';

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
      await page.waitForFunction(()=>document.querySelector('#save-message').textContent==='进度已自动保存');
      await page.reload();
      await ready();
      assert.equal(await page.evaluate(()=>[...preview.cuts.values()][0][0].single),true);
      await page.mouse.down({button:'right'});
      await wait(18);
      await page.mouse.up({button:'right'});
      assert.ok(await page.evaluate(()=>preview.stats().voxels)>=2);
      await shot('through');
    }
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
    await page.keyboard.press('2');
    await pose(0,0,2.6,0,-Math.PI/4);
    await strike();
    assert.ok((await hits('road/')).length);
    await wait(75);
    await shot('crater');
    await page.keyboard.down('w');
    await page.waitForFunction(()=>preview.player.y<-.25);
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
