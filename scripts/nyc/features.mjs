import assert from 'node:assert/strict'
import {json} from './io.mjs'
import {attributes} from './attributes.mjs'
import {checkEvidence} from './materials.mjs'

export const features=json('data/nyc/features.json')
const count=n=>Number.isSafeInteger(n)&&n>=0

export function checkFeatures(records) {
  checkEvidence(records,r=>[r.rows,r.doors,r.shops,r.escape].some(v=>v!==null))
  const floors=new Map(attributes().map(a=>[a.key,a.floors.value]))
  for(const {face,rows,doors,shops,escape} of records) {
    const n=floors.get(face.split('/')[0])
    assert(count(n)&&n>0,face)
    assert(rows===null || (Array.isArray(rows)&&rows.length===n&&rows.some(count)&&rows.every(k=>k===null||count(k))),face)
    assert([doors,shops].every(k=>k===null||count(k)),face)
    assert(escape===null||typeof escape==='boolean',face)
  }
  return floors
}

export function featureReport() {
  const floors=checkFeatures(features)
  const rows=features.map(f=>{
    const n=floors.get(f.face.split('/')[0])
    const cols=(f.rows??Array(n).fill(null)).map(c=>c??'·').join(' ')
    return '| '+[f.face,f.photos,cols,f.doors??'·',f.shops??'·',f.escape===null?'·':f.escape?'有':'未见',f.note].join(' | ')+' |'
  })
  const known=key=>features.filter(f=>f[key]!==null).length
  return `# NYC-011 窗列与街层特征

用[历史照片](coverage.md)逐层核对可见部分，按[法定层数](attributes.md)从一层往上排列。记录窗洞组数，连续玻璃按一个开口计，细分窗扇不重复算。· 为未知，不能作为零。入口含店门，店铺只记该面，转角不能累加。未见表示照片所示墙面未见外梯。助手判断有遮挡或跨年差异，数量和位置都需要现场或人工复查。

- ${known('rows')} 面能判断至少一层窗列，合计 ${features.flatMap(f=>f.rows??[]).filter(count).length} 个楼层。门和店铺总数分别仅有 ${known('doors')} 和 ${known('shops')} 面具备候选。外梯能判断 ${known('escape')} 面。
- 模板补全仅用于渲染。缺列按开间宽度或同墙已知列数排布，首层未知时使用示意入口和橱窗，外梯未知时省略。窗位、开口尺寸、铺面边界、檐口、梯位和色彩细节均为近似。不能从画外或被挡位置推断无门、无店或无梯。
- [原始记录](../../data/nyc/features.json)对整面缺失使用 null，局部缺失保留逐层空值。运行 \`node --test tests/nyc-features.test.mjs\` 核查层数、证据与缺失值。

| 楼 / 面 | 图 | 窗列（底至顶） | 入口 | 店铺 | 外梯 | 观察与遮挡 |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}\n`
}
