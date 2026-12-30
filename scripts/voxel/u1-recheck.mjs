import assert from 'node:assert/strict'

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

export async function recheck(page,scene) {
  await page.evaluate(()=>{
    const dialog=document.querySelector('dialog')
    dialog.close()
    dialog.style.visibility=''
    preview.rebuild()
  })
  if(scene==='sample') {
    const id='orchard-interior-lab-6/b1158170-v1/6/room/0/wall/0'
    const from=[-25.0705,16.7792,36.425],aim=[-25.0705,16.7792,34.045]
    assert.deepEqual(await page.evaluate(count,id),[1269,0])
    await strike(page,id,from,aim)
    assert.deepEqual(await page.evaluate(count,id),[1268,0])
    assert.deepEqual(await page.evaluate(count,id),[1268,0])
    const next=from.map((v,i)=>i===1?v+.1:v)
    const nextAim=aim.map((v,i)=>i===1?v+.1:v)
    await strike(page,id,next,nextAim)
    assert.deepEqual(await page.evaluate(count,id),[1267,0])
    return {id,from,aim,next,nextAim,counts:[1269,1268,1268,1267]}
  }

  const car='prop/car:taxi/0'
  await page.evaluate(id=>{
    const v=preview.voxelCheck
    v.split(id,'x',-17.383)
    preview.rebuild()
  },car)
  const id='decor/86', from=[-7.62,2.21225,6.567],aim=[-7.65,2.21225,6.567]
  assert.deepEqual(await page.evaluate(count,id),[60,0])
  await strike(page,id,from,aim)
  assert.deepEqual(await page.evaluate(count,id),[59,0])
  assert.deepEqual(await page.evaluate(count,car),[1288,0])
  await page.evaluate(id=>{
    const v=preview.voxelCheck
    preview.rebuild()
    v.split(id,'x',-7.8)
  },id)
  assert.deepEqual(await page.evaluate(count,id),[0,60])
  await strike(page,id,from,aim,'debris')
  assert.deepEqual(await page.evaluate(count,id),[0,59])
  await strike(page,id,from,aim,'debris')
  assert.deepEqual(await page.evaluate(count,id),[0,58])
  return {car,carCounts:[1288,0],id,from,aim,fixed:[60,59],dynamic:[60,59,58]}
}
