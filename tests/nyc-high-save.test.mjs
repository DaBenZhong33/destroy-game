import assert from 'node:assert/strict'
import test from 'node:test'
import archive from '../data/nyc/archive.json' with {type:'json'}
import {customScene,sampleScene} from '../src/game/city/types.ts'
import {readSnapshot} from '../src/game/persistence/snapshot.ts'

const rotation={qx:0,qy:0,qz:0,qw:1}
const tower='front/b1158170-v1/roof/0'
const box={x:-20,y:47.14,z:35,width:.2,height:.1,depth:.4}
const body={...rotation,level:0,x:-20,y:46.5,z:35,boxes:[{...box,id:tower}]}
const base={
  scene:sampleScene,version:2,player:{x:0,y:0,z:0,yaw:0,pitch:0},
  stress:Array(24).fill(0),failed:[],cuts:[],damage:[],rubble:[],
  sign:{...rotation,detached:false,held:false,sleeping:true,x:-8.02,y:4.5,z:6.77},
}
const read=(save,layout=save.scene)=>readSnapshot(save,()=>true,undefined,layout)

test('实楼存档：两种样本均可恢复逐栋屋顶切口及高层余料、残骸',()=>{
  const cuts=archive.buildings.map(b=>({
    id:'front/'+b.id+'/roof/0',x:0,y:b.height.value,z:0,radius:.1,
  }))
  for(const scene of [sampleScene,customScene]) {
    const save={...base,scene,cuts,retained:[{id:tower,boxes:[box]}],rubble:[body]}
    assert.deepEqual(read(JSON.parse(JSON.stringify(save))),save)
    assert.equal(readSnapshot(save,id=>id!==tower,undefined,scene),undefined)
    assert.equal(read(save,scene===sampleScene?customScene:sampleScene),undefined)
  }
})

test('实楼存档：高层切口仅适用于本栋和当前版本，保留原坐标约束',()=>{
  const cut={id:tower,x:-20,y:47.244,z:35,radius:.1}
  for(const patch of [
    {id:'front/b719052-v1/o/0'},{id:'front/b1158170-v2/o/0'},{id:'front/1158170/0'},
    {id:'road/1/1:2',y:17},{id:'prop/car:1/0',y:17},{y:50},{y:-2},{z:70},
    {thin:true,depth:.025,axis:'y'},
  ]) assert.equal(read({...base,cuts:[{...cut,...patch}]}),undefined)
  assert.equal(read({...base,scene:'orchard-1',cuts:[cut]}),undefined)
  assert.equal(read({...base,retained:[{id:tower,boxes:[{...box,y:50}]}]}),undefined)
})

test('实楼存档：残骸世界高度和每片源坐标分别受限',()=>{
  const road={...box,id:'road/1/1:2',y:0}
  for(const patch of [
    {y:50},{y:NaN},{y:-3},{boxes:[{...box,id:tower,y:50}]},
    {boxes:[...body.boxes,road]},{boxes:[road],y:33},
    {boxes:[{...road,y:17}],y:0},
  ]) assert.equal(read({...base,rubble:[{...body,...patch}]}),undefined)
  assert.ok(read({...base,rubble:[{...body,y:0}]}))
})
