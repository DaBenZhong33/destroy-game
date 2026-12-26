import assert from 'node:assert/strict'
import {readdir,readFile,writeFile} from 'node:fs/promises'
import {inspect,sum,supportPath} from './collapse-check.mjs'

const dir='docs/nyc/collapse/'
const structures=JSON.parse(await readFile('data/nyc/structure.json','utf8'))
const files=await readdir(dir)
assert.equal(new Set(structures.map(b=>b.id)).size,20)
for(const ext of ['.json','.jpg'])assert.equal(files.filter(n=>n.endsWith(ext)).length,40,ext+' 数量不符')
const label={local:'局部',full:'整楼'}

async function load(building,route) {
  const base=dir+building.id+'-'+route
  const data=JSON.parse(await readFile(base+'.json','utf8'))
  return inspect(building,route,data,await readFile(base+'.jpg'))
}

const local=[],full=[]
for(const b of structures) {
  local.push(await load(b,'local'))
  full.push(await load(b,'full'))
}
const all=[...local,...full]
const count=fn=>all.filter(fn).length
const pair=full.findIndex((r,i)=>!local[i].adjacent.length&&!Object.keys(local[i].settled.neighbours).length&&
  r.adjacent.some(h=>h.id.startsWith('front/b')&&h.source.startsWith('front/'+r.id+'/')))
const chain=full[pair],control=local[pair]
const tilt=full.find(r=>r.rest.maxTilt>=85)
assert(chain&&control&&tilt,'缺少倾倒或同栋连锁与未波及对照')
const contact=chain.adjacent.find(h=>h.id.startsWith('front/b')&&h.source.startsWith('front/'+chain.id+'/'))
assert(contact,'缺少样本楼之间的撞击')
const peak=k=>Math.max(...all.map(r=>r.peaks[k]))
const corner=full.find(r=>r.id==='b719052-v1')
const maxRise=Math.max(...all.map(r=>r.walk.rise))
const largest=all.reduce((a,b)=>a.save.bytes>=b.save.bytes?a:b)
const retained=full.find(r=>r.id==='b127667-v1')
const side=full.find(r=>r.id==='b28458-v1')
const reviewed=side.settled.review
assert(reviewed?.length&&reviewed.every(b=>b.source==='front/b28458-v1/side/14'),'缺少侧墙复核')
const witness=reviewed.reduce((a,b)=>a.volume>=b.volume?a:b)
const chainIds=supportPath(side.support.graph,witness.serial)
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
  '## 复核',
  '',
  '- '+retained.link+' 原两击只局部失托；[独立复现](../../../tests/nyc-collapse.test.mjs)验证仍有 20 根柱、10 根梁、224 块板和 51 块屋顶支撑。整楼路线继续命中内柱后才失稳。',
  '- '+corner.link+' 整楼路线相邻击打之间的实走水平路程与耗时（含复击、等待）依次为 '+
    corner.walk.intervals.slice(1).map(i=>i.distance.toFixed(2)+' 米 / '+(i.steps/60).toFixed(2)+' 秒').join('、')+
    '。首段换位实际行走 '+(corner.walk.intervals[1].walkSteps/60).toFixed(2)+' 秒。该路线逐步峰值 '+corner.walk.peak.toFixed(3)+' 米/秒。40 条路线均从出生点核对到复击，单步水平位移不超过 0.1 米（另容许坐标舍入误差 0.000002 米）。'+
    '轨迹 extra.track 按固定步编号记录脚下坐标，path 是行走起止步，hit.tick + 1 对应落锤帧。',
  '- 从出生至复击（含坍塌运动期间）逐步核查，单步最大上升 '+maxRise.toFixed(6)+' 米，超过 0.21 米即拒绝。40 条路线均在原停稳位置通过站立净空与落脚检查。',
  '- 每条路线停稳后在独立临时浏览器上下文手动备份并导出。40 份导出文件的 SHA-256 均与实际写入的手动槽、默认槽一致；最大为 '+largest.link+' '+label[largest.route]+'路线 '+largest.save.bytes+' 字节。'+
    '复击后重建，'+count(r=>r.save.source==='manual')+' 次保留本轮已落盘的稳定备份，'+count(r=>r.save.source==='current')+' 次保存复击后已稳定的现场。手动槽未变、默认槽清空。见 extra.save；未执行读档恢复。',
  '- '+side.link+' 原高层侧墙 `side/14` 的 '+reviewed.length+' 个剩余盒见停稳帧 review。最大盒中心高度从 '+
    witness.from[1].toFixed(3)+' 米变为 '+witness.at[1].toFixed(3)+' 米，实际接触链为 `'+chainIds.join(' → ')+'`。',
  '- 所有停稳帧共查 '+all.reduce((n,r)=>n+r.support.graph.size,0)+' 个刚体实例（含邻楼和街具），每件均沿接触到达固定支点。'+
    '停稳帧 grounding 以 [刚体序号, 下级序号或固定支点编号] 记录，缺边、闭环或无支点均不通过。小位移不单独判为悬空。',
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
  '物理耗时是推进批次累计值的采样峰，不等于单帧耗时。撞伤按实际新增损伤事件计，邻楼数值是其中的次数。'
]
for(const rows of [local,full]) {
  const route=rows[0].route
  lines.push('','## '+label[route],'',
    route==='full'?'下降依次为原二层及以上临街墙、侧背墙、楼板、屋顶的体积加权平均值。':
      '下降取停稳样本中首个失效墙柱的代表盒，若该源件未被抽中则取首个样本。负值表示向上移位。','',
    '| 楼号与图 | 击数 | 停稳步 | 下降 m | 本栋残骸数 | 通行 | 复击减量 m³ | 撞伤总计 / 邻楼 | 负载峰 | 物理峰 ms |',
    '| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |',
    ...rows.map(r=>'| '+r.row.join(' | ')+' |'))
}
lines.push('','## 逐层支撑','',
  '按结构档案中原楼层与角色核对所有固定、动态盒。整楼路线二层及以上无原位固定盒。下表统计二层及以上四类主件（临街墙、侧背墙、楼板、屋顶）。'+
  '小下降包括上移，三维小位移按盒中心直线距离，两者阈值均为 0.5 米（含）。最长接触链按全场到固定支点的边数计。','',
  '停稳帧 layers 逐层列出各类原件数和体积、原位固定盒数量和体积、残骸盒数量和体积、加权下降 drop 和三维位移 travel。'+
  'low、small 分别为小下降与三维小位移盒数，后缀 Volume 为对应体积。bodies 和 smallBodies 可查实际接触路径。','',
  '| 楼号 | 上层数 | 动态盒 | 动态体积 m³ | 小下降 m³ | 三维小位移盒 | 三维小位移 m³ | 最长接触链 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for(const {link,support:{high,maxDepth}} of full) {
  lines.push('| '+[link,new Set(high.map(g=>g.level)).size,sum(high,'boxes'),sum(high,'volume').toFixed(3),
    sum(high,'lowVolume').toFixed(3),sum(high,'small'),sum(high,'smallVolume').toFixed(3),maxDepth].join(' | ')+' |')
}
await writeFile(dir+'README.md',lines.join('\n')+'\n')
console.log('已核验并汇总',all.length,'条实击路线')
