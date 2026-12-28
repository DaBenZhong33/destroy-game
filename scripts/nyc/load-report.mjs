import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {protocol as p} from './load-route.mjs'

const sum=a=>a.reduce((s,x)=>s+x,0)
const max=a=>Math.max(...a)
const p99=a=>a.toSorted((x,y)=>x-y)[Math.ceil(.99*a.length)-1]
const mb=x=>x/1048576
export function assess({load,frames,steps,hits,starts,firstRest,initial,final,rebuilt,errors,protocol,diagnostic,info}) {
  assert.deepEqual(protocol,p)
  assert.equal(diagnostic,false)
  assert.deepEqual(errors,[])
  assert(info.backend==='webgpu'&&info.fallback==='false'&&info.adapter==='nvidia kepler'&&info.width===1280&&
    info.height===720&&info.layout==='orchard20-5'&&info.quality==='low'&&info.buildings===20)
  const count=load==='single'?1:2
  const end=steps.at(-1)
  assert(p.loads.includes(load)&&starts.length===count&&starts[0]===0)
  assert(frames.length&&frames.every((f,i)=>Number.isFinite(f.ms)&&f.ms>0&&f.heap>0&&
    f.stepCount>=(frames[i-1]?.stepCount??0)&&f.stepCount-(frames[i-1]?.stepCount??0)<=6))
  assert.equal(frames.at(-1).stepCount,steps.length)
  assert(steps.every(s=>['physicsMs','solveMs','bodies','active','boxes','colliders','starts','candidates','effective']
    .every(k=>Number.isFinite(s[k])&&s[k]>=0)&&s.active<=s.bodies&&s.roofs.length===count))
  assert.equal(hits.length,count*p.times.length)
  for(const [i,start] of starts.entries()) {
    assert.deepEqual(hits.filter(h=>h.shot===p.routes[i].id&&h.ok&&h.id.startsWith(h.shot+'/')).map(h=>h.step),
      p.times.map(t=>start+t),'未按路线击中楼体')
    assert(end.roofs[i]>1,'屋顶未实际坍塌')
  }
  assert(final.stable&&!final.unrooted&&!final.generations&&final.failed.every(n=>n===0)&&end.boxes>0)
  assert(steps.slice(-p.rest).every(s=>s.active===0))
  assert(!initial.bodies&&initial.colliders>0&&rebuilt.generations===1&&!rebuilt.bodies&&!rebuilt.missing&&
    !rebuilt.cuts&&rebuilt.colliders===initial.colliders&&initial.gc>0&&rebuilt.gc>0&&rebuilt.heap>0)
  const overlap=[]
  if(load==='serial') {
    assert(starts[1]===firstRest.step+1&&firstRest.drop>1&&firstRest.boxes>0)
    assert(steps.slice(starts[1]-p.rest,starts[1]).every(s=>s.active===0&&s.roofs[0]>1&&s.roofs[1]===null))
    assert(steps.slice(starts[1]).every(s=>s.roofs[0]>1),'前楼残骸丢失')
  }
  if(load==='overlap') {
    assert.equal(starts[1],p.offset)
    for(let i=1;i<steps.length;i++) {
      if(!steps[i].roofs.every((h,j)=>h!==null&&steps[i-1].roofs[j]!==null&&Math.abs(h-steps[i-1].roofs[j])>.001))continue
      if(overlap.at(-1)?.[1]===i-1)overlap.at(-1)[1]=i
      else overlap.push([i,i])
    }
    assert(overlap.some(([a,b])=>b-a>=1),'没有连续的同步运动')
  }
  const ms=frames.map(f=>f.ms)
  const values=k=>steps.map(s=>s[k])
  const physics=values('physicsMs'),solve=values('solveMs')
  const peak=mb(max(frames.map(f=>f.heap)))
  const avgFPS=1000*frames.length/sum(ms),p99ms=p99(ms),maxMs=max(ms)
  const failures=[]
  if(avgFPS<p.limits.avgFPS)failures.push('avgFPS')
  if(p99ms>p.limits.p99ms)failures.push('p99ms')
  if(maxMs>p.limits.maxMs)failures.push('maxMs')
  assert.equal(sum(values('effective')),final.secondary)
  assert(sum(values('starts'))>0&&final.secondary>0&&sum(solve)>0)
  return {avgFPS,p99ms,maxMs,failures,frames:ms.length,steps:steps.length,physicsMean:sum(physics)/steps.length,
    physics99:p99(physics),physicsMax:max(physics),solveTotal:sum(solve),solve99:p99(solve),
    active:max(values('active')),bodies:max(values('bodies')),colliders:max(values('colliders')),boxes:max(values('boxes')),
    contacts:sum(values('starts')),candidates:sum(values('candidates')),effective:final.secondary,
    heapStart:mb(initial.heap),peak,after:mb(rebuilt.heap),fall:peak-mb(rebuilt.heap),gcDelta:mb(rebuilt.gc-initial.gc),
    roofs:end.roofs,overlap,overlapSteps:sum(overlap.map(([a,b])=>1+b-a))}
}
export function read(dir,load,round) {
  return JSON.parse(gunzipSync(readFileSync(dir+'/'+load+'-'+round+'.json.gz')))
}

if(import.meta.main) {
  const dirs=process.argv.slice(2)
  assert(dirs.length===1||dirs.length===2,'需要一或两份九轮采样目录')
  let reference
  const versions=[], seen=new Set()
  for(const load of p.loads)for(let round=1;round<=3;round++) {
    const rows=dirs.map((dir,i)=>{
      const data=read(dir,load,round)
      assert(data.load===load&&data.round===round&&!seen.has(data.started))
      seen.add(data.started)
      const config=[data.hardware,data.info,data.version.route]
      reference??=config
      assert.deepEqual(config,reference,'环境或路线改变')
      versions[i]??=data.version
      assert.deepEqual(data.version,versions[i])
      const row=assess(data)
      if(i===dirs.length-1&&row.failures.length)process.exitCode=1
      return row
    })
    const [a,b]=rows
    const delta=b&&Object.fromEntries(Object.keys(a).filter(k=>typeof a[k]==='number').map(k=>[k,b[k]-a[k]]))
    console.log(JSON.stringify({load,round,a,b,delta},(_,v)=>typeof v==='number'?+v.toFixed(3):v))
  }
  console.log(JSON.stringify({reference,versions}))
}
