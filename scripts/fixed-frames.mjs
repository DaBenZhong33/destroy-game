// 仅控制浏览器送帧。按键、碰撞、落锤和渲染仍走预览中的正常逻辑。
export async function holdFrames(page) {
  await page.evaluate(()=>new Promise(resolve=>{
    const next = window.requestAnimationFrame;
    const queue = [];
    window.requestAnimationFrame = frame=>queue.push(frame);
    next(now=>{
      window.advance = (steps,aim)=>{
        const start = preview.tick;
        for (let i=1;i<=steps;i++) {
          aim?.(i/steps);
          now+=1000/60;
          for (const frame of queue.splice(0)) frame(now);
        }
        if (preview.tick!==start+steps) throw Error('未按 60 Hz 推进指定物理步');
      };
      window.resumeFrames = ()=>{
        window.requestAnimationFrame = next;
        for (const frame of queue) next(frame);
        delete window.advance;
        delete window.resumeFrames;
      };
      resolve();
    });
  }));
}
