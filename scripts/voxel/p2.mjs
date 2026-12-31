import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {cpus} from 'node:os'
import {Box3,Matrix4,Quaternion,Vector3} from 'three'
import {drop} from './drop.mjs'
import {preset} from './replay.mjs'
import {createRubble} from '../../src/game/physics/rubble.ts'
import {createSignPhysics} from '../../src/game/physics/sign.ts'
import {pitch} from './pitch.mjs'
import baseline from '../../docs/nyc/p2-contacts-before.json' with {type:'json'}
import voxelBaseline from '../../docs/nyc/i15-contacts.json' with {type:'json'}

const zero=new Vector3(),one=new Vector3(1,1,1)
function pose(body){
  const t=body.translation(),q=body.rotation()
  return [t.x,t.y,t.z,q.x,q.y,q.z,q.w]
}

// 以每块的局部包围盒角点计入旋转。最后 30 个间隔仍有单步位移超过 1 毫米时不报停稳。
function motion(duration){
  let last=0,tailMm=0
  const a=new Vector3(),b=new Vector3(),q=new Quaternion()
  const previous=new Matrix4(),current=new Matrix4()
  function track({frames,step},bounds){
    const corners=[]
    for(const x of [bounds.min.x,bounds.max.x])for(const y of [bounds.min.y,bounds.max.y])
      for(const z of [bounds.min.z,bounds.max.z])corners.push(new Vector3(x,y,z))
    last=Math.max(last,step)
    for(let i=frames.length-1;i>=0;i--){
      const frame=frames[i]
      current.compose(a.fromArray(frame),q.fromArray(frame,3).normalize(),one)
      if(i<frames.length-1){
        const end=step+i+1
        if(end<=duration-30&&end<=last)break
        for(const c of corners){
          const mm=a.copy(c).applyMatrix4(current).distanceTo(b.copy(c).applyMatrix4(previous))*1000
          if(end>duration-30)tailMm=Math.max(tailMm,mm)
          if(mm>1)last=Math.max(last,end)
        }
      }
      previous.copy(current)
    }
  }
  return {track,result:()=>({quietStep:last<=duration-30?last:null,tailMm})}
}

async function building(cells,p,options,seconds){
  const attempts=[],survivors=[]
  const start=performance.now()
  let awake=0
  const result=await drop(cells,p,options,{seconds,end(meter,live){
    attempts.push(meter)
    if(meter.bottom>=-p)for(const {body,track} of live.values()){
      if(seconds>4&&!body.isSleeping())awake++
      survivors.push({track,end:pose(body)})
    }
  }})
  const ms=performance.now()-start
  const {duration,remaining,count,largest,breaks,impact}=result
  assert.equal(remaining,596447)
  assert.equal(survivors.length,count)
  if(options.height<=2.6)assert.equal(count,1)
  if(options.mutual===false)assert(!breaks.some(b=>b.mutual))
  if(seconds===4&&options.height===10&&options.mutual&&options.rebar){
    assert.equal(count,282)
    assert.equal(largest,545156)
    assert.equal(breaks.filter(b=>b.mutual).length,137)
  }
  const sample=motion(duration),point=new Vector3()
  for(const {track,end} of survivors){
    const bounds=new Box3()
    for(const c of track.cells)bounds.expandByPoint(point.set(c.x+.5,c.y+.5,c.z+.5).multiplyScalar(p))
    assert.equal(track.step+track.frames.length,duration)
    sample.track({...track,frames:[...track.frames,end]},bounds.expandByScalar(p/2))
  }
  return {ms,attempts,duration,first:impact.step,remaining,count,largest,splits:breaks.length,
    mutual:breaks.filter(b=>b.mutual).length,...sample.result(),awake:seconds>4?awake:undefined}
}

async function fragments(group){
  const support={id:'support',x:.8,y:.4,z:0,width:.2,height:.8,depth:1}
  const slab={id:'front/b1-v1/slab/0',role:'slab',kind:'floor',material:'concrete',
    x:0,y:.3,z:0,width:1.2,height:.3,depth:.8}
  const wall={...slab,id:'front/b1-v1/wall/0',kind:'wall',role:'wall',material:'brick',
    y:2.4,width:4.4,height:1.4,depth:.2}
  const groups=group==='low'?[[slab]]:group==='offset'?[[wall]]:
    Array.from({length:6},(_,i)=>Array.from({length:6},(_,j)=>({...slab,
      id:'front/b1-v1/slab/'+(6*i+j),x:(j-2.5)*.2,y:.3+i*.3,width:.2})))
  const sim=await createSignPhysics(group==='offset'?[support]:[],[],15)
  try{
    const debris=new Set()
    const rubble=createRubble({blueprint:{parts:groups.flat()},debris},sim.world,()=>{})
    for(const boxes of groups)rubble.spawn(boxes,0,group==='offset'?{x:0,y:-6,z:0}:zero,zero)
    const meter={starts:0,solveMs:0},tracks=new Map(),duration=360
    const pair=sim.world.contactPair.bind(sim.world)
    let pairs=0,settled=null,solve=0,penetrationMm=0,endMm=0
    sim.world.contactPair=(...args)=>{pairs++;return pair(...args)}
    const matrix=new Matrix4(),q=new Quaternion()
    for(let i=1;i<=duration;i++){
      if(rubble.before()){
        sim.step(undefined,true,rubble.contact,meter)
        solve+=meter.solveMs
        rubble.after()
      }
      if(settled===null&&rubble.stable())settled=i
      endMm=0
      for(const d of debris){
        if(!tracks.has(d))tracks.set(d,{step:i,frames:[]})
        tracks.get(d).frames.push(pose(d.body))
        const m=matrix.makeRotationFromQuaternion(q.copy(d.body.rotation())).elements
        for(const {collider} of d.colliders){
          const h=collider.halfExtents()
          const r=h.x*Math.abs(m[1])+h.y*Math.abs(m[5])+h.z*Math.abs(m[9])
          endMm=Math.max(endMm,(r-collider.translation().y)*1000)
        }
      }
      penetrationMm=Math.max(penetrationMm,endMm)
    }
    const sample=motion(duration)
    for(const d of debris)sample.track(tracks.get(d),new Box3().setFromCenterAndSize(zero,d.extent))
    const roots=rubble.roots()
    const boxes=[...debris].flatMap(d=>d.boxes)
    assert(settled&&roots.size===debris.size&&![...roots.values()].includes(null),group+' 未可靠接地')
    assert.equal(sim.world.bodies.len(),debris.size)
    assert(group==='offset'?rubble.stats.splits>0:rubble.stats.splits===0)
    return {solve,starts:meter.starts,pairs,...rubble.stats,bodies:debris.size,boxes:boxes.length,
      volume:boxes.reduce((v,b)=>v+b.width*b.height*b.depth,0),penetrationMm,endMm,settled,...sample.result()}
  }finally{sim.dispose()}
}

function verify(group,run){
  const before=baseline.runs.find(r=>r.group===group)
  const pile=['full','plain','ground','bothOff'].includes(group)
  if(run.attempts)assert.equal(run.attempts.length,1,group+' 发生穿地重算')
  if(pile){
    assert(run.attempts[0].bottom>=0,group+' 格心穿地')
    assert(run.count>1&&run.splits>0,group+' 未发生破碎')
    assert.equal(run.mutual>0,group==='full'||group==='plain',group+' 互撞复裂')
    if(run.awake!==undefined){
      assert(run.quietStep!==null&&run.tailMm<=1,group+' 末段仍有运动')
      assert.equal(run.awake,0,group+' 碎块未自然休眠')
      return
    }
  }
  // 只有 10 米四组改变了碰撞几何，其他组继续逐项对照 P2 优化前的数据。
  const expectedRun=pile?voxelBaseline.runs.find(r=>r.group===group):before
  const fields=run.attempts?['duration','first','remaining','count','largest','splits','mutual']:
    ['impacts','splits','bodies','boxes','volume','penetrationMm','endMm','settled']
  for(const field of [...fields,'quietStep','tailMm']){
    assert.equal(run[field],expectedRun[field],group+' '+field)
  }
  if(run.attempts){
    const expected=expectedRun.attempts.at(-1),actual=run.attempts[0]
    for(const field of ['hz','steps','bottom','deepest','events'])assert.equal(actual[field],expected[field],group+' '+field)
    assert(actual.pairs<before.attempts.at(-1).pairs,group+' 未减少流形查询')
  }else if(group!=='low')assert(run.starts<before.starts,group+' 未减少接触上报')
}

export async function measure(cells,p=pitch){
  const report={cpu:cpus()[0].model,node:process.version,pitch:p,runs:[]}
  const extended=cells&&process.argv.includes('--settle')
  const cases=extended?{}:{low:null,offset:null,stack:null}
  if(cells&&!extended)Object.assign(cases,{one:{height:1},short:{height:2.6}})
  if(cells)Object.assign(cases,{full:{},plain:{rebar:false},ground:{mutual:false},bothOff:{rebar:false,mutual:false}})
  const output=extended?'checks/p2-settle.json':cells?'checks/p2.json':'checks/p2-fragments.json'
  await mkdir('checks',{recursive:true})
  for(let round=1;round<=3;round++)for(const [group,opts] of Object.entries(cases)){
    const raw=opts?await building(cells,p,{...preset,...opts},extended?30:4):await fragments(group)
    const run=JSON.parse(JSON.stringify(raw,(_,v)=>typeof v==='number'?+v.toFixed(6):v))
    verify(group,run)
    console.log(round,group,JSON.stringify(run))
    report.runs.push({round,group,...run})
    await writeFile(output,JSON.stringify(report,null,2)+'\n')
  }
}

if(import.meta.main)await measure()
