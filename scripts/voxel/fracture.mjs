import {components,gridKey as key} from './grid.mjs'
import {pitch,assertPitch} from './pitch.mjs'

const strength={glass:.15,wood:.45,brick:.8,metal:3,concrete:1}

// 配筋间距按米计算，保留样楼的简化布置。
const slab=Math.round(1/pitch),horizontal=Math.round(1.2/pitch),vertical=Math.round(1.6/pitch)
function bars(c){
  if(c.material!=='concrete')return 0
  if(c.role==='column'||c.role==='beam')return 7
  if(c.role==='slab'||c.role==='roof')return (c.z%slab===0?1:0)|(c.x%slab===0?4:0)
  if(c.role==='wall')return (c.y%horizontal===0?5:0)|(c.x%vertical===0||c.z%vertical===0?2:0)
  return 0
}

export function bridge(parts,p,contacts,opts){
  assertPitch(p)
  const parent=parts.map((_,i)=>i)
  function root(i){
    while(i!==parent[i])i=parent[i]=parent[parent[i]]
    return i
  }
  const owners=new Map()
  for(const [i,part] of parts.entries())for(const c of part){
    const mask=bars(c)
    if(mask)owners.set(key(c.x,c.y,c.z),{i,c,mask})
  }
  for(const {i,c,mask} of owners.values()){
    for(const axis of [1,2,4]){
      if(!(mask&axis))continue
      const b=owners.get(key(c.x+Number(axis===1),c.y+Number(axis===2),c.z+Number(axis===4)))
      if(!b||!(b.mask&axis)||root(i)===root(b.i))continue
      const x=(c.x+b.c.x+1)*p/2,y=(c.y+b.c.y+1)*p/2,z=(c.z+b.c.z+1)*p/2
      const broken=contacts.some(a=>a.speed**2*opts.sensitivity>
        opts.resistance*(8**2+.8*((x-a.x)**2+(y-a.y)**2+(z-a.z)**2)))
      if(!broken)parent[root(i)]=root(b.i)
    }
  }
  const joined=new Map()
  for(const [i,part] of parts.entries()){
    const id=root(i)
    if(!joined.has(id))joined.set(id,[])
    for(const c of part)joined.get(id).push(c)
  }
  return [...joined.values()]
}

export function fracture(cells,p,contacts,opts){
  assertPitch(p)
  const active=contacts.filter(a=>a.speed>opts.threshold)
  if(!active.length)return [cells]
  const near=[],far=[]
  const byMaterial=new Map()
  let energy=0
  for(const c of cells){
    let loads=byMaterial.get(c.material)
    if(!loads){
      const resistance=(strength[c.material]??1)*opts.resistance
      loads=active.map(a=>(a.speed**2-opts.threshold**2)*opts.sensitivity/resistance)
      byMaterial.set(c.material,loads)
    }
    const x=(c.x+.5)*p,y=(c.y+.5)*p,z=(c.z+.5)*p
    let local=0
    for(let i=0;i<active.length;i++){
      const excess=loads[i]
      if(excess<=local)continue
      const a=active[i]
      if((x-a.x)**2+(y-a.y)**2+(z-a.z)**2<excess*1.56)local=excess
    }
    if(local){near.push(c);energy+=local}
    else far.push(c)
  }
  // 按受损体积积分，细分网格不会凭空增加撞击能量。
  energy*=p**3
  const count=Math.min(opts.budget,energy<20?1:2+Math.floor(energy/1000))
  if(count<2)return [cells]
  let seed=9173
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/2**32
  }
  const sites=[]
  for(const contact of active.slice(0,Math.min(count,Math.ceil(count/3)))){
    sites.push({x:contact.x/p-.5,y:contact.y/p-.5,z:contact.z/p-.5,cells:[]})
  }
  // Sample fracture seeds only inside the affected material.
  while(sites.length<count){
    const c=near[Math.floor(random()*near.length)]
    sites.push({x:c.x,y:c.y,z:c.z,cells:[]})
  }
  for(const c of near){
    let best=Infinity,chosen
    for(const site of sites){
      const d=(c.x-site.x)**2+(c.y-site.y)**2+(c.z-site.z)**2
      if(d<best){best=d;chosen=site}
    }
    chosen.cells.push(c)
  }
  const parts=[...components(far),...sites.flatMap(site=>components(site.cells))]
  return opts.rebar?bridge(parts,p,active,opts):parts
}
