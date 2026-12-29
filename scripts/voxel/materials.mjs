import {components} from './grid.mjs'

// Experimental normal speed in m/s, not measured material properties.
export const thresholds={wood:5.5,brick:6.5,concrete:9}

function brickKey(c){
  const row=Math.floor(c.y/2)
  return c.brickId??[row,Math.floor((c.x+6+(row%2)*2)/4),Math.floor((c.z+1)/2)].join(',')
}

export function sampleMaterial(kind){
  if(!Object.hasOwn(thresholds,kind))throw Error('Unknown material: '+kind)
  const cells=[]
  for(let x=-6;x<6;x++)for(let y=0;y<8;y++)for(let z=-1;z<=0;z++){
    const c={x,y,z,material:kind,role:'sample',color:0xa5a7a4}
    if(kind==='wood'){
      c.grain='x'
      c.color=[0xc4854c,0xd69458,0xc18142,0xe1a465][y%4]
    }
    if(kind==='brick'){
      c.brickId=brickKey(c)
      const [row,col]=c.brickId.split(',').map(Number)
      c.color=[0xb95738,0xad5038,0xc36346,0xb64d32][(row+col)%4]
    }
    cells.push(c)
  }
  return cells
}

const axes=['x','y','z']
const extent=(cells,k)=>cells.reduce(([lo,hi],c)=>[Math.min(lo,c[k]),Math.max(hi,c[k])],[Infinity,-Infinity])
export function grainAxis(cells){
  if(cells[0].grain)return cells[0].grain
  const span=axes.map(k=>{const [lo,hi]=extent(cells,k);return hi-lo})
  return axes[span.indexOf(Math.max(...span))]
}

// Split across the widest transverse dimension. Never sever a continuous fibre.
function splitWood(cells,p,point,ratio,grain){
  const sides=axes.filter(k=>k!==grain).map(k=>{
    const [lo,hi]=extent(cells,k)
    return {k,lo,width:hi-lo+1}
  })
  const {k,lo,width}=sides.sort((a,b)=>b.width-a.width)[0]
  if(width===1)return [cells]
  const n=Math.min(width,1+Math.floor(ratio**1.4))
  const first=Math.min(width-1,Math.max(0,Math.floor(point[k]/p)-lo))
  const cuts=[]
  for(let i=1;i<n;i++){
    const f=i/n
    const offset=Math.round(.75*width*f+.25*first)
    cuts.push(Math.min(width-n+i,Math.max((cuts.at(-1)??0)+1,offset)))
  }
  const strips=Array.from({length:n},()=>[])
  for(const c of cells){
    const i=cuts.findIndex(b=>c[k]-lo<b)
    strips.at(i).push(c)
  }
  return strips.flatMap(components)
}

function dist2(c,p,hit){
  return axes.reduce((d,k)=>d+((c[k]+.5)*p-hit[k])**2,0)
}

// Mortar releases whole bricks. Remote masonry stays bonded.
function bricks(cells,p,point,ratio){
  const radius=p*(1+3*(ratio-1))
  const units=new Map()
  for(const c of cells){
    const id=brickKey(c)
    if(!units.has(id))units.set(id,[])
    units.get(id).push(c)
  }
  const intact=[],out=[]
  for(const unit of units.values()){
    if(unit.some(c=>dist2(c,p,point)<=radius**2))out.push(...components(unit))
    else intact.push(...unit)
  }
  return [...components(intact),...out]
}

// A shallow, rough spall plus a connected core. Bound the number of chip seeds.
function spall(cells,p,point,ratio){
  const chips=[],core=[]
  const radius=p*(1.6+2.8*(ratio-1))
  for(const c of cells){
    const rough=1+.16*Math.sin(13*c.x+7*c.y+3*c.z)
    if(dist2(c,p,point)<(radius*rough)**2)chips.push(c)
    else core.push(c)
  }
  const parts=components(core)
  const seeds=chips.slice(0,1)
  while(seeds.length<Math.min(12,Math.ceil(chips.length/10))){
    let farthest=0,next
    for(const c of chips){
      const d=Math.min(...seeds.map(s=>(s.x-c.x)**2+(s.y-c.y)**2+(s.z-c.z)**2))
      if(d>farthest){farthest=d;next=c}
    }
    seeds.push(next)
  }
  const shards=seeds.map(()=>[])
  for(const c of chips){
    const distances=seeds.map(s=>(s.x-c.x)**2+(s.y-c.y)**2+(s.z-c.z)**2)
    shards[distances.indexOf(Math.min(...distances))].push(c)
  }
  return [...parts,...shards.flatMap(components)]
}

export function splitMaterial(cells,p,point,rule){
  const ratio=point.speed/rule.threshold
  if(ratio<=1)return [cells]
  if(rule.kind==='wood')return splitWood(cells,p,point,ratio,rule.grain)
  if(rule.kind==='brick')return bricks(cells,p,point,ratio)
  return spall(cells,p,point,ratio)
}
