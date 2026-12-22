import {json} from './io.mjs'
import {predict,poses} from './match.mjs'
import {photos} from './photos.mjs'

export const matches=json('data/nyc/matches.json')
export function matchReport() {
  let located=0,correct=0,fit=0
  const rows=matches.map(([face,tag,x,y,status,note])=>{
    const {raw,hit}=predict(tag,[x,y])
    if(status==='可辨') {
      if(raw!==undefined)located++
      if(raw===face)correct++
      if(hit===face)fit++
    }
    const name=id=>id===undefined?'缺参数':id??'未命中'
    return '| '+[face,tag,x+' / '+y,name(raw),name(hit),status,note].join(' | ')+' |'
  })
  const cameras=Object.entries(poses).map(([tag,[x,z,heading,pitch,fov,note]])=>
    '| '+[tag,x+' / '+z,heading,pitch,fov,photos[tag].lonLat?'有':'无',note].join(' | ')+' |')
  return `# NYC-007 立面与照片匹配

在[候选照片](coverage.md)上逐点目视检查转角、连续楼界、门牌与消防梯，标注为助手复核，未取得独立人工真值。固定 24 面中，21 面可辨，涉及 17/20 栋；3 面因远景窄墙或遮挡不能判定。另加 5 个反例候选，3 个误配、2 个无法判定。全部 29 组中按上述依据判对 21、判错 3、未知 5。选例含针对性反例，不推算全街准确率。

[射线程序](../../scripts/nyc/match.mjs)从图像左上角起按 u、v 像素反投，用倾角和水平视场将光线转到街轴。相机高按 1.6 米近似，取射线在 121 个原始楼体所有竖直面中高度有效的最近交点。前景车辆、树木、施工架、屋顶和镜头畸变未参与几何求交。非临街面统称背面。机位不能仅由照片标题或附近 GPS 定案。

- 原始定位列直接使用照片经纬度和真北朝向，仰角和视场沿用估算值。在 21 个可辨点中有 ${located} 个有完整平面定位，其中 ${correct} 个直接命中。其余不计为原始匹配成功。
- 校正列按两街交角、楼高、门牌、檐线和楼界调整相机，${fit} 个可辨点可投回对应面。校正机位含视觉先验，命中是几何一致性检查，不能作为盲测。即使投中，证据不足的面也不提级。B 的 (337,349) 投向高楼侧墙，改用玻璃正面点。G 最初位于 z=-12.38 时射向 87 号会先撞到 86 的侧墙，按路口净空和檐线重估。
- 147 号店招的街址可交叉查阅[登记记录](https://www.ftc.gov/es/rn/110721)。P 角楼与 R 路名冲突示例提示复核必须结合画面。所有角楼仍按两面独立处理，未将邻面或邻楼的观测传递给缺图面。

| 目标面 | 图 | u / v | 原始定位 | 校正 | 目视判断 | 依据 |
| --- | --- | --- | --- | --- | --- | --- |
${rows.join('\n')}

## 校正机位

以下均为估算。相机位置是街区 x/z 米数，局部偏航从街轴北向顺时针，仰角向上，单位均为度。原始数据与估计分开存放。运行 \`node --test tests/nyc-match.test.mjs\` 检查投影和统计，参考[逐点记录](../../data/nyc/matches.json)。

| 图 | x / z | 偏航 | 仰角 | 水平视场 | 原定位 | 线索 |
| --- | --- | --- | --- | --- | --- | --- |
${cameras.join('\n')}\n`
}
