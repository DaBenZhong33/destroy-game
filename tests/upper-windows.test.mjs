import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {build} from 'esbuild'
import {Matrix4,Raycaster,Scene,Texture,Vector3} from 'three/webgpu'
import {city as source} from '../scripts/nyc/sites.mjs'
import {sampleDistrict,shopTop} from '../src/game/city/sample.ts'
import {sampleFacade} from '../src/game/city/sampleFacade.ts'
import {structureRecord} from '../src/game/city/structureRecord.ts'
import {sampleScene,customScene,walkupScene} from '../src/game/city/types.ts'
import {Blocks} from '../src/game/assets/facadeGeometry.ts'
import {frontage,StreetFront} from '../src/game/world/frontage.ts'
import {cast} from '../src/game/destruction/damage.ts'
import {carve} from '../src/game/destruction/fracture.ts'

const glassName='透明建筑玻璃'
const empty=new Set()
const {city,plans}=sampleDistrict(source)
const upper=p=>p.role==='window' && p.y-p.height/2>=shopTop
const facadeNames=new Set([glassName,'立面构件','门窗与店招','建筑轮廓与屋面','周边楼房切口'])

function assertGlass(material,limit=.4,geometry) {
  assert.equal(material.transparent,true)
  const color=geometry?.getAttribute('color')
  const alpha=material.opacity*(material.vertexColors && color?.itemSize===4 ? color.getW(0):1)
  assert(alpha>0 && alpha<limit)
  assert.equal(material.depthWrite,false)
  assert.equal(material.map,null,'玻璃不得保留假室内图')
}

function rendered(scene,p,along=0) {
  const horizontal=p.width>p.depth
  const origin=new Vector3(p.x,p.y,p.z),direction=new Vector3()
  origin[horizontal?'x':'z']+=along
  origin[horizontal?'z':'x']+=.1
  direction[horizontal?'z':'x']=-1
  const hits=new Raycaster(origin,direction,0,.2).intersectObjects(
    scene.children.filter(mesh=>facadeNames.has(mesh.name)),true)
  return [...new Map(hits.map(hit=>[hit.object.uuid+'/'+hit.instanceId,hit])).values()]
}

function fixture(endpoints,legacy=false) {
  const layer=frontage(),scene=new Scene(),fixed=new Blocks()
  const f=new StreetFront(fixed,...endpoints,'b-test',layer,12)
  if(legacy)f.panel(2,5.5,.023,1.2,1.8,0)
  else f.window(2,5.5,.023,1.2,1.8)
  const result=layer.finish(scene,new Texture(),new Texture())
  const missing=new Set(),remnants=new Map()
  const sync=()=>{result.syncFronts({missing,remnants});scene.updateMatrixWorld()}
  sync()
  return {scene,openings:f.openings,...result,missing,remnants,sync}
}

test('楼上窗：四个朝向保留原实体与开洞，透明窗切口和重建与命中一致',()=>{
  for(const endpoints of [[0,0,6,0],[6,0,0,0],[0,0,0,6],[0,6,0,0]]) {
    const old=fixture(endpoints,true),local=fixture(endpoints),p=local.fronts[0]
    assert.deepEqual(local.fronts,old.fronts,'换透明显示不能改变编号、颜色或实体盒子')
    assert.deepEqual(local.openings,old.openings)
    assert.equal(p.color,0x648292)
    assert.equal(Math.min(p.width,p.depth),.046)
    const hits=rendered(local.scene,p)
    assert.equal(hits.length,1,'不得叠加不透明底板或门窗贴片')
    assert.equal(hits[0].object.name,glassName)
    assertGlass(hits[0].object.material)
    const cross=p.width>p.depth?'z':'x',origin={x:p.x,y:p.y,z:p.z},direction={x:0,y:0,z:0}
    origin[cross]+=.1;direction[cross]=-1
    const hit=cast(local.fronts,empty,origin,direction,.2)
    assert.equal(hit.part,p)
    assert(Math.abs(hit.distance-hits[0].distance)<1e-6)
    local.remnants.set(p.id,carve(p,[{...hit.point,radius:.3}]))
    local.sync()
    assert.equal(rendered(local.scene,p).length,0,'凿穿后不得留下假窗面')
    assert.equal(cast(local.remnants.get(p.id),empty,origin,direction,.2),undefined)
    const rest=rendered(local.scene,p,.45)
    assert.equal(rest.length,1)
    assertGlass(rest[0].object.material)
    local.missing.add(p.id);local.sync()
    assert.equal(rendered(local.scene,p,.45).length,0)
    local.missing.clear();local.remnants.clear();local.sync()
    assert.equal(rendered(local.scene,p).length,1)
    assertGlass(rendered(local.scene,p)[0].object.material)
  }
})

function districtFacades(legacy=false) {
  const layer=frontage(),fixed=new Blocks(),scene=new Scene()
  const current=StreetFront.prototype.window
  // 仅把上层调用改回既有 panel；首层橱窗的显式颜色分支保持原透明机制。
  if(legacy) StreetFront.prototype.window=function(u,y,v,w,h,color) {
    if(color!==undefined)return current.call(this,u,y,v,w,h,color)
    return this.panel(u,y,v,w,h,0)
  }
  try {
    for(const building of city.buildings) if(plans.has(building.id))sampleFacade(fixed,layer,building,plans.get(building.id))
    const result=layer.finish(scene,new Texture(),new Texture())
    scene.updateMatrixWorld()
    return {scene,...result}
  } finally {StreetFront.prototype.window=current}
}

test('楼上窗：20栋全量新旧生成的部件、开洞墙体和支撑档案完全兼容',()=>{
  const old=districtFacades(true),current=districtFacades()
  assert.deepEqual(current.fronts,old.fronts)
  const windows=current.fronts.filter(upper)
  assert.equal(windows.length,[...plans.values()].reduce((sum,p)=>sum+
    p.fronts.reduce((n,f)=>n+f.rows.reduce((a,b)=>a+b,0),0),0))
  assert.equal(new Set(windows.map(p=>p.id.split('/')[1])).size,20)
  for(const building of city.buildings) {
    if(!plans.has(building.id))continue
    const prefix='front/'+building.id+'/'
    assert.deepEqual(structureRecord(building,plans.get(building.id),current.fronts.filter(p=>p.id.startsWith(prefix))),
      structureRecord(building,plans.get(building.id),old.fronts.filter(p=>p.id.startsWith(prefix))))
  }
  for(const pane of windows) {
    const hits=rendered(current.scene,pane)
    assert.equal(hits.length,1,pane.id+' 仍叠加了不透明底板或假窗片')
    assert.equal(hits[0].object.name,glassName,pane.id)
    assertGlass(hits[0].object.material)
  }
})

async function moduleFor(path) {
  const {outputFiles}=await build({entryPoints:[path],bundle:true,packages:'external',
    platform:'node',format:'cjs',write:false})
  const module={exports:{}}
  new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),module,module.exports)
  return module.exports
}

function canvasStub() {
  const saved={document:globalThis.document,window:globalThis.window,matchMedia:globalThis.matchMedia}
  const noop=()=>{}
  globalThis.document={createElement(){
    const canvas={getContext:()=>ctx}
    const ctx=new Proxy({canvas,createImageData:()=>({data:[]}),getImageData:()=>({data:[]}),
      createRadialGradient:()=>({addColorStop:noop}),createLinearGradient:()=>({addColorStop:noop})},
      {get:(target,key)=>target[key]??noop})
    return canvas
  }}
  globalThis.window={addEventListener:noop}
  globalThis.matchMedia=()=>({matches:true})
  return ()=>{for(const [key,value] of Object.entries(saved)) {
    if(value===undefined)delete globalThis[key];else globalThis[key]=value
  }}
}

test('楼上窗：默认、定制和一梯两户正式场景均装配全部透明上层窗',async()=>{
  const {sampleStreet}=await moduleFor('src/game/world/scenes.ts')
  const restore=canvasStub()
  try {
    let baseline
    for(const [layout,custom,walkup] of [[sampleScene,false,false],[customScene,true,false],[walkupScene,false,true]]) {
      const scene=new Scene(),{initial,facade}=sampleStreet(scene,custom,walkup)
      assert.equal(initial.city.layout,layout)
      const windows=facade.fronts.filter(upper)
      assert.equal(new Set(windows.map(p=>p.id.split('/')[1])).size,20)
      if(baseline)assert.deepEqual(windows,baseline)
      else baseline=windows
      const glass=scene.children.filter(mesh=>mesh.name===glassName)
      assert.equal(glass.length,1)
      assertGlass(glass[0].material)
      const boxes=[],matrix=new Matrix4()
      for(let i=0;i<glass[0].count;i++) {
        glass[0].getMatrixAt(i,matrix)
        boxes.push([matrix.elements[12],matrix.elements[13],matrix.elements[14],
          matrix.elements[0],matrix.elements[5],matrix.elements[10]])
      }
      assert.equal(boxes.length,facade.fronts.filter(p=>p.role==='window').length)
      for(const p of windows) {
        const values=[p.x,p.y,p.z,p.width,p.height,p.depth]
        assert.equal(boxes.filter(b=>b.every((v,i)=>Math.abs(v-values[i])<1e-5)).length,1,
          layout+' '+p.id+' 未且仅装配一片真实玻璃')
      }
    }
  } finally {restore()}
})

test('330336 窗间墙：脱落保留砖色和纹理，再断裂时各自跟随刚体，重建清理残影',async()=>{
  const {projection}=await moduleFor('src/game/rendering/changes.ts')
  const restore=canvasStub()
  try {
    const layer=frontage(),scene=new Scene(),brick=new Texture(),atlas=new Texture()
    const building=city.buildings.find(b=>b.id==='b330336-v1')
    sampleFacade(new Blocks(),layer,building,plans.get(building.id))
    const facade={...layer.finish(scene,atlas,brick),atlas,signs:new Map(),sync(){}}
    const wall=facade.fronts.find(p=>p.role==='wall' && p.material==='brick' && p.y>5 && p.width>2)
    const world={blueprint:{parts:facade.fronts},remnants:new Map(),missing:new Set(),
      debris:new Set(),ground:()=>0,surfaces:facade.fronts,surfaceRevision:1,generation:0}
    const view=projection(scene,world,facade),original=scene.getObjectByName('建筑轮廓与屋面')
    const group=scene.getObjectByName('脱落外墙')
    const face=()=>group.getObjectByName('建筑轮廓与屋面')
    const at=(attr,i)=>new Vector3().fromBufferAttribute(attr,i)
    const attributes=original.geometry.attributes
    const center=new Vector3(wall.x,wall.y,wall.z)
    let first=0
    while(first<attributes.position.count &&
      at(attributes.position,first).lerp(at(attributes.position,first+2),.5).distanceTo(center)>.15)first+=4
    assert(first<attributes.position.count)
    const corner=at(attributes.position,first),outward=at(attributes.normal,first)
    const left={boxes:[wall],matrix:new Matrix4(),level:0}
    world.debris.add(left);world.missing.add(wall.id);view.sync()
    assert.equal(at(attributes.position,first).length(),0,'原位贴片未撤下')
    assert.equal(scene.getObjectByName('体素残件'),undefined,'不能叠画纯色残件')
    const skin=face(),{position,normal,uv,color}=skin.geometry.attributes
    assert.equal(skin.material.map,brick)
    assert.deepEqual(uv.array,attributes.uv.array.slice(first*2,first*2+8))
    assert.deepEqual(color.array,attributes.color.array.slice(first*3,first*3+12))
    left.matrix.makeRotationY(.6).setPosition(2,-2,1)
    view.sync()
    assert.equal(face(),skin,'只移动时不重建动态批次')
    assert(at(position,0).distanceTo(corner.clone().applyMatrix4(left.matrix))<1e-5)
    assert(at(normal,0).distanceTo(outward.transformDirection(left.matrix))<1e-5)

    const half=side=>({...wall,width:wall.width/2,x:wall.x+side*wall.width/4})
    left.boxes=[half(-1)]
    const right={boxes:[half(1)],matrix:new Matrix4(),level:1}
    world.debris.add(right);view.sync()
    const split=face().geometry.attributes
    assert.equal(split.position.count,8)
    assert(Math.abs(split.uv.getX(1)-split.uv.getX(4))<1e-6,'分界处砖纹应连续')
    const a=at(split.position,0),b=at(split.position,4)
    right.matrix.makeTranslation(0,-3,0)
    view.sync()
    assert.deepEqual(at(split.position,0),a)
    assert(at(split.position,4).distanceTo(b.applyMatrix4(right.matrix))<1e-5)
    world.debris.clear();world.missing.clear();world.generation++;view.sync()
    assert.equal(group.children.length,0)
    assert.deepEqual(at(attributes.position,first),corner)
  } finally {restore()}
})

test('楼上窗：正式投影固定余料只绘一次，动态碎片透明且重建恢复原窗',async()=>{
  const {projection}=await moduleFor('src/game/rendering/changes.ts')
  const restore=canvasStub(),noop=()=>{}
  try {
    const local=fixture([0,0,6,0]),pane=local.fronts[0]
    const piece={...pane,width:.4,x:pane.x-.35}
    const world={blueprint:{parts:[pane]},remnants:new Map([[pane.id,[piece]]]),missing:new Set(),
      debris:new Set(),ground:()=>0,surfaces:[piece],surfaceRevision:1,generation:0}
    const facade={fronts:local.fronts,syncFronts:local.syncFronts,sync:noop,
      signs:new Map(),frontSigns:new Map(),atlas:new Texture()}
    const view=projection(local.scene,world,facade)
    const read=()=>{
      view.sync();local.scene.updateMatrixWorld()
      const result=[],matrix=new Matrix4()
      local.scene.traverse(mesh=>{
        if(!mesh.visible||!mesh.isInstancedMesh||![glassName,'体素残件'].includes(mesh.name))return
        for(let i=0;i<mesh.count;i++) {
          mesh.getMatrixAt(i,matrix)
          if(!matrix.elements[0])continue
          result.push({name:mesh.name,material:mesh.material,geometry:mesh.geometry,x:matrix.elements[12],y:matrix.elements[13],
            z:matrix.elements[14],width:matrix.elements[0]})
        }
      })
      return result
    }
    let shapes=read()
    assert.equal(shapes.length,1,'上层玻璃固定余料重复绘制')
    assert(Math.abs(shapes[0].x-piece.x)<1e-6)
    assertGlass(shapes[0].material)
    const rubble={boxes:[piece],matrix:new Matrix4().makeTranslation(2,-1,0),level:0}
    world.missing.add(pane.id);world.remnants.clear();world.debris.add(rubble);world.surfaceRevision++
    shapes=read()
    assert.equal(shapes.length,1)
    assert.equal(shapes[0].name,'体素残件')
    assertGlass(shapes[0].material,1,shapes[0].geometry)
    assert(Math.abs(shapes[0].x-piece.x-2)<1e-6 && Math.abs(shapes[0].y-piece.y+1)<1e-6)
    rubble.matrix.makeTranslation(3,-2,0)
    shapes=read()
    assert(Math.abs(shapes[0].x-piece.x-3)<1e-6 && Math.abs(shapes[0].y-piece.y+2)<1e-6)
    world.debris.clear();world.missing.clear();world.surfaceRevision++;world.generation++
    shapes=read()
    assert.equal(shapes.length,1)
    assert.equal(shapes[0].name,glassName)
    assert(Math.abs(shapes[0].x-pane.x)<1e-6 && Math.abs(shapes[0].width-pane.width)<1e-6)
    assertGlass(shapes[0].material)
  } finally {restore()}
})
