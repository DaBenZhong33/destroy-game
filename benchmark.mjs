import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';

const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
try{
  const page=await browser.newPage({viewport:{width:1280,height:720}});
  await page.goto(pathToFileURL('纽约街角.html').href+'#check');
  const info=await page.evaluate(()=>{
    const gl=window.checkGame.renderer.getContext();
    const ext=gl.getExtension('WEBGL_debug_renderer_info');
    return [ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'未知显卡',gl.drawingBufferWidth,gl.drawingBufferHeight];
  });
  console.log('Chrome 无头模式，均衡画质',info);
  for(const destruction of [false,true]){
    const samples=await page.evaluate(async breakMode=>{
      const g=window.checkGame;
      g.reset();g.select(breakMode?1:0);
      const durations=[];
      let start=0,last=0,peak=0,score=0,lap=0;
      for(;;){
        const now=await new Promise(requestAnimationFrame);
        if(!start)start=last=now;
        const t=(now-start)/1000,dt=(now-last)/1000;
        last=now;
        if(t>2)durations.push(dt*1000);
        if(t>62)break;
        if(breakMode){
          if(t-lap>8){score+=g.score;g.reset();lap=t;}
          g.player.spawn(2,-.13,7,Math.sin(t*1.7)*.88,.33+Math.cos(t*2.6)*.42);
          g.use();
        }else{
          const f=1-Math.abs(1-t%16/8);
          const z=13-24*f;
          g.player.spawn(1+Math.max(0,z)*7/13,z>3.4?-.13:Math.max(.01,Math.min(3.8,(-z-3.5)*.575)),z,
            Math.max(0,z)*.49/13+.23*Math.sin(t*2),.15);
        }
        g.tick(Math.min(.09,dt));g.draw();
        peak=Math.max(peak,g.debris.count);
      }
      const total=durations.reduce((a,b)=>a+b,0);
      durations.sort((a,b)=>a-b);
      return {seconds:total/1000,avgFPS:durations.length*1000/total,
        p99ms:durations[Math.floor(durations.length*.99)],peakFragments:peak,destroyed:score+g.score};
    },destruction);
    console.log(destruction?'连续破坏':'街道与楼梯移动',samples);
  }
}finally{await browser.close();}
