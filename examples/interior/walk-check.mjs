import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {PNG} from 'pngjs';

const dir=fileURLToPath(new URL('checks/',import.meta.url));
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
const url=new URL('walk.html',import.meta.url);
try {
  for(const [width,height] of [[1280,720],[390,844]]) {
    const mobile=width<height;
    const page=await browser.newPage({viewport:{width,height},hasTouch:mobile,offline:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text());});
    page.on('request',req=>{if(/^https?:/.test(req.url())) errors.push(req.url());});
    await page.goto(url.href);
    assert.deepEqual(errors,[]);
    const scene=page.locator('#scene[data-ready=true]');
    const state=()=>scene.evaluate(el=>Object.fromEntries(Object.entries(el.dataset).map(([k,v])=>[k,+v])));
    async function capture(name,before) {
      const path=dir+'walk-'+width+'-'+name+'.png';
      const image=PNG.sync.read(await page.screenshot({path}));
      const samples=new Set();
      let changed=0;
      // 仅比较视口正中三维区域，避免把小地图、按钮或楼层文字计入。
      for(let y=Math.floor(height*.35);y<height*.73;y++) for(let x=Math.floor(width*.1);x<width*.86;x++) {
        const i=4*(y*width+x);
        samples.add(image.data.readUInt32LE(i));
        if(before&&Math.abs(image.data[i]-before.data[i])>15) changed++;
      }
      assert(samples.size>75,name+' 三维区域色彩不足');
      if(before) assert(changed>width*height*.015,name+' 视图没有明显变化');
      assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth&&document.body.scrollHeight<=innerHeight));
      console.log(width,name,'色彩数',samples.size,'变化像素',changed);
      return image;
    }
    const initial=await state();
    assert.equal(await page.textContent('#room'),'起居室');
    assert.equal(await page.locator('#building option').count(),20);
    const room=await capture('room');
    // 点中默认机位正对的落日，检查缺口与旁边的山、画框，而非只比较整屏。
    const [cx,cy]=mobile?[93,324]:[494,219];
    if(mobile) {
      await page.touchscreen.tap(cx,293);
      assert.equal(delta(room,await capture('wall'),cx,cy),0);
      await page.touchscreen.tap(cx,cy);
    } else await page.mouse.click(cx,cy);
    const chipped=await capture('chipped');
    function delta(a,b,x,y) {
      const i=(y*width+x)*4;
      return Math.max(...[0,1,2].map(j=>Math.abs(a.data[i+j]-b.data[i+j])));
    }
    assert(delta(room,chipped,cx,cy)>45,'点击挂画后未露出墙面');
    for(let y=cy-24;y<=cy+42;y++) for(let x=cx-42;x<=cx+42;x++) {
      if(Math.hypot(x-cx,y-cy)>14) assert(delta(room,chipped,x,y)<10,'缺口外画面变色');
    }
    const target=await page.inputValue('#target');
    await page.click('#reset');
    await page.selectOption('#target',target);
    assert(delta(room,await capture('restored'),cx,cy)<5,'重置未恢复挂画');
    if(mobile) {
      const session=await page.context().newCDPSession(page);
      const fingers=(type,touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints});
      await fingers('touchStart',[{id:0,x:85,y:753}]);
      await fingers('touchStart',[{id:0,x:85,y:753},{id:1,x:202,y:420}]);
      await fingers('touchMove',[{id:0,x:85,y:710},{id:1,x:298,y:395}]);
      await page.waitForFunction(p=>{
        const {x,z,yaw}=document.querySelector('#scene').dataset;
        return Math.hypot(x-p.x,z-p.z)>.38&&Math.abs(yaw-p.yaw)>.2;
      },initial,{timeout:5000});
      await fingers('touchEnd',[]);
    } else {
      await page.mouse.move(440,440);
      await page.mouse.down();
      await page.mouse.move(596,425,{steps:5});
      await page.mouse.up();
      assert(Math.abs((await state()).yaw-initial.yaw)>.4);
    }
    await capture('look',room);
    await page.click('#reset');
    const start=await state();
    assert.equal(start.level,2);
    const stairs=await capture('stairs');
    if(!mobile) {
      // 只发按键，不改人物或层号。719052 二层沿 -X 上行，在通宽平台向 +Z 横移后折回。
      async function walk(key,axis,sign,threshold) {
        await page.keyboard.down(key);
        try {
          await page.waitForFunction(({axis,sign,threshold})=>
            document.querySelector('#scene').dataset[axis]*sign>=threshold*sign,
            {axis,sign,threshold},{timeout:9000});
        } finally {
          await page.keyboard.up(key);
        }
      }
      await walk('w','x',-1,-16.70);
      await walk('a','z',1,15.70);
      await walk('s','x',1,-12.64);
      const up=await state();
      assert.equal(up.level,3);
      assert(up.y-start.y>3);
      await capture('up',stairs);
      await walk('w','x',-1,-16.70);
      await walk('d','z',-1,14.84);
      await walk('s','x',1,-12.64);
      const down=await state();
      assert.equal(down.level,start.level);
      assert(Math.abs(down.y-start.y)<1e-6);
      console.log('键盘楼梯往返标高',start.y,up.y,down.y);
    }
    await page.selectOption('#style','garden');
    await page.selectOption('#use','office');
    assert.match(await page.textContent('#location'),/办公室/);
    await capture('office');
    await page.selectOption('#building','b1158170-v1');
    await page.selectOption('#level','16');
    assert.equal((await state()).level,16);
    assert.deepEqual(errors,[]);
    await page.close();
  }
  console.log('独立漫游检查通过',browser.version(),dir);
} finally {
  await browser.close();
}
