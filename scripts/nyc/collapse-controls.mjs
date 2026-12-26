import assert from 'node:assert/strict'

// 只改变每帧合并的固定步数，不改玩家姿态、不提供规划器位移。
export async function checkControls(page,hz) {
  const result=await page.evaluate(hz=>{
    preview.advance(1) // 消费击倒内柱后的 F 松键。
    const {tick,track,player}=preview
    const offset=track.length-1, yaw=player.yaw, pitch=player.pitch
    const start=performance.now()+100, batch=60/hz, dt=1000/60
    let minActive=preview.stats().active
    // 键的时间在指定步的中点，避免浮点误差。10 Hz 时起跳和转身都在第 19～24 步这一帧内。
    const events=[
      [4,'keydown','ShiftLeft','KeyS'],[14,'keyup','KeyS','ShiftLeft'],
      [18,'keydown','Digit1'],[19,'keyup','Digit1'],
      [22,'keydown','Space','KeyF'],[23,'keyup','Space','KeyF'],
      [24,'keydown','ArrowRight'],[27,'keyup','ArrowRight'],
    ]
    for(let end=batch;end<=30;end+=batch) {
      while(events.length&&events[0][0]<=end) {
        const [step,type,...codes]=events.shift()
        for(const code of codes) {
          const e=new KeyboardEvent(type,{code,bubbles:true,cancelable:true})
          Object.defineProperty(e,'timeStamp',{value:start+(step-.5)*dt})
          window.dispatchEvent(e)
        }
      }
      preview.advance(batch,undefined,start+end*dt)
      minActive=Math.min(minActive,preview.stats().active)
    }
    return {tick,yaw,pitch,minActive,track:track.slice(offset),swing:preview.lastSwing,finalYaw:player.yaw}
  },hz)

  const {tick,yaw,pitch,minActive,track,swing,finalYaw}=result
  const close=(a,b,label)=>assert(Math.abs(a-b)<1e-6,hz+' Hz '+label+' '+a+'，预期 '+b)
  assert(minActive>0,'必须在坍塌活跃时检验')
  assert.equal(track.length,31)
  for(let i=1;i<=30;i++) {
    const [x,y,z]=track[i], [px,py,pz]=track[i-1]
    const speed=i<4?0:i<14?Math.min(i-3,6):Math.max(0,6-(i-13)*1.5)
    close(x-px,Math.sin(yaw)*speed/60,'第 '+i+' 步 X 位移')
    close(z-pz,Math.cos(yaw)*speed/60,'第 '+i+' 步 Z 位移')
    close(y-py,i<22?0:(5.05-(i-21)*.25)/60,'第 '+i+' 步起跳高度')
  }
  assert.equal(swing?.tick,tick+24,'短按应在第 25 步落锤')
  close(swing.yaw,yaw-2*1.9/60,'落锤方向')
  close(swing.pitch,pitch,'落锤俯仰')
  close(finalYaw,yaw-3*1.9/60,'松键后朝向')
  console.log(hz+' Hz 实楼真人输入：30 步、最少活跃刚体',minActive,'落锤',swing.tick,'朝向',swing.yaw)
  return {track,swing,finalYaw}
}
