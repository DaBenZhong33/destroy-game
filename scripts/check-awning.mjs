import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {PerspectiveCamera,Vector3} from 'three/webgpu';
import {viewport} from '../src/game/core/viewport.ts';

const backend = process.argv.includes('--webgl') ? 'webgl2' : 'webgpu';
const output = 'checks/awning/'+(process.argv.includes('--baseline') ? 'baseline' : backend);
const url = pathToFileURL('纽约街角-预览.html');
url.hash = backend==='webgpu' ? 'check' : 'check&webgl';
const target = new Vector3(-10.63,2.30,6.54);
const poses = [{name:'front',x:-10.63,z:4.78},{name:'angle',x:-11.84,z:5.44}];

// 将招牌、棚沿、店面投到实际相机画面；同一世界位置既用于斜视角也用于竖屏。
function compare(before,after,player) {
  const {width,height} = before;
  const {fov,aspect} = viewport(width,height,1);
  const camera = new PerspectiveCamera(fov,aspect,.04,300);
  camera.position.set(player.x,player.y+1.64,player.z);
  camera.rotation.set(player.pitch,player.yaw,0,'YXZ');
  camera.updateMatrixWorld();
  const point = new Vector3();
  function changed(z,low,high,inner,outer) {
    const sampled = new Set();
    let count = 0;
    for (let dx=-outer; dx<=outer; dx+=.005) {
      if (Math.abs(dx)<inner) continue;
      for (let y=low; y<=high; y+=.005) {
        point.set(target.x+dx,y,z).project(camera);
        if (Math.abs(point.x)>.98 || Math.abs(point.y)>.98) continue;
        const x = Math.floor((1+point.x)*width/2), row = Math.floor((1-point.y)*height/2);
        const i = 4*(row*width+x);
        if (sampled.has(i)) continue;
        sampled.add(i);
        const a = before.data, b = after.data;
        if (Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>45) count++;
      }
    }
    assert.ok(sampled.size>100,'检测区域未完整入镜');
    return count/sampled.size;
  }
  return {
    // 斜视时招牌下沿原本就被垂布遮住，破口会让它露出来。检查未被遮挡的字面。
    sign:changed(7.448,3.02,3.30,0,1.3),
    below:changed(6.54,2.04,2.13,0,.55),
    edge:changed(6.54,2.23,2.37,.70,1.6),
    hit:changed(6.54,2.22,2.38,0,.24),
  };
}

async function check(browser,width,height,pose) {
  const touch = width<height;
  const page = await browser.newPage({viewport:{width,height},hasTouch:touch,offline:true});
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
  const path = output+'/'+width+'-'+pose.name;
  const canvas = page.locator('canvas[data-ready=true]');
  const shot = async stage=>PNG.sync.read(await canvas.screenshot({path:path+'-'+stage+'.png'}));
  const ticks = async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n);
  await page.goto(url.href);
  await canvas.waitFor({timeout:60000});
  assert.equal(await canvas.getAttribute('data-backend'),backend);
  const dx = target.x-pose.x, dz = target.z-pose.z;
  await page.evaluate(p=>Object.assign(preview.player,p),{
    x:pose.x,y:.15,z:pose.z,vy:0,grounded:true,yaw:Math.atan2(-dx,-dz),
    pitch:Math.atan2(target.y-1.79,Math.hypot(dx,dz)),
  });
  await ticks(30);
  const player = await page.evaluate(()=>preview.player);
  const before = await shot('before');
  if (touch) await page.locator('#use').tap();
  else await page.keyboard.press('KeyF');
  await ticks(50);
  const after = await shot('after');
  const damage = await page.evaluate(()=>{
    const fabric = p=>p.material==='fabric' && p.z>6.5 && p.z<7.75 && p.x>-14.6 && p.x<-7.6;
    const strips = preview.blueprint.parts.filter(fabric);
    const volume = parts=>parts.reduce((sum,p)=>sum+p.width*p.height*p.depth,0);
    return {
      cuts:strips.filter(p=>preview.cuts.has(p.id)).map(p=>p.id),
      chips:preview.stats().voxels,
      ratio:volume(preview.surfaces.filter(fabric))/volume(strips.flatMap(p=>p.profile ?? [p])),
    };
  });
  const diff = compare(before,after,player);
  console.log(width,pose.name,'受击结果',damage,'像素变化比例',diff);
  assert.deepEqual(errors,[]);
  await page.close();
  assert.ok(damage.chips>0 && damage.cuts.length,'没有实际切掉雨棚体素');
  assert.ok(damage.ratio>.91 && damage.ratio<1,'垂布破损不应带走整条斜布，也不应增加材料');
  return diff.hit>.12 && diff.sign<.04 && diff.below<.04 && diff.edge<.06;
}

const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
try {
  const failures = [];
  for (const [width,height] of [[1280,720],[390,844]]) for (const pose of poses) {
    if (!await check(browser,width,height,pose)) failures.push(width+'-'+pose.name);
  }
  assert.deepEqual(failures,[],'切口不可见，或雨棚变厚遮挡招牌、橱窗或未损布面');
} finally { await browser.close(); }
