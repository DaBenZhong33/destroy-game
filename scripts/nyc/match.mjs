import {json} from './io.mjs'
import {photos} from './photos.mjs'
import {city} from './sites.mjs'
import {streetFrame} from './projection.mjs'

const frame=streetFrame(city.metadata)
const sites=json('data/nyc/sites.json')
export const poses=json('data/nyc/poses.json')
const radians=Math.PI/180
const walls=city.buildings.flatMap(b=>{
  const faces=sites.find(s=>s.key===b.id)?.faces??{}
  return b.rings.flatMap((ring,j)=>ring.slice(1).map(([a,c],i)=>{
    const [x,z]=ring[i]
    const id=j===0 && Object.keys(faces).find(name=>faces[name].includes(i))
    return {x,z,dx:a-x,dz:c-z,height:b.height,face:b.id+'/'+(id||'背面')}
  }))
})

// 相机局部偏航从街轴北向顺时针，仰角向上。与每条竖直墙片相交，先遇到的墙面遮住后方。
export function firstWall(pose,[w,h],[u,v]) {
  const [x,z,heading,pitch,hfov]=pose
  const a=heading*radians,b=pitch*radians
  const f=w*.5/Math.tan(hfov*radians/2)
  const up=h*.5-v,right=u-w*.5
  const forward=f*Math.cos(b)-up*Math.sin(b)
  const rx=forward*Math.sin(a)+right*Math.cos(a), rz=-forward*Math.cos(a)+right*Math.sin(a)
  const ry=f*Math.sin(b)+up*Math.cos(b)
  let best=Infinity,result=null
  for (const wall of walls) {
    const {dx,dz}=wall
    const det=rx*dz-rz*dx
    if(Math.abs(det)<1e-9)continue
    const ax=wall.x-x,az=wall.z-z
    const t=(ax*dz-az*dx)/det,s=(ax*rz-az*rx)/det
    if(t<=0 || t>=best || s<0 || s>1)continue
    const y=1.6+t*ry
    if(y<0 || y>wall.height)continue
    best=t
    result=wall.face
  }
  return result
}

export function predict(tag,point) {
  const {size,lonLat,heading}=photos[tag]
  const pose=poses[tag]
  const raw=lonLat && heading!==null ?
    firstWall([...frame.project(lonLat),heading-frame.rotationDegrees,...pose.slice(3)],size,point) : undefined
  const hit=firstWall(pose,size,point)
  return {raw,hit}
}
