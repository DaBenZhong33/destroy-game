import {test} from 'node:test';
import assert from 'node:assert/strict';
import {BoxGeometry,Mesh,MeshLambertMaterial} from 'three/webgpu';
import {bake} from '../src/game/engine/recipe.ts';
import {instantiate} from '../src/game/engine/instance.ts';
import {parseAsset} from '../src/game/engine/asset.ts';

const cube = new Mesh(new BoxGeometry(),new MeshLambertMaterial({name:'Iron'}));
cube.name='桥墩';
const recipe = {length:1,pitch:.1,foundation:false,solid:true,
  byMaterial:{Iron:{material:'wood'}},byMesh:{桥墩:{material:'brick'}},
  regions:[{min:[4,0,4],max:[6,2,6],set:{anchor:true,protected:true,material:'metal'}}]};

test('纯数据配置在单个网格内按格设置独立地基，序列化后可重复放置',()=>{
  const asset = parseAsset(JSON.stringify(bake(cube,'样品',recipe)));
  const volume = boxes=>boxes.reduce((v,b)=>v+b.w*b.h*b.d,0);
  assert.equal(volume(asset.boxes),1000);
  assert.equal(volume(asset.boxes.filter(b=>b.material==='metal' && b.anchor && b.protected)),8);
  assert.equal(volume(asset.boxes.filter(b=>b.material==='brick' && !b.anchor && !b.protected)),992);
  const placed = instantiate(asset,{id:'west',x:-4,y:1,z:2});
  const center = placed.find(b=>b.anchor);
  assert.deepEqual([center.x,center.y,center.z],[-4,1.1,2]);
  assert.ok(placed.every(p=>p.grid.group==='west'));
});

test('拒绝重叠和越界的预制体素',()=>{
  const asset = bake(cube,'样品',recipe);
  const extra = box=>parseAsset(JSON.stringify({...asset,boxes:[...asset.boxes,box]}));
  assert.throws(()=>extra(asset.boxes[0]),/重叠/);
  assert.throws(()=>extra({...asset.boxes[0],x:99}),/越界/);
});

test('区域不填空洞，越界和无效数据被拒绝',()=>{
  const {boxes} = bake(cube,'空心',{...recipe,solid:false});
  assert.equal(boxes.filter(b=>b.protected).reduce((v,b)=>v+b.w*b.h*b.d,0),4);
  assert.throws(()=>bake(cube,'越界',{...recipe,regions:[{...recipe.regions[0],max:[11,2,6]}]}));
  for (const rule of [{protected:'false'},{material:'bad'},{color:-1},{w:10}]) {
    assert.throws(()=>bake(cube,'规则',{...recipe,byMesh:{桥墩:rule}}));
  }
});
