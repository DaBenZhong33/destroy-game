// 首层共振：只查仍接到基础的实柱。试走和瞄准均为只读，不代替实际落锤。
export function coreShot(id,nextLeg,height=1.6) {
  const {walk,player,buildingLoads}=preview
  const columns=[...buildingLoads.get(id).parent.keys()].filter(b=>b.role==='column'&&Math.abs(b.y-1.6)<b.height/2)
  const eye=p=>[p.x,p.y+1.64,p.z]
  const distance=b=>Math.hypot(b.x-player.x,b.z-player.z)
  columns.sort((a,b)=>distance(a)-distance(b))
  const targets=columns.map(b=>[b.x,height,b.z])
  const make=(from,aim)=>({from,aim,tool:1})
  const seen=new Set()
  let opening
  // 步入共振范围即可，不必贴柱站立。先尝试现有缺口，再清除门槛上方的阻挡。
  for(const range of [7.8,4,1.5])for(const target of targets) {
    const path=nextLeg(walk,player,target,range,180)
    if(!path)continue
    const p={...player}
    for(const [r,f] of path)walk(p,r,f,.1,false,1/60)
    const from=eye(p)
    if(seen.has(from.join()))continue
    seen.add(from.join())
    for(const [i,aim] of targets.entries()) {
      const hit=preview.aim(from,aim,1)
      if(!hit?.allowed||hit.kind!=='fixed'||!hit.id.startsWith(id+'/'))continue
      if(hit.id===columns[i].id)return make(from,aim)
      if(!opening)opening=make(from,aim)
    }
  }
  if(!targets.length)return null
  if(opening)return opening
  const from=eye(player)
  for(const [x,,z] of targets) {
    const d=Math.hypot(x-player.x,z-player.z)
    for(const y of [.45,.25,1.25,1.8])for(const r of [2,1.7,1.5,1,3,4]) {
      const aim=[player.x+(x-player.x)*r/d,y,player.z+(z-player.z)*r/d]
      const hit=preview.aim(from,aim,1)
      if(hit?.allowed&&hit.kind==='fixed'&&hit.id.startsWith(id+'/')&&!/\/(ground|foundation|side)\//.test(hit.id))return make(from,aim)
    }
  }
  return null
}
