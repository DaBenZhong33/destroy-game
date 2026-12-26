import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import jpeg from 'jpeg-js'
import {PNG} from 'pngjs'
import {inspect} from './collapse-check.mjs'
import structures from '../../data/nyc/structure.json' with {type:'json'}

// 在同一物理步采集各栋状态。邻楼变化只按来源归类，是否撞击由击打和接触记录判定。
function snapshot({id,inventory}) {
  const {blueprint,buildingLoads,cuts,missing,remnants,debris,player,tick}=preview
  const owner=b=>b.id.split('/',2).join('/')
  const volume=b=>b.width*b.height*b.depth
  const xyz=p=>[p.x,p.y,p.z]
  const load=buildingLoads.get(id)
  const fixed={parts:0,missing:0,cut:0,boxes:0,volume:0,supported:load.parent.size,failed:load.failed.size}
  const rubble={bodies:0,active:0,boxes:0,colliders:0,volume:0,roles:{},samples:[]}
  const neighbours={}
  const other=key=>neighbours[key]??={cut:0,missing:0,looseBoxes:0}
  // 按未切削时的源编号归层，不能按停稳时的高度把落到街面的屋顶算作首层。
  const groups=new Map(), layer=new Map()
  for(const [key,level,role] of inventory??[]) {
    const name=level+'/'+role
    if(!groups.has(name))groups.set(name,{level,role,parts:0,original:0,fixed:0,fixedVolume:0,
      boxes:0,volume:0,drop:0,travel:0,low:0,lowVolume:0,small:0,smallVolume:0,
      bodies:new Set(),smallBodies:new Set()})
    layer.set(id+'/'+key,groups.get(name))
  }
  for(const b of blueprint.parts) {
    if(!b.id.startsWith('front/'))continue
    const key=owner(b), cut=cuts.has(b.id), gone=missing.has(b.id)
    if(key!==id) {
      if(cut)other(key).cut++
      if(gone)other(key).missing++
      continue
    }
    fixed.parts++
    const g=layer.get(b.id)
    if(inventory&&!g)throw new Error('层别档案缺件：'+b.id)
    if(g) {
      g.parts++
      g.original+=(b.profile??[b]).reduce((v,p)=>v+volume(p),0)
    }
    if(cut)fixed.cut++
    if(gone)fixed.missing++
    else for(const box of remnants.get(b.id)??b.profile??[b]) {
      fixed.boxes++
      fixed.volume+=volume(box)
      if(g) {
        if(!load.parent.has(box))throw new Error('原位仍有失托盒：'+box.id)
        g.fixed++
        g.fixedVolume+=volume(box)
      }
    }
  }
  // 同类取体积最大的剩余盒，避免取到切口边缘的薄片。
  const samples=new Map()
  const review=[]
  const now=([d,b])=>d.center.clone().copy(b).applyMatrix4(d.matrix)
  for(const d of debris) {
    const n=d.body.numColliders()
    if(n!==d.boxes.length)throw new Error('残骸碰撞盒数量不符：'+d.serial)
    let mine=false
    for(const b of d.boxes) {
      if(!b.id.startsWith('front/'))continue
      const key=owner(b)
      if(key!==id) {
        other(key).looseBoxes++
        continue
      }
      mine=true
      rubble.boxes++
      rubble.volume+=volume(b)
      if(inventory) {
        const g=layer.get(b.id)
        if(!g)throw new Error('未知残骸：'+b.id)
        const v=volume(b),p=now([d,b]),drop=b.y-p.y,travel=p.distanceTo(b)
        if(b.id==='front/b28458-v1/side/14')
          review.push({source:b.id,serial:d.serial,volume:v,from:xyz(b),at:xyz(p)})
        g.bodies.add(d.serial)
        g.boxes++
        g.volume+=v
        g.drop+=drop*v
        g.travel+=travel*v
        if(drop<=.5) {
          g.low++
          g.lowVolume+=v
        }
        if(travel<=.5) {
          g.small++
          g.smallVolume+=v
          g.smallBodies.add(d.serial)
        }
      }
      rubble.roles[b.role]=(rubble.roles[b.role]??0)+1
      const kind=b.role==='wall'&&b.id.includes('/side/')?'side':b.role
      const prior=samples.get(kind)
      if(!prior||volume(b)>volume(prior[1]))samples.set(kind,[d,b])
    }
    if(mine) {
      rubble.bodies++
      rubble.colliders+=n
      if(!d.body.isFixed()&&!d.body.isSleeping())rubble.active++
    }
  }
  for(const kind of ['roof','side','wall','slab','beam','column','trim','door','window']) {
    if(!samples.has(kind))continue
    const [d,b]=samples.get(kind), q=d.body.rotation()
    rubble.samples.push({source:b.id,serial:d.serial,box:[...xyz(b),b.width,b.height,b.depth],
      at:xyz(now([d,b])),pose:[...xyz(d.body.translation()),...xyz(q),q.w],
      velocity:xyz(d.body.linvel()),spin:xyz(d.body.angvel()),resting:d.body.isFixed()||d.body.isSleeping()})
    if(rubble.samples.length===4)break
  }
  const state={tick,player,stats:preview.stats(),fixed,rubble,neighbours}
  if(inventory) {
    const graph=preview.grounding()
    if(graph.size!==debris.size)throw new Error('支撑图未覆盖全场残骸')
    for(const d of debris)if(!graph.has(d.serial))throw new Error('缺少刚体支撑：'+d.serial)
    state.grounding=[...graph]
    if(review.length)state.review=review
    state.layers=[...groups.values()].map(g=>({...g,bodies:[...g.bodies],smallBodies:[...g.smallBodies],
      drop:g.drop/(g.volume||1),travel:g.travel/(g.volume||1)}))
  }
  return state
}

// 原分辨率比较画面中部，避开按键与工具。不同机位的差值不能作为破坏的证明。
function difference(a,b) {
  const {width:w,height:h}=a
  assert.equal(w,b.width)
  assert.equal(h,b.height)
  let count=0
  for(let y=Math.floor(h/5);y<Math.floor(4*h/5);y++)for(let x=Math.floor(w/5);x<Math.floor(4*w/5);x++) {
    const i=(y*w+x)*4
    for(let c=i;c<i+3;c++)if(Math.abs(a.data[c]-b.data[c])>24) {
      count++
      break
    }
  }
  return count
}

function strip(images) {
  const {width:w,height:h}=images[0], scale=Math.max(1,Math.round(w/320))
  const tile=Math.ceil(w/scale), height=Math.ceil(h/scale), width=tile*images.length
  const data=Buffer.alloc(width*height*4,255)
  for(const [k,image] of images.entries()) {
    for(let y=0;y<h;y+=scale)for(let x=0;x<w;x+=scale) {
      const i=4*(y/scale*width+k*tile+x/scale)
      const endX=Math.min(w,x+scale),endY=Math.min(h,y+scale)
      for(let c=0;c<3;c++) {
        let sum=0
        for(let v=y;v<endY;v++)for(let u=x;u<endX;u++)sum+=image.data[(v*w+u)*4+c]
        data[i+c]=Math.round(sum/((endX-x)*(endY-y)))
      }
    }
  }
  return jpeg.encode({data,width,height},86).data
}

export async function evidence(page,id,route,dir) {
  const stem=id.split('/')[1]+'-'+route
  const building=structures.find(b=>'front/'+b.id===id)
  const inventory=building.inventory.map(([key,level,role])=>
    [key,level,role==='wall'&&key.startsWith('side/')?'side':role])
  const frames=[],images=[]
  const scene=await page.locator('canvas').evaluate(el=>({...el.dataset,width:el.width,height:el.height}))
  async function frame(name) {
    assert(images.length<4,'每条路线保留至多四张关键帧')
    const state=await page.evaluate(snapshot,{id,inventory:name==='停稳'?inventory:undefined})
    const buffer=await page.screenshot({type:'png'})
    const throughTick=await page.evaluate(()=>preview.tick)
    const image=PNG.sync.read(buffer)
    images.push(image)
    const entry={name,...state,throughTick,pixelsChanged:difference(images[0],image)}
    frames.push(entry)
    return entry
  }
  async function finish(extra={}) {
    assert(images.length,'尚未采集关键帧')
    const record={id,route,scene,image:stem+'.jpg',frames,extra}
    const buffer=strip(images)
    const json=JSON.stringify(record,(_,v)=>typeof v==='number'?Number(v.toFixed(6)):v)
    // 单栋复测也检查最终精度下的逐步速度、楼层余量和全场触底链。
    inspect(building,route,JSON.parse(json),buffer)
    await mkdir(dir,{recursive:true})
    await writeFile(join(dir,record.image),buffer)
    await writeFile(join(dir,stem+'.json'),json+'\n')
    return record
  }
  return {frame,finish}
}
