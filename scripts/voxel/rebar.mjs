import {fracture} from './fracture.mjs'
import {assertPitch,pitch} from './pitch.mjs'

const axes=['x','y','z']
const key=(x,y,z)=>[x,y,z].join(',')
const structural=new Set(['column','beam','wall','slab','roof'])
const slabLayer=Math.round(.2/pitch),slabSpacing=Math.round(1/pitch)
const wallLayer=Math.round(1.2/pitch),wallSpacing=Math.round(1.6/pitch)

function isStructural(c){
  return c.material==='concrete'&&structural.has(c.role)
}

function mask(c){
  if(!isStructural(c))return 0
  if(c.role==='column'||c.role==='beam')return 7
  if(c.role==='slab'||c.role==='roof'){
    if(c.y%slabLayer!==0)return 0
    return (c.z%slabSpacing===0?1:0)|(c.x%slabSpacing===0?4:0)
  }
  return (c.y%wallLayer===0?5:0)|(c.x%wallSpacing===0||c.z%wallSpacing===0?2:0)
}

export function buildRebar(cells,p){
  assertPitch(p)
  const grid=new Map(cells.map(c=>[key(c.x,c.y,c.z),c]))
  const seen=new Set()
  const bars=[]
  for(const c of cells){
    const bits=mask(c)
    for(let axis=0;axis<3;axis++){
      const bit=1<<axis
      const id=key(c.x,c.y,c.z)+':'+axis
      if(!(bits&bit)||seen.has(id))continue
      const line=[]
      let current=c
      while(current&&mask(current)&bit){
        const currentId=key(current.x,current.y,current.z)+':'+axis
        if(seen.has(currentId))break
        seen.add(currentId)
        line.push(current)
        const next=[current.x,current.y,current.z]
        next[axis]++
        current=grid.get(key(...next))
      }
      if(line.length>1)bars.push({
        id:'rebar/'+bars.length,axis:axes[axis],cells:line,
        strength:line.length*p*7.5,exposed:false,broken:false
      })
    }
  }
  return bars
}

export function spallConcrete(cells,p,contacts,rule={}){
  const bars=buildRebar(cells,p)
  const active=contacts.filter(c=>c.speed>(rule.threshold??9))
  if(!active.length)return {parts:[cells],bars,exposed:[],broken:[]}
  let parts=fracture(cells,p,active,{...rule,rebar:false})
  if(parts.length===1){
    const hit=active.reduce((a,b)=>a.speed>b.speed?a:b)
    const spans=['x','y','z'].map(axis=>{
      const values=cells.map(c=>c[axis])
      return Math.max(...values)-Math.min(...values)
    })
    const axis=['x','y','z'][spans.indexOf(Math.max(...spans))]
    const cut=Math.round(hit[axis]/p-.5)
    const left=cells.filter(c=>c[axis]<=cut)
    const right=cells.filter(c=>c[axis]>cut)
    if(left.length&&right.length)parts=[left,right]
  }
  const owner=new Map()
  parts.forEach((part,index)=>part.forEach(c=>owner.set(c,index)))
  const exposed=[],broken=[]
  for(const bar of bars){
    const groups=new Set(bar.cells.map(c=>owner.get(c)))
    if(groups.size>1)bar.exposed=true,exposed.push(bar.id)
    const hit=active.some(point=>bar.cells.some(c=>
      ((c.x+.5)*p-point.x)**2+((c.y+.5)*p-point.y)**2+
      ((c.z+.5)*p-point.z)**2<1.5**2&&point.speed>(rule.rebarThreshold??24)))
    if(hit)bar.broken=true,broken.push(bar.id)
  }
  return {parts,bars,exposed,broken}
}

export function inspectRebar(cells,parts,p,contacts,rule={}){
  const bars=buildRebar(cells,p)
  const owner=new Map()
  parts.forEach((part,index)=>part.forEach(c=>owner.set(c,index)))
  const exposed=[],broken=[]
  for(const bar of bars){
    const groups=new Set(bar.cells.map(c=>owner.get(c)))
    if(groups.size>1)exposed.push(bar.id)
    if(contacts.some(point=>point.speed>(rule.rebarThreshold??24)&&
      bar.cells.some(c=>((c.x+.5)*p-point.x)**2+
      ((c.y+.5)*p-point.y)**2+((c.z+.5)*p-point.z)**2<1.5**2)))broken.push(bar.id)
  }
  return {bars,exposed,broken}
}
