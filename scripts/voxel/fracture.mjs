import {components} from './grid.mjs'

const strength={glass:.15,wood:.45,brick:.8,metal:3,concrete:1}

// A deterministic impact partition. Only disconnected face components become bodies.
export function fracture(cells,p,contacts,opts){
  const active=contacts.filter(a=>a.speed>opts.threshold)
  if(!active.length)return [cells]
  const near=[],far=[]
  let energy=0
  for(const c of cells){
    const resistance=(strength[c.material]??1)*opts.resistance
    let local=0
    for(const a of active){
      const d2=((c.x+.5)*p-a.x)**2+((c.y+.5)*p-a.y)**2+((c.z+.5)*p-a.z)**2
      const excess=(a.speed**2-opts.threshold**2)*opts.sensitivity/resistance
      if(d2<excess*1.56)local=Math.max(local,excess)
    }
    if(local){near.push(c);energy+=local}
    else far.push(c)
  }
  const count=Math.min(opts.budget,energy<2500?1:2+Math.floor(energy/125000))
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
  return [...components(far),...sites.flatMap(site=>components(site.cells))]
}
