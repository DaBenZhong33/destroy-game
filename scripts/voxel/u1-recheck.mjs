import assert from 'node:assert/strict'
import {manualBackup} from '../manual-backup.mjs'

function count(id) {
  const w=window.preview
  const cells=boxes=>boxes.filter(b=>b.id===id).reduce((n,b)=>n+w.voxelCheck.occupancy(b).count,0)
  return [cells(w.surfaces),cells([...w.debris].flatMap(d=>d.boxes))]
}

async function strike(page,id,from,aim,kind='fixed') {
  const hit=await page.evaluate(({from,aim})=>{
    const w=window.preview
    const target=w.aim(from,aim,0)
    return w.voxelCheck.strike(from,aim)&&[target?.id,target?.kind]
  },{from,aim})
  assert.deepEqual(hit,[id,kind])
}

async function roundTrip(page,id) {
  const before=await page.evaluate(count,id)
  await page.evaluate(()=>{
    const v=preview.voxelCheck
    const save=JSON.parse(JSON.stringify(v.capture()))
    if(!v.valid(save)) throw Error('合法档案校验失败')
    v.apply(save)
  })
  assert.deepEqual(await page.evaluate(count,id),before)
}

// I-14：分别从重建状态复现。手动备份与文件导入走界面，不直接写库。
export async function recheck(page,scene) {
  await page.evaluate(()=>{
    const dialog=document.querySelector('dialog')
    dialog.close()
    dialog.style.visibility=''
    preview.voxelCheck.apply(null)
  })
  if(scene==='sample') {
    const id='orchard-interior-lab-6/b1158170-v1/6/room/0/wall/0'
    const from=[-25.0705,16.7792,36.425],aim=[-25.0705,16.7792,34.045]
    assert.deepEqual(await page.evaluate(count,id),[1269,0])
    await strike(page,id,from,aim)
    assert.deepEqual(await page.evaluate(count,id),[1268,0])
    await manualBackup(page)
    await page.reload()
    await page.waitForSelector('canvas[data-ready=true]',{timeout:90000})
    assert.deepEqual(await page.evaluate(count,id),[1268,0])
    const next=from.map((v,i)=>i===1?v+.1:v)
    const nextAim=aim.map((v,i)=>i===1?v+.1:v)
    await strike(page,id,next,nextAim)
    assert.deepEqual(await page.evaluate(count,id),[1267,0])
    await roundTrip(page,id)
    return {id,from,aim,next,nextAim,counts:[1269,1268,1268,1267]}
  }

  const car='prop/car:taxi/0'
  const bad=await page.evaluate(id=>{
    const v=preview.voxelCheck
    v.split(id,'x',-17.383)
    const save=v.capture()
    if(!v.valid(save)) throw Error('同号合法分离件被拒绝')
    save.retained=save.retained.filter(p=>p.id!==id)
    if(v.valid(save)) throw Error('未拒绝隐式固定重复归属')
    v.apply(null)
    return save
  },car)
  const id='decor/86', from=[-7.62,2.21225,6.567],aim=[-7.65,2.21225,6.567]
  assert.deepEqual(await page.evaluate(count,id),[60,0])
  await strike(page,id,from,aim)
  assert.deepEqual(await page.evaluate(count,id),[59,0])
  await roundTrip(page,id)
  const current=await page.evaluate(()=>preview.voxelCheck.capture())
  await page.click('#pause')
  const upload=page.waitForEvent('filechooser')
  await page.click('#save-import')
  await (await upload).setFiles({name:'duplicate.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))})
  await page.waitForFunction(()=>document.querySelector('#save-message').textContent==='存档无效，当前进度未变。')
  assert.deepEqual(await page.evaluate(()=>preview.voxelCheck.capture()),current)
  assert.deepEqual(await page.evaluate(count,car),[1288,0])
  await page.click('#resume')
  await page.evaluate(id=>{
    const v=preview.voxelCheck
    v.apply(null)
    v.split(id,'x',-7.8)
  },id)
  assert.deepEqual(await page.evaluate(count,id),[0,60])
  await strike(page,id,from,aim,'debris')
  assert.deepEqual(await page.evaluate(count,id),[0,59])
  await roundTrip(page,id)
  await strike(page,id,from,aim,'debris')
  assert.deepEqual(await page.evaluate(count,id),[0,58])
  return {car,rejected:true,carCounts:[1288,0],id,from,aim,fixed:[60,59],dynamic:[60,59,59,58]}
}
