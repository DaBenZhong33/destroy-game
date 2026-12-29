import assert from 'node:assert/strict'
import {mkdir,mkdtemp,readFile} from 'node:fs/promises'
import {PNG} from 'pngjs'
import {launch,streetPage} from './nyc/browser.mjs'
import {sampleScene} from '../src/game/city/types.ts'
import {template} from '../src/game/interior/identity.ts'

const corner='front/b719052-v1/o/'
const wall=corner+'287', pane=corner+'8', rail=corner+'63'
const tower='front/b1158170-v1/o/', row='front/b28458-v1/r/'
await mkdir('checks',{recursive:true})
const folder=await mkdtemp('checks/sample-damage-')

// 排除工具和菜单，只比较准星周围的建筑像素。
function difference(a,b) {
  const {width:w,height:h}=a, r=Math.floor(Math.min(w,h)*.12)
  let changed=0
  for(let y=h/2-r;y<h/2+r;y++)for(let x=w/2-r;x<w/2+r;x++) {
    const i=4*(y*w+x)
    if([0,1,2].some(c=>Math.abs(a.data[i+c]-b.data[i+c])>24))changed++
  }
  return changed
}

function state(page) {
  return page.evaluate(()=>{
    const {cuts,missing,supports,surfaces,debris}=preview
    const box=b=>[b.id,b.material,b.x,b.y,b.z,b.width,b.height,b.depth]
    const pieces=[...debris].map(d=>{
      if(d.body.numColliders()!==d.boxes.length)throw new Error('残骸碰撞盒数量不符')
      const p=d.body.translation(),q=d.body.rotation()
      return {boxes:d.boxes.map(box),pose:[p.x,p.y,p.z,q.x,q.y,q.z,q.w]}
    })
    return {pieces,cuts:[...cuts],missing:[...missing].sort(),failed:[...supports.failed],
      retained:[...supports.retained].map(([id,boxes])=>[id,boxes.map(box)]),
      count:surfaces.length,remaining:surfaces.filter(b=>cuts.has(b.id)||supports.retained.has(b.id)).map(box).sort()}
  })
}

function compare({pieces,...actual},{pieces:saved,...expected}) {
  assert.deepEqual(actual,expected,'固定盒、切口或失托记录改变')
  assert.equal(pieces.length,saved.length)
  for(const [i,piece] of pieces.entries()) {
    assert.deepEqual(piece.boxes,saved[i].boxes)
    assert(piece.pose.every((x,j)=>Math.abs(x-saved[i].pose[j])<.0001),'残骸位置或朝向改变')
  }
}

async function run({page,ready,press,check,name},touch) {
  const ticks=async n=>page.waitForFunction(t=>preview.tick>=t,await page.evaluate(()=>preview.tick)+n)
  const settled=()=>page.waitForFunction(()=>preview.stats().stable)
  async function aim(x,z,pitch=0,yaw=Math.PI/2) {
    await page.evaluate(p=>Object.assign(preview.player,p),{x,z,y:.15,vy:0,grounded:true,yaw,pitch})
    await ticks(22)
    await settled()
  }
  async function faceWall() {
    await aim(-5.7,15.248)
    // 重建会重置玩家高度，等相机缓动结束再进行同机位像素比较。
    await ticks(60)
  }
  async function shot(label) {
    const png=PNG.sync.read(await page.locator('canvas').screenshot({path:folder+'/'+name+'-'+label+'.png'}))
    assert(new Set(png.data).size>160,'画面为空或色彩不足')
    return png
  }
  const volume=(id,loose=false)=>page.evaluate(({id,loose})=>{
    const boxes=loose?[...preview.debris].flatMap(d=>d.boxes):preview.surfaces
    return boxes.filter(b=>b.id===id).reduce((v,b)=>v+b.width*b.depth*b.height,0)
  },{id,loose})
  async function strike(id,kind='fixed',single=false) {
    const {target,previous}=await page.evaluate(()=>({target:preview.target(),previous:preview.lastStrike?.tick??-1}))
    assert.equal(target?.id,id,'瞄准时首个受阻部件不符')
    assert.equal(target.kind,kind)
    assert(target.allowed)
    if(single) {
      const {width,height}=page.viewportSize()
      await page.mouse.click(width/2,height/2,{button:'right'})
    } else if(touch)await press('#use')
    else await page.keyboard.press('KeyF')
    await page.waitForFunction(t=>preview.lastStrike?.tick>t,previous,{timeout:5000})
    const hit=await page.evaluate(()=>preview.lastStrike)
    assert.equal(hit.id,id,'落锤时首个受阻部件不符')
    assert.equal(hit.kind,kind)
    assert(hit.allowed)
  }
  async function damage(id,neighbor,label,blows=1,single=false) {
    const before=await volume(id), adjacent=await volume(neighbor)
    assert(before>0 && adjacent>0)
    const intact=await shot(label+'-前')
    let after=before
    for(let i=0;i<blows;i++) {
      if(single && i && await page.evaluate(()=>preview.target()?.id)!==id)break
      await strike(id,'fixed',single)
      const remaining=await volume(id)
      assert(remaining>0 && remaining<after,id+' 没有局部减材')
      after=remaining
      await ticks(12)
    }
    await ticks(60)
    assert.equal(await volume(neighbor),adjacent,neighbor+' 邻件误伤')
    assert(await page.evaluate(id=>preview.cuts.has(id),id))
    const changed=difference(intact,await shot(label+'-后'))
    assert(changed>100,label+' 命中区域画面未变化')
    console.log(name,label,id,'体积',before.toFixed(5),after.toFixed(5),'变化像素',changed)
    return intact
  }
  const message=text=>page.waitForFunction(t=>!document.querySelector('#save-backup').disabled &&
    document.querySelector('#save-message').textContent===t,text)
  async function backup(layout) {
    await settled()
    await press('#pause')
    await press('#save-backup')
    await message('已备份当前进度')
    const download=page.waitForEvent('download')
    await press('#save-export')
    const buffer=await readFile(await (await download).path())
    assert.equal(JSON.parse(buffer.toString('utf8')).scene,layout)
    await press('#resume')
    return buffer
  }
  async function reject(buffer,expected) {
    await press('#pause')
    await page.locator('#save-menu input[type=file]').setInputFiles({name:'other.json',mimeType:'application/json',buffer})
    await message('存档无效，当前进度未变。')
    compare(await state(page),expected)
    await press('#resume')
  }
  async function switchTo(layout) {
    await press('#pause')
    await press('#sample-toggle')
    await ready(layout)
  }

  // 在同一浏览器上下文先留下非空的原街角二版存档。
  await aim(-6.25,8.4)
  await strike('shell/east/pane/0')
  await ticks(30)
  const oldFile=await backup('orchard-1'), old=await state(page)
  assert(old.cuts.length>0)
  await switchTo(sampleScene)
  const pristine=await state(page)
  assert.equal(pristine.cuts.length,0)
  assert(await page.locator('#save-restore').isDisabled())
  const materials=await page.evaluate(ids=>ids.map(id=>preview.blueprint.parts.find(p=>p.id===id)?.material),
    [wall,pane,tower+'20',row+'30',rail])
  assert.deepEqual(materials,['brick','glass','glass','glass','metal'])

  // 从垂直的两条街瞄准同一角柱，另一面墙退到柱后，不能挡住或重复受击。
  const post=corner+'331', adjoining='front/b719052-v1/r/505'
  await aim(-6.55,7.835)
  await damage(post,adjoining,'墙角东面',6,true)
  assert.equal(await page.evaluate(()=>preview.target()?.id),adjoining,'墙角未贯通至下一段墙')
  await aim(-7.68,6.95,0,Math.PI)
  await damage(post,adjoining,'墙角北面',6,true)
  assert.equal(await page.evaluate(()=>preview.target()?.id),corner+'332','北面未贯通至下一段墙')
  await faceWall()
  const intact=await damage(wall,pane,'砖墙')
  assert.equal(await page.evaluate(()=>preview.target()?.id),wall,'浅坑被误判为打穿')
  await aim(-5.7,18.34)
  await damage(pane,corner+'4','橱窗')
  assert.equal(await page.evaluate(()=>preview.target()),null,'窗洞仍有遮挡')
  await aim(-9.5,37.242)
  await damage(tower+'20',tower+'24','玻璃塔')
  const behind=await page.evaluate(()=>preview.target())
  assert.equal(behind?.id,template+'/b1158170-v1/1/room/6/wall/1','玻璃塔窗洞未贯通到室内隔墙')
  assert(Math.abs(behind.distance-2.7205)<.001,'玻璃塔窗后命中距离异常')

  if(touch)await press('[data-tool="1"]')
  else await page.keyboard.press('Digit2')
  await aim(19.055,-4.75,.97,0)
  await damage(row+'30',row+'8','二层宽窗')
  assert.match(await page.evaluate(()=>preview.target()?.id),/^front\/b28458-v1\/slab\//,'二层宽窗未贯通至上方楼板')
  await aim(-4.6,11.46,.38)
  await strike(corner+'48')
  await ticks(30)
  assert.equal(await volume(rail,true),0)
  await aim(-4.6,10,.38)
  const held=await volume(rail)
  await strike(corner+'49')
  await page.waitForFunction(id=>[...preview.debris].some(d=>d.boxes.some(b=>b.id===id)),rail)
  await settled()
  const fallen=await state(page)
  assert(fallen.retained.some(([id])=>id===rail) && await volume(rail)<held)
  assert(fallen.pieces.some(p=>p.pose[1]<.5 && p.boxes.some(([id])=>id===rail)),'失托饰条没有落地')
  assert.equal(fallen.failed.length,0,'立面失托不应触发样板房坍塌')
  await aim(-4.6,10,-.54)
  await shot('失托')
  const sampleFile=await backup(sampleScene)
  for(const scene of ['orchard20-1','orchard20-2','orchard20-3','orchard20-3-demo','orchard20-4','orchard20-4-demo']){
    await reject(Buffer.from(JSON.stringify({...JSON.parse(sampleFile.toString('utf8')),scene})),fallen)
  }
  await reject(oldFile,fallen)
  await switchTo('orchard-1')
  await message('已恢复上次进度')
  await reject(sampleFile,old)
  await switchTo(sampleScene)
  await message('已恢复上次进度')
  compare(await state(page),fallen)

  await press('#pause')
  await press('#rebuild')
  await message('街区已重建')
  compare(await state(page),pristine)
  await press('#resume')
  await faceWall()
  assert.equal(await page.evaluate(()=>preview.target()?.id),wall)
  assert.equal(difference(intact,await shot('重建')),0,'重建后砖墙未恢复')
  await press('#pause')
  await press('#save-restore')
  await message('已恢复进度')
  compare(await state(page),fallen)
  await page.reload()
  await ready()
  compare(await state(page),fallen)
  await aim(-5.7,18.34)
  assert.equal(await page.evaluate(()=>preview.target()),null,'读档后窗洞重新封闭')
  await faceWall()
  await damage(wall,pane,'读档续拆',2)
  assert.equal(await page.evaluate(()=>preview.target()),null,'续拆后墙洞仍有遮挡')
  // 按恢复后的刚体姿态瞄准最大残片，不能沿用失托前的墙上坐标。
  const point=await page.evaluate(id=>{
    const size=b=>b.width*b.height*b.depth
    const [{d,box}]=[...preview.debris].flatMap(d=>d.boxes.filter(b=>b.id===id).map(box=>({d,box})))
      .sort((a,b)=>size(b.box)-size(a.box))
    return d.center.clone().copy(box).applyMatrix4(d.matrix)
  },rail)
  await aim(point.x+1.45,point.z,Math.atan2(point.y-1.79,1.45))
  const loose=await volume(rail,true)
  await strike(rail,'debris')
  const left=await volume(rail,true)
  assert(left<loose,'恢复后落地残件无法继续拆除')
  console.log(name,'落地饰条续拆',loose.toFixed(5),left.toFixed(5))
  check()
  console.log(name,'切削',fallen.cuts.length,'件，残骸',fallen.pieces.length,'件，重建、读档续拆及双向隔离通过',folder)
}

const browser=await launch()
try {
  for(const [width,height] of [[1280,720],[390,844]]) {
    const game=await streetPage(browser,{width,height,low:true,sample:false,webgl:process.argv.includes('--webgl')})
    try {await run(game,width<height)} finally {await game.page.close()}
  }
} finally {await browser.close()}
