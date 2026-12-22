import {datum,unknown} from './contract.mjs'
import {json} from './io.mjs'

export function bbl(value) {
  const key=String(value).replace(/\.0+$/,'')
  return /^[1-5]\d{9}$/.test(key) && !key.endsWith('000000000') ? key : null
}

function positive(value) {
  const n=Number(value)
  return n>0 && Number.isFinite(n) ? n : null
}

export function link(row,pluto,hpd,dob) {
  const billing=bbl(row.mappluto_bbl), physical=bbl(row.base_bbl)
  const lots=pluto.filter(p=>billing && bbl(p.bbl)===billing)
  const lot=lots.length===1 ? lots[0] : null
  const active=hpd.filter(p=>p.bin===row.bin && p.recordstatusid==='1')
  const building=active.length===1 ? active[0] : null
  const key=building && bbl(building.boroid+building.block.padStart(5,'0')+building.lot.padStart(4,'0'))
  const issues=[]
  if (!lot) issues.push(lots.length?'地块多匹配':'无唯一计费地块')
  if (!building) issues.push(active.length?'有效楼记录冲突':'无有效楼记录')
  if (building && (!physical || key!==physical)) issues.push('物理地块不符')
  const yr=positive(row.construction_year),py=positive(lot?.yearbuilt)
  const legal=building && physical && key===physical ? positive(building.legalstories) : null
  const pf=positive(lot?.numfloors),count=positive(lot?.numbldgs)
  const jobs=dob.filter(p=>p.bin__===row.bin).map(p=>Number(p.existingno_of_stories))
  if (count>1) issues.push('一地多楼')
  if (!yr || !py) issues.push('年份缺失')
  else if (yr!==py) issues.push('年份差异')
  if (!legal || !pf) issues.push('层数缺失')
  else if (legal!==pf) issues.push(count===1?'层数冲突':'与地块最高层数不同')
  const floors=legal ? datum(legal,'hpd',pf===legal && count===1?'medium':'low') :
    pf && count===1 ? datum(pf,'pluto','low') : unknown('缺少可单独归属的层数')
  const year=yr ? datum(yr,'oti',yr>2017 && py===yr?'medium':'low') :
    py && count===1 ? datum(py,'pluto','low') : unknown('缺少可单独归属的年份')
  const address=building && physical && key===physical ? building.housenumber+' '+building.streetname : null
  return {key:row.doitt_id,bin:row.bin,billing,physical,address,issues,year,floors,yr,py,legal,pf,count,jobs}
}

export function attributes() {
  const [source,pluto,hpd,dob]=['buildings','pluto','hpd','dob'].map(name=>json('data/nyc/'+name+'.json').rows)
  return json('data/nyc/sites.json').map(s=>link(source.find(row=>row.doitt_id===s.key),pluto,hpd,dob))
}

export function attributeReport() {
  const rows=attributes().map(a=>'| '+[a.key,a.address,a.billing,a.count,a.yr,a.py,a.legal,a.pf,
    a.issues.join('、')||'相符'].map(v=>v??'未知').join(' | ')+' |')
  return `# NYC-005 逐栋属性关联

核查日 2026-12-22。按 [OTI](../../data/nyc/buildings.json) 的 BIN 查 [HPD](../../data/nyc/hpd.json) 有效记录并交叉核对物理地块。按计费 BBL 关联 [PLUTO 26v3](../../data/nyc/pluto.json)。本批物理和计费编号均相同，共 19 个地块，20 条有效楼记录。门牌取自 HPD，转角可另有门牌。源表字段与许可见[清单](../NYC-SOURCES.md)。

| OTI | 楼址 | BBL | 栋 | OTI 年 | 地块年 | HPD 法定层 | 地块最高层 | 核对 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

- 档案按楼取 OTI 年和 HPD 法定层，二者均为来源字段。早期年份可能只可靠到年代。法定层数与可见窗层可能不同，地块层数可含局部层。来源不齐时只允许唯一单楼地块作低置信候选，保留未知。
- 464366 与 1158170 共用 1004150067。后者另有一条失效的 5 层记录，已排除。按 [DOB 申请的既有楼层汇总](../../data/nyc/dob.json)，前者有 9 条 5 层，后者出现 5、16、17 层。没有依据将 17 层套给两栋或确定高楼精确落成年。
- 93580 和 788526 均为单楼地块，法定 5 层与地块 6 层相冲突。前者在本次 DOB 筛选中无结果，后者有 2 条 6 层。保留两个来源并标为低置信。申请次数不能代替现状核查。
- [LPC](../../data/nyc/lpc.json) 按本批 BIN 或 BBL 查询无匹配，外墙材料不能从该表补齐。所有取数文件都有原始查询 URL 和时间。运行 \`node --test tests/nyc-attributes.test.mjs\` 可离线复核。\n`
}
