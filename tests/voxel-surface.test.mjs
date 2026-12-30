import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import {pitch} from '../scripts/voxel/pitch.mjs'
import {exteriorMesh} from '../scripts/voxel/surface.mjs'

const material=new T.MeshLambertMaterial({vertexColors:true})
const cell=(x,y,z,color=0x76913a)=>({x,y,z,color})

// 从实际三角形反推格心和朝向，不依赖实例排列或压缩方式。
function verify(cells,expected){
  const mesh=exteriorMesh(cells,pitch,material)
  assert.equal(mesh.material,material)
  assert.equal(mesh.count,expected)
  mesh.updateMatrixWorld()
  const {position,normal}=mesh.geometry.attributes
  const faces=new Set()
  for(let i=0;i<mesh.count;i++){
    const matrix=new T.Matrix4()
    mesh.getMatrixAt(i,matrix)
    matrix.premultiply(mesh.matrixWorld)
    const vertices=Array.from(mesh.geometry.index.array,j=>
      new T.Vector3().fromBufferAttribute(position,j).applyMatrix4(matrix).divideScalar(pitch))
    const n=new T.Vector3().fromBufferAttribute(normal,0).transformDirection(matrix)
    for(const j of [0,3]){
      const tri=new T.Triangle(...vertices.slice(j,j+3))
      assert.ok(tri.getNormal(new T.Vector3()).distanceTo(n)<1e-8)
      assert.ok(Math.abs(tri.getArea()-.5)<1e-8)
    }
    const center=new T.Box3().setFromPoints(vertices).getCenter(new T.Vector3())
    const origin=center.addScaledVector(n,-.5).addScalar(-.5)
    const c=cells.find(c=>origin.distanceTo(c)<1e-8)
    assert.ok(c)
    assert.ok(!cells.some(other=>origin.clone().add(n).distanceTo(other)<1e-8))
    faces.add([c.x,c.y,c.z,n.x,n.y,n.z].join(','))
    const color=new T.Color()
    mesh.getColorAt(i,color)
    const tint=new T.Color(c.color).multiplyScalar(.94+.09*Math.sin(c.x*12.3+c.y*4.7+c.z*7.2))
    assert.deepEqual(color.toArray(),tint.toArray().map(Math.fround))
  }
  assert.equal(faces.size,expected)
}

test('相邻异色格只删共享面，负坐标行尾与下一行不误连',()=>{
  verify([cell(-2,-3,-1),cell(-1,-3,-1,0xff0000),cell(-2,-2,-1,0x0011aa)],14)
})

test('贯穿洞保留四壁，内部空腔保留六个朝内的面',()=>{
  const cells=[]
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){
    if(x||y||z)cells.push(cell(x,y,z))
  }
  verify(cells,60)
  verify(cells.filter(c=>c.z===0),32)
})

test('稀疏碎块跨越有符号整数边界时不回绕',()=>{
  for(const span of [255,256,65535,65536]){
    verify([cell(-40000,1,-1),cell(-39999,1,-1),cell(-40001+span,1,-1)],16)
  }
})

test('实心大块只提交表面三角形，实例缓冲小于原逐格立方体',()=>{
  const cells=[]
  for(let x=0;x<20;x++)for(let y=0;y<20;y++)for(let z=0;z<20;z++)cells.push(cell(x,y,z))
  const mesh=exteriorMesh(cells,pitch,material)
  assert.equal(mesh.count*mesh.geometry.index.count/3,6*20*20*2)
  assert.ok(mesh.instanceMatrix.array.byteLength+mesh.instanceColor.array.byteLength<cells.length*76)
})
