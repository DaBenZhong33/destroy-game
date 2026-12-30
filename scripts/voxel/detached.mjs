import {components} from './grid.mjs'
import {fracture} from './fracture.mjs'
import {grainAxis,splitBrick,splitMaterial,thresholds} from './materials.mjs'
import {spallConcrete} from './rebar.mjs'
import {pitch,assertPitch} from './pitch.mjs'

export const glassDepth=.024/pitch

export function samplePane(){
  const width=Math.round(1.6/pitch),height=Math.round(1.2/pitch)
  return Array.from({length:width*height},(_,i)=>({
    x:i%width-width/2,y:Math.floor(i/width),z:0,role:'window',material:'glass',color:0x82becd
  }))
}

// A newly detached pane must not inherit the cooldown of its former frame.
export function materialRule(cells,opts,parent){
  const material=cells[0].material
  const pure=cells.every(c=>c.material===material)
  if(pure&&material==='glass'){
    const axis=parent?.glass?parent.axis:['z','x'].find(k=>cells.every(c=>c[k]===cells[0][k]))
    return {glass:true,axis,threshold:(opts.glassThreshold??2.4)*Math.sqrt(opts.resistance),cooldown:0}
  }
  const reinforced=material==='concrete'&&opts.rebar&&cells.some(c=>
    ['column','beam','wall','slab','roof'].includes(c.role))
  if(pure&&!reinforced&&Object.hasOwn(thresholds,material)){
    const grain=material==='wood'?(parent?.grain??grainAxis(cells)):undefined
    const threshold=(opts.materialThreshold??thresholds[material])*Math.sqrt(opts.resistance)
    if(material==='brick')return {kind:material,glass:false,threshold,cooldown:opts.cooldown,
      broken:parent?.broken??new Map(),brickStrength:opts.brickStrength??2.5}
    return {kind:material,glass:false,grain,threshold,cooldown:opts.cooldown}
  }
  return {glass:false,threshold:opts.threshold,cooldown:opts.cooldown}
}

function distance(c,point,p){
  return ((c.x+.5)*p-point.x)**2+((c.y+.5)*p-point.y)**2+((c.z+.5)*p-point.z)**2
}

// Start at the impact cell, then distribute fracture sites across the pane.
// Splitting a region by face connectivity preserves every original material cell.
function shatter(cells,p,hit,rule){
  const target=Math.min(64,cells.length,Math.max(2,Math.ceil(cells.length/Math.max(3,10*rule.threshold/hit.speed))))
  const nearest=cells.reduce((a,b)=>distance(a,hit,p)<distance(b,hit,p)?a:b)
  const squares=cells.map(()=>Infinity),owners=cells.map(()=>0)
  const groups=Array.from({length:target},()=>[])
  let site=nearest
  for(let i=0;i<target;i++){
    let farthest=0
    for(let j=0;j<cells.length;j++){
      const c=cells[j]
      const d=(site.x-c.x)**2+(site.y-c.y)**2+(site.z-c.z)**2
      if(d<squares[j]){
        squares[j]=d
        owners[j]=i
      }
      if(squares[j]>squares[farthest])farthest=j
    }
    site=cells[farthest]
  }
  cells.forEach((c,i)=>groups[owners[i]].push(c))
  return groups.flatMap(components)
}

export function damageParts(cells,p,contacts,opts,rule){
  assertPitch(p)
  if(!opts.damage||cells.length<2||!contacts.length)return [cells]
  if(!rule.glass&&!rule.kind){
    if(opts.kind==='rebarConcrete'&&cells.every(c=>c.material==='concrete'))
      return spallConcrete(cells,p,contacts,{...opts,rebarThreshold:opts.rebarThreshold}).parts
    return fracture(cells,p,contacts,opts)
  }
  if(rule.kind==='brick')return splitBrick(cells,p,contacts,rule)
  const hit=contacts.reduce((a,b)=>a.speed>b.speed?a:b)
  if(rule.kind)return splitMaterial(cells,p,hit,rule)
  return hit.speed>rule.threshold?shatter(cells,p,hit,rule):[cells]
}
