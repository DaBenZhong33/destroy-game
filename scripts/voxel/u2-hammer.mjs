import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const page = await browser.newPage({viewport:{width:800,height:480}});
  const url = new URL('../../纽约街角-预览.html',import.meta.url);
  url.hash = process.argv.includes('--webgl') ? 'check&webgl' : 'check';
  const timing = process.argv.includes('--timing');
  await page.goto(url.href);
  await page.waitForSelector('canvas[data-ready=true]');
  await page.evaluate(()=>Object.assign(window.preview.player,{
    x:-6.74,y:.15,z:6.44,yaw:2.43,pitch:.14,grounded:true,vy:0,
  }));
  await page.waitForTimeout(3000);
  await page.keyboard.press('1');
  await page.evaluate(timing=>{
    const canvas = document.querySelector('canvas[data-ready=true]');
    const ctx = document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    let last = performance.now(), hit, count = 0;
    window.samples = [];
    function sample() {
      const now = performance.now(), strike = window.preview.lastStrike;
      // 只采样雨棚下绿色柱子的上段，避开锤头和撞击火花。
      if (!timing) ctx.drawImage(canvas,378,110,14,40,0,0,1,1);
      const [r,g,b] = timing ? [] : ctx.getImageData(0,0,1,1).data;
      const id = strike!==hit && strike?.id;
      if (id) count++;
      window.samples.push({r,g,b,id,tick:strike?.tick,ms:Math.round(now-last)});
      last = now;
      hit = strike;
      if (count<3) requestAnimationFrame(sample);
    }
    requestAnimationFrame(sample);
  },timing);
  await page.waitForFunction(()=>window.samples.length>=3);
  await page.keyboard.down('f');
  await page.waitForFunction(()=>window.samples.filter(s=>s.id).length===3);
  await page.keyboard.up('f');
  const samples = await page.evaluate(()=>window.samples);
  const hits = samples.filter(s=>s.id);
  console.log(hits);
  assert.deepEqual(hits.map(s=>s.id),Array(3).fill('decor/76'));
  assert.equal(new Set(hits.map(s=>s.tick)).size,3,'重复统计了同一步的落锤');
  if (!timing) for (const s of samples) assert.ok(s.g>s.r+15 && s.g>s.b && s.r<80,JSON.stringify(s));
} finally {
  await browser.close();
}
