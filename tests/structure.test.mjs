import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildApartment} from '../src/game/world/apartment.ts';
import {buildShell} from '../src/game/world/shell.ts';
import {installWindows, openWindows} from '../src/game/world/windows.ts';
import {cell, connections, partition, foundation, structural} from '../src/game/destruction/structure.ts';
import {carve} from '../src/game/destruction/fracture.ts';
import {unsupported} from '../src/game/destruction/bearing.ts';

const parts = [...buildShell(), ...buildApartment()];
const tiles = partition(parts);
const graph = connections(tiles);
test('分区不重复、保留门洞与原体积，地基不随楼体脱落', () => {
  const volume = list => list.reduce((v, p) => v + p.width * p.depth * p.height, 0);
  assert.ok(Math.abs(volume(parts) - volume(tiles)) < 1e-6);
  assert.equal(new Set(tiles.map(p => p.id)).size, tiles.length);
  assert.equal(graph.flatMap(g => g.members).length, tiles.filter(p => !foundation(p)).length);
  for (const s of graph) for (const i of s.links) assert.ok(graph[i].links.includes(s.i));
});

function block(id, kind, x, base, width, height) {
  return {id, kind, x, y:base+height/2, z:0, width, height, depth:1, color:0, material:'concrete'};
}
const ground = block('120/slab/ground@0','floor',0,-.2,10,.2);

test('同一板上的残块分别承重，断口两边不能共享支点', () => {
  const pier = block('左墩','wall',-1,0,1,1);
  const slab = block('楼板','floor',0,1,3,.2);
  const left = {...slab, x:-1, width:1}, right = {...slab, x:1, width:1};
  const remnants = new Map([[slab.id,[left,right]]]);
  const fallen = unsupported([slab,pier,ground],new Set(),remnants);
  assert.deepEqual(fallen.map(n=>n.boxes), [[right]]);
  assert.deepEqual(remnants.get(slab.id), [left,right]);
});

test('只允许有直接支承的板向外悬挑一跨，悬空板不能互托', () => {
  const pier = block('支点','wall',0,0,1,1);
  const slabs = [0,1,2].map(x=>block('板'+x,'floor',x,1,1,.2));
  const span = [...slabs,pier,ground];
  const failed = missing => unsupported(span,missing,new Map()).map(n=>n.part.id);
  assert.deepEqual(failed(new Set()), ['板2']);
  assert.deepEqual(failed(new Set([pier.id])), ['板0','板1','板2']);
});

test('桥面两端均可独立支承，停手不继续失稳，拆末支点才落下', () => {
  const left = block('左墩','wall',-.9,0,.5,1), right = {...left,id:'右墩',x:.9};
  const deck = block('桥面','floor',0,1,2.4,.2);
  const bridge = [deck,left,right,ground];
  for (const first of [left,right]) {
    const missing = new Set([first.id]);
    for (let i=0;i<300;i++) assert.deepEqual(unsupported(bridge,missing,new Map()), []);
    missing.add(first===left ? right.id : left.id);
    assert.deepEqual(unsupported(bridge,missing,new Map()).map(n=>n.part), [deck]);
  }
});

test('支点太窄、仅边接触或重心过偏都会失托，削薄悬伸端后按剩余体积重算重心', () => {
  const slab = block('楼板','floor',0,1,7,.2);
  const pier = block('支点','wall',-3,0,.8,1);
  for (const support of [pier, {...pier,x:0,width:.02}, {...pier,x:3.9}]) {
    assert.deepEqual(unsupported([ground,support,slab],new Set(),new Map()).map(n=>n.part),[slab]);
  }
  const thick = {...slab,x:-2,width:3}, thin = {...slab,x:1.5,y:1.015,width:4,height:.03};
  assert.deepEqual(unsupported([ground,pier,slab],new Set(),new Map([[slab.id,[thick,thin]]])), []);
});

test('开窗后的公寓初始稳定；东墙与门厅的实际切口只影响各自局部', () => {
  const building = installWindows(tiles);
  function falling(cuts) {
    const geometry = new Map(building.filter(structural).map(part =>
      [part.id,carve(part,cuts).flatMap(openWindows)]));
    const nodes = unsupported(building,new Set(),geometry);
    const zones = new Set(nodes.map(n=>cell(n.part)));
    assert.ok(zones.size < graph.length);
    // 移除失托的实心盒再求解，剩下的建筑不应自行继续倒下。
    for (const {part,boxes} of nodes) {
      geometry.set(part.id,geometry.get(part.id).filter(b=>!boxes.includes(b)));
    }
    assert.deepEqual(unsupported(building,new Set(),geometry), []);
    return zones;
  }
  const east = [13.1,15.3].map(z=>({x:-7.65,y:1.64,z,radius:1.16}));
  const lobby = [8,9.75,11].map(z=>({x:-14.62,y:.94,z,radius:1.16}));
  assert.equal(falling([]).size,0);
  assert.equal(falling(east.slice(0,1)).size,0);
  assert.equal(falling(lobby.slice(0,1)).size,0);
  const outer = falling(east), inner = falling(lobby);
  assert.ok(outer.has(7) && !outer.has(2));
  assert.ok(inner.has(2) && !inner.has(7));
});
