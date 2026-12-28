import assert from 'node:assert/strict'
import legacy from '../../tests/fixtures/nyc-127667-v211.json' with {type:'json'}
import {sampleScene,customScene} from '../../src/game/city/types.ts'
import {isolated,record,exported} from './recovery-session.mjs'

const limit=4*1024*1024
const message=page=>page.locator('#save-message')
const yaw=page=>page.evaluate(()=>preview.player.yaw)
const restored='已恢复上次进度'
const invalid='存档无效，当前进度未变。'

async function upload(page,save,bytes,accept) {
  const raw=Buffer.from(JSON.stringify(save))
  const buffer=bytes?Buffer.concat([raw,Buffer.alloc(bytes-raw.length,32)]):raw
  await page.locator('#pause').click()
  const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.locator('#save-import').click()])
  await chooser.setFiles({name:'recovery.json',mimeType:'application/json',buffer})
  await page.waitForFunction(text=>document.querySelector('#save-message').textContent===text,
    accept?'已恢复进度':invalid,{timeout:5000})
  await page.locator('#resume').click()
}

// 仅在 isolated 新建的测试配置内模拟历史槽或超大结构化克隆，不修改真实用户库。
function slot(page,value) {
  return page.evaluate(async({name,value})=>{
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open(name)
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
    })
    try {
      const tx=db.transaction('saves',value?'readwrite':'readonly')
      const store=tx.objectStore('saves')
      if(value)store.put(value,'auto')
      const read=store.get('auto')
      await new Promise((resolve,reject)=>{
        tx.oncomplete=resolve
        tx.onabort=()=>reject(tx.error)
      })
      const bytes=new TextEncoder().encode(JSON.stringify(read.result))
      const hash=await crypto.subtle.digest('SHA-256',bytes)
      return {yaw:read.result.player.yaw,bytes:bytes.length,
        sha256:Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')}
    } finally {db.close()}
  },{name:'nyc-'+sampleScene,value})
}

const result=await isolated(async boot=>{
  const imports=[],scenes=[[sampleScene,.25],[customScene,.5],['orchard-1',.75]]
  const large=await boot(async(page,load)=>{
    const {value:sample}=await exported(page)
    const variant=angle=>({...sample,player:{...sample.player,yaw:angle}})
    for(const [bytes,angle] of [[limit-1,.125],[limit,.25],[limit+1,.375]]) {
      const accept=bytes<=limit
      const previous=accept?null:await slot(page)
      await upload(page,variant(angle),bytes,accept)
      const current=await slot(page)
      if(!accept)assert.deepEqual(current,previous)
      assert.equal(await yaw(page),accept?angle:.25)
      assert.equal(current.yaw,await yaw(page))
      imports.push({bytes,accept,yaw:current.yaw})
    }
    const valid=await slot(page)
    const old={...variant(1),scene:'orchard20-4'}
    await upload(page,old,0,false)
    assert.deepEqual(await slot(page),valid)
    assert.equal(await yaw(page),.25)
    for(const [scene,angle] of scenes.slice(1)) {
      await load(scene)
      assert(await page.locator('#save-restore').isDisabled())
      const {value}=await exported(page)
      const local={...value,player:{...value.player,yaw:angle}}
      await upload(page,local,0,true)
      await upload(page,sample,0,false)
      assert.equal(await yaw(page),angle)
      await load()
      assert.deepEqual(await slot(page),valid)
      await upload(page,local,0,false)
      assert.equal(await yaw(page),.25)
      assert.deepEqual(await slot(page),valid)
    }
    return slot(page,{...variant(1.25),padding:'x'.repeat(limit)})
  })
  const original=await boot(async(page,load)=>{
    assert(large.bytes>limit)
    assert.equal(await message(page).textContent(),restored)
    assert.equal(await yaw(page),1.25)
    assert.deepEqual(await slot(page),large)
    for(const [scene,angle] of scenes.slice(1)) {
      await load(scene)
      assert.equal(await message(page).textContent(),restored)
      assert.equal(await yaw(page),angle)
    }
    await load()
    return slot(page,legacy)
  })
  const migrated=await boot(async page=>{
    assert.equal(await message(page).textContent(),restored)
    const state=await page.evaluate(()=>{
      const count=preview.debris.size
      const moving=preview.stats().active
      for(let i=0;i<1200&&!preview.stats().stable;i++)preview.advance(10)
      return {count,moving,stable:preview.stats().stable,retained:preview.supports.retained.size}
    })
    assert(state.count>0&&state.moving>0&&state.stable&&state.retained>0)
    assert.deepEqual(await slot(page),original)
    return state
  })
  return {imports,large,scenes,oldLayoutRejected:true,legacy:{original,migrated,unchanged:true}}
})
await record('compatibility',result)
console.log('通过',result)
