import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaCut, carve, chiselCut, retune } from '../src/game/destruction/fracture.ts';
import { cast } from '../src/game/destruction/damage.ts';
import { locomotion } from '../src/game/gameplay/locomotion.ts';

const wall = Object.freeze({id: '隔墙', material: 'brick', kind: 'wall', color: 0xa07060,
  x: -2, y: 1.8, z: 3, width: 4, height: 3.6, depth: .2});
const cut = {x: -2, y: 1.6, z: 2.9, radius: .21};
const area = boxes => boxes.reduce((sum, b) => sum + b.width * b.height, 0);
const ray = (boxes, x) => cast(boxes, new Set(), {x, y: 1.6, z: 1}, {x: 0, y: 0, z: 1}, 4);

test('平行射线击中两个体素的公共边，不漏到背墙',()=>{
  const surface = [1.5,1.7].map(y=>({...wall,y,height:.2}));
  assert.equal(ray([...surface,{...wall,z:4}],-2).part.z,3);
});

test('精凿每击只取走准星下的一格，凿穿后保留四邻，重放与切削结果相同',()=>{
  const cuts = [], removed = [], dir = {x:0,y:0,z:1};
  let boxes = [wall];
  const eye = {x:-2.04,y:1.64,z:1};
  for (let i=0;i<2;i++) {
    const {part,point} = cast(boxes,new Set(),eye,dir,4);
    cuts.push(chiselCut(wall,point,dir,true,part));
    boxes = carve(wall,cuts,.1,(x,y,z,cell)=>removed.push({x,y,z,cell}));
    assert.equal(removed.length,i+1);
    const {width,height,depth} = removed[i].cell;
    assert.ok(Math.abs(width*height*depth-.001)<1e-9);
  }
  assert.equal(cast(boxes,new Set(),eye,dir,4),undefined);
  for (const [dx,dy] of [[.1,0],[-.1,0],[0,.1],[0,-.1]]) {
    assert.ok(cast(boxes,new Set(),{...eye,x:eye.x+dx,y:eye.y+dy},dir,4));
  }
  assert.deepEqual(carve(wall,JSON.parse(JSON.stringify(cuts))),boxes);
});

test('砖墙首击留背面，反向落锤和坑底追击可打通，重放不重复发射', () => {
  const dir = {x:0,y:0,z:1};
  const first = chiselCut(wall,cut,dir);
  const points = [];
  const collect = (...p) => points.push(p);
  const pit = carve(wall,[first],.1,collect);
  const strike = ray(pit,-2);
  assert.ok(strike.point.z > 2.95 && strike.point.z < 3.06);
  const back = cast(pit,new Set(),{x:-2,y:1.6,z:4},{x:0,y:0,z:-1},2);
  assert.ok(Math.abs(back.point.z-3.1)<1e-6);
  assert.ok(points.length > 0 && points.every(p=>p[2]<3.05));
  const count = points.length;
  assert.deepEqual(carve(wall,[first,first],.1,collect),pit);
  assert.equal(points.length,count);
  for (const {point} of [strike,back]) {
    const cuts = [first,chiselCut(wall,point,dir)];
    const after = carve(wall,cuts);
    assert.equal(ray(after,-2),undefined);
    assert.deepEqual(carve(wall,JSON.parse(JSON.stringify(cuts))),after);
  }
});

test('同尺寸地面比金属更难凿穿，窄路缘、首层地坪与门槛也同格累计两击',()=>{
  const dir = {x:0,y:-1,z:0}, eye = {x:.05,y:1,z:.05};
  const down = boxes => cast(boxes,new Set(),eye,dir,3);
  const slab = {...wall,kind:'floor',material:'concrete',x:0,y:0,z:0,width:2,depth:2};
  const metal = {...slab,id:'metal',material:'metal',height:.3};
  const point = down([metal]).point;
  const metalHammer = chiselCut(metal,point,dir);
  const metalPulse = areaCut(metal,point);
  function strikes(part,single) {
    const cuts = [];
    let hit = down([part]);
    while (hit && cuts.length<20) {
      cuts.push(chiselCut(part,hit.point,dir,single,hit.part));
      hit = down(carve(part,cuts));
    }
    assert.equal(hit,undefined,part.id);
    return cuts.length;
  }
  for (const [id,height,width] of [['road/1/a',.3,2],['road/2/b',.45,2],['road/3/c',.45,.2],
      ['120/slab/ground@0',.18,2],['shell/threshold@1',.162,2]]) {
    const part = {...slab,id,height,width,kind:id.startsWith('road/')?'fixture':'floor'};
    const top = down([part]).point;
    const hammer = chiselCut(part,top,dir);
    const pulse = areaCut(part,top);
    assert.ok(hammer.radius<metalHammer.radius && hammer.depth<metalHammer.depth,id);
    assert.ok(pulse.radius<metalPulse.radius && pulse.depth<metalPulse.depth,id);
    assert.equal(retune(part,chiselCut(metal,top,dir)).radius,hammer.radius);
    assert.ok(down(carve(part,[pulse])).point.y < top.y,id);
    const plate = {...part,id:'metal',material:'metal'};
    assert.equal(down(carve(plate,[areaCut(plate,top)])),undefined,id);
    for (const single of [false,true]) {
      const count = strikes(part,single);
      assert.equal(count,2*Math.ceil(height*10),id);
      assert.ok(count>strikes(plate,single),id);
    }
  }
  const upper = {...slab,id:'120/slab/2a@12',height:.18};
  assert.equal(down(carve(upper,[areaCut(upper,down([upper]).point)])),undefined);
  assert.equal(retune(metal,metalHammer).depth,metalHammer.depth);
});

test('地面首锤记入存档，读档续凿第二锤移除一格',()=>{
  const p = {...wall,id:'road/1/a',kind:'fixture',material:'concrete',x:0,y:-.15,z:0,width:2,height:.3,depth:2};
  const eye = {x:.05,y:1,z:.05}, dir = {x:0,y:-1,z:0};
  const down = boxes => cast(boxes,new Set(),eye,dir,3);
  const old = chiselCut(p,down([p]).point,dir,true);
  const hit = down(carve(p,[old]));
  assert.ok(Math.abs(hit.point.y)<1e-8);
  const cuts = [old,chiselCut(p,hit.point,dir,true,hit.part)];
  const boxes = carve(p,cuts);
  assert.ok(Math.abs(down(boxes).point.y+.1)<1e-8);
  assert.deepEqual(carve(p,JSON.parse(JSON.stringify(cuts))),boxes);
});

test('混凝土踏步和楼板从上向下逐层凿深，保留未受击区域和共振贯穿',()=>{
  for (const kind of ['step','floor']) {
    const p = {...wall,kind,material:'concrete',height:.18,depth:kind==='step'?.32:3};
    const dir = {x:0,y:-1,z:0}, eye = {x:p.x,y:4,z:p.z};
    const down = boxes => cast(boxes,new Set(),eye,dir,4);
    const first = chiselCut(p,down([p]).point,dir);
    let rest = carve(p,[first]);
    const cuts = [first];
    assert.ok(down(rest).point.y < 1.89 && down(rest).point.y > 1.71);
    assert.equal(down(carve(p,[first,{...eye,y:1.89,radius:.6}])),undefined);
    for(let i=0;down(rest) && i<6;i++){
      cuts.push(chiselCut(p,down(rest).point,dir));
      rest = carve(p,cuts);
    }
    assert.equal(down(rest),undefined);
    assert.ok(cast(rest,new Set(),{...eye,x:-1},dir,4));
  }
});

test('墙和楼道只在本次新挖掉的格子产生散块，重复切割不重复发射', () => {
  for (const p of [wall, {...wall,kind:'step',height:1.4,depth:.32}]) {
    const points = [];
    const collect = (...xyz) => points.push(xyz);
    carve(p,[cut],.1,collect);
    const first = points.length;
    assert.ok(first>0);
    carve(p,[cut,{...cut}],.1,collect);
    assert.equal(points.length,first);
    const enlarged = carve(p,[cut,{...cut,radius:.52}],.1,collect);
    assert.ok(points.length>first);
    assert.equal(new Set(points.map(v=>v.join(','))).size,points.length);
    assert.ok(Math.abs(area([p])-area(enlarged)-points.length*.01/Math.ceil(p.depth*10))<1e-6);
    for (const [x,y,z] of points) {
      assert.ok(Math.abs(z-p.z)<p.depth/2);
      assert.ok(!cast(enlarged,new Set(),{x,y,z:0},{x:0,y:0,z:1},5));
    }
  }
});

test('未受损保持原件，切穿只去除受击范围；重放、重复击打和交换顺序不改变几何', () => {
  assert.equal(carve(wall, [])[0], wall);
  assert.equal(carve(wall, [{...cut, z: 2}])[0], wall);
  assert.equal(carve(wall, [{...cut, x: 2}])[0], wall);
  assert.deepEqual(carve(wall, [{...cut, radius: 4}]), []);
  const next = {...cut, x: -1.5, radius: .62};
  const hole = carve(wall, [cut]), open = carve(wall, [cut, next]);
  assert.ok(area(open) < area(hole) && area(hole) < area([wall]));
  assert.deepEqual(open, carve(wall, [next, cut, cut]));
  assert.equal(ray(hole, -2), undefined);
  assert.ok(ray(hole, -1.5));
  assert.equal(ray(open, -1.5), undefined);
  assert.equal(ray(open, -3.2).distance, 1.9);
  for (const [index, box] of open.entries()) {
    for (const prop of ['id', 'color', 'material', 'kind', 'z', 'depth']) assert.equal(box[prop], wall[prop]);
    assert.ok(Math.abs(box.x - wall.x) + box.width / 2 <= wall.width / 2 + 1e-8);
    assert.ok(Math.abs(box.y - wall.y) + box.height / 2 <= wall.height / 2 + 1e-8);
    for (const b of open.slice(index + 1)) {
      assert.ok(Math.abs(box.x - b.x) + 1e-8 >= (box.width + b.width) / 2 ||
        Math.abs(box.y - b.y) + 1e-8 >= (box.height + b.height) / 2);
    }
  }
});

test('侧墙和楼板沿各自厚度贯通；非整格尺寸不产生零体积盒', () => {
  const side = {...wall, width: .14, depth: 3.021};
  const floor = {...wall, kind: 'floor', height: .18, depth: 3.021};
  assert.throws(()=>carve(side,[cut],.05),/10 厘米/);
  {
    const resolution=.1;
    const sideBoxes = carve(side, [cut], resolution);
    assert.ok(sideBoxes.length > 1 && sideBoxes.every(b => b.width === .14 && b.depth > 0 && b.height > 0));
    assert.ok(!cast(sideBoxes, new Set(), {...cut, x: -4}, {x: 1, y: 0, z: 0}, 3));
    const floorBoxes = carve(floor, [{...cut, y: 1.89}], resolution);
    assert.ok(floorBoxes.length > 1 && floorBoxes.every(b => b.height === .18 && b.depth > 0 && b.width > 0));
    assert.ok(!cast(floorBoxes, new Set(), {...cut, y: 4}, {x: 0, y: -1, z: 0}, 3));
    assert.deepEqual(carve({...floor, width: .022}, [{...cut, y: 1.8, radius: 3}], resolution), []);
  }
});

test('跨缝小孔可透射、不可通行，扩大后能双向步行', () => {
  const walls = [-3, -1].map(x => ({...wall, id: String(x), x, width: 2}));
  const small = walls.flatMap(p => carve(p, [cut]));
  const door = walls.flatMap(p => carve(p, [cut, {...cut, y: 1, radius: 1.25}]));
  assert.equal(ray(small, -2), undefined);
  assert.ok(Math.abs(area(door) - area(carve(wall, [cut, {...cut, y: 1, radius: 1.25}]))) < 1e-8);
  const walk = boxes => {
    const move = locomotion({buildings: [], sidewalks: []}, [], boxes);
    const player = {x: -2, y: 0, z: 2, yaw: 0, pitch: 0, vy: 0, grounded: true};
    for (let i = 0; i < 40; i++) move(player, 0, -1, .05, false, 1 / 60);
    const far = player.z;
    for (let i = 0; i < 40; i++) move(player, 0, 1, .05, false, 1 / 60);
    return [far, player.z];
  };
  assert.ok(walk(small)[0] < 2.7);
  const [far, back] = walk(door);
  assert.ok(far > 3.9 && back < 2.1);
});
