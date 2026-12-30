import assert from 'node:assert/strict'
import test from 'node:test'
import archive from '../data/nyc/archive.json' with {type:'json'}
import {customScene,sampleScene} from '../src/game/city/types.ts'
import {inStreet} from '../src/game/gameplay/walk.ts'
import {readSnapshot} from '../src/game/persistence/snapshot.ts'

const rotation={qx:0,qy:0,qz:0,qw:1}
const tower='front/b1158170-v1/roof/0'
const box={x:-20,y:47.14,z:35,width:.2,height:.1,depth:.4}
const body={...rotation,level:0,x:-20,y:46.5,z:35,boxes:[{...box,id:tower}]}
const base={
  scene:sampleScene,version:3,player:{x:0,y:0,z:0,yaw:0,pitch:0},
  stress:Array(24).fill(0),failed:[],cuts:[],damage:[],rubble:[],
  sign:{...rotation,detached:false,held:false,sleeping:true,x:-8.02,y:4.5,z:6.77},
}
const read=(save,layout=save.scene)=>readSnapshot(save,()=>true,undefined,layout)

test('室内切口、余料和残骸使用本栋高度，不借其他场景或高楼的上限',()=>{
  const id='orchard-interior-lab-6/b1158170-v1/6/room/0/wall/0'
  const cuts=[{id,x:-25.0705,y:16.7792,z:34.045,axis:'z',radius:.075,depth:.1,single:true}]
  const save={...base,cuts,retained:[{id,boxes:[box]}],rubble:[{...body,boxes:[{...box,id}]}]}
  assert.deepEqual(read(save),save)
  for(const name of ['prop/car:taxi/0','invalid/b1158170-v1/6',id.replace('1158170','127667')]) {
    assert.equal(read({...base,cuts:[{...cuts[0],id:name,y:47}]}),undefined)
  }
  assert.equal(read({...base,scene:'orchard-1',cuts}),undefined)
  assert.equal(read({...base,cuts:[{...cuts[0],y:55}]}),undefined)
})

// 固定 537c388 的停稳落脚点；后续实击重录不能覆盖这些历史回归。
const landings=[
  [1158170,-11.759283,12.631101,35.148966],
  [175067,12.155599,7.925294,13.505765],
  [28458,18.033011,2.068105,-10.602514],
  [299184,18.812356,3.380843,8.638793],
  [382407,12.126071,3.527179,39.898959],
  [509883,-9.486549,2.71155,-37.040296],
  [788526,13.598148,3.48898,-50.975044],
  [92850,-8.968597,2.31785,-30.205642],
]

test('实楼存档：原街道外七个地坪落点和玻璃塔高处残骸可备份并导入原布局',()=>{
  for(const scene of [sampleScene,customScene]) for(const [id,x,y,z] of landings) {
    const save={...base,scene,player:{...base.player,x,y,z}}
    const valid=part=>part==='front/b'+id+'-v1/ground/0'
    assert.equal(inStreet(x,z,scene),id===1158170)
    assert.deepEqual(readSnapshot(JSON.parse(JSON.stringify(save)),valid,undefined,scene),save)
    if(!inStreet(x,z,scene)) assert.equal(readSnapshot(save,()=>false,undefined,scene),undefined)
    assert.equal(read(save,scene===sampleScene?customScene:sampleScene),undefined)
  }
})

test('实楼存档：不放行空地、损坏坐标、越界、非法视角或其他场景的高处玩家',()=>{
  for (const patch of [{x:50,z:50},{x:56.01},{x:NaN},{z:Infinity},{y:-.32},{y:50},
    {pitch:Math.PI},{yaw:Infinity}]) {
    assert.equal(read({...base,player:{...base.player,...patch}}),undefined)
  }
  const player={...base.player,y:12.631101}
  assert.equal(read({...base,scene:'orchard-1',player}),undefined)
  assert.equal(readSnapshot({...base,scene:'workshop',model:'asset',player},()=>true,'asset'),undefined)
  assert.equal(read({...base,scene:'orchard20-4'}),undefined)
})

test('实楼存档：支持滑移解裂至第五级，仍检查级别、盒径、姿态与总量',()=>{
  const piece={...body,level:5}
  for (const scene of [sampleScene,customScene]) {
    assert.ok(read({...base,scene,rubble:[piece]}))
    for(const patch of [{level:6},{level:4.1},{qw:.5},{boxes:[{...piece.boxes[0],width:21}]}]) {
      assert.equal(read({...base,scene,rubble:[{...piece,...patch}]}),undefined)
    }
  }
  const low={...piece,y:1,boxes:[{...piece.boxes[0],y:1}]}
  assert.equal(read({...base,scene:'orchard-1',rubble:[low]}),undefined)
  assert.equal(read({...base,rubble:Array(1025).fill(piece)}),undefined)
  assert.equal(read({...base,rubble:[{...piece,boxes:Array(12001).fill(piece.boxes[0])}]}),undefined)
})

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
