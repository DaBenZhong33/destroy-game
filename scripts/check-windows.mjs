import assert from 'node:assert/strict';
import {manualBackup} from './manual-backup.mjs';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';
import {prepare,record} from './capture.mjs';

const backend = process.argv.includes('--webgl') ? 'webgl2':'webgpu';
const film = process.argv.includes('--record');
const pane = 'shell/window/east/1/';
const url = pathToFileURL('纽约街角-预览.html');
url.hash = backend==='webgpu' ? 'check' : 'check&webgl';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
function pixels(a,b) {
  let count=0;
  for(let y=a.height/2-125;y<a.height/2+125;y++) for(let x=a.width/2-120;x<a.width/2+120;x++) {
    const i = (a.width*y+x)*4;
    if (Math.abs(a.data[i]-b.data[i])+Math.abs(a.data[i+1]-b.data[i+1])+Math.abs(a.data[i+2]-b.data[i+2])>45) count++;
  }
  return count;
}

async function check(width,height) {
  const touch=width<height;
  const page=await browser.newPage({offline:true,viewport:{width,height},hasTouch:touch});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text());});
  const path='checks/windows/'+backend+'-'+width;
  const canvas=page.locator('canvas[data-ready=true]');
  const ticks=async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n);
  const shot=async stage=>PNG.sync.read(await canvas.screenshot({path:path+'-'+stage+'.png'}));
  const pieces=()=>page.evaluate(prefix=>[...preview.debris].filter(d=>d.boxes[0].id.startsWith(prefix))
    .map(d=>({id:d.boxes[0].id.slice(prefix.length),x:d.worldCenter.x,y:d.worldCenter.y,z:d.worldCenter.z})),pane);
  const hammer=async()=>{
    const count=await page.evaluate(()=>preview.stats().voxels);
    if(touch) await page.locator('#use').tap();else await page.keyboard.press('f');
    await ticks(20);
    assert.ok(await page.evaluate(n=>preview.stats().voxels>n,count),'本次命中未掉落体素');
  };
  const state=()=>page.evaluate(prefix=>Object.fromEntries(preview.blueprint.parts
    .filter(p=>p.id.startsWith(prefix)).map(p=>{
      const boxes=preview.surfaces.filter(b=>b.id===p.id).sort((a,b)=>a.x-b.x || a.y-b.y || a.z-b.z);
      return [p.id.slice(prefix.length),{
        cuts:preview.cuts.get(p.id) ?? [],
        volume:boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0),
        blocked:boxes.some(b=>Math.abs(b.y-p.y)<=b.height/2+1e-6 && Math.abs(b.z-16.64)<=b.depth/2+1e-6),
        shape:boxes.map(b=>[b.x,b.y,b.z,b.width,b.height,b.depth]),
      }];
    })),pane);
  const ready=async()=>{
    await canvas.waitFor({timeout:60000});
    assert.equal(await canvas.getAttribute('data-backend'),backend);
    await ticks(25);
  };
  if(film && !touch) await prepare(page);
  await page.goto(url.href);
  await ready();
  await page.evaluate(()=>Object.assign(preview.player,{x:-5.75,y:.15,z:16.6,
    yaw:Math.PI/2,pitch:Math.atan2(-.31,2),grounded:true,vy:0}));
  await ticks(35);
  const before=await shot('intact');
  assert.ok(new Set(before.data).size>100);
  const intact=await state();
  assert.equal(Object.keys(intact).length,8);
  await hammer();
  const first=await state();
  assert.equal(first.lower.cuts.length,1);
  assert.ok(first.lower.volume>0 && first.lower.volume<intact.lower.volume,'首锤应只打掉下窗玻璃的一部分');
  assert.ok(!first.lower.blocked,'下窗中心仍有玻璃');
  assert.deepEqual(first.upper,intact.upper);
  assert.deepEqual(first.middle,intact.middle);
  await manualBackup(page);
  await page.reload();
  await ready();
  assert.deepEqual(await state(),first,'重开后玻璃孔洞改变');
  const hole=await shot('hole');
  assert.ok(pixels(before,hole)>400,'重开后没有可见孔洞');
  // 将第二击移到洞口边缘，打掉相邻材料，而非穿过已有缺口。
  await page.evaluate(()=>{preview.player.z=17.04;});
  await ticks(5);
  await hammer();
  const wider=await state();
  assert.equal(wider.lower.cuts.length,2);
  assert.ok(wider.lower.volume<first.lower.volume,'第二击未扩大玻璃缺口');
  await page.evaluate(()=>{preview.player.z=16.6;});
  await ticks(65);
  const open=await shot('open');
  assert.ok(pixels(hole,open)>200,'玻璃缺口未扩大');
  await page.evaluate(()=>{preview.player.z=16.64;preview.player.pitch=Math.atan2(.19,2);});
  await ticks(5);
  let frame=wider.middle;
  for(let i=0;i<4 && frame.blocked;i++) {
    await hammer();
    const next=(await state()).middle;
    assert.ok(next.cuts.length>frame.cuts.length && next.volume<frame.volume,'金属横框切口未加深');
    frame=next;
  }
  assert.ok(frame.volume>0 && !frame.blocked,'金属横框应局部打穿，保留两侧');
  await page.evaluate(()=>{preview.player.pitch=Math.atan2(.69,2);});
  await ticks(5);
  await hammer();
  const final=await state();
  assert.ok(final.upper.cuts.length && !final.upper.blocked && final.upper.volume>0,'上窗未形成局部缺口');
  await manualBackup(page);
  await ticks(180);
  const settled=await pieces();
  assert.ok(settled.every(b=>b.y>-.01),'残片穿地');
  console.log('停稳后残片',settled.length);
  await page.evaluate(()=>{preview.player.pitch=-.65;});
  await ticks(12);
  await shot('debris');
  await page.reload();
  await ready();
  assert.deepEqual(await pieces(),settled,'重开后实体残片丢失或落点变化');
  assert.deepEqual(await state(),final,'重开后上下窗和横框的切口不一致');
  assert.ok(await page.evaluate(()=>!preview.surfaces.some(b=>Math.abs(b.x+7.75)<.2 &&
    Math.abs(b.z-16.64)<b.depth/2 && Math.abs(b.y-1.98)<b.height/2)),'洞口有隐形挡板');
  await page.evaluate(()=>preview.rebuild());
  await ready();
  assert.deepEqual(await state(),intact);
  if (!touch) {
    // 从街道切削梯档和一幅雨棚，检查真实材料损失和画面变化。
    const [rung,cloth] = await page.evaluate(()=>{
      const trim=preview.blueprint.parts.filter(p=>p.id.startsWith('decor/'));
      return [trim.find(p=>Math.abs(p.height-.036)<.001 && Math.abs(p.depth-.52)<.001),
        trim.find(p=>p.material==='fabric' && p.x < -10 && p.x > -11 && p.z<7.7)];
    });
    for(const part of [rung,cloth]){
      assert.ok(part);
      await page.evaluate(p=>{
        const east = p.material==='metal';
        Object.assign(preview.player,{x:p.x+(east?1.5:0),z:p.z-(east?0:1.8),y:.15,
          yaw:east?Math.PI/2:Math.PI,pitch:Math.atan2(p.y-1.79,east?1.5:1.8),grounded:true,vy:0});
      },part);
      await ticks(20);
      const old = await shot(part.material+'-before');
      await hammer();
      await ticks(30);
      assert.ok(await page.evaluate(p=>{
        const remaining=preview.surfaces.filter(b=>b.id===p.id).reduce((v,b)=>v+b.width*b.height*b.depth,0);
        return preview.cuts.has(p.id) && remaining<p.width*p.height*p.depth;
      },part),'梯档或雨棚没有真实切口');
      const delta=pixels(old,await shot(part.material+'-after'));
      assert.ok(delta>100);
      console.log(part.id,part.material,'击破，变化像素',delta);
      await page.evaluate(()=>preview.rebuild());
      await ready();
    }
  }
  async function demo() {
    await page.evaluate(()=>Object.assign(preview.player,{x:-5.75,y:.15,z:16.6,
      yaw:Math.PI/2,pitch:Math.atan2(-.31,2),grounded:true,vy:0}));
    await ticks(42);
    await hammer(); await ticks(38);
    await page.evaluate(()=>{preview.player.z=17.04;});
    await hammer(); await ticks(42);
    await page.evaluate(()=>{preview.player.z=16.64;});
    await page.evaluate(()=>{preview.player.pitch=Math.atan2(.69,2);});
    await ticks(22);await hammer();await ticks(45);
    await page.evaluate(()=>{preview.player.pitch=Math.atan2(.19,2);});
    await ticks(12);
    for(let i=0;i<4 && (await state()).middle.blocked;i++) await hammer();
    for(let i=1;i<=24;i++) {
      await page.evaluate(t=>{preview.player.pitch=.095-.83*t;},i/24);
      await ticks(1);
    }
    await ticks(65);
  }
  if (film && !touch) {
    const result=await record(page,path+'.mp4',demo);
    assert.ok(result.captured>60 && result.audio);
    console.log(result);
  }
  assert.deepEqual(errors,[]);
  console.log(backend,width,'玻璃、横框、重开重建通过，开孔与扩孔像素',pixels(before,hole),pixels(hole,open));
  await page.close();
}
try {await check(1280,720);await check(390,844);} finally {await browser.close();}
