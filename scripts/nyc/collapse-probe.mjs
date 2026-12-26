// 在预览中只查询：不移动真实玩家，不替换实际碰撞体，也不直接调用破坏接口。
export function probe(id,from,verifyApproach) {
  const prefix=id+'/', {walk,staticWalk}=preview
  const targets=[]
  for(const d of preview.debris) {
    const m=d.matrix.elements
    for(const b of d.boxes) {
      if(!b.id.startsWith(prefix))continue
      const aim=[0,1,2].map(i=>m[i]*b.x+m[i+4]*b.y+m[i+8]*b.z+m[i+12])
      targets.push({aim,b,volume:b.width*b.height*b.depth,serial:d.serial})
    }
  }
  targets.sort((a,b)=>Number(b.b.role==='wall')-Number(a.b.role==='wall')||b.volume-a.volume)

  // 从同一可达机位沿同一个方向逐步前进。两次均保留静态断口，只切换残骸碰撞。
  function passage(eye,aim) {
    const [x,h,z]=eye
    let open,stepUp
    for(const end of [aim,...targets.filter(t=>t.aim[1]<2.1).slice(0,24).map(t=>t.aim)]) {
      const dx=end[0]-x,dz=end[2]-z,len=Math.hypot(dx,dz)
      if(len<.05||len>9)continue
      const a={x,y:h-1.64,z,yaw:0,pitch:0,grounded:true,vy:0},b={...a}
      for(let i=0;i<Math.ceil(len/.05);i++) {
        staticWalk(a,dx/len,-dz/len,.05,false,1/60)
        walk(b,dx/len,-dz/len,.05,false,1/60)
        if(!staticWalk.safe(a))break
        const sample={point:[a.x,a.y,a.z],actual:[b.x,b.y,b.z],staticSafe:true,safe:walk.safe(a),
          blocked:Math.hypot(a.x-b.x,a.z-b.z)>.01}
        if(sample.blocked)return sample
        if(Math.abs(a.y-b.y)>.01)stepUp=sample
        else if(!open||i===Math.ceil(len/.05)-1)open=sample
      }
    }
    return stepUp??open
  }

  const orchard=Math.abs(from[0])<Math.abs(from[2])
  function* cameras() {
    yield from
    for(const offset of [0,-1,1,-2,2,-4,4,-6,6,-9,9]) {
      for(const retreat of [1,2,3,4,5,6,7,8]) {
        const u=from[orchard?2:0]+offset,v=from[orchard?0:2]
        const n=v-Math.sign(v)*retreat
        const [x,z]=orchard?[n,u]:[u,n]
        yield [x,preview.ground(x,z)+1.64,z]
      }
    }
  }
  let fallback
  for(const eye of cameras()) {
    if(!walk.safe({x:eye[0],y:eye[1]-1.64,z:eye[2]}))continue
    let path
    for(const {aim,b,serial} of targets) {
      if(Math.hypot(aim[0]-eye[0],aim[1]-eye[1],aim[2]-eye[2])>8)continue
      const hit=preview.aim(eye,aim,1)
      if(!hit?.allowed||hit.kind!=='debris'||hit.id!==b.id||hit.serial!==serial)continue
      path??=verifyApproach(walk,eye)
      if(!path)break
      const p=hit.point
      const center=Array.isArray(p)?{x:p[0],y:p[1],z:p[2]}:p
      const neighbors=preview.surfaceIndex.nearby(center,2).some(q=>
        q.id.startsWith('front/')&&!q.id.startsWith(prefix)&&
        Math.hypot(Math.max(0,Math.abs(q.x-center.x)-q.width/2),Math.max(0,Math.abs(q.y-center.y)-q.height/2),
          Math.max(0,Math.abs(q.z-center.z)-q.depth/2))<1.85)
      const result={from:eye,aim,path,hit}
      if(!neighbors&&b.role==='wall')return {...result,passage:passage(eye,aim)}
      if(!fallback||(!neighbors&&fallback.neighbors))fallback={result,neighbors}
      if(!neighbors)break
    }
  }
  if(!fallback)return null
  const {result}=fallback
  return {...result,passage:passage(result.from,result.aim)}
}
