// I-10 额外路线。只测停稳与支撑，不替代 510185 默认实击或整楼下降验收。
import assert from 'node:assert/strict'
import {launch,streetPage} from './browser.mjs'
import {routes} from './collapse-routes.mjs'
import {nextLeg} from './collapse-walk.mjs'
import {coreShot} from './collapse-core.mjs'

const id='front/b510185-v1'
const source=id+'/side/246'
const browser=await launch()
try {
  const {page,check}=await streetPage(browser,{steps:true,low:true,width:960,height:540})
  await page.evaluate('window.nextLeg='+nextLeg.toString())
  await page.evaluate('window.coreShot='+coreShot.toString())
  const parts=await page.evaluate(id=>preview.blueprint.parts.filter(p=>p.id.startsWith(id+'/o/')),id)
  const {full}=routes(parts,id)
  assert.deepEqual(full.map(s=>s.aim[1]),[1.6,1.6,3.2])
  const ends=parts.filter(p=>p.role==='wall'&&Math.abs(p.y-1.6)<p.height/2).sort((a,b)=>a.z-b.z)
  for(const [p,inset] of [[ends[0],1.5],[ends.at(-1),-1.5]]) {
    const z=p.z+inset
    full.push({from:[-5.4,1.79,z],aim:[p.x,3.1,z],tool:1})
  }
  const advance=n=>page.evaluate(n=>preview.advance(n),n)
  const pose=shot=>page.evaluate(({from,aim:[a,b,c]})=>{
    const {player:p,walk}=preview
    for(let retry=0;retry<6;retry++) {
      const path=window.nextLeg(walk,p,from)
      if(!path&&!(Math.hypot(p.x-from[0],p.z-from[2])<.15&&walk.safe(p))) {
        if(!preview.stats().active)break
        preview.advance(30)
      } else if(path?.length)preview.advance(path.length,path)
      else {
        p.yaw=Math.atan2(p.x-a,p.z-c)
        p.pitch=Math.atan2(b-p.y-1.64,Math.hypot(p.x-a,p.z-c))
        return
      }
    }
    throw Error('行走受阻 '+from)
  },shot)
  await pose(full[0])
  await advance(24)
  const hits=[]
  let collapsed=false
  for(let i=0;i<full.length+16;i++) {
    const shot=full[i]??await page.evaluate(id=>window.coreShot(id,window.nextLeg,1.6),id)
    assert(shot,'无可达的内柱或破口')
    await page.keyboard.press('Digit2')
    await pose(shot)
    await advance(36)
    const tick=await page.evaluate(()=>preview.tick)
    await page.keyboard.down('KeyF')
    try {await advance(1)}
    finally {await page.keyboard.up('KeyF')}
    const {hit,roof}=await page.evaluate(id=>({hit:preview.lastStrike,
      roof:[...preview.debris].some(d=>d.boxes.some(b=>b.role==='roof'&&b.id.startsWith(id+'/')))}),id)
    assert(hit?.allowed&&hit.tick===tick&&hit.id.startsWith(id+'/'),JSON.stringify({hit,shot}))
    hits.push({tick,aim:shot.aim,hit:hit.id})
    if(roof) {collapsed=true;break}
    await advance(24)
  }
  console.log('实击',JSON.stringify(hits))
  assert(collapsed&&hits.length>=full.length,'未完成两端加击并使屋顶失稳')
  assert.deepEqual(hits.map(h=>h.hit.slice(id.length+1)),
    ['o/16','o/0','o/25','o/25','o/22','o/20','column/3','column/1'])
  assert.deepEqual(hits.slice(-2).map(h=>h.aim[1]),[1.6,1.6])
  await page.evaluate(([x,,z])=>{
    const p=preview.player
    p.yaw=Math.atan2(x-p.x,z-p.z)
    p.pitch=.45
    preview.advance(35,Array(35).fill([0,-1]))
  },full[0].from)
  const result=await page.evaluate(source=>{
    let steps=0
    const active=d=>!d.body.isSleeping()&&!d.body.isFixed()
    const owns=d=>d.boxes.some(b=>b.id===source)
    const trace=[]
    while(steps<12000) {
      const {active:n,stable}=preview.stats()
      if(!n&&stable)break
      if(steps===1000||steps===6000)trace.push({steps,active:n,
        source:[...preview.debris].filter(d=>active(d)&&owns(d)).map(d=>[d.serial,...d.worldCenter.toArray()])})
      preview.advance(10)
      steps+=10
    }
    const {debris}=preview
    const graph=preview.grounding()
    const {active:n,stable}=preview.stats()
    const pieces=[...debris].filter(owns).map(d=>{
      const path=[]
      let next=d.serial
      while(typeof next==='number'&&!path.includes(next)) {
        path.push(next)
        next=graph.get(next)
      }
      return {serial:d.serial,active:active(d),path,root:next,level:d.level,quiet:d.quiet,
        age:d.age,position:d.worldCenter.toArray(),velocity:d.body.linvel(),spin:d.body.angvel(),
        friction:d.boxes.map((_,i)=>d.body.collider(i).friction()),
        colliders:d.body.numColliders(),total:d.boxes.length,
        boxes:d.boxes.filter(b=>b.id===source).map(b=>[b.material,b.width,b.height,b.depth])}
    })
    return {steps,active:n,stable,bodies:debris.size,resting:graph.size,
      unrooted:[...graph].filter(([,root])=>root===null).map(([serial])=>serial),trace,pieces}
  },source)
  check()
  const {pieces,...summary}=result
  const volume=pieces.flatMap(d=>d.boxes).reduce((v,[,w,h,z])=>v+w*h*z,0)
  console.log('停稳复核',JSON.stringify({...summary,source:pieces.length,volume,
    paths:pieces.map(d=>[...d.path,d.root]),moving:pieces.filter(d=>d.active)}))
  assert(result.pieces.length,'原件残材丢失')
  assert(result.stable&&!result.active,'12000 步仍未停稳')
  assert.equal(result.resting,result.bodies)
  assert.deepEqual(result.unrooted,[])
  for(const piece of pieces) {
    assert.equal(typeof piece.root,'string')
    assert(piece.boxes.every(([material])=>material==='concrete'))
    assert.equal(piece.colliders,piece.total)
    assert(piece.friction.every(f=>Math.abs(f-.65)<1e-6))
  }
} finally {await browser.close()}
