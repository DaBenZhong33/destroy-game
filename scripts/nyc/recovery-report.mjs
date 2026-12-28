import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {parseArgs} from 'node:util'
import {archive,previewHash} from './recovery-session.mjs'
import structures from '../../data/nyc/structure.json' with {type:'json'}
import {verifyDamage} from './recovery-state.mjs'

// 只有显式指定楼号和高度才读取补测，默认报告不能吞掉原路线失败。
const {values,positionals}=parseArgs({options:{height:{type:'string'}},allowPositionals:true})
const alternative=values.height===undefined?undefined:'b'+positionals[0]+'-v1'
assert.equal(positionals.length,alternative?1:0)
if(alternative) {
  assert(structures.some(b=>b.id===alternative)&&Number(values.height)>=.6&&Number(values.height)<=2.4)
  console.log('整楼补测',alternative,'内柱高度',values.height,'米，非原路线')
}

async function read(name) {
  const item=JSON.parse(await readFile(archive+'/'+name+'.json','utf8'))
  assert.equal(item.previewHash,previewHash,name+' 预览不一致')
  assert(!item.failed,item.failed)
  assert(item.boots.every(b=>b.exited&&b.pid>0))
  assert.equal(new Set(item.boots.map(b=>b.pid)).size,item.boots.length)
  return item
}

const stats={cases:0,bodies:0,boxes:0,blocked:0,step:0,open:0,manual:0,current:0,largest:0,
  position:0,rotation:0,collision:0}
async function check(key,route) {
  const changed=alternative===key&&route==='full'
  const file=key+'-'+route+(changed?'-height-'+Number(values.height):'')
  const data=await read(file)
  if(changed)assert.equal(data.height,Number(values.height))
  const {boots,before,after,rooted,continued,save,errors,passage}=data
  assert.equal(data.route,route)
  assert.equal(data.id,'front/'+key)
  assert.equal(boots.length,2)
  assert.deepEqual(before,after,file)
  assert.equal(before.bodies,rooted)
  assert.equal(save.bodies,rooted)
  assert.equal(save.sha256,save.manual)
  assert.equal(save.sha256,save.auto)
  assert(save.stable&&save.safe&&save.cleared&&save.cuts>0&&save.bytes>0)
  assert(['manual','current'].includes(save.source)&&save.before)
  assert.deepEqual(save.player,before.player)
  assert(before.bodies<=1024&&before.boxes+before.retainedBoxes<=12000)
  assert(errors.position<.0001&&errors.rotation<.00001&&errors.collision<.0001)
  assert(continued.id.startsWith(data.id+'/')&&continued.before>continued.after+1e-8)
  assert(passage.staticSafe&&typeof passage.safe==='boolean')
  if(route==='overlap') {
    const {adjacent}=data
    assert(data.drops.roof>1&&adjacent.drops.roof>1)
    assert(before.owners[key]>0&&before.owners[adjacent.id.slice(6)]>0)
    assert.equal(adjacent.before,adjacent.after)
    return
  }
  verifyDamage({summary:before,drops:data.drops},data.id,route==='full')
  stats.cases++
  stats.bodies+=rooted
  stats.boxes+=before.boxes
  stats[save.source]++
  stats.largest=Math.max(stats.largest,save.bytes)
  for(const k of ['position','rotation','collision'])stats[k]=Math.max(stats[k],errors[k])
  const kind=passage.blocked?'blocked':Math.abs(passage.point[1]-passage.actual[1])>.01?'step':'open'
  stats[kind]++
  const label=({blocked:'阻挡',step:'高差',open:'可过'})[kind]
  return '['+(changed?'补测通过':'通过')+'，'+rooted+' / '+before.boxes+'，'+label+']('+file+'.json)'
}

assert.equal(new Set(structures.map(b=>b.id)).size,20)
for(const {id} of structures) {
  const local=await check(id,'local'),full=await check(id,'full')
  console.log('| '+id+' | '+local+' | '+full+' |')
}
assert.equal(stats.cases,40)
await check('b464366-v1','overlap')
const compat=await read('compatibility')
assert.deepEqual(compat.imports.map(i=>[i.bytes,i.accept]),[[4194303,true],[4194304,true],[4194305,false]])
assert(compat.large.bytes>4194304&&compat.oldLayoutRejected&&compat.legacy.unchanged)
console.log(previewHash,stats)
