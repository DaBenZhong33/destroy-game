import assert from 'node:assert/strict'
import {json} from './io.mjs'
import {coverage} from './photos.mjs'
import {matches} from './match-report.mjs'

export const materials=json('data/nyc/materials.json')

// 候选照片可用于解释缺失。未能辨清楼界时禁止据此填写任何观测。
export function checkEvidence(records,observed) {
  assert.equal(records.length,coverage.length)
  const index=new Map(records.map(r=>[r.face,r]))
  for(const [face,allowed] of coverage) {
    const row=index.get(face)
    assert(row?.photos && row.note.trim(),face)
    assert([...row.photos].every(tag=>allowed.includes(tag)),face)
    const match=matches.find(m=>m[0]===face)
    assert(row.photos.includes(match[1]),face)
    if(match[4]!=='可辨')assert(!observed(row),face+' 楼界未定')
  }
}

export function checkMaterials(rows) {
  checkEvidence(rows,r=>r.material!==null)
  for(const r of rows) {
    assert([null,'砖','石','玻璃'].includes(r.material),r.face)
    assert(r.material===null?r.confidence==='none':['medium','low'].includes(r.confidence),r.face)
  }
}

export function materialReport() {
  checkMaterials(materials)
  const count=m=>materials.filter(r=>r.material===m).length
  const confidence={medium:'中',low:'低',none:'无'}
  const rows=materials.map(r=>'| '+[r.face,r.photos,r.material??'未知',confidence[r.confidence],r.note].join(' | ')+' |')
  return `# NYC-010 临街外墙材质

按[影像索引](coverage.md)与[楼界](matching.md)检查上部主墙。助手目视识别为砖 ${count('砖')} 面、玻璃 ${count('玻璃')} 面、整面石材 ${count('石')} 面，未知 ${count(null)} 面。石质窗框和雕花见 175067、122442 等，无法凭照片区分天然石材、预制件或仿石。颜色相似不能代替砌缝或框架证据。

| 楼 / 面 | 图 | 主墙 | 置信 | 混合材料与缺口 |
| --- | --- | --- | --- | --- |
${rows.join('\n')}

有清晰分缝、玻璃反射和框线时标中，局部遮挡或远景的候选标低，涂层遮住基层或楼界存疑则保留未知。玻璃塔有材质记录，因反射缺失主墙色。商铺卷帘、金属梯、窗框不单独算主墙。分类只供外观生成，不推定结构、承重路径、墙厚或可拆强度。未做现场查验。

[分面观测](../../data/nyc/materials.json)保留照片代号和依据，离线运行 \`node --test tests/nyc-materials.test.mjs\` 核对完整性、来源与未知项。\n`
}
