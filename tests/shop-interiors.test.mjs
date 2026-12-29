import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {cast} from '../src/game/destruction/damage.ts'

const bundle=buildInteriorPlans(samples())
const empty=new Set()
const groundFloors=bundle.records.map(record=>({
  record,floor:bundle.floors.find(f=>f.building===record.id && f.level===1),
  structure:record.members.map(m=>({id:m.id,role:m.role,level:m.level,material:m.material,
    ...Object.fromEntries(['x','y','z','width','height','depth'].map((key,i)=>[key,m.box[i]]))})),
}))
const panes=structure=>structure.filter(p=>p.level===1 && p.role==='window' && p.material==='glass')

// 用实际首层地坪确定窗内方向，不复用房间模板的临街判定或开间分配。
function inward(pane,structure) {
  const cross=pane.width>pane.depth?'z':'x'
  const signs=[-1,1].filter(sign=>{
    const point={x:pane.x,z:pane.z,[cross]:pane[cross]+sign*.8}
    return structure.some(p=>p.role==='ground' &&
      Math.abs(point.x-p.x)<p.width/2 && Math.abs(point.z-p.z)<p.depth/2)
  })
  assert.equal(signs.length,1,pane.id+' 无法从实际地坪辨明窗内方向')
  return {x:0,y:0,z:0,[cross]:signs[0]}
}

test('商铺：125片首层橱窗后两米内没有高隔墙封住店面',()=>{
  let count=0
  for(const {floor,structure} of groundFloors) {
    const walls=floor.parts.filter(p=>p.kind==='wall')
    for(const pane of panes(structure)) {
      const direction=inward(pane,structure)
      const along=pane.width>pane.depth?'x':'z',length=pane.width>pane.depth?pane.width:pane.depth
      // 每片玻璃横向取三点，在正常眼高直接检验实体墙，货架不能掩盖封窗墙。
      for(const position of [-.3,0,.3]) {
        const origin={x:pane.x+direction.x*.05,y:1.65,z:pane.z+direction.z*.05}
        origin[along]+=length*position
        const hit=cast(walls,empty,origin,direction,2)
        assert.equal(hit,undefined,pane.id+' 窗后被高隔墙封堵：'+hit?.part.id)
      }
      count++
    }
  }
  assert.equal(groundFloors.length,20)
  assert.equal(count,125)
})

test('商铺：20栋均可从街外透过真实橱窗看见登记的陈设实体',()=>{
  for(const {floor,structure} of groundFloors) {
    const all=[...structure,...floor.parts]
    const belongs=p=>floor.items.some(item=>p.id.startsWith(item.id+'/'))
    // 对每件陈设优先瞄准最大的实际分件，不用占地盒冒充可见模型。
    const targets=floor.items.map(item=>floor.parts.filter(p=>p.id.startsWith(item.id+'/'))
      .sort((a,b)=>b.width*b.height*b.depth-a.width*a.height*a.depth)[0]).filter(Boolean)
    let visible=false
    for(const pane of panes(structure)) {
      const normal=inward(pane,structure)
      const eye={x:pane.x-normal.x,y:1.65,z:pane.z-normal.z}
      for(const target of targets) {
        const direction={x:target.x-eye.x,y:target.y-eye.y,z:target.z-eye.z}
        const range=Math.hypot(direction.x,direction.y,direction.z)+.1
        const exterior=cast(structure,empty,eye,direction,range)
        if(exterior?.part.id!==pane.id) continue
        // 只有这片已命中的透明橱窗允许透视；侧开门、外墙和其他室内实体仍会遮挡。
        const hit=cast(all,new Set([pane.id]),eye,direction,range)
        if(hit && belongs(hit.part)) {visible=true;break}
      }
      if(visible)break
    }
    assert(visible,floor.building+' 没有任何临街橱窗能看见真实陈设')
  }
})

test('商铺：33个街面入口均通向明确登记的开放营业区',()=>{
  let count=0
  for(const {floor} of groundFloors) {
    assert.deepEqual(floor.diagnostics,[])
    assert.deepEqual(new Set(floor.shopAccess.map(access=>access.entrance)),
      new Set(floor.entryRoutes.map(entry=>entry.source)))
    for(const access of floor.shopAccess) {
      const room=floor.rooms.find(room=>room.id===access.room)
      assert(room?.open,access.entrance+' 指向封闭房间或不存在的营业区')
      const target=floor.routeTargets.find(target=>target.kind==='room' && target.id===room.id)
      assert(target,room.id+' 缺少实际通行目标')
      const end=access.path.at(-1)
      assert(end && Math.hypot(end.x-target.point.x,end.z-target.point.z)<.08)
      count++
    }
  }
  assert.equal(count,33)
})
