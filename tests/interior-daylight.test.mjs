import test from 'node:test'
import assert from 'node:assert/strict'
import {samples} from '../scripts/interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {daylight} from '../src/game/interior/daylight.ts'
import {interiorSupport} from '../src/game/interior/support.ts'
import {triptych} from '../src/game/interior/triptych.ts'
import {template} from '../src/game/interior/identity.ts'
import {sampleScene,customScene,walkupScene} from '../src/game/city/types.ts'
import {cast} from '../src/game/destruction/damage.ts'

const empty=new Set(),base=.16,top=3.5
const room=template+'/bdaylight-v1/2/room/0'
const wall={id:room+'/wall/2',kind:'wall',material:'wood',color:0x996633,
  x:0,y:(base+.1+top)/2,z:1,width:4,height:top-base-.1,depth:.1}
const skirt={...wall,id:wall.id+'/skirting',y:base+.05,height:.1}
const pane={...wall,id:'front/bdaylight-v1/o/1',role:'window',kind:'fixture',material:'glass',
  z:0,y:1.7,width:1.2,height:1.8,depth:.046}
const slab={...wall,id:'front/bdaylight-v1/slab/1',role:'slab',kind:'floor',material:'concrete',
  y:base-.1,height:.2,depth:3}
const turn=(p,n)=>{
  const result={...p}
  for(let i=0;i<n;i++) {
    const x=result.x,w=result.width
    result.x=-result.z;result.z=x
    result.width=result.depth;result.depth=w
  }
  return result
}
const volume=p=>p.width*p.height*p.depth

test('住宅采光：四朝向保留窗下墙、过梁、端柱和踢脚线，窗洞真实透射且整墙仍有承托',()=>{
  for(let orientation=0;orientation<4;orientation++) {
    const source=[wall,skirt].map(p=>turn(p,orientation)),window=turn(pane,orientation)
    const result=daylight(source,[window],base)
    assert(result.length>source.length)
    assert.equal(result.find(p=>p.id===skirt.id),source[1])
    assert(result.reduce((sum,p)=>sum+volume(p),0)<source.reduce((sum,p)=>sum+volume(p),0))
    const ray=(x,y)=>{
      const origin=turn({x,y,z:.1,width:0,depth:0},orientation)
      const direction=turn({x:0,y:0,z:1,width:0,depth:0},orientation)
      return cast(result,empty,origin,direction,1.2)
    }
    assert.equal(ray(0,1.65),undefined,'实际窗洞仍被实体封住')
    assert(ray(0,base+.3),'不能切掉窗下墙')
    assert(ray(0,top-.05),'不能切掉上过梁')
    assert(ray(-1.95,1.65)&&ray(1.95,1.65),'不能切掉两端墙柱')
    for(const [i,p] of result.entries()) for(const q of result.slice(i+1)) {
      const overlap=Math.min((p.width+q.width)/2-Math.abs(p.x-q.x),
        (p.height+q.height)/2-Math.abs(p.y-q.y),(p.depth+q.depth)/2-Math.abs(p.z-q.z))
      assert(overlap<1e-6,p.id+' 与 '+q.id+' 重叠计材')
    }
    const plate=turn(slab,orientation),support=interiorSupport([plate,...result])
    assert.deepEqual(support(result.map(p=>p.id),empty,new Map()),[],'开洞后不能留下无根过梁')
    assert.deepEqual(new Set(support([plate.id],new Set([plate.id]),new Map()).flat().map(p=>p.id)),
      new Set(result.map(p=>p.id)),'撤板后墙柱和过梁必须一起失托')
  }
})

test('住宅采光：仅移除穿洞的整幅挂画，保留门侧墙、门框、门扇和远处隔墙',()=>{
  const paintings=triptych(room,0,1.58,.945,true,0x663311)
  const keep=triptych(room+'/other',1.45,1.58,.945,true,0x663311)[1]
  const untouched=[{...wall,id:room+'/wall/3'},
    {...wall,id:room+'/wall/4/jamb',width:.055},
    {...wall,id:room+'/door/leaf',kind:'fixture',width:.06,depth:1},
    {...wall,id:room+'/deep/wall/0',z:1.7}]
  const result=daylight([wall,skirt,...paintings,keep,...untouched],[pane],base)
  for(const p of paintings) assert(!result.some(q=>q.id===p.id),'洞口仍有挂画外盒或彩格')
  assert(result.includes(keep),'未穿洞的画不应被整室删除')
  for(const p of untouched) assert(result.includes(p),p.id+' 被误开洞')
  assert(!result.some(p=>p.id.startsWith(untouched.at(-1).id+'/daylight/')),'不得穿透近墙继续凿开深墙')
})

test('住宅采光：相邻房间挂画按宿主墙归属保留，不因靠近另一面的采光洞被误删',()=>{
  const otherRoom=template+'/bdaylight-v1/2/room/1'
  const otherWall={...wall,id:otherRoom+'/wall/2',z:1.165}
  const otherSkirt={...skirt,id:otherWall.id+'/skirting',z:otherWall.z}
  const removed=triptych(room,0,1.58,.945,true,0x663311)[1]
  // 第二幅画贴在另一面完整墙的前侧，距近墙仅 11 cm，但不属于该采光洞。
  const preserved=triptych(otherRoom,0,1.58,1.11,true,0x663311)[1]
  assert(Math.abs(preserved.z+preserved.depth/2-(otherWall.z-otherWall.depth/2))<1e-6)
  const result=daylight([wall,skirt,removed,otherWall,otherSkirt,preserved],[pane],base)
  assert(result.some(p=>p.id.startsWith(wall.id+'/daylight/')),'近墙应实际开洞')
  assert(!result.includes(removed),'宿主墙已开洞的挂画仍需移除')
  assert(result.includes(otherWall),'不能继续切开后面的完整墙')
  assert(result.includes(preserved),'另一房间仍有完整承托的挂画被误删')
  const support=interiorSupport([slab,...result])
  assert.deepEqual(support(result.map(p=>p.id),empty,new Map()),[])
})

test('住宅采光：相邻多窗按稳定次序开洞，倒序输入不改变部件编号或几何',()=>{
  const windows=[{...pane,id:pane.id+'/a',x:-.7,width:1.4},{...pane,id:pane.id+'/b',x:.7,width:1.4}]
  const before=structuredClone([wall,skirt,...windows])
  const forward=daylight([wall,skirt],windows,base),reverse=daylight([wall,skirt],windows.toReversed(),base)
  assert.deepEqual(reverse,forward)
  assert.deepEqual([wall,skirt,...windows],before,'开洞不能原地改写输入蓝图')
  const support=interiorSupport([slab,...forward])
  assert.deepEqual(support(forward.map(p=>p.id),empty,new Map()),[])
})

const records=samples(),cache=new Map()
function bundle(layout) {
  if(!cache.has(layout))cache.set(layout,buildInteriorPlans(records.map(record=>({...record,layout}))))
  return cache.get(layout)
}
function auditWindows(layout) {
  const result={panes:0,visible:0,visibleFloors:0,unseen:[]}
  const {floors}=bundle(layout)
  for(const record of records) {
    const structure=record.members.map(m=>({id:m.id,role:m.role,material:m.material,level:m.level,
      ...Object.fromEntries(['x','y','z','width','height','depth'].map((name,i)=>[name,m.box[i]]))}))
    for(const floor of floors.filter(f=>f.building===record.id&&f.level>1)) {
      const deck=structure.filter(p=>p.role==='slab'&&Math.abs(p.y+p.height/2-floor.base)<1e-6)
      const local=structure.filter(p=>p.y+p.height/2>floor.base-.2&&p.y-p.height/2<floor.top+.02)
      const walls=floor.parts.filter(p=>p.kind==='wall'),all=[...local,...floor.parts]
      const ids=new Set(floor.items.flatMap(item=>floor.parts.filter(p=>p.id.startsWith(item.id+'/')).map(p=>p.id)))
      const targets=floor.items.map(item=>floor.parts.filter(p=>p.id.startsWith(item.id+'/'))
        .sort((a,b)=>volume(b)-volume(a))[0]).filter(Boolean)
      let visibleFloor=false
      for(const pane of structure.filter(p=>p.level===floor.level&&p.role==='window'&&p.material==='glass')) {
        const along=pane.width>pane.depth?'x':'z',cross=along==='x'?'z':'x',length=along==='x'?pane.width:pane.depth
        const signs=[-1,1].filter(s=>deck.some(p=>Math.abs(p.x-pane.x-(cross==='x'?.8*s:0))<=p.width/2+1e-6&&
          Math.abs(p.z-pane.z-(cross==='z'?.8*s:0))<=p.depth/2+1e-6))
        assert.equal(signs.length,1,pane.id+' 无法按实际楼板辨明窗内方向')
        const inward={x:0,y:0,z:0,[cross]:signs[0]}
        const eye=Math.min(pane.y+pane.height/2-.12,Math.max(pane.y-pane.height/2+.12,floor.base+1.65))
        const occlusion=[-.3,0,.3].map(offset=>{
          const from={x:pane.x+inward.x*.05,y:eye,z:pane.z+inward.z*.05,[along]:pane[along]+length*offset}
          return cast(walls,empty,from,inward,2)
        })
        assert(occlusion.some(hit=>!hit),pane.id+' 仍被近处高墙整窗封死')
        let visible=false
        find:for(const offset of [0,-.3,.3]) {
          const from={x:pane.x-inward.x,y:eye,z:pane.z-inward.z,[along]:pane[along]+length*offset}
          for(const target of targets) {
            const dir={x:target.x-from.x,y:target.y-from.y,z:target.z-from.z},range=Math.hypot(dir.x,dir.y,dir.z)+.1
            if(cast(local,empty,from,dir,range)?.part.id!==pane.id)continue
            const hit=cast(all,new Set([pane.id]),from,dir,range)
            if(hit&&ids.has(hit.part.id)){visible=true;break find}
          }
        }
        result.panes++;if(visible){result.visible++;visibleFloor=true}
      }
      if(visibleFloor)result.visibleFloors++;else result.unseen.push(floor.id)
    }
  }
  return result
}

test('实楼采光：默认与demo的721片上层窗不再整窗贴墙，19栋96层可看到真实陈设',()=>{
  const normal=auditWindows(sampleScene)
  assert.equal(normal.panes,721)
  assert.equal(normal.visibleFloors,96)
  assert.equal(normal.unseen.length,4)
  assert(normal.unseen.every(id=>id.includes('/b284703-v1/')),'只保留已知的空置前翼，不允许其他楼退化')
  const main=bundle(sampleScene).floors,demo=bundle(customScene).floors
  assert.equal(demo.length,main.length)
  for(let i=0;i<main.length;i++) {
    assert.deepEqual(demo[i].parts,main[i].parts)
    assert.deepEqual(demo[i].routes,main[i].routes)
  }
})

test('一梯两户采光：721片上层窗和100个住宅层保留真实内景，不将住宅隔墙改成开放卖场',()=>{
  const trial=auditWindows(walkupScene)
  assert.equal(trial.panes,721)
  assert.equal(trial.visibleFloors,100)
  assert.deepEqual(trial.unseen,[])
  const floors=bundle(walkupScene).floors.filter(f=>f.level>1)
  assert(floors.every(f=>f.parts.some(p=>p.kind==='wall')&&!f.parts.some(p=>p.id.includes('/daylight/'))))
  assert(floors.every(f=>new Set(f.rooms.map(r=>r.unit)).size===2))
})
