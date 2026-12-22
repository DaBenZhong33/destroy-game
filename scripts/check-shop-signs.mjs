import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {viewport} from '../src/game/core/viewport.ts';

const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const url = pathToFileURL('纽约街角-预览.html');
url.hash = backend === 'webgpu' ? 'check' : 'check&webgl';
const output = 'checks/shop-signs/' + (process.argv.includes('--baseline') ? 'baseline' : backend);
const signs = [
  { name:'deli', id:'decor/75', x:-11.1, z:7.448, width:6.72 },
  { name:'laundry', id:'decor/114', x:-19.8, z:7.448, width:5.52 },
  { name:'side', id:'decor/208', x:-7.398, z:10.2, width:4.82, side:true },
  { name:'records', id:'front/175067/1025', x:11.659, z:7.378, width:7.23 },
];

// 原字的浅金色像素应留在相同位置。分别检查两侧，不让空白底板、上下装饰线或新贴的一整行字蒙混过关。
function compare(before, after, sign, distance, rise) {
  const {width:w, height:h} = before;
  const {fov} = viewport(w,h,1);
  const depth = Math.hypot(distance,rise);
  const px = h / (2*Math.tan(fov*Math.PI/360)*depth);
  const half = Math.floor(sign.width*.48*px);
  const band = Math.floor(.17*px*distance/depth);
  assert.ok(half < w/2, '招牌未完整入镜');
  const letters = [0,0], kept = [0,0];
  let center = 0;
  const bright = (p,i) => p[i]>120 && p[i+1]>105 && p[i+2]>75 && p[i]>=p[i+2];
  for (let y=-band; y<=band; y++) for (let x=-half; x<=half; x++) {
    const i = 4*((y+h/2)*w+(x+w/2));
    const a = before.data, b = after.data;
    if (Math.abs(x)<px*.6) {
      if (Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]) > 42) center++;
    } else if (bright(a,i)) {
      const side = Number(x>0);
      letters[side]++;
      if (bright(b,i)) kept[side]++;
    }
  }
  const retained = letters.map((n,i)=>kept[i]/n);
  console.log(w,sign.name,'左右原字像素',letters,'保留比例',retained,'落点变化像素',center);
  assert.ok(letters.every(n=>n>80), '原图未拍到店招两侧文字');
  assert.ok(center>10, '击中后没有可见缺口');
  return retained.every(r=>r>.9);
}

async function check(browser,width,height,failures) {
  const touch = width<height;
  const page = await browser.newPage({viewport:{width,height},hasTouch:touch,offline:true});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  await page.goto(url.href);
  const canvas = page.locator('canvas[data-ready=true]');
  await canvas.waitFor({timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'),backend);
  const ticks = async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n);
  for (const sign of signs) {
    const path = output+'/'+width+'-'+sign.name;
    const frame = async stage=>PNG.sync.read(await canvas.screenshot({path:path+'-'+stage+'.png'}));
    const aim = async (distance,y) => {
      await page.evaluate(({sign,distance})=>{
        Object.assign(preview.player,{x:sign.x+(sign.side?distance:0),z:sign.z-(sign.side?0:distance),
          y:0, vy:0, grounded:true, yaw:sign.side?Math.PI/2:Math.PI, pitch:0});
      },{sign,distance});
      await ticks(16);
      const rise = await page.evaluate(({distance,y})=>{
        const rise = y-preview.player.y-1.64;
        preview.player.pitch = Math.atan2(rise,distance);
        return rise;
      },{distance,y});
      await ticks(12);
      return rise;
    };
    // 近距离落锤，前后都退至相同位置拍全牌，竖屏也覆盖招牌两端。
    const distance = touch ? 9.4 : 6.05;
    const rise = await aim(distance,3.15);
    const before = await frame('before');
    await aim(2.54,3.32);
    const chips = await page.evaluate(()=>preview.stats().voxels);
    if (touch) await page.locator('#use').tap();
    else await page.keyboard.press('KeyF');
    await ticks(24);
    const change = await page.evaluate(id=>{
      const original = preview.blueprint.parts.find(p=>p.id===id);
      const volume = b=>b.width*b.height*b.depth;
      const left = preview.surfaces.filter(p=>p.id===id).reduce((sum,b)=>sum+volume(b),0);
      return {cuts:preview.cuts.get(id)?.length, ratio:left/volume(original), chips:preview.stats().voxels};
    },sign.id);
    assert.equal(change.cuts,1, sign.name+' 未单击命中招牌');
    assert.ok(change.chips>chips && change.ratio>.5 && change.ratio<1, '没有发生局部切削');
    await aim(distance,3.15);
    const after = await frame('after');
    if (!compare(before,after,sign,distance,rise)) failures.push(width+'-'+sign.name);
  }
  assert.deepEqual(errors,[]);
  await page.close();
}

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const failures = [];
  await check(browser,1280,720,failures);
  await check(browser,390,844,failures);
  assert.deepEqual(failures, [], '切口之外的店招文字丢失或移位');
} finally { await browser.close(); }
