import {Vector3} from 'three/webgpu'
import {resolveTarget} from '../../src/game/gameplay/target.ts'

// 只在 --p3 构建内注入。输入取 P2 实中编号，前后钩子都不能推进时钟。
const stack=[]
const meter=globalThis.p1={totals:{},enter(key){stack.push({key,t:performance.now(),nested:0})},leave(){
  const {key,t,nested}=stack.pop(),ms=performance.now()-t
  if(stack.length)stack.at(-1).nested+=ms
  this.totals[key]=(this.totals[key]??0)+ms-nested
}}
const now=()=>performance.timeOrigin+performance.now()
let trial
globalThis.p3={
  start({group,ids}){
    meter.totals={}
    trial={group,ids,track:[],times:[now()]}
  },
  before(world,grip,building,parts,walk){
    if(!trial)return
    const {group,ids,track}=trial,i=track.length
    if(group==='pair' && i===0){
      const {x,z}=world.player
      ids.forEach((id,j)=>{
        grip.remove(id)
        world.missing.add(id)
        world.supports.retained.set(id,[])
        world.remnants.set(id,[])
        world.refreshSurfaces([id])
        const d=grip.rubble.spawn([parts.get(id)],0,new Vector3(0,j%2?-27:0,0),new Vector3())
        d.body.setTranslation({x,y:15+Math.floor(j/2)*10+(j%2)*3.6,z},true)
      })
      return true
    }
    if(group!=='mixed'||i%10||i>=150)return
    const id=ids[i/10],p=parts.get(id)
    const size={x:'width',y:'height',z:'depth'}
    let axis='x'
    for(const a of ['y','z'])if(p[size[a]]>p[size[axis]])axis=a
    const from=new Vector3(p.x,p.y,p.z)
    from[axis]+=p[size[axis]]/2+.04
    const dir=new Vector3(p.x,p.y,p.z).sub(from)
    const hit=resolveTarget(world,grip.rubble,from,dir,0)
    if(hit?.part.id!==id||!building.strike(from,dir.normalize(),true,false,hit))throw Error('选靶失败 '+id)
    building.step()
    walk.rubble(world.debris)
    return true
  },
  after(world,grip){
    if(!trial)return
    const {track,times}=trial
    if(trial.cold===undefined && meter.totals.solve!==undefined){
      trial.cold=meter.totals.solve
      meter.totals.solve=0
    }
    meter.enter('track')
    const ds=[...world.debris]
    track.push(ds.map(d=>[d.serial,...d.worldCenter.toArray(),...Object.values(d.body.rotation())]))
    meter.leave()
    times.push(now())
    if(track.length!==180)return
    const boxes=ds.flatMap(d=>d.boxes)
    const state={...grip.rubble.stats,bodies:ds.length,boxes:boxes.length,
      volume:boxes.reduce((s,b)=>s+b.width*b.height*b.depth,0),
      bonds:ds.reduce((n,d)=>n+d.material.brokenBonds.length,0),
      bars:ds.flatMap(d=>d.material.rebar).filter(b=>b.broken).length,
      bent:ds.filter(d=>d.material.bend?.yielded).length,broken:ds.filter(d=>d.material.bend?.broken).length,
      poses:track.flat().length}
    const shape=p=>[p.id,p.x,p.y,p.z,p.width,p.height,p.depth,p.material]
    const ownership={missing:[...world.missing],fixed:[...world.remnants].map(([id,bs])=>[id,bs.map(shape)]),
      loose:ds.map(d=>[d.serial,d.boxes.map(shape),d.material])}
    this.result={state,times,cold:trial.cold,ms:{...meter.totals},tick:world.tick,
      track:JSON.stringify(track),ownership:JSON.stringify(ownership)}
    trial=undefined
  }
}
