import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {registerHooks} from 'node:module';
import {cpus} from 'node:os';
import {Scene, Vector3} from 'three/webgpu';
import {voxels} from '../src/game/effects/voxels.ts';

// 只在内存中替换带版本标记的模块，依赖和当前版本使用同一份 Three.js。
const base = 'edc5d2d';
const path = 'src/game/effects/voxels.ts';
const url = new URL('../' + path + '?' + base, import.meta.url).href;
const source = execFileSync('git', ['show', base + ':' + path], {encoding:'utf8'});
const hooks = registerHooks({
  load(id, context, next) {
    if (id === url) return {format:'module-typescript', source, shortCircuit:true};
    return next(id, context);
  },
});
const {voxels: previous} = await import(url);
hooks.deregister();

const part = {kind:'wall', material:'brick', color:0xa86744, width:4, height:3.6, depth:.2, x:0, y:1.8, z:0};
const cut = {x:0, y:2, z:-.1, radius:1.16};
const dir = new Vector3(0,0,1);
const cell = {width:.1, height:.1, depth:.2, eye:{x:0,y:2,z:-2}};
const dt = 1/60;
function setup(factory) {
  const scene = new Scene();
  const blocks = factory(scene);
  const mesh = scene.children[0];
  const samples = new Map();
  function measure(name, steps, burst) {
    const m = mesh.instanceMatrix.version, c = mesh.instanceColor.version;
    const start = performance.now();
    for (let step=0;step<steps;step++) {
      // 连续满池压力：每次发射 1600 列，每列两片，两版都实际写入 3200 个实例。
      if (burst) for (let i=0;i<1600;i++) {
        blocks.emit(part,cut,dir,(i%40-19.5)*.05,1.025+Math.floor(i/40)*.05,0,cell);
      }
      blocks.tick(dt);
      assert.equal(mesh.count,3200);
    }
    const ms = (performance.now()-start)/steps;
    const result = {阶段:name, 步数:steps, 矩阵更新:mesh.instanceMatrix.version-m, 颜色更新:mesh.instanceColor.version-c};
    if (!samples.has(name)) samples.set(name,{...result, times:[]});
    samples.get(name).times.push(ms);
  }
  function run() {
    blocks.reset();
    let seed = 120;
    const original = Math.random;
    Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
    try {
      measure('密集发射含首步',20,true);
      assert.equal(blocks.count(),20*3200);
      const initial = mesh.instanceMatrix.array.slice();
      measure('运动',24,false);
      assert.notDeepEqual(mesh.instanceMatrix.array,initial);
      for (let i=24;i<240;i++) blocks.tick(dt);
      const settled = mesh.instanceMatrix.array.slice();
      measure('落稳',60,false);
      assert.deepEqual(mesh.instanceMatrix.array,settled);
    } finally {
      Math.random = original;
    }
  }
  return {run,samples};
}

console.log(process.version, cpus()[0].model);
console.log('3200 实例、60Hz，热身 3 轮，交替测 11 轮，取每步耗时的中位数。更新次数为每阶段属性版本增量，不含渲染和显卡传输。');
const variants = new Map([[base,setup(previous)],['工作区',setup(voxels)]]);
for (let i=-3;i<11;i++) {
  const pair = [...variants.values()];
  if (i===0) for (const variant of pair) variant.samples.clear();
  if (i%2) pair.reverse();
  for (const variant of pair) variant.run();
}
const results = [];
for (const [版本,{samples}] of variants) for (const {times,...stats} of samples.values()) {
  results.push({版本,...stats, 每步毫秒:times.sort((a,b)=>a-b)[5].toFixed(6)});
}
console.table(results);
