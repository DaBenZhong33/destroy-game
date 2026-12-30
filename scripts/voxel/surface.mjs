import * as T from 'three'

// 每轴负、正两个方向。用两条切向轴和法向轴将单位平面旋到格面上。
const directions=[
  [-1,0,0],[1,0,0],[0,-1,0],[0,1,0],[0,0,-1],[0,0,1]
]
const rotations=directions.map(([x,y,z],i)=>{
  const axis=i>>1,positive=i&1
  const m=new Int8Array(16)
  m[(axis+(positive?1:2))%3]=1
  m[4+(axis+(positive?2:1))%3]=1
  m[8+axis]=positive?1:-1
  m[12]=Math.max(0,x)
  m[13]=Math.max(0,y)
  m[14]=Math.max(0,z)
  m[15]=1
  return m
})

function faceMasks(cells,min,size,masks){
  // 包围盒外留一格空边，避免行尾和下一行的首格误连。
  const row=size.x+2,layer=row*(size.y+2),volume=layer*(size.z+2)
  const offsets=[-1,1,-row,row,-layer,layer]
  const key=({x,y,z})=>x-min.x+1+(y-min.y+1)*row+(z-min.z+1)*layer
  let count=0
  if(volume<=Math.min(32*1024*1024,cells.length*128)){
    const occupied=new Uint8Array(volume)
    for(const c of cells)occupied[key(c)]=1
    for(let i=0;i<cells.length;i++){
      const k=key(cells[i])
      for(let d=0;d<6;d++)if(!occupied[k+offsets[d]]){
        masks[i]|=1<<d
        count++
      }
    }
  }else{
    // 跨距过大的稀疏碎块不分配整个包围盒，也不假定坐标位数。
    const occupied=new Set()
    for(const {x,y,z} of cells)occupied.add(`${x},${y},${z}`)
    for(let i=0;i<cells.length;i++){
      const {x,y,z}=cells[i]
      for(let d=0;d<6;d++){
        const [dx,dy,dz]=directions[d]
        if(!occupied.has(`${x+dx},${y+dy},${z+dz}`)){
          masks[i]|=1<<d
          count++
        }
      }
    }
  }
  return count
}

export function exteriorMesh(cells,p,material){
  const bounds=new T.Box3()
  for(const c of cells)bounds.expandByPoint(c)
  bounds.max.addScalar(1)
  const size=bounds.getSize(new T.Vector3())
  const origin=bounds.getCenter(new T.Vector3()).ceil()
  const masks=new Uint8Array(cells.length)
  const count=faceMasks(cells,bounds.min,size,masks)
  const plane=new T.PlaneGeometry(1,1).translate(.5,.5,0)
  plane.setAttribute('color',new T.BufferAttribute(new Uint8Array(12).fill(1),3))
  // 半精度浮点可精确表达居中后 ±2048 内的整数。矩阵属性不能直接用整数缓冲。
  const span=Math.max(size.x,size.y,size.z)
  const Storage=span<=4096&&typeof Float16Array!=='undefined'?Float16Array:Float32Array
  const matrices=new Storage(count*16),colors=new Float32Array(count*3)
  const mesh=new T.InstancedMesh(plane,material,0)
  mesh.instanceMatrix=new T.InstancedBufferAttribute(matrices,16)
  mesh.instanceColor=new T.InstancedBufferAttribute(colors,3)
  mesh.count=count
  mesh.position.copy(origin).multiplyScalar(p)
  mesh.scale.setScalar(p)
  mesh.boundingBox=bounds.translate(origin.clone().negate())
  mesh.boundingSphere=bounds.getBoundingSphere(new T.Sphere())
  const tint=new T.Color()
  let face=0
  for(let i=0;i<cells.length;i++){
    if(!masks[i])continue
    const {x,y,z,color}=cells[i]
    tint.setHex(color).multiplyScalar(.94+.09*Math.sin(x*12.3+y*4.7+z*7.2))
    for(let d=0;d<6;d++)if(masks[i]&(1<<d)){
      const k=face*16
      matrices.set(rotations[d],k)
      matrices[k+12]+=x-origin.x
      matrices[k+13]+=y-origin.y
      matrices[k+14]+=z-origin.z
      tint.toArray(colors,face*3)
      face++
    }
  }
  return mesh
}
