import assert from 'node:assert/strict'
import jpeg from 'jpeg-js'
import {spawn} from '../../src/game/gameplay/walk.ts'

const xyz=v=>v?.length===3&&v.every(Number.isFinite)
export function supportPath(graph,serial) {
  const seen=new Set()
  while(Number.isInteger(serial)) {
    assert(!seen.has(serial),'支撑闭环：'+[...seen,serial].join(' → '))
    seen.add(serial)
    serial=graph.get(serial)
  }
  assert(typeof serial==='string'&&serial.length,'未触底：'+[...seen].join(' → '))
  return [...seen,serial]
}

export const sum=(rows,k)=>rows.reduce((n,g)=>n+g[k],0)
function layers(inventory,before,settled,full,file) {
  const {grounding,layers,stats,fixed,rubble}=settled
  const graph=new Map(grounding)
  assert.equal(graph.size,stats.bodies,file)
  assert.equal(graph.size,grounding.length,file)
  const depth=new Map()
  for(const serial of graph.keys()) {
    assert(Number.isInteger(serial),file)
    depth.set(serial,supportPath(graph,serial).length-1)
  }
  const counts=new Map()
  for(const [key,level,kind] of inventory) {
    const cat=level+'/'+(kind==='wall'&&key.startsWith('side/')?'side':kind)
    counts.set(cat,(counts.get(cat)??0)+1)
  }
  assert.equal(fixed.failed,0,file)
  assert.equal(sum(layers,'fixed'),fixed.boxes,file)
  assert.equal(sum(layers,'boxes'),rubble.boxes,file)
  assert.equal(new Set(layers.flatMap(g=>g.bodies)).size,rubble.bodies,file)
  // 每个层别的体积以 6 位小数落盘；切削与碰碎允许减材，不能凭空增材。
  const tolerance=1e-6*layers.length
  assert(Math.abs(sum(layers,'original')-before.fixed.volume)<tolerance,file)
  assert(Math.abs(sum(layers,'fixedVolume')-fixed.volume)<tolerance,file)
  assert(Math.abs(sum(layers,'volume')-rubble.volume)<tolerance,file)
  for(const g of layers) {
    const key=g.level+'/'+g.role,why=file+' '+key
    assert.equal(counts.get(key),g.parts,why)
    counts.delete(key)
    assert(g.original+2e-6>=g.volume+g.fixedVolume,why)
    assert(g.boxes>=g.low&&g.low>=g.small&&g.volume>=g.lowVolume&&g.lowVolume>=g.smallVolume,why)
    assert(g.travel+1e-6>=Math.abs(g.drop),why)
    assert(g.bodies.every(s=>depth.has(s))&&g.smallBodies.every(s=>g.bodies.includes(s)),why)
    assert.equal(!!g.boxes,!!g.bodies.length,why)
    assert.equal(!!g.small,!!g.smallBodies.length,why)
    if(full&&g.level>=2) {
      assert.equal(g.fixed,0,why+' 仍有原位固定件')
      if(['roof','slab','wall','side'].includes(g.role))assert(g.volume>0,why+' 整层材料消失')
    }
  }
  assert.equal(counts.size,0,file)
  const high=layers.filter(g=>g.level>=2&&['roof','slab','wall','side'].includes(g.role))
  const mean=role=>{
    const rows=high.filter(g=>g.role===role)
    return rows.reduce((s,g)=>s+g.drop*g.volume,0)/sum(rows,'volume')
  }
  const drops=full?['wall','side','slab','roof'].map(mean):[]
  if(full)assert(drops.every(v=>Number.isFinite(v)&&v>.5),file+' 上层分项加权下降不足：'+drops)
  return {drops,high,graph,maxDepth:Math.max(...depth.values())}
}

function speed(a,b) {
  const d=Math.hypot(a[0]-b[0],a[2]-b[2])
  assert(d<=.100002,'单步水平超速：'+d+' 米')
  assert(b[1]-a[1]<=.210000001,'单步异常抬升：'+(b[1]-a[1])+' 米')
  return d*60
}

function movement(track,hits,frames,file) {
  const home=spawn()
  assert.deepEqual(track[0],[home.x,home.y,home.z],file+' 起点错误')
  assert(track.every(xyz)&&track.length>=hits.at(-1).hit.tick+2,file)
  const speeds=track.slice(1).map((p,i)=>speed(track[i],p))
  for(const {tick,player:p} of frames.slice(0,3))assert.deepEqual(track[tick],[p.x,p.y,p.z],file)
  let rise=0
  for(let t=1;t<track.length;t++) {
    rise=Math.max(rise,track[t][1]-track[t-1][1])
  }
  const intervals=[]
  for(const [i,{hit,path,from}] of hits.entries()) {
    assert(path.length===2&&path.every(Number.isInteger),file)
    const [start,end]=path,t=hit.tick+1,prior=i?hits[i-1].hit.tick+1:0
    assert(prior<=start&&start<=end&&end<=t,file+' 行走与击打时序不符')
    const [x,y,z]=track[t]
    assert(Math.hypot(x-from[0],y+1.64-from[1],z-from[2])<.000002,file+' 击打眼位与轨迹不符')
    const v=speeds.slice(prior,t)
    intervals.push({steps:t-prior,walkSteps:end-start,distance:v.reduce((s,n)=>s+n,0)/60,peak:Math.max(...v)})
  }
  return {intervals,rise,peak:Math.max(...speeds)}
}

// 数值反例：锁定/休眠不能证明有支点，近帧之间的瞬移也不能靠整段均速抵消。
assert.throws(()=>supportPath(new Map([[1,2],[2,1]]),1),/闭环/)
assert.throws(()=>supportPath(new Map([[1,2],[2,null]]),1),/未触底/)
assert.throws(()=>speed([0,0,0],[.09,0,.09]),/超速/)
assert.throws(()=>speed([0,0,0],[0,.210001,0]),/抬升/)

export function inspect({id,layout,inventory},route,data,buffer) {
  const stem=id+'-'+route,file=stem+'.json',prefix='front/'+id+'/',full=route==='full'
  const {frames,extra,scene,image}=data
  const {first,start,rest,hits,again,peaks,impacts,clean}=extra
  assert.equal(data.id+'/',prefix,file)
  assert.equal(data.route,route,file)
  assert.equal(scene.layout,layout,file)
  assert.equal(image,stem+'.jpg',file)
  const {width,height}=jpeg.decode(buffer)
  assert.equal(width*scene.height,height*scene.width*4,image)
  assert.deepEqual(frames.map(f=>f.name),['完好','运动','停稳','重建'],file)
  const [before,moving,settled,rebuilt]=frames
  const {save}=extra
  assert(settled.stats.stable&&settled.player.grounded&&save.safe&&save.stable,file+' 停稳站位不安全')
  assert.equal(save.tick,settled.tick,file)
  for(const k of ['x','y','z','yaw','pitch'])assert.equal(save.player[k],settled.player[k],file)
  assert(save.bodies===settled.stats.bodies&&save.cuts>0&&save.bytes>0&&save.bytes<=4*1024*1024,file)
  assert(/^[a-f0-9]{64}$/.test(save.sha256)&&save.manual===save.sha256&&save.auto===save.sha256,file)
  assert(save.cleared&&/^[a-f0-9]{64}$/.test(save.before)&&['current','manual'].includes(save.source),file)
  if(save.source==='manual')assert.equal(save.before,save.manual,file)
  assert.equal(before.fixed.parts,inventory.length,file)
  assert.equal(before.fixed.cut+before.fixed.missing+before.stats.bodies,0,file)
  assert.deepEqual(before.neighbours,{},file)
  assert(moving.rubble.active>0&&settled.rubble.bodies>0&&settled.stats.active===0,file)
  for(const f of [moving,settled]) {
    assert(f.pixelsChanged>100&&f.rubble.boxes>0,file)
    assert.equal(f.rubble.boxes,f.rubble.colliders,file)
    assert.equal(f.fixed.boxes,f.fixed.supported,file)
    assert(f.rubble.samples.length&&f.rubble.samples.every(s=>s.source.startsWith(prefix)&&xyz(s.at)),file)
  }
  assert(clean&&rebuilt.rubble.boxes===0&&rebuilt.stats.bodies===0,file)
  assert.deepEqual(rebuilt.fixed,before.fixed,file)
  assert.deepEqual(rebuilt.neighbours,{},file)
  assert(first.startsWith(prefix)&&start.roof===full&&rest.roof===full,file)
  const support=layers(inventory,before,settled,full,file)
  if(full)assert(start.side&&rest.roofDrop>.5&&Math.abs(support.drops[3]-rest.roofDrop)<.00001,file)

  assert(hits.length>=2,file)
  const walk=movement(extra.track,hits,frames,file)
  for(const [i,{hit,path,from,aim,tool}] of hits.entries()) {
    assert(path?.length&&xyz(from)&&xyz(aim)&&(tool===0||tool===1),file)
    assert(hit.allowed&&hit.id.startsWith(prefix)&&hit.distance<=(tool===1?8:3),file)
    assert(hit.tick>(i?hits[i-1].hit.tick:before.tick),file)
  }
  const last=hits.at(-2).hit,second=hits.at(-1).hit
  if(full)assert(last.kind==='fixed'&&last.id.startsWith(prefix+'column/'),file+' 非内柱命中触发')
  assert(last.tick<moving.tick&&moving.tick<settled.tick&&settled.tick<second.tick,file)
  assert(second.kind==='debris'&&second.id===again.hit.id&&again.before>again.after,file)
  const p=again.passage
  assert(p.staticSafe&&xyz(p.actual)&&xyz(p.point),file)
  const passage=p.blocked?'阻挡':Math.abs(p.actual[1]-p.point[1])>.01?'高差':'通行'
  for(const h of impacts) {
    assert(h.source&&h.id&&xyz(h.point)&&h.speed>0&&h.mass>0&&h.tick<=settled.tick,file)
  }
  const adjacent=impacts.filter(h=>h.id.startsWith('front/')&&!h.id.startsWith(prefix))
  for(const h of adjacent)assert(h.source.startsWith(prefix)&&settled.neighbours[h.id.split('/',2).join('/')]?.cut,file+' 缺少邻楼切口：'+h.id)
  for(const [key,n] of Object.entries(settled.neighbours)) {
    const ids=new Set(adjacent.filter(h=>h.id.startsWith(key+'/')).map(h=>h.id))
    assert(ids.size&&ids.size===n.cut,file+' 邻楼切口与接触记录不符：'+key)
  }
  for(const k of ['bodies','active','boxes','physicsMs','damageMs','meshMs'])
    assert(Number.isFinite(peaks[k])&&peaks[k]>=0,file)
  const sample=settled.rubble.samples.find(s=>s.source===first)??settled.rubble.samples[0]
  const delta=sample.box[1]-sample.at[1]
  const drop=full?support.drops:[delta]
  const link='['+id+']('+file+')'
  const row=[link+' [图]('+image+')',hits.length-1,settled.tick-last.tick,
    drop.map(v=>v.toFixed(2)).join(' / '),settled.rubble.bodies,passage,
    (again.before-again.after).toFixed(6),impacts.length+' / '+adjacent.length,
    [peaks.bodies,peaks.active,peaks.boxes].join(' / '),peaks.physicsMs.toFixed(1)]
  return {id,link,row,route,rest,peaks,adjacent,settled,passage,support,walk,save}
}
