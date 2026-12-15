import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import {strict as assert} from 'node:assert';
import {PNG} from 'pngjs';

const url=pathToFileURL('纽约街角.html').href;
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',args:['--enable-unsafe-swiftshader']});
const issues=[];
async function open(width,height,touch=false,manual=true){
  const page=await browser.newPage({viewport:{width,height},hasTouch:touch});
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text());});
  page.on('request',req=>{if(req.url().startsWith('http'))issues.push('联网请求 '+req.url());});
  await page.goto(url+(manual?'#check':''));
  await page.locator('#loading').waitFor({state:'detached',timeout:10000});
  return page;
}
async function photo(page,name){
  const pixels=await page.evaluate(()=>{
    const g=window.checkGame;g.draw();
    const canvas=document.createElement('canvas');
    canvas.width=48;canvas.height=30;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(g.renderer.domElement,0,0,48,30);
    return [...ctx.getImageData(0,0,48,30).data];
  });
  assert.ok(new Set(pixels).size>90,'画布内容缺失');
  const image=PNG.sync.read(await page.screenshot({path:'checks/'+name+'.png'}));
  assert.equal(image.width,page.viewportSize().width);
  return pixels;
}
function changed(a,b){
  assert.ok(a.filter((v,i)=>Math.abs(v-b[i])>16).length>150,'场景没有明显变化');
}
try{
  const p=await open(1440,900);
  const initial=await photo(p,'street');
  const route=await p.evaluate(()=>{
    const g=window.checkGame,{player}=g;
    player.keys.add('KeyW');
    for(let i=0;i<234;i++)player.move(1/60);
    const entry=player.feet.toArray();
    player.look(player.yaw,player.pitch-.12);
    for(let i=0;i<42;i++)player.move(1/60);
    const lobby=player.feet.toArray();
    player.clear();g.tick(.01);
    return {entry,lobby};
  });
  console.log('入楼与门厅',route);
  assert.ok(route.lobby[2]<-2.4&&route.lobby[0]>.15);
  changed(initial,await photo(p,'lobby'));
  const top=await p.evaluate(()=>{
    const {player}=window.checkGame;
    player.keys.add('KeyW');
    for(let i=0;i<133;i++)player.move(1/60);
    player.clear();player.keys.add('KeyA');
    for(let i=0;i<58;i++)player.move(1/60);
    player.clear();
    return player.feet.toArray();
  });
  console.log('二层平台',top);
  assert.ok(top[1]>3.7&&top[0]<-1);
  const glass=await p.evaluate(()=>{
    const g=window.checkGame;
    g.player.spawn(3.82,0,2,0,0);g.select(0);g.use();
    for(let i=0;i<26;i++)g.tick(1/60);
    return [g.cast()?.part.group.kind,g.fractures.count,g.score];
  });
  assert.deepEqual(glass,['glass',1,0]);
  await photo(p,'glass');
  assert.deepEqual(await p.evaluate(()=>{
    const g=window.checkGame;g.use();
    for(let i=0;i<96;i++)g.tick(1/60);
    return [g.fractures.count,g.score,g.impacts.residueCount>0];
  }),[0,1,true]);
  const damaged=await p.evaluate(()=>{
    const g=window.checkGame;
    g.reset();g.player.spawn(1,.01,-3.46,Math.PI/2,0);g.select(0);
    for(let n=0;n<4;n++){g.use();for(let i=0;i<24;i++)g.tick(1/60);}
    return [g.damage.size,g.fractures.count,g.score,g.impacts.residueCount>0];
  });
  assert.deepEqual(damaged,[1,1,0,true]);
  await photo(p,'crack');
  const wall=await p.evaluate(()=>{
    const g=window.checkGame,p=g.player;
    const walk=()=>{
      p.spawn(1,.01,-3.46,Math.PI/2,0);
      p.keys.add('KeyW');
      for(let i=0;i<44;i++)p.move(1/60);
      p.clear();
      return p.feet.x;
    };
    const blocked=walk();
    p.spawn(1,.01,-3.46,Math.PI/2,0);g.use();
    for(let i=0;i<26;i++)g.tick(1/60);
    p.look(0,.62);
    for(let n=0;n<5;n++){g.use();for(let i=0;i<24;i++)g.tick(1/60);}
    for(let i=0;i<9;i++)g.tick(1/60);
    const after={blocked,score:g.score,fragments:g.debris.count};
    after.passage=walk();g.tick(.01);
    return after;
  });
  console.log('拆墙前后',wall);
  assert.ok(wall.blocked>-.5&&wall.passage<-.8&&wall.score>=2&&wall.fragments>0);
  await photo(p,'opening');
  const actions=await p.evaluate(()=>{
    const g=window.checkGame;
    g.reset();
    g.player.spawn(1,.01,-3.46,Math.PI/2,0);g.select(1);
    for(let j=0;j<5;j++){g.use();for(let i=0;i<14;i++)g.tick(1/60);}
    const area=g.score;
    for(let i=0;i<15;i++)g.tick(1/60);
    g.select(2);
    g.player.spawn(1,.01,-1.05,-Math.PI/2,-.065);g.use();
    g.tick(.04);
    const held=g.debris.held;
    g.release();const dropped=!g.debris.held;
    for(let i=0;i<10;i++){
      g.reset();g.player.spawn(1,.01,-2.25,Math.PI/2,0);g.select(0);g.use();
    }
    g.reset();g.player.spawn(1,.01,-2.25,Math.PI/2,0);
    g.player.keys.add('KeyW');for(let i=0;i<42;i++)g.player.move(1/60);
    return {area,held,dropped,resetX:g.player.feet.x,count:g.score,fragments:g.debris.count,
      restored:[...g.world.groups.values()].every(gr=>gr.active)&&!g.damage.size&&!g.fractures.count&&!g.impacts.count&&!g.impacts.residueCount};
  });
  console.log('工具与十次重置',actions);
  assert.ok(actions.area>1&&actions.held&&actions.dropped&&actions.resetX>-.5&&actions.restored);
  assert.equal(actions.count+actions.fragments,0);
  await p.close();
  const touch=await open(390,844,true);
  const mobile=await photo(touch,'phone');
  await touch.locator('#tools button').nth(1).tap();
  await touch.locator('#use').tap();
  await touch.evaluate(()=>{for(let i=0;i<16;i++)window.checkGame.tick(1/60);});
  assert.ok(await touch.evaluate(()=>window.checkGame.damage.size>0));
  const gesture=await touch.context().newCDPSession(touch);
  for(const [type,x] of [['touchStart',189],['touchMove',307],['touchEnd',0]]){
    await gesture.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:380}]:[]});
  }
  await touch.evaluate(()=>window.checkGame.tick(.04));
  changed(mobile,await photo(touch,'phone-turn'));
  await touch.close();
  const live=await open(1280,720,false,false);
  await live.locator('#sound').click();
  assert.equal(await live.locator('#sound').getAttribute('title'),'打开声音');
  await live.locator('#pause').click();await live.locator('#quality').selectOption('low');
  await live.locator('#resume').click();
  await live.keyboard.press('Digit2');await live.keyboard.down('f');
  await live.waitForFunction(()=>Number(document.querySelector('#count').textContent)>0,null,{timeout:3500});
  await live.keyboard.up('f');
  await live.keyboard.press('r');
  assert.equal(await live.locator('#count').innerText(),'0');
  await live.keyboard.down('w');await live.waitForTimeout(400);await live.keyboard.up('w');
  await live.screenshot({path:'checks/live.png'});
  await live.close();
  assert.deepEqual(issues,[]);
  console.log('离线游戏与桌面、触屏测试通过');
}finally{await browser.close();}
