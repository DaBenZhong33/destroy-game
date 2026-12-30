import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'

// 直接查询该离线测试上下文的已提交槽，不调用恢复接口、不读取或改动用户的库。
function slots(page) {
  return page.evaluate(async()=>{
    const request=indexedDB.open('nyc-v3-'+document.querySelector('canvas').dataset.layout)
    const db=await new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    try {
      const tx=db.transaction('saves')
      const result={}
      for(const name of ['manual','auto','before']) {
        const read=tx.objectStore('saves').get(name)
        read.onsuccess=()=>{result[name]=read.result}
      }
      await new Promise((resolve,reject)=>{
        tx.oncomplete=resolve
        tx.onabort=()=>reject(tx.error)
      })
      for(const [name,value] of Object.entries(result))if(value) {
        const bytes=new TextEncoder().encode(JSON.stringify(value))
        const digest=await crypto.subtle.digest('SHA-256',bytes)
        const sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('')
        result[name]={sha256,bodies:value.rubble.length,cuts:value.cuts.length,player:value.player}
      }
      return result
    } finally {db.close()}
  })
}

function current(page) {
  return page.evaluate(()=>{
    const {player,walk,tick,cuts,debris}=preview
    const {x,y,z,yaw,pitch}=player
    return {tick,safe:walk.safe(player),stable:preview.stats().stable,player:{x,y,z,yaw,pitch},
      bodies:debris.size,cuts:[...cuts.values()].reduce((n,c)=>n+c.length,0)}
  })
}

export async function backup(page,settled) {
  const state=await current(page)
  assert(state.safe&&state.stable&&state.tick===settled.tick,'停稳时玩家与碰撞体重叠或未站稳')
  await page.locator('#pause').click()
  await page.locator('#save-backup').click()
  await page.waitForFunction(()=>!document.querySelector('#save-backup').disabled,null,{timeout:5000})
  assert.equal(await page.locator('#save-message').textContent(),'已备份当前进度')
  const [download]=await Promise.all([
    page.waitForEvent('download',{timeout:5000}),page.locator('#save-export').click()
  ])
  assert.equal(await page.locator('#save-message').textContent(),'已导出进度文件')
  const bytes=await readFile(await download.path())
  const exported=JSON.parse(bytes.toString('utf8'))
  assert.equal(exported.scene,await page.locator('canvas').getAttribute('data-layout'))
  assert.equal(exported.version,3)
  const sha256=createHash('sha256').update(bytes).digest('hex')
  const {manual,auto,before}=await slots(page)
  assert.equal(before,undefined)
  assert.deepEqual(manual,auto)
  assert.deepEqual(manual,{sha256,bodies:state.bodies,cuts:state.cuts,player:state.player})
  await page.bringToFront()
  await page.locator('#resume').click()
  await page.waitForFunction(()=>document.hasFocus()&&!document.querySelector('dialog').open)
  assert.deepEqual(await current(page),state,'备份或导出改变现场')
  return {...state,sha256,bytes:bytes.length,manual:manual.sha256,auto:auto.sha256}
}

export async function checkRebuild(page,save,reset) {
  const state=await current(page)
  await reset()
  assert.equal(await page.locator('#save-message').textContent(),'街区已重建')
  assert(await page.locator('#save-undo').isEnabled())
  const {manual,auto,before}=await slots(page)
  assert.equal(auto,undefined)
  assert.equal(manual.sha256,save.sha256)
  // 复击后如已稳定则备份当前进度，仍在运动时只能保留上次稳定快照。
  if(state.stable) {
    assert.equal(before.bodies,state.bodies)
    assert.equal(before.cuts,state.cuts)
    assert.deepEqual(before.player,state.player)
  } else assert.deepEqual(before,manual)
  return {...save,before:before.sha256,source:state.stable?'current':'manual',cleared:true}
}
