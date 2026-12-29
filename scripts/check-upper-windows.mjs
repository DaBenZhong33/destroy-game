import assert from 'node:assert/strict'
import {mkdir,mkdtemp,writeFile} from 'node:fs/promises'
import {PNG} from 'pngjs'
import {samples} from './interior/samples.mjs'
import {buildInteriorPlans} from '../src/game/interior/assembly.ts'
import {launch,streetPage} from './nyc/browser.mjs'

await mkdir('checks',{recursive:true})
const folder=await mkdtemp('checks/upper-windows-')
const floors=buildInteriorPlans(samples()).floors
const cases=[
  {building:'b127667-v1',level:2,label:'常规二层窗'},
  {building:'b1158170-v1',level:2,label:'玻璃立面二层窗'},
  {building:'b1158170-v1',level:14,label:'玻璃立面十四层窗'},
]
const browser=await launch()
const evidence=[]
try {
  const webgl=process.argv.includes('--webgl')
  const {page,check,name}=await streetPage(browser,{steps:true,webgl,width:webgl?390:1280,height:webgl?844:720})
  const capture=async label=>{
    const path=folder+'/'+name+'-'+label+'.png'
    const png=PNG.sync.read(await page.locator('canvas').first().screenshot({path}))
    const colors=new Set()
    for(let i=0;i<png.data.length;i+=124)colors.add(png.data.readUInt32LE(i))
    assert(colors.size>90,label+' 画布为空')
    return path
  }
  const aimInside=(from,at)=>page.evaluate(({from:[x,y,z],at:[a,b,c]})=>{
    const p=preview.player
    Object.assign(p,{x,y,z,yaw:Math.atan2(x-a,z-c),pitch:0,vy:0,grounded:true})
    preview.advance(24)
    if(!preview.walk.safe(p))throw new Error('窗内机位不能站立 '+JSON.stringify(p))
    p.pitch=Math.atan2(b-p.y-1.64,Math.hypot(p.x-a,p.z-c))
    preview.advance(2)
    return preview.target(0)
  },{from,at})
  // 窗外高处只放检查机位截帧；实击全部从室内可站立位置执行，不将悬空机位当作通行证据。
  const viewOutside=(eye,at)=>page.evaluate(({eye:[x,y,z],at:[a,b,c]})=>{
    Object.assign(preview.player,{x,y:y-1.64,z,yaw:Math.atan2(x-a,z-c),
      pitch:Math.atan2(b-y,Math.hypot(x-a,z-c)),vy:0,grounded:false})
    preview.advance(1)
  },{eye,at})
  const fire=async()=>{
    await page.keyboard.press('1')
    await page.mouse.click(170,200,{button:'right'})
    await page.evaluate(()=>preview.advance(4))
    check()
  }

  for(const sample of cases) {
    const {building,level,label}=sample
    const floor=floors.find(f=>f.building===building&&f.level===level)
    assert(floor,label+' 缺少室内楼层')
    const first=floors.find(f=>f.building===building&&f.level===1)
    const faces=Object.fromEntries(first.entryRoutes.map(entry=>{
      const distance=Math.hypot(entry.outside.x-entry.inside.x,entry.outside.z-entry.inside.z)
      return [entry.source.slice(0,entry.source.lastIndexOf('/')+1),
        {x:(entry.outside.x-entry.inside.x)/distance,z:(entry.outside.z-entry.inside.z)/distance}]
    }))
    const picked=await page.evaluate(({floor,faces})=>{
      const prefix='front/'+floor.building+'/'
      const furniture=preview.blueprint.parts.filter(p=>floor.items.some(item=>p.id.startsWith(item.id+'/')))
      const panes=preview.blueprint.parts.filter(p=>p.id.startsWith(prefix)&&p.role==='window'&&p.material==='glass'&&
        p.y>floor.base&&p.y<floor.top)
      const choices=[]
      for(const pane of panes) {
        const face=pane.id.slice(0,pane.id.lastIndexOf('/')+1),normal=faces[face]
        if(!normal)continue
        const axis=pane.width<pane.depth?'x':'z',along=axis==='x'?'z':'x'
        const span=axis==='x'?pane.depth:pane.width
        for(const inset of [.7,1,1.3])for(const offset of [0,-.25,.25]) {
          const p={x:pane.x-normal.x*inset,y:floor.base,z:pane.z-normal.z*inset,vy:0,grounded:true,yaw:0,pitch:0}
          p[along]+=offset*span
          preview.walk(p,0,0,0,false,1/60)
          if(!preview.walk.safe(p))continue
          const eye=[p.x,p.y+1.64,p.z],axisIndex=axis==='x'?0:2
          for(const target of furniture) {
            // 避开整齐盒子的中线接缝，保留一条从室外经窗格到真实家具的同轴视线。
            const at=[target.x,target.y+Math.min(.03,target.height*.15),target.z]
            const distance=Math.hypot(...eye.map((v,i)=>v-at[i]))
            if(distance<.25)continue
            const direction=eye.map((v,i)=>(v-at[i])/distance)
            if(direction[0]*normal.x+direction[2]*normal.z<.35)continue
            const t=(pane[axis]-eye[axisIndex])/direction[axisIndex]
            if(t<=0||t>2.6)continue
            const point=eye.map((v,i)=>v+direction[i]*t)
            const other=along==='x'?0:2
            if(Math.abs(point[other]-pane[along])>span/2-.12||Math.abs(point[1]-pane.y)>pane.height/2-.12)continue
            const outside=point.map((v,i)=>v+direction[i]*.9)
            if(Math.hypot(...outside.map((v,i)=>v-at[i]))>7.8)continue
            if(preview.aim(eye,outside,0)?.id!==pane.id||preview.aim(outside,at,1)?.id!==pane.id)continue
            const behind=point.map((v,i)=>v-direction[i]*.12)
            const hit=preview.aim(behind,at,1)
            const item=hit&&floor.items.find(item=>hit.id.startsWith(item.id+'/'))
            if(!item)continue
            const rank=['sofa','sectional','bed','singleBed','bookcase','kitchen','desk'].includes(item.model)?0:1
            choices.push({id:pane.id,inside:[p.x,p.y,p.z],eye,outside,at,point,furniture:hit.id,
              original:{x:pane.x,y:pane.y,z:pane.z,width:pane.width,height:pane.height,depth:pane.depth,color:pane.color},
              score:rank*10+distance+t})
          }
        }
      }
      return choices.toSorted((a,b)=>a.score-b.score)[0]
    },{floor,faces})
    if(!picked) {
      const blocked=await page.evaluate(({floor,faces})=>{
        for(const pane of preview.blueprint.parts.filter(p=>p.id.startsWith('front/'+floor.building+'/')&&
          p.role==='window'&&p.material==='glass'&&p.y>floor.base&&p.y<floor.top)) {
          const normal=faces[pane.id.slice(0,pane.id.lastIndexOf('/')+1)]
          if(normal)return {pane:pane.id,
            eye:[pane.x+normal.x*1.3,floor.base+1.64,pane.z+normal.z*1.3],
            at:[pane.x-normal.x*2,floor.base+1.64,pane.z-normal.z*2]}
        }
      },{floor,faces})
      if(blocked) {
        await viewOutside(blocked.eye,blocked.at)
        const image=await capture(label+'-遮挡基线')
        await writeFile(folder+'/'+name+'-失败.json',JSON.stringify({...sample,...blocked,image,
          failure:'正常眼高、可站立窗内位置没有透窗家具视线'},null,2)+'\n','utf8')
        console.log(name,label,'遮挡基线',image)
      }
    }
    assert(picked,label+' 没有从可站立窗内位置透窗看见真实家具的视线')
    const images=[]
    await viewOutside(picked.outside,picked.at)
    images.push(await capture(label+'-室外看室内'))
    assert.equal((await aimInside(picked.inside,picked.outside))?.id,picked.id,label+' 室内视线未先命中完整玻璃')
    images.push(await capture(label+'-室内看室外'))
    let state,strikes=0
    for(;strikes<8;strikes++) {
      await fire()
      state=await page.evaluate(({id,outside,at})=>{
        const original=preview.blueprint.parts.find(p=>p.id===id)
        const rest=preview.remnants.get(id)??[]
        return {hit:preview.aim(outside,at,1),cuts:preview.cuts.get(id)?.length??0,
          missing:preview.missing.has(id),fixed:preview.surfaces.filter(p=>p.id===id).length,
          original:original.width*original.height*original.depth,
          remaining:rest.reduce((v,p)=>v+p.width*p.height*p.depth,0),
          colors:[...new Set(rest.map(p=>p.color))],
          rest:rest.map(({x,y,z,width,height,depth})=>({x,y,z,width,height,depth}))}
      },picked)
      if(state.hit?.id!==picked.id) {strikes++;break}
    }
    assert(state.cuts>0,label+' 没有记录玻璃实击')
    assert(floor.items.some(item=>state.hit?.id.startsWith(item.id+'/')),
      label+' 击穿后的同轴射线没有命中窗后真实家具 '+JSON.stringify(state.hit))
    assert(!state.missing&&state.fixed>0&&state.remaining>0&&state.remaining<state.original,
      label+' 局部切口未保留固定玻璃余料')
    assert.deepEqual(state.colors,[picked.original.color],label+' 余料变成了不同颜色的假面')
    const rest=state.rest.toSorted((a,b)=>b.width*b.height*b.depth-a.width*a.height*a.depth)[0]
    assert.equal(await page.evaluate(({from,at})=>preview.aim(from,at,0)?.id,
      {from:picked.eye,at:[rest.x,rest.y,rest.z]}),picked.id,label+' 固定余料不能继续命中')
    images.push(await capture(label+'-室内玻璃余料'))
    await viewOutside(picked.outside,picked.at)
    images.push(await capture(label+'-窗外玻璃余料'))
    await page.evaluate(()=>preview.rebuild())
    assert.equal((await aimInside(picked.inside,picked.outside))?.id,picked.id,label+' 重建没有恢复玻璃')
    assert(await page.evaluate(({id})=>!preview.cuts.has(id)&&!preview.remnants.has(id)&&!preview.missing.has(id),picked))
    await viewOutside(picked.outside,picked.at)
    images.push(await capture(label+'-重建'))
    evidence.push({...sample,pane:picked.id,furniture:state.hit.id,strikes,
      inspectionEye:picked.outside,standingPosition:picked.inside,
      fixedRemainder:{count:state.fixed,volume:state.remaining,original:state.original,color:state.colors[0]},images})
    check()
    console.log(name,label,picked.id,'双向透视、玻璃实击、固定余料和重建通过')
  }
  await writeFile(folder+'/'+name+'.json',JSON.stringify(evidence,null,2)+'\n','utf8')
  console.log(name,'上层窗户检查通过',folder)
} finally {await browser.close()}
