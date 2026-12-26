import assert from 'node:assert/strict'
import test from 'node:test'
import {bedrock,traceBuilding,unanchored} from '../src/game/destruction/assemblies.ts'
import {areaCut,carve} from '../src/game/destruction/fracture.ts'

const id='front/b1-v1'
function member(role,index,x,bottom,height,width=.4) {
  return {id:id+'/'+role+'/'+index,role,x,y:bottom+height/2,z:0,width,height,depth:.4,
    kind:'fixture',material:'concrete',color:0}
}
const left=member('foundation',0,-1,bedrock,.3),right=member('foundation',1,1,bedrock,.3)
const a=member('column',0,-1,0,12), b=member('column',1,1,0,12)
const roof=member('roof',0,0,12,.2,2.4)
const split=p=>carve(p,[areaCut(p,p)])

test('支撑：同号柱切断后两岛分别判定，替代路径耗尽才失去屋顶',()=>{
  const pieces=split(a), upper=pieces.filter(p=>p.y>6)
  assert(upper.length && pieces.some(p=>p.y<6))
  const once=traceBuilding(id,[left,...pieces,roof,right,b])
  assert.equal(once.parent.get(roof),b)
  assert.equal(once.parent.get(b),right)
  assert(upper.every(p=>once.failed.has(p)))
  const twice=traceBuilding(id,[left,...pieces,roof,right,...split(b)])
  assert(twice.failed.has(roof))
  assert(pieces.filter(p=>p.y<6).every(p=>twice.parent.has(p)))
  assert.equal(twice.detached.length,0)
})

test('支撑：不能借邻楼、门窗、地面高度、棱边或有间隙的基础传力',()=>{
  assert.throws(()=>traceBuilding(id,[left,{...a,id:'front/b2-v1/column/0'}]))
  for(const fake of [{...a,role:'door'},{...a,role:'window'},{...a,role:'trim'},
    {...a,x:a.x+.4},{...a,y:a.y+.005}]) {
    assert(traceBuilding(id,[left,fake,roof]).failed.has(roof))
  }
  assert.equal(traceBuilding(id,[{...left,y:left.y+.001},a,roof]).parent.size,0)
  assert.equal(unanchored(id,[a,roof]).flat().length,2)
  assert.equal(unanchored('front/120',[{...roof,id:'front/120/1'}]).length,0)
})
