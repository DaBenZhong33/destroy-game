import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three/webgpu';
import {buildApartment} from '../src/game/world/apartment.ts';
import {buildShell} from '../src/game/world/shell.ts';
import {installWindows,openWindows} from '../src/game/world/windows.ts';
import {WorldState,blueprint} from '../src/game/world/state.ts';
import {partition} from '../src/game/destruction/structure.ts';
import {mounts} from '../src/game/destruction/mounts.ts';
import {collapse} from '../src/game/destruction/collapse.ts';

const parts=installWindows(partition([...buildApartment(),...buildShell()]));
const boxes=new Map(parts.map(p=>[p.id,openWindows(p)]));
const detached=mounts(parts);
const window='shell/window/east/1/';
const volume=b=>b.width*b.height*b.depth;

test('挂点只认相接的实心材料，窗中横框不承重，窗外墙脱落时整窗失托',()=>{
  assert.deepEqual(detached(new Set(),boxes),[]);
  assert.deepEqual(detached(new Set([window+'middle']),boxes),[]);
  const removed=detached(new Set(['shell/east@11']),boxes).map(p=>p.id);
  assert.equal(removed.filter(id=>id.startsWith(window)).length,8);
  assert.ok(!removed.some(id=>id.startsWith('shell/window/east/0/')));
  const cut=new Map(boxes);
  cut.set('shell/east@11',boxes.get('shell/east@11').filter(b=>b.z-b.depth/2>17.2));
  assert.ok(detached(new Set(),cut).some(p=>p.id===window+'lower'));
});

test('破坏一层货架只释放其上七件货物，柜台与收银机、楼梯与扶手分别联动',()=>{
  const lost=id=>detached(new Set([id]),boxes).map(p=>p.id).sort();
  assert.deepEqual(lost('120/deli/aisle-a/shelf/2'),Array.from({length:7},(_,i)=>'120/deli/aisle-a/pack/2/'+i));
  assert.deepEqual(lost('120/deli/counter'),['120/deli/register']);
  assert.deepEqual(lost('120/stair/3/post/1'),['120/stair/3/grip/1','120/stair/3/joint/1']);
});

function strikeFixture(material,area=false,side=false) {
  const p = {id:'fixture',kind:'fixture',material,x:0,y:2,z:0,width:4,height:4,depth:.4,color:0xffffff};
  const world=new WorldState(blueprint({buildings:[],sidewalks:[],curbs:[]},[],[p]));
  const chips=[], noop=()=>{};
  const building=collapse(world,{parts:new Map([[p.id,p]]),
    effects:{burst:noop,blocks:{emit:(_p,_c,_dir,x,y,z,cell)=>chips.push(cell)},reset:noop}},
    {remove:noop,replace:noop,restore:noop,rubble:{hit:noop,spawn:()=>assert.fail('命中处不应分裂成大刚体')}});
  const from = side ? new Vector3(-3,2,0) : new Vector3(0,2,-1);
  assert.ok(building.strike(from,new Vector3().copy(p).sub(from).normalize(),area));
  building.step();
  assert.equal(world.marks.size,0);
  assert.ok(world.cuts.has(p.id) && !world.missing.has(p.id));
  assert.ok(chips.length && chips.every(c=>Math.max(c.width,c.height,c.depth)<=.101));
  const loss = volume(p)-world.surfaces.reduce((v,b)=>v+volume(b),0);
  assert.ok(Math.abs(chips.reduce((v,b)=>v+volume(b),0)-loss)<1e-8);
  return {loss,count:chips.length};
}

test('六种材料首击直接崩出小方块，锤击与共振的缺口都随硬度增大而减小',()=>{
  for(const area of [false,true]) {
    let previous=Infinity;
    for(const material of ['fabric','glass','wood','brick','concrete','metal']) {
      const {loss}=strikeFixture(material,area);
      assert.ok(loss>0 && loss<previous,material);
      previous=loss;
    }
  }
});

test('侧击金属没有格心落入凿坑时，保底掉一格',()=>{
  assert.equal(strikeFixture('metal',false,true).count,1);
});

test('真实东墙切断后失托件从静止释放，保留部分不随时间扩散，重开不重复生成',()=>{
  const world=new WorldState(blueprint({buildings:[],sidewalks:[],curbs:[]},[],parts));
  const loose=[], noop=()=>{};
  const building=collapse(world,{parts:new Map(parts.map(p=>[p.id,p])),
    effects:{burst:noop,blocks:{emit:noop},reset:noop}},
    {remove:noop,replace:noop,restore:noop,rubble:{reset:noop,hit:noop,
      spawn:(boxes,level,v,w)=>loose.push({boxes,level,v,w})}});
  building.restore(null);
  for(const yaw of [1.2535,1.8881]) {
    building.strike(new Vector3(-4.3,1.64,14.2),new Vector3(-Math.sin(yaw),0,-Math.cos(yaw)),true);
    building.step();
  }
  assert.deepEqual([...world.supports.failed],[7]);
  const falling=loose.filter(d=>d.level===0);
  assert.ok(falling.length>0);
  assert.ok(falling.every(d=>!d.v.lengthSq()&&!d.w.lengthSq()));
  const state=world.surfaces, count=loose.length;
  for(let i=0;i<600;i++) assert.equal(building.step(),false);
  const save={damage:[...world.marks.values()],failed:[7],stress:[...world.supports.stress],
    cuts:[...world.cuts].flatMap(([id,list])=>list.map(c=>({id,...c}))),
    retained:[...world.supports.retained].map(([id,boxes])=>({id,boxes}))};
  building.restore(save);
  assert.deepEqual(world.surfaces,state);
  assert.equal(loose.length,count);
  building.restore(null);
  assert.equal(world.supports.retained.size+world.missing.size,0);
});
