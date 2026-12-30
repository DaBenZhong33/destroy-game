import {occupancy,interval} from '../src/game/engine/occupancy.ts';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {cast} from '../src/game/destruction/damage.ts';
import {carve,chiselCut,thicknessAxis} from '../src/game/destruction/fracture.ts';
import {materials} from '../src/game/engine/materials.ts';
import {shopTop} from '../src/game/city/sample.ts';
import {json} from './nyc/io.mjs';
import {verifyBoundaries} from './nyc/boundaries.mjs';

const url = pathToFileURL('纽约街角-预览.html');
const sample = process.argv.includes('--sample');
url.hash = sample ? 'check&low&sample' : 'check&low';
const browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || 'chrome'});
let data;
try {
  const page = await browser.newPage({offline:true});
  await page.goto(url.href);
  await page.waitForSelector('canvas[data-ready=true]',{timeout:60000});
  data = JSON.parse(await page.evaluate(sample=>{
    const include = p=>!sample || p.id.startsWith('front/b') || p.id.startsWith('prop/');
    return JSON.stringify({parts:preview.blueprint.parts.filter(include),surfaces:preview.surfaces.filter(include)});
  },sample));
} finally { await browser.close(); }

// 每件取一处真实表面，隔离周围遮挡后从薄轴命中。整场景的遮挡、动态物体另测。
const parts = new Map(data.parts.map(p=>[p.id,p]));
const boxes = Map.groupBy(data.surfaces,b=>b.id);
assert.equal(parts.size,data.parts.length,'存在重复编号');
assert.deepEqual(new Set(boxes.keys()),new Set(parts.keys()),'初始表面和蓝图编号不一致');
if (sample) {
  const sites = json('data/nyc/sites.json');
  const sampleParts=data.parts.filter(p=>p.id.startsWith('front/b'));
  const buildings = Map.groupBy(sampleParts,p=>p.id.split('/')[1]);
  assert.deepEqual(new Set(buildings.keys()),new Set(sites.map(s=>s.id)));
  assert.equal(sampleParts.length,33458);
  console.log('离线实楼接缝',verifyBoundaries(data.surfaces.filter(p=>p.id.startsWith('front/b'))));
  console.log('街具部件',parts.size-sampleParts.length);
  for(const kind of ['bin','pole','tree','hydrant','car']){
    assert(data.parts.some(p=>p.id.startsWith('prop/'+kind+':')),kind);
  }
  assert(!data.parts.some(p=>p.protected),'实楼含受保护件');
  console.log('OTI | 临街面及件数 | 墙顶 m | 墙 | 首层玻璃 | 上层玻璃 | 门 | 卷帘 | 其他 | 侧墙 | 合计');
  for (const {key,id,faces} of sites) {
    const group = buildings.get(id);
    const byFace = Map.groupBy(group,p=>p.id.split('/')[2]);
    const side = byFace.get('side') ?? [];
    byFace.delete('side');
    for(const role of ['ground','foundation','column','beam','slab','roof']) {
      assert(byFace.get(role)?.every(p=>p.role===role),id+' '+role);
      byFace.delete(role);
    }
    assert.deepEqual(new Set(byFace.keys()),new Set(Object.keys(faces)),id);
    const fronts = [...byFace.values()].flat();
    const walls = fronts.filter(p=>p.material==='brick' || p.material==='concrete');
    const cap = Math.max(...walls.map(p=>p.y+p.height/2));
    const panes = fronts.filter(p=>p.material==='glass');
    const ground = panes.filter(p=>p.y<shopTop).length;
    const doors = fronts.filter(p=>p.material==='wood' && Math.abs(p.height-2.39)<1e-6).length;
    const shutters = fronts.filter(p=>p.material==='metal' && Math.abs(p.height-2.13)<1e-6).length;
    const other = fronts.length-walls.length-panes.length-doors-shutters;
    const counts = [...byFace].map(([face,list])=>face+' '+list.length).join('，');
    console.log([key,counts,cap.toFixed(3),walls.length,ground,panes.length-ground,doors,shutters,other,side.length,group.length].join(' | '));
  }
} else assert.ok(parts.has('120/blade'),'侧灯牌未注册为可交互部件');
const counts = {}, missing = new Set();
const size = {x:'width',y:'height',z:'depth'};
const volume = b=>b.width*b.height*b.depth;
for (const [id,list] of boxes) {
  const p = parts.get(id);
  assert.ok(Object.hasOwn(materials,p.material),id+' 材质未定义');
  for (const b of list) {
    assert.ok([b.x,b.y,b.z,b.width,b.height,b.depth].every(Number.isFinite) &&
      Math.min(b.width,b.height,b.depth)>0,id+' 表面尺寸无效');
  }
  const b = list.reduce((a,b)=>volume(a)>volume(b)?a:b);
  const axis = thicknessAxis(b);
  const from = {x:b.x,y:b.y,z:b.z}, dir = {x:0,y:0,z:0};
  from[axis] += b[size[axis]]/2+.1;
  dir[axis] = -1;
  const hit = cast(list,missing,from,dir,.2);
  assert.ok(hit,id+' 无法命中');
  const cut = chiselCut(p,hit.point,dir,true,hit.part);
  const removed = [];
  const left = carve(p,cut.thin?[cut,cut]:[cut],.1,(_x,_y,_z,cell)=>removed.push(cell),[hit.part]);
  const loss = volume(hit.part)-left.reduce((sum,b)=>sum+volume(b),0);
  assert.equal(removed.length,p.protected?0:1,id+' 单格精凿数量异常');
  assert.equal(occupancy(hit.part).count-left.reduce((sum,b)=>sum+occupancy(b).count,0),removed.length,id+' 占格不守恒');
  assert.ok(left.every(b=>Object.keys(size).every(a=>interval(hit.part,b,a))),id+' 断面未沿原网格');
  if (!p.protected) {
    assert.ok(Math.abs(volume(removed[0])-.001)<1e-9,id+' 体素体积错误');
    assert.ok(loss>0&&loss<=.00100001,id+' 原轮廓损失异常');
  }
  counts[p.material] = (counts[p.material] ?? 0)+1;
}
console.log(sample?'实楼部件':'街区部件',parts.size,'实体盒',data.surfaces.length,'各材质件数',counts);
