// 只在玩家副本上试走。返回逐帧 [right,forward]，由主循环按原朝向、6 m/s 执行；
// 途中落块改变路径时，从真实玩家新位置重新规划。tolerance 是眼位的三维距离。
export function nextLeg(walk,player,[x,h,z],tolerance=0,budget=2400) {
  const speed=6/60,epsilon=1e-6
  const c=Math.cos(player.yaw),s=Math.sin(player.yaw)
  const distance=p=>Math.hypot(x-p.x,z-p.z,h-p.y-1.64)
  const arrived=p=>p.grounded&&distance(p)<=tolerance+epsilon&&walk.safe(p)
  if(arrived(player))return []
  if(!tolerance&&!walk.safe({x,y:h-1.64,z}))return null

  function segment(start,tx,tz) {
    const p={...start.p},dx=tx-p.x,dz=tz-p.z
    const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/speed-epsilon))
    const right=(dx*c-dz*s)/(n*speed),forward=(-dx*s-dz*c)/(n*speed)
    const inputs=[]
    for(let i=0;i<n;i++) {
      walk(p,right,forward,speed,false,1/60)
      inputs.push([right,forward])
      if(arrived(p))break
      if(Math.hypot(p.x-start.p.x-dx*(i+1)/n,p.z-start.p.z-dz*(i+1)/n)>epsilon)return null
    }
    for(let i=0;!p.grounded&&i<90;i++) {
      walk(p,0,0,speed,false,1/60)
      inputs.push([0,0])
    }
    if(!p.grounded||!walk.safe(p))return null
    return {p,inputs,parent:start,ticks:start.ticks+inputs.length}
  }
  function sequence(node) {
    const legs=[]
    for(;node.parent;node=node.parent)legs.push(node.inputs)
    return legs.reverse().flat()
  }
  const start={p:player,ticks:0,i:0,j:0}
  const direct=segment(start,x,z)
  if(direct&&arrived(direct.p))return sequence(direct)

  // 优先试走指向目标的格点，直线走不通再绕行。细网格用于窄门和断口。
  for(const pitch of [.5,.2]) {
    const queue=[start],seen=new Set(['0,0'])
    for(let count=0;queue.length&&count<budget;count++) {
      const node=queue.pop()
      if(distance(node.p)<pitch*2+tolerance) {
        const end=segment(node,x,z)
        if(end&&arrived(end.p))return sequence(end)
      }
      for(let u=-1;u<=1;u++)for(let v=-1;v<=1;v++) {
        const i=node.i+u,j=node.j+v,key=i+','+j
        if(seen.has(key))continue
        const next=segment(node,player.x+i*pitch,player.z+j*pitch)
        if(!next)continue
        if(arrived(next.p))return sequence(next)
        seen.add(key)
        const score=next.ticks+1.6*distance(next.p)/speed
        let lo=0,hi=queue.length
        while(lo<hi) {
          const mid=(lo+hi)>>1
          if(queue[mid].score>score)lo=mid+1
          else hi=mid
        }
        queue.splice(lo,0,{...next,i,j,score})
      }
    }
  }
  return null
}
