import assert from 'node:assert/strict'
import jpeg from 'jpeg-js'
import {json} from './io.mjs'
import {photos,verifyPhoto} from './photos.mjs'
import {poses,firstWall} from './match.mjs'

export const regions=json('data/nyc/regions.json'), exclusions=json('data/nyc/exclusions.json')
export const group=face=>['330336','719052'].includes(face.split('/')[0])?'校准':'留验'
export const minPixels=160

export function indices(boxes,width,height) {
  const result=new Set()
  for (const [x,y,w,h] of boxes??[]) {
    assert([x,y,w,h].every(Number.isInteger) && x>=0 && y>=0 && w>0 && h>0 && x+w<=width && y+h<=height)
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)result.add(j*width+i)
  }
  return result
}

function luma(data,i) {
  return .2126*data[4*i]+.7152*data[4*i+1]+.0722*data[4*i+2]
}

export function segment({wall,ref,face,photo},{width,height,data}) {
  const boxes=exclusions.filter(row=>row[0]===photo).map(row=>row.slice(2))
  const blocked=indices(boxes,width,height), reference=indices(ref,width,height)
  const candidates=indices(wall,width,height), kept=[]
  let excluded=0,wrong=0,clipped=0,edges=0
  for(const i of reference) assert(!blocked.has(i),'参考区与排除框相交 '+face)
  for(const i of candidates) {
    if(blocked.has(i) || reference.has(i)) {excluded++;continue}
    const x=i%width,y=Math.floor(i/width)
    if(firstWall(poses[photo],[width,height],[x+.5,y+.5])!==face) {wrong++;continue}
    const value=luma(data,i)
    if(value<24 || value>238){clipped++;continue}
    if(!x || !y || x===width-1 || y===height-1 ||
       Math.abs(luma(data,i+1)-luma(data,i-1))>50 ||
       Math.abs(luma(data,i+width)-luma(data,i-width))>50){edges++;continue}
    kept.push(i)
  }
  return {kept,reference:[...reference],stats:{face,photo,total:candidates.size,excluded,wrong,clipped,edges,
    usable:kept.length,reference:reference.size}}
}

// 按照片解码，避免把所有原图和掩膜同时驻留内存。
export function measure(callback) {
  const results=[]
  for(const tag of new Set(regions.map(r=>r.photo))) {
    const img=jpeg.decode(verifyPhoto(tag),{useTArray:true,maxResolutionInMP:12})
    assert.deepEqual([img.width,img.height],photos[tag].size)
    for(const [i,r] of regions.entries())if(r.photo===tag)results[i]=callback(r,segment(r,img),img)
  }
  return results
}

export function maskReport(stats) {
  const rows=stats.map(({face,photo,total,excluded,wrong,clipped,edges,usable,reference},i)=>
    '| '+[face,photo,i<24?group(face):'复拍',total,excluded,wrong,clipped,edges,usable,reference,regions[i].note].join(' | ')+' |')
  const available=stats.slice(0,24).filter(s=>s.usable>=minPixels)
  return `# NYC-008 主墙分割

在 24 个主视角中，${available.length} 面达到取色所需的 ${minPixels} 像素，${available.filter(s=>s.reference).length} 面另有同图参考区。其余记录保留失败原因。表中像素按[冻结规则](protocol.md)从左至右依次排除，另列对照像素。复拍不增加覆盖分母。

| 楼 / 面 | 图 | 分组 | 框内 | 遮挡或对照 | 几何不符 | 曝光 | 边缘 | 有效 | 对照 | 说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

[排除标注](../../data/nyc/exclusions.json)含树、车辆、招牌、施工架、窗、消防梯、邻楼等。先以目视框选缩小范围，程序只筛选框内像素。框外物体未参与分类，不能把已排除的框当成独立负样本得分。目视选区来自助手，待独立人工检查。

有[本地影像](coverage.md)时运行 \`node scripts/nyc/segment.mjs\` 可重算，输出在 checks/nyc，含每张图有效像素的行程（起点 x、行 y、连续像素数）。游戏和日常单测不读取照片。\n`
}
