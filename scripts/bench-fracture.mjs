import { carve } from '../src/game/destruction/fracture.ts';
import { serialize } from 'node:v8';
import { cpus } from 'node:os';

const wall = {id: '隔墙', kind: 'wall', material: 'brick', color: 0xe2d9c6,
  x: 0, y: 1.8, z: 0, width: 4, height: 3.6, depth: .14};
const halves = [-1, 1].map(x => ({...wall, id: String(x), x, width: 2}));
const tiles = Array.from({length: 90}, (_, i) => ({...wall, x: (i % 10) * .4 - 1.8,
  y: Math.floor(i / 10) * .4 + .2, width: .4, height: .4}));

// 固定预切块受碰撞即整块移除；体素只在板厚方向贯通，两个分区分别合并碰撞盒。
const methods = {
  '预切40cm': cuts => tiles.filter(p => !cuts.some(c =>
    Math.max(0, Math.abs(p.x - c.x) - .2) ** 2 + Math.max(0, Math.abs(p.y - c.y) - .2) ** 2 <= c.radius ** 2)),
  '10cm': cuts => halves.flatMap(p => carve(p, cuts, .1)),
  '5cm': cuts => halves.flatMap(p => carve(p, cuts, .05)),
};
const hole = {x: 0, y: 1.6, z: -.07, radius: .18};
const samples = {
  斜槽: Array.from({length: 13}, (_, i) => ({...hole, x: i * .2 - 1.2, y: i * .16 + .75, radius: .16})),
  跨缝孔: [hole],
  门洞: [hole, {...hole, y: 1, radius: 1.25}],
};

function mask(parts) {
  const grid = new Uint8Array(400 * 360);
  for (const p of parts) {
    const first = Math.round((p.x + 2 - p.width / 2) * 100);
    const last = Math.round((p.x + 2 + p.width / 2) * 100);
    const top = Math.round((p.y + p.height / 2) * 100);
    for (let j = Math.round((p.y - p.height / 2) * 100); j < top; j++) {
      grid.fill(1, j * 400 + first, j * 400 + last);
    }
  }
  return grid;
}

console.log(process.version, cpus()[0].model);
console.log('1cm 轮廓基准；每次重建含两分区，取 11 组各 250 次均值的中位数，不含绘制与物理。');
const results = [];
for (const [path, cuts] of Object.entries(samples)) {
  const reference = mask(carve(wall, cuts, .01));
  for (const [method, run] of Object.entries(methods)) {
    for (let i = 0; i < 200; i++) run(cuts);
    const times = Array.from({length: 11}, () => {
      const start = performance.now();
      for (let i = 0; i < 250; i++) run(cuts);
      return (performance.now() - start) / 250;
    }).sort((a, b) => a - b);
    const boxes = run(cuts);
    const error = mask(boxes).reduce((sum, value, i) => sum + (value !== reference[i]), 0);
    results.push({路径: path, 方案: method, 重建毫秒: Number(times[5].toFixed(4)),
      误差平方厘米: error, 碰撞盒: boxes.length, 盒三角形: 12 * boxes.length,
      结果序列化字节: serialize(boxes).byteLength});
  }
}
console.table(results);
