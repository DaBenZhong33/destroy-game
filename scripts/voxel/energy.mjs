export const heights=[1,2.6,5,10,20,50,100]
export const defaults={height:10,threshold:7,glassThreshold:2.4,rebarThreshold:24,sensitivity:.4,budget:45,zones:8,cooldown:.2,resistance:1,damage:true,rebar:true}
const strength={glass:.1,wood:.4,brick:.8,concrete:1,metal:3}

// The first point is nearest the projected COM. Spread the rest over the footprint.
export function regions(points,center,count){
  const sq=(a,b)=>(a.x-b.x)**2+(a.z-b.z)**2
  const chosen=[]
  for(const point of points)point.distance=-sq(point,center)
  while(chosen.length<count && points.length){
    const next=points.reduce((a,b)=>a.distance>=b.distance?a:b)
    if(chosen.length && next.distance<.25)break
    chosen.push(next)
    for(const pt of points)pt.distance=chosen.length===1?sq(pt,next):Math.min(pt.distance,sq(pt,next))
  }
  return chosen
}

export function erode(cells,p,points,massRatio,opts){
  const active=points.filter(pt=>pt.speed>opts.threshold)
  if(!active.length)return cells
  const radii=new Map()
  return cells.filter(c=>{
    const resistance=(strength[c.material]??1)*opts.resistance
    if(!radii.has(resistance)){
      // Each point receives only its share of the body's mass. Volume scales with energy.
      radii.set(resistance,active.map(pt=>{
        const ratio=massRatio/active.length*(pt.speed/7.14)**2/resistance
        return Math.min(opts.limit,opts.radius*Math.cbrt(ratio))**2
      }))
    }
    const r=radii.get(resistance)
    for(let i=0;i<active.length;i++){
      const a=active[i]
      if(((c.x+.5)*p-a.x)**2+((c.y+.5)*p-a.y)**2+((c.z+.5)*p-a.z)**2<=r[i])return false
    }
    return true
  })
}
