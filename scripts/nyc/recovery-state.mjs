import assert from 'node:assert/strict'

// 前后两次均从实时世界读取，不从存档槽拼出预期状态。
export async function inspect({id,inventory,settled,source}) {
  const {buildingLoads,cuts,missing,supports,marks,debris,player,walk}=preview
  async function digest(value) {
    const bytes=new TextEncoder().encode(JSON.stringify(value))
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')
  }
  const xyz=p=>[p.x,p.y,p.z]
  const box=b=>[b.id,...xyz(b),b.width,b.height,b.depth]
  const high=new Map(inventory.filter(([,level])=>level>=2).map(([key,,role])=>
    [id+'/'+key,role==='wall'&&key.startsWith('side/')?'side':role]))
  const fixed=[]
  let upper=0
  for(const [owner,{parent,failed}] of buildingLoads) {
    if(failed.size)throw Error('原位失托 '+owner)
    for(const [b,p] of parent) {
      if(high.has(b.id))upper++
      fixed.push([box(b),p&&box(p)])
    }
  }
  const ordered=map=>[...map].sort(([a],[b])=>a.localeCompare(b))
  const retained=ordered(supports.retained).map(([key,list])=>[key,list.map(box)])
  const sources=[],poses=[],colliders=[],owners={},drops={},trace=[],materials=[]
  // 全休眠读档没有求解步，不能查旧的宽相位索引。停稳现场核实触底，恢复后直接对碰撞实体。
  const graph=settled?preview.grounding():null
  for(const d of debris) {
    if(graph&&graph.get(d.serial)==null)throw Error('残骸无触底链 '+d.serial)
    const body=d.body,q=body.rotation()
    if(body.numColliders()!==d.boxes.length)throw Error('碰撞盒缺失 '+d.serial)
    sources.push([d.level,d.boxes.map(box)])
    materials.push(d.boxes.map(b=>b.material))
    poses.push([...xyz(body.translation()),...xyz(q),q.w])
    for(const [i,b] of d.boxes.entries()) {
      const c=body.collider(i),shape=c.halfExtents()
      const at=d.center.clone().copy(b).applyMatrix4(d.matrix)
      if(!c.isEnabled()||c.isSensor()||at.distanceTo(c.translation())>.0001)throw Error('碰撞盒错位 '+b.id)
      colliders.push([...xyz(c.translation()),...xyz(shape)])
      if(source&&b.id===source) {
        // 重开后编号可变；支撑链只取自备份前已经更新的接触索引。
        const path=[]
        if(graph) {
          let k=d.serial
          while(typeof k==='number') {
            if(path.includes(k)||graph.get(k)==null)throw Error('无根或循环支撑 '+k)
            path.push(k)
            k=graph.get(k)
          }
          path.push(k)
        }
        trace.push({serial:d.serial,path,material:b.material,volume:b.width*b.height*b.depth,
          collider:colliders.at(-1),friction:c.friction(),rule:c.frictionCombineRule()})
      }
      const owner=b.id.startsWith('front/')?b.id.split('/',2)[1]:'other'
      owners[owner]=(owners[owner]??0)+1
      const role=high.get(b.id)
      if(!role)continue
      const row=drops[role]??={total:0,volume:0}
      const v=b.width*b.height*b.depth
      row.total+=(b.y-at.y)*v
      row.volume+=v
    }
  }
  const {x,y,z,yaw,pitch}=player
  const stats=preview.stats()
  if(!stats.stable||stats.active||!walk.safe(player))throw Error('现场未停稳或玩家无支承')
  return {poses,colliders,trace,rooted:graph?.size,summary:{
    player:{x,y,z,yaw,pitch},upper,supported:fixed.length,supportHash:await digest(fixed),
    missing:missing.size,missingHash:await digest([...missing].sort()),cutsHash:await digest(ordered(cuts)),
    damageHash:await digest(ordered(marks)),retainedHash:await digest(retained),
    retainedBoxes:retained.reduce((n,[,boxes])=>n+boxes.length,0),
    sourcesHash:await digest(sources),materialsHash:await digest(materials),bodies:poses.length,boxes:colliders.length,owners,
  },drops:Object.fromEntries(Object.entries(drops).map(([key,v])=>[key,v.total/v.volume]))}
}

export function compare(before,after) {
  assert.deepEqual(after.summary,before.summary)
  let position=0,rotation=0,collision=0
  for(const [i,a] of before.poses.entries()) {
    const b=after.poses[i]
    position=Math.max(position,Math.hypot(...a.slice(0,3).map((n,j)=>n-b[j])))
    const delta=sign=>Math.hypot(...a.slice(3).map((n,j)=>n-sign*b[j+3]))
    rotation=Math.max(rotation,Math.min(delta(1),delta(-1)))
  }
  for(const [i,a] of before.colliders.entries()) {
    collision=Math.max(collision,...a.map((n,j)=>Math.abs(n-after.colliders[i][j])))
  }
  assert(position<.0001&&rotation<.00001&&collision<.0001,JSON.stringify({position,rotation,collision}))
  return {position,rotation,collision}
}

export function verifyDamage(state,id,full) {
  const {upper,owners}=state.summary
  assert(owners[id.split('/')[1]]>0,'本栋无残骸')
  if(full) {
    assert.equal(upper,0,'二层以上仍有固定件')
    for(const role of ['wall','side','slab','roof'])assert(state.drops[role]>.5,role+' 下降不足 '+state.drops[role])
  } else assert(upper>0&&!state.drops.roof,'并非局部破坏')
}
