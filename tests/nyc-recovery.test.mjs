import assert from 'node:assert/strict'
import test from 'node:test'
import {customScene,sampleScene,walkupScene} from '../src/game/city/types.ts'
import {readSnapshot} from '../src/game/persistence/snapshot.ts'

const id='front/b127667-v1/o/102'
const box={x:0,y:1,z:0,width:.1,height:.2,depth:.1}
const rotation={qx:0,qy:0,qz:0,qw:1}
const piece={...rotation,level:0,x:0,y:1,z:0,boxes:[{id,...box}]}
const base={
  scene:sampleScene,version:2,player:{x:0,y:0,z:0,yaw:0,pitch:0},
  stress:Array(24).fill(0),failed:[],cuts:[],damage:[],rubble:[],
  sign:{...rotation,detached:false,held:false,sleeping:true,x:-8.02,y:4.5,z:6.77},
}
const read=(save,scene=sampleScene,model)=>readSnapshot(save,key=>key===id,model,scene)

test('实楼恢复：刚体总数在 1024 处包含上界，不能按单栋计数',()=>{
  const other='front/b1158170-v1/roof/0'
  for(const count of [1023,1024,1025]) {
    const rubble=Array(count-1).fill(piece).concat({...piece,boxes:[{...box,id:other}]})
    const save={...base,rubble}
    assert.equal(readSnapshot(save,key=>key===id||key===other,undefined,sampleScene),count<=1024?save:undefined)
  }
})

test('实楼恢复：12000 个盒为固定余料与全部残骸合计，包括混合分摊',()=>{
  for(const total of [11999,12000,12001])for(const fixed of [0,321,total]) {
    const retained=[{id,boxes:Array(fixed).fill(box)}]
    const rubble=fixed===total?[]:[piece,{...piece,boxes:Array(total-fixed-1).fill(piece.boxes[0])}]
    const save={...base,retained,rubble}
    assert.equal(read(save),total<=12000?save:undefined)
  }
})

test('实楼恢复：跨布局或模型拒绝，即使部件名都合法也不互认',()=>{
  const sample={...base,rubble:[piece]}
  const workshop={...base,scene:'workshop',model:'A'}
  assert.equal(read(workshop,'orchard-1','A'),workshop)
  assert.equal(read(workshop,'orchard-1','B'),undefined)
  for(const scene of ['orchard-1','orchard20-4','orchard20-4-demo',customScene]) {
    assert.equal(read({...sample,scene}),undefined)
    assert.equal(read(sample,scene),undefined)
  }
  assert.equal(read(workshop),undefined)
  assert.equal(read(sample,'orchard-1','A'),undefined)
  assert.equal(read({...sample,rubble:[piece,{...piece,boxes:[{...box,id:id+'-retired'}]}]}),undefined)
})

test('采光布局存档：默认、定制、试装分别恢复，拒绝布局6系列及更早室内档',()=>{
  const layouts=[sampleScene,customScene,walkupScene]
  const retired=['orchard20-5','orchard20-5-demo','orchard20-5-walkup1',
    'orchard20-6','orchard20-6-demo','orchard20-6-walkup1','orchard20-6-walkup2']
  for(const scene of layouts) {
    const save={...base,scene,rubble:[piece],retained:[{id,boxes:[box]}]}
    assert.deepEqual(read(JSON.parse(JSON.stringify(save)),scene),save)
    for(const other of layouts) if(other!==scene)assert.equal(read(save,other),undefined)
    for(const old of retired) {
      // 即使全部部件编号仍然合法，旧布局也不能串入新版或作为受支持布局加载。
      assert.equal(read({...save,scene:old},scene),undefined)
      assert.equal(read({...save,scene:old},old),undefined)
    }
  }
})
