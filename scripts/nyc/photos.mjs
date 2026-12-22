import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {json} from './io.mjs'

export const photos=json('data/nyc/photos.json')
export const coverage=json('data/nyc/coverage.json')
export const photoFile=tag=>new URL('../../checks/nyc/photos/'+tag+'.jpg',import.meta.url)

export function verifyPhoto(tag, bytes=readFileSync(photoFile(tag))) {
  const hash=createHash('sha256').update(bytes).digest('hex')
  if(hash!==photos[tag].sha256) throw Error(tag+' 照片版本不一致，请复核图像和标注')
  return bytes
}

export function coverageReport() {
  const table=coverage.map(([face,codes,note])=>'| '+[face,[...codes].map(k=>k+' '+photos[k].date).join('、'),note].join(' | ')+' |')
  const credits=Object.entries(photos).map(([k,p])=>{
    const license=p.license.split('/licenses/')[1].replace(/\/$/,'').replace('/',' ').toUpperCase()
    return '| '+[k,'['+p.title+']('+p.page+')',p.author,p.date,p.size.join(' × '),p.heading??'缺失','[CC '+license+']('+p.license+')'].join(' | ')+' |'
  })
  return `# NYC-006 临街影像与署名

2026-12-22 核查。[固定名单](sites.md)的 20/20 栋、24/24 面均找到候选视角，包括同一张远景里的不同楼。这里统计候选，不代表可辨识、可取色或近期覆盖。最晚拍摄于 2023-03-24，未获得能验证 2026 年现状的照片。o 为 Orchard，r 为 Rivington，朝向见[几何表](geometry.md)。

| 楼 / 面 | 照片与拍摄日 | 可见部分与缺口 |
| --- | --- | --- |
${table.join('\n')}

## 照片索引

[机器清单](../../data/nyc/photos.json)保留页面编号、作者、许可、经纬度、方向、输入尺寸和文件校验值。坐标、方位缺失留空，表中角度为相机记录，未对齐前不能视为实际朝向。D 原页只有年份。P、Q、R、U、V 是疑似错位或范围外的候选，保留用于匹配复核。

| 代号 | 原页 | 作者 | 拍摄日 | 像素 | 方位（度） | 许可 |
| --- | --- | --- | --- | --- | --- | --- |
${credits.join('\n')}

## 使用与复验

逐项核查 Commons 文件页许可或 Flickr 作者页声明，KartaView 仅使用公开且已模糊的街景，说明见[来源表](../NYC-SOURCES.md)。只按观察到的建筑事实和墙面像素统计建模，不使用原图贴墙，不还原招牌作品、人脸、车牌。原照片不入库。若另行发表标注或改编影像，须标明改动，遵守各自的署名和同方式共享条件。

运行 \`node scripts/nyc/fetch-photos.mjs A B\` 可按代号取回已核查的输入到 checks，已有匹配文件不会重下。源端重压缩或换版导致校验失败须重新核对坐标与样本；不要绕过校验。离线游戏不访问这些地址。\n`
}
