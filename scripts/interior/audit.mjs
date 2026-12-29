// 从 V2.11 的实体盒复核结果，不复用生成器的栅格、放置或寻路逻辑。
const eps=1e-7
const radius=.32, height=1.8
const near=(a,b)=>Math.abs(a-b)<=eps
const span=(a,b,axis)=>Math.min(a[axis+'1'],b[axis+'1'])-Math.max(a[axis+'0'],b[axis+'0'])
const overlap=(a,b)=>a.x1>b.x0+eps && a.x0<b.x1-eps && a.z1>b.z0+eps && a.z0<b.z1-eps
const inside=(a,b)=>a.x0>=b.x0-eps && a.x1<=b.x1+eps && a.z0>=b.z0-eps && a.z1<=b.z1+eps
const valid=r=>[r.x0,r.x1,r.z0,r.z1].every(Number.isFinite) && r.x1>r.x0 && r.z1>r.z0
const box=(id,x,y,z,w,h,d)=>({id,x0:x-w/2,x1:x+w/2,y0:y-h/2,y1:y+h/2,z0:z-d/2,z1:z+d/2})

// 在板边逐段扫过整个矩形。不能只查四角，内部可能跨过狭长凹口或井洞。
function covered(r,floor) {
  const tiles=floor.filter(t=>overlap(t,r))
  const cuts=[r.x0,r.x1,...tiles.flatMap(t=>[t.x0,t.x1]).filter(x=>x>r.x0 && x<r.x1)]
  cuts.sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i++) {
    if(cuts[i]-cuts[i-1]<=eps) continue
    const x=(cuts[i]+cuts[i-1])/2
    let z=r.z0
    for(const tile of tiles) {
      if(tile.x0<=x && x<=tile.x1 && tile.z0<=z+eps) z=Math.max(z,tile.z1)
    }
    if(z<r.z1-eps) return false
  }
  return true
}

function checkSteps(steps,hole,base,top,errors) {
  if(!hole) {
    if(steps.length) errors.push('无上层洞口却生成楼梯')
    return
  }
  steps.sort((a,b)=>a.y1-b.y1)
  if(!steps.length || !near(steps.at(-1).y1,top)) errors.push('楼梯未到达上层板顶')
  for(const [i,s] of steps.entries()) {
    const prev=steps[i-1]
    if(!inside(s,hole)) errors.push('楼梯越出洞口 '+s.id)
    const rise=s.y1-(prev?.y1??base)
    if(rise<=eps || rise>.19+eps) errors.push('踏步高差异常 '+s.id)
    if(prev) {
      const dx=span(prev,s,'x'),dz=span(prev,s,'z')
      if(!((near(dx,0) && dz>=2*radius-eps) || (near(dz,0) && dx>=2*radius-eps))) {
        errors.push('踏步断开或相邻宽度不足 '+s.id)
      }
    }
  }
}

// 从门洞投影到内侧落脚点，侧开门扇也按实际占地检查，不能穿门验收。
export function auditEntry(record,plan) {
  const errors=[]
  for(const entry of plan.reserved.filter(r=>r.type==='entry')) {
    const door=record.members.find(m=>m.id===entry.source)
    if(!door || door.role!=='door') {errors.push('入口未关联门件'); continue}
    const [x,,z,w,,d]=door.doorway??door.box
    const point=plan.routes.map(path=>path.at(-1)).find(p=>w>d ?
      Math.abs(x-p.x)<.06 && Math.abs(z-p.z)<1 : Math.abs(z-p.z)<.06 && Math.abs(x-p.x)<1)
    if(!point) {errors.push('缺少正对入口的落脚点 '+door.id); continue}
    const sweep={x0:Math.min(x,point.x)-radius,x1:Math.max(x,point.x)+radius,
      z0:Math.min(z,point.z)-radius,z1:Math.max(z,point.z)+radius}
    const hits=p=>p.y1>plan.base+eps && p.y0<plan.base+height-eps && overlap(sweep,p)
    if(record.members.some(m=>(m!==door || m.doorway) && hits(box(m.id,...m.box))) ||
       plan.parts.some(p=>hits(box(p.id,p.x,p.y,p.z,p.width,p.height,p.depth)))) {
      errors.push('门至落脚点受阻 '+door.id)
    }
  }
  return errors
}

// 同层路径只到梯前；逐对检查低跑起步和高跑出口是否确实与上下层落脚区接边。
export function auditLink(lower,upper) {
  const steps=lower.parts.filter(p=>p.kind==='step').sort((a,b)=>a.y-b.y)
  const errors=[]
  for(const [plan,step] of [[lower,steps[0]],[upper,steps.at(-1)]]) {
    if(!step) {errors.push('没有跨层踏步'); break}
    const r=box(step.id,step.x,step.y,step.z,step.width,step.height,step.depth)
    const ok=plan.reserved.some(({type,bounds:b})=>{
      if(type!=='landing') return false
      const dx=span(b,r,'x'),dz=span(b,r,'z')
      return (near(dx,0) && dz>=radius*2-eps) || (near(dz,0) && dx>=radius*2-eps)
    })
    if(!ok || !near(lower.top,upper.base)) errors.push('踏步与梯前区错位 '+plan.id)
  }
  return errors
}

function checkRoutes(plan,floor,blocks,holes,errors) {
  const root=plan.routes[0]?.[0]
  if(!root) {
    errors.push('缺少通路')
    return
  }
  const ends=[root]
  for(const [i,path] of plan.routes.entries()) {
    if(!path.length || !near(path[0].x,root.x) || !near(path[0].z,root.z)) {
      errors.push('通路起点不连通 '+i)
      continue
    }
    ends.push(path.at(-1))
    for(const [j,b] of path.entries()) {
      const a=path[j-1]??b
      if(!near(a.x,b.x) && !near(a.z,b.z)) errors.push('通路非轴对齐 '+i+'/'+j)
      const sweep={
        x0:Math.min(a.x,b.x)-radius,x1:Math.max(a.x,b.x)+radius,
        z0:Math.min(a.z,b.z)-radius,z1:Math.max(a.z,b.z)+radius,
      }
      const obstacle=blocks.find(p=>overlap(sweep,p))
      if(!valid(sweep) || !covered(sweep,floor) || holes.some(h=>overlap(h,sweep))) {
        errors.push('通路越界或跨洞 '+i+'/'+j)
      }
      if(obstacle) errors.push('通路受阻 '+i+'/'+j+' '+obstacle.id)
    }
  }
  function reached(r,name) {
    if(!ends.some(p=>p.x>=r.x0-eps && p.x<=r.x1+eps && p.z>=r.z0-eps && p.z<=r.z1+eps)) {
      errors.push('通路未到达 '+name)
    }
  }
  for(const {type,bounds} of plan.reserved) if(type==='entry' || type==='landing') reached(bounds,type)
  for(const room of plan.rooms) reached(room.door,room.name)
  for(const item of plan.items) reached(item.access,item.id)
}

export function audit(record,plan) {
  const errors=[]
  const story=record.stories.find(s=>s.level===plan.level)
  if(!story || !near(story.base,plan.base) || !near(story.top,plan.top)) return ['楼层标高不符']
  const {base,top}=story
  const upper=record.stories.find(s=>s.level===plan.level+1)
  const source=story.holes.length?story.holes:upper?.holes??[]
  const holes=plan.reserved.filter(r=>r.type==='stairs'||r.type==='lift').map(r=>r.bounds)
  const above=upper && plan.reserved.find(r=>r.type==='stairs')?.bounds
  const floor=[], structure=[], ids=new Set()
  for(const m of record.members) {
    ids.add(m.id)
    const p=box(m.id,...m.box)
    if((m.role==='slab'||m.role==='ground') && near(p.y1,base)) floor.push(p)
    if(p.y1>base+eps && p.y0<top-eps) structure.push(p)
  }
  floor.sort((a,b)=>a.z0-b.z0)
  const count=type=>plan.reserved.filter(r=>r.type===type).length
  if(count('entry')!==story.entrances.length) errors.push('入口预留数量不符')
  const downstairs=story.holes.some(h=>h.type==='stairs')
  if(count('landing')!==Number(downstairs)+Number(!!above)) errors.push('梯前预留数量不符')
  for(const h of source) {
    const opening=plan.reserved.find(r=>r.type===h.type)?.bounds
    if(!opening || !inside(opening,h) || (h.type==='lift' && !inside(h,opening))) errors.push('未预留洞口 '+h.type)
  }
  const parts=[], steps=[]
  const finishes=new Set()
  for(const p of plan.parts) {
    if(!p.id || ids.has(p.id)) errors.push('空或重复部件编号 '+p.id)
    ids.add(p.id)
    const q=box(p.id,p.x,p.y,p.z,p.width,p.height,p.depth)
    if(p.flooring) {
      if(!near(q.y0,base) || !near(q.y1,base+.02)) errors.push('地板饰面标高不符 '+p.id)
      finishes.add(q)
    }
    const plate=p.kind==='floor'
    const rail=p.kind==='rail' && above && inside(q,above)
    if(!valid(q) || !(q.y1>q.y0 && q.y0>=base-(plate?.18:0)-eps && q.y1<=top+(rail?1:0)+eps)) {
      errors.push('尺寸或标高异常 '+p.id)
    }
    if(p.kind==='step') steps.push(q)
    else if(rail) {
      if(!steps.some(s=>inside(q,s)&&q.y0>=s.y1-eps&&q.y1<=s.y1+1+eps)) errors.push('扶手越出踏步 '+p.id)
    }
    else if(plate) {
      if(!near(q.y1,base) || !story.holes.some(h=>h.type==='stairs' && inside(q,h)) ||
         holes.some(h=>overlap(h,q)) || floor.some(t=>overlap(t,q))) errors.push('梯前板越界 '+q.id)
      floor.push(q)
    } else {
      if(!covered(q,floor)) errors.push('部件越出板面 '+p.id)
      for(const r of plan.reserved) {
        if(r.type==='door' && (q.y0>=base+height+.02-eps || p.flooring)) continue
        if(overlap(q,r.bounds)) errors.push('侵入预留区 '+r.type+' '+p.id)
      }
    }
    for(const s of [structure,parts]) {
      const hit=s.find(t=>q.y0<t.y1-eps && q.y1>t.y0+eps && overlap(q,t))
      if(hit) errors.push('实体重叠 '+q.id+' '+hit.id)
    }
    parts.push(q)
  }
  floor.sort((a,b)=>a.z0-b.z0)
  for(const h of story.holes) {
    if(!covered(h,[...floor,...holes].sort((a,b)=>a.z0-b.z0))) errors.push('梯前板未补齐洞口')
  }
  checkSteps(steps,above,base,top,errors)
  const blocks=[...structure,...parts].filter(p=>p.y0<base+height+.02-eps && p.y1>base+eps && !finishes.has(p))
  const furniture=plan.items.map(({bounds,id})=>({...bounds,id}))
  for(const {id,bounds,access} of plan.items) {
    const pieces=parts.filter(p=>p.id.startsWith(id+'/'))
    const finish=[...finishes].find(p=>inside(bounds,p))
    if(!pieces.length || !finish || !near(Math.min(...pieces.map(p=>p.y0)),finish.y1) || pieces.some(p=>!inside(p,bounds))) {
      errors.push('家具部件缺失、离地或超出占地 '+id)
    }
    if(!valid(bounds) || !covered(bounds,floor) || plan.reserved.some(r=>overlap(bounds,r.bounds))) {
      errors.push('家具占地越界或侵入预留区 '+id)
    }
    if(furniture.some(p=>p.id!==id && overlap(bounds,p))) errors.push('家具占地重叠 '+id)
    if(!valid(access) || !covered(access,floor) || holes.some(h=>overlap(h,access)) ||
       blocks.some(p=>overlap(access,p)) || furniture.some(p=>overlap(access,p))) {
      errors.push('家具正面净空不足 '+id)
    }
  }
  checkRoutes(plan,floor,[...blocks,...furniture],holes,errors)
  return errors
}
