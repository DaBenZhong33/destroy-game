import {group,minPixels} from './masks.mjs'

export const tolerance=.05
export function medianColor(data,pixels) {
  if(!pixels.length)return null
  const parts=[0,1,2].map(k=>{
    const values=pixels.map(i=>data[i*4+k]).sort((a,b)=>a-b)
    const middle=Math.floor(values.length/2)
    const v=Math.round((values[middle]+values[Math.floor((values.length-1)/2)])/2)
    return v.toString(16).padStart(2,'0')
  })
  return '#'+parts.join('')
}

// 从编码 sRGB 转线性 RGB，再经 LMS 到 Oklab。ΔEOK 使用 0 至 1 范围的 L。
export function lab(hex) {
  const [r,g,b]=[1,3,5].map(i=>{
    const n=parseInt(hex.slice(i,i+2),16)/255
    return n<=.04045?n/12.92:((n+.055)/1.055)**2.4
  })
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b)
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b)
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b)
  return [.2104542553*l+.793617785*m-.0040720468*s,
    1.9779984951*l-2.428592205*m+.4505937099*s,
    .0259040371*l+.7827717662*m-.808675766*s]
}

export function delta(a,b) {
  const ref=lab(b)
  return Math.hypot(...lab(a).map((v,i)=>v-ref[i]))
}

export function colorSample({face,photo,light},{kept,reference},{data}) {
  return {face,photo,light,color:kept.length>=minPixels?medianColor(data,kept):null,ref:medianColor(data,reference)}
}

export function summary(samples) {
  const comparisons=samples.filter(s=>s.ref && s.color).map(s=>delta(s.ref,s.color)).sort((a,b)=>a-b)
  const n=comparisons.length
  const rank=q=>n?comparisons[Math.ceil(n*q)-1].toFixed(4):'—'
  return [n,comparisons.filter(v=>v<=tolerance).length,rank(.5),rank(.9),rank(1)]
}

const conditions={sun:'直射',cloud:'漫射',shade:'背光',reflection:'反射',mix:'混合'}
export function colorReport(samples) {
  const main=samples.slice(0,24)
  const stats=['校准','留验'].map(g=>'| '+[g,...summary(main.filter(s=>group(s.face)===g))].join(' | ')+' |')
  const rows=main.map(({face,photo,light,color,ref})=>{
    const diff=ref && color ? delta(color,ref) : null
    return '| '+[face,photo,conditions[light],color??'未知',ref??'无',diff?.toFixed(4)??'—',
      diff===null?'不计':diff<=tolerance?'范围内':'需复核'].join(' | ')+' |'
  })
  const repeat=samples.slice(24).map(({face,photo,light,color})=>{
    const base=main.find(s=>s.face===face)
    const shift=color && base.color ? lab(color)[0]-lab(base.color)[0] : null
    return '| '+[face,base.photo+' → '+photo,conditions[base.light]+' → '+conditions[light],color??'未知',
      shift===null?'—':delta(base.color,color).toFixed(4),shift?.toFixed(4)??'—'].join(' | ')+' |'
  })
  return `# NYC-009 临街墙色试验

使用[冻结方案](protocol.md)和[独立选区](../../data/nyc/regions.json)，每面只用一张主视角，不按得分换照片。颜色为 sRGB 8 位，比较阈值 ΔEOK ≤ ${tolerance}。20 面有候选色，4 面无可用颜色。14 面有助手预先划定的参考区，其余不计。未获得独立人工参考色，不能给出现实准确率。

| 分组 | 可比面 | 容差内 | 中位差 | P90 | 最大值 |
| --- | --- | --- | --- | --- | --- |
${stats.join('\n')}

| 楼 / 面 | 照片 | 光照 | 提取 | 对照 | ΔEOK | 判断 |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

留验中 93580/r、382407/o 的对照明显偏暗，122442/r 的对照偏蓝灰。复核时优先检查铁梯阴影、窗洞、浅色饰边和天空反射是否落入参考框。另两面 175067/o、731963/r 也超出容差。这里保留原值，不通过重新框选提高分数。

## 复拍偏差

ΔL 为复拍减主视角的 Oklab 亮度。正值表示复拍更亮。不同年份、白平衡、角度与遮挡混杂，不能将全部差异归因于阴影。结果只用于识别不稳定面，不回填分数。

| 楼 / 面 | 照片 | 光照 | 复拍色 | ΔEOK | ΔL |
| --- | --- | --- | --- | --- | --- |
${repeat.join('\n')}

同一栋 719052 的两面在 B 图中分别比 A 图亮 0.1545、比 C 图暗 0.2830。同为漫射标记的 A、C 仍有较大差异。单张街景的取色不能直接当成统一日照下的墙面颜色。

[原始统计](../../data/nyc/colors.json)不随人工修正改变。持有[对应版本照片](coverage.md)时运行 \`node scripts/nyc/extract.mjs\` 在 checks/nyc 生成对照稿，程序先核验掩膜统计。离线测试见[色差用例](../../tests/nyc-colors.test.mjs)。\n`
}
