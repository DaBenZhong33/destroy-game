import {components} from './grid.mjs'

const strength={glass:.1,wood:.4,metal:3,concrete:1}

// A deterministic impact partition. Only disconnected face components become bodies.
export function fracture(cells,p,contacts,opts){
  const active=contacts.filter(a=>a.speed>opts.threshold)
  if(!active.length)return [cells]
  const resistance=cells.reduce((s,c)=>s+(strength[c.material]??1),0)/cells.length
  const energy=active.reduce((s,a)=>s+a.speed**2-opts.threshold**2,0)/active.length
  const intensity=energy/(resistance*opts.resistance)
  const count=Math.min(opts.budget,Math.floor(cells.length*intensity*opts.sensitivity/180000))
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
  // Propagate farther through the structure as impact energy rises.
  const reach=Math.min(1,Math.sqrt(intensity)/11)
  while(sites.length<count){
    const c=cells[Math.floor(random()*cells.length)]
    const origin=active[sites.length%active.length]
    sites.push({x:c.x,y:c.y*reach+(origin.y/p-.5)*(1-reach),z:c.z,cells:[]})
  }
  for(const c of cells){
    let best=Infinity,chosen
    for(const site of sites){
      const d=(c.x-site.x)**2+(c.y-site.y)**2+(c.z-site.z)**2
      if(d<best){best=d;chosen=site}
    }
    chosen.cells.push(c)
  }
  return sites.flatMap(site=>components(site.cells))
}
