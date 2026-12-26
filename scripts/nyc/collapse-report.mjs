import assert from 'node:assert/strict'
import {readdir,readFile,writeFile} from 'node:fs/promises'
import jpeg from 'jpeg-js'

const dir='docs/nyc/collapse/'
const structures=JSON.parse(await readFile('data/nyc/structure.json','utf8'))
const files=await readdir(dir)
assert.equal(new Set(structures.map(b=>b.id)).size,20)
for(const ext of ['.json','.jpg'])assert.equal(files.filter(n=>n.endsWith(ext)).length,40,ext+' 数量不符')
const xyz=v=>v?.length===3&&v.every(Number.isFinite)
const label={local:'局部',full:'整楼'}

async function inspect({id,layout,inventory},route) {
  const stem=id+'-'+route,file=stem+'.json',prefix='front/'+id+'/',full=route==='full'
  const data=JSON.parse(await readFile(dir+file,'utf8'))
  const {frames,extra,scene,image}=data
  const {first,start,rest,hits,again,peaks,impacts,clean}=extra
  assert.equal(data.id+'/',prefix,file)
  assert.equal(data.route,route,file)
  assert.equal(scene.layout,layout,file)
  assert.equal(image,stem+'.jpg',file)
  const {width,height}=jpeg.decode(await readFile(dir+image))
  assert.equal(width*scene.height,height*scene.width*4,image)
  assert.deepEqual(frames.map(f=>f.name),['完好','运动','停稳','重建'],file)
  const [before,moving,settled,rebuilt]=frames
  assert.equal(before.fixed.parts,inventory.length,file)
  assert.equal(before.fixed.cut+before.fixed.missing+before.stats.bodies,0,file)
  assert.deepEqual(before.neighbours,{},file)
  assert(moving.rubble.active>0&&settled.rubble.bodies>0&&settled.stats.active===0,file)
  for(const f of [moving,settled]) {
    assert(f.pixelsChanged>100&&f.rubble.boxes>0,file)
    assert.equal(f.rubble.boxes,f.rubble.colliders,file)
    assert.equal(f.fixed.boxes,f.fixed.supported,file)
    assert(f.rubble.samples.length&&f.rubble.samples.every(s=>s.source.startsWith(prefix)&&xyz(s.at)),file)
  }
  assert(clean&&rebuilt.rubble.boxes===0&&rebuilt.stats.bodies===0,file)
  assert.deepEqual(rebuilt.fixed,before.fixed,file)
  assert.deepEqual(rebuilt.neighbours,{},file)
  assert(first.startsWith(prefix)&&start.roof===full&&rest.roof===full,file)
  if(full)assert(start.side&&rest.roofDrop>.5&&rest.high>.5&&rest.back>.5,file)

  assert(hits.length>=2,file)
  for(const [i,{hit,path,from,aim,tool}] of hits.entries()) {
    assert(path?.length&&xyz(from)&&xyz(aim)&&(tool===0||tool===1),file)
    assert(hit.allowed&&hit.id.startsWith(prefix)&&hit.distance<=(tool===1?8:3),file)
    assert(hit.tick>(i?hits[i-1].hit.tick:before.tick),file)
  }
  const last=hits.at(-2).hit,second=hits.at(-1).hit
  assert(last.tick<moving.tick&&moving.tick<settled.tick&&settled.tick<second.tick,file)
  assert(second.kind==='debris'&&second.id===again.hit.id&&again.before>again.after,file)
  const p=again.passage
  assert(p.staticSafe&&xyz(p.actual)&&xyz(p.point),file)
  const passage=p.blocked?'阻挡':Math.abs(p.actual[1]-p.point[1])>.01?'高差':'通行'
  for(const h of impacts) {
    assert(h.source&&h.id&&xyz(h.point)&&h.speed>0&&h.mass>0&&h.tick<=settled.tick,file)
  }
  const adjacent=impacts.filter(h=>h.id.startsWith('front/')&&!h.id.startsWith(prefix))
  for(const h of adjacent)assert(settled.neighbours[h.id.split('/',2).join('/')]?.cut,file+' 缺少邻楼切口：'+h.id)
  for(const [key,n] of Object.entries(settled.neighbours)) {
    const ids=new Set(adjacent.filter(h=>h.id.startsWith(key+'/')).map(h=>h.id))
    assert(ids.size&&ids.size===n.cut,file+' 邻楼切口与接触记录不符：'+key)
  }
  for(const k of ['bodies','active','boxes','physicsMs','damageMs','meshMs'])
    assert(Number.isFinite(peaks[k])&&peaks[k]>=0,file)
  const sample=settled.rubble.samples.find(s=>s.source===first)??settled.rubble.samples[0]
  const delta=sample.box[1]-sample.at[1]
  const drop=full?[rest.roofDrop,rest.high,rest.back]:[delta]
  const link='['+id+']('+file+')'
  const row=[link+' [图]('+image+')',hits.length-1,settled.tick-last.tick,
    drop.map(v=>v.toFixed(2)).join(' / '),settled.rubble.bodies,passage,
    (again.before-again.after).toFixed(6),impacts.length+' / '+adjacent.length,
    [peaks.bodies,peaks.active,peaks.boxes].join(' / '),peaks.physicsMs.toFixed(1)]
  return {id,link,row,route,rest,peaks,adjacent,settled,passage}
}

const local=[],full=[]
for(const b of structures) {
  local.push(await inspect(b,'local'))
  full.push(await inspect(b,'full'))
}
const all=[...local,...full]
const count=fn=>all.filter(fn).length
const pair=full.findIndex((r,i)=>!local[i].adjacent.length&&!Object.keys(local[i].settled.neighbours).length&&
  r.adjacent.some(h=>h.source.startsWith('front/'+r.id+'/')))
const chain=full[pair],control=local[pair]
const tilt=full.find(r=>r.rest.maxTilt>=85)
assert(chain&&control&&tilt,'缺少倾倒或同栋连锁与未波及对照')
const contact=chain.adjacent.find(h=>h.id.startsWith('front/b')&&h.source.startsWith('front/'+chain.id+'/'))
assert(contact,'缺少样本楼之间的撞击')
const peak=k=>Math.max(...all.map(r=>r.peaks[k]))
const lines=[
  '# 20 栋实击记录',
  '',
  '重跑与限制见[V2.12](../../milestones/V2.12.md#逐栋取证)。',
  '',
  '按[结构档案](../../../data/nyc/structure.json)核对 40 条独立路线。全部从完好开始，停稳后复击减材，重建后固定盒恢复，动态件清空。'+
    '通行探针记录阻挡 '+count(r=>r.passage==='阻挡')+' 次、高差 '+count(r=>r.passage==='高差')+' 次、通行 '+count(r=>r.passage==='通行')+' 次。',
  '',
  '楼号链接含击打顺序、路径、首个失效墙柱、位姿、接触和复击点。图从左至右为完好、运动、停稳、重建。'+
    '击数不含最后一次复击，停稳步为最后一次致塌击打到首次采样无活跃刚体的步数。复击减量只计对应源件的动态体积。'+
    '通行按相同起点和方向比较有无残骸的移动结果，只描述探针经过的位置。',
  '',
  '## 对照',
  '',
  '- 倾倒：'+tilt.link+' 整楼路线停稳后，原高于 5 米的墙段最大转角 '+tilt.rest.maxTilt.toFixed(1)+'°，屋顶平均下降 '+tilt.rest.roofDrop.toFixed(2)+' 米。转角是单个墙段值，不是整栋刚性转角。',
  '- 连锁：'+chain.link+' 整楼路线第 '+contact.tick+' 步，`'+contact.source+'` 撞伤 `'+contact.id+'`，法向相对速度 '+contact.speed.toFixed(2)+' 米/秒，接触点 ('+contact.point.map(v=>v.toFixed(3)).join(', ')+')。',
  '- 未波及：'+control.link+' 同栋局部路线没有邻楼受击事件、切口、缺件或脱落盒。共 '+count(r=>r.adjacent.length)+' 条路线出现邻楼撞伤。',
  '',
  '## 负载读法',
  '',
  '负载列为全场总刚体、活跃刚体、残骸盒的独立采样峰，40 条路线最高分别为 '+[peak('bodies'),peak('active'),peak('boxes')].join('、')+'。'+
    '物理耗时是推进批次累计值的采样峰（首批局部 16 步、整楼 35 步，随后每批 10 步），不等于单帧耗时。撞伤按实际新增损伤事件计，邻楼数值是其中的次数。'
]
for(const rows of [local,full]) {
  const route=rows[0].route
  lines.push('','## '+label[route],'',
    route==='full'?'下降依次为屋顶按体积加权的平均值、原高于 5 米墙段的最大值、其中侧背墙的最大值。':
      '下降取停稳样本中首个失效墙柱的代表盒，若该源件未被抽中则取首个样本。负值表示向上移位。','',
    '| 楼号与图 | 击数 | 停稳步 | 下降 m | 本栋残骸数 | 通行 | 复击减量 m³ | 撞伤总计 / 邻楼 | 负载峰 | 物理峰 ms |',
    '| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |',
    ...rows.map(r=>'| '+r.row.join(' | ')+' |'))
}
await writeFile(dir+'README.md',lines.join('\n')+'\n')
console.log('已核验并汇总',all.length,'条实击路线')
