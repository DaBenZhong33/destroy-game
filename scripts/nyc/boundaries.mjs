import assert from 'node:assert/strict'
import {city} from './sites.mjs'

// 从冻结源环独立核对的公共区：[法向负侧楼号，正侧楼号，起点 x/z，终点 x/z]。
// 含部分贴邻、同一楼对的分离段，以及源环没有同名端点的两对近邻。
const seams=[
  [284703,1158170,-20.225,31.223,-11.494,31.148],
  [731963,122442,38.069,-27.452,38.147,-20.251],
  [731963,122442,38.208,-14.66,38.286,-7.554],
  [127667,455579,7.164,-37.995,23.857,-38.178],
  [788526,127667,7.079,-45.764,23.772,-45.946],
  [15298,509883,-34.306,-41.116,-25.426,-41.191],
  [15298,509883,-14.081,-41.286,-7.864,-41.338],
  [175067,382407,8.162,38.119,15.571,38.069],
  [175067,299184,15.365,7.606,15.521,30.598],
  [330336,28458,15.023,-28.915,15.26,-7.302],
  [28458,93580,22.668,-24.043,22.85,-7.385],
  [455579,28458,15.006,-30.448,22.597,-30.532],
  [719052,284703,-15.378,22.824,-7.523,22.758],
  [464366,719052,-22.851,7.822,-22.746,20.294],
  [509883,92850,-34.24,-33.128,-25.001,-33.205],
  [509883,92850,-14.555,-33.293,-7.797,-33.349],
  [510185,552817,-34.112,-17.864,-24.902,-17.941],
  [510185,552817,-14.387,-18.029,-7.669,-18.085],
  [92850,510185,-14.506,-25.846,-7.734,-25.903],
  [92850,510185,-34.177,-25.681,-24.942,-25.758],
  [93580,731963,30.391,-24.127,30.573,-7.469],
]
const eps=1e-7
const heights=new Map(city.buildings.map(b=>[Number(b.id),b.height]))

// 轴对齐盒只在端面改变覆盖范围。包括首尾区间，不用固定步长跳过毫米级错位。
function sections(start,end,boxes,axis) {
  const stops=[start,end]
  for(const box of boxes) for(const pos of box[axis]) if(pos>start && pos<end) stops.push(pos)
  stops.sort((a,b)=>a-b)
  return stops.slice(1).flatMap((v,i)=>v-stops[i]>eps?[(v+stops[i])/2]:[])
}

export function verifyBoundaries(parts) {
  const boxes=parts.filter(p=>p.role && !['window','trim','door'].includes(p.role)).map(p=>({
    id:p.id,owner:Number(p.id.split('/')[1].slice(1,-3)),role:p.role,
    x:[p.x-p.width/2,p.x+p.width/2],z:[p.z-p.depth/2,p.z+p.depth/2],y:[p.y-p.height/2,p.y+p.height/2],
  })).sort((a,b)=>a.x[0]-b.x[0])
  const groups=Map.groupBy(boxes,p=>p.owner)
  assert.equal(groups.size,20)
  let overlaps=0,gaps=0,firstOverlap,firstGap
  // 跨栋求交不受接缝清单限制，也要查地坪、柱梁、板和屋顶。
  for(const [i,a] of boxes.entries()) for(let j=i+1;j<boxes.length;j++) {
    const b=boxes[j]
    if(b.x[0]>=a.x[1]-eps) break
    if(a.owner===b.owner || a.z[1]<=b.z[0]+eps || b.z[1]<=a.z[0]+eps) continue
    if(a.y[1]>b.y[0]+eps && b.y[1]>a.y[0]+eps) {
      overlaps++
      firstOverlap??=a.id+' 与 '+b.id
    }
  }

  let count=0,length=0
  const pairs=new Set()
  for(const [a,b,x,z,X,Z] of seams) {
    pairs.add(a+'/'+b)
    const [u,v,start,end,near,far]=Math.abs(X-x)>Math.abs(Z-z)?
      ['x','z',x,X,z,Z]:['z','x',z,Z,x,X]
    length+=end-start
    const top=Math.min(heights.get(a),heights.get(b))
    const strip=[...groups.get(a),...groups.get(b)].filter(p=>
      (p.role==='wall'||p.role==='foundation') && p[u][1]>start && p[u][0]<end &&
      p[v][1]>Math.min(near,far)-.1 && p[v][0]<Math.max(near,far)+.1)
    for(const t of sections(start,end,strip,u)) {
      const local=strip.filter(p=>p[u][0]<t && t<p[u][1])
      const line=near+(far-near)*(t-start)/(end-start)
      for(const y of sections(-.3,top,local,'y')) {
        let left=-Infinity,right=Infinity
        for(const p of local) if(p.y[0]<y && y<p.y[1]) {
          if(p.owner===a) left=Math.max(left,p[v][1])
          else right=Math.min(right,p[v][0])
        }
        // 近源线容差仅定位阶梯边界，两侧接触面仍须严格相等。
        if(Math.abs(left-line)>.1 || right-left>eps) {
          gaps++
          firstGap??=a+'/'+b+' '+u+'='+t+' y='+y+' 两侧 '+v+'='+left+'/'+right
        }
        count++
      }
    }
  }
  assert.equal(overlaps,0,'跨栋重叠 '+overlaps+' 对，首处 '+firstOverlap)
  assert.equal(gaps,0,'接缝缺口 '+gaps+' 个截面，首处 '+firstGap)
  return {pairs:pairs.size,segments:seams.length,length:Number(length.toFixed(3)),sections:count,overlaps,gaps}
}
