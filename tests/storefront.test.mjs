import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {Matrix4, Raycaster, Scene, Texture, Vector3} from 'three/webgpu';
import {Attachments,Blocks} from '../src/game/assets/facadeGeometry.ts';
import {frontage, StreetFront} from '../src/game/world/frontage.ts';
import {cast} from '../src/game/destruction/damage.ts';
import {carve} from '../src/game/destruction/fracture.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {samples} from '../scripts/interior/samples.mjs';

function fixture(build) {
  const scene=new Scene(),layer=frontage(),fixed=new Blocks();
  build(layer,fixed);
  const result=layer.finish(scene,new Texture(),new Texture());
  const missing=new Set(),remnants=new Map();
  const sync=()=>{result.syncFronts({missing,remnants});scene.updateMatrixWorld();};
  sync();
  const render=(origin,direction)=>new Raycaster(origin,direction,0,3).intersectObjects(scene.children)[0];
  const hit=(origin,direction)=>cast(result.fronts.flatMap(p=>remnants.get(p.id)??[p]),missing,origin,direction,3);
  return {scene,...result,missing,remnants,sync,render,hit};
}

test('侧开门扇四个朝向保持真实门洞，显示、命中和余料共用占地',()=>{
  for(const [x,z,a,b] of [[0,0,6,0],[6,0,0,0],[0,0,0,6],[0,6,0,0]]) {
    const local=fixture((layer,fixed)=>new StreetFront(fixed,x,z,a,b,'b-test',layer,8).entrance(2,1.13));
    const p=local.fronts[0],d=p.doorway,horizontal=d.width>d.depth;
    const axis=horizontal?'x':'z',cross=horizontal?'z':'x';
    assert.equal(p.role,'door');
    assert.equal(p[horizontal?'width':'depth'],.064);
    assert(Math.abs(p[horizontal?'depth':'width']-1.05)<1e-9);
    const sign=Math.sign(p[cross]-d[cross]);
    const street=new Vector3(d.x,d.y,d.z),entry=new Vector3();
    street[cross]-=sign;
    entry[cross]=sign;
    assert.equal(local.hit(street,entry),undefined,'门洞中心不应再有闭门板');
    assert.equal(local.render(street,entry),undefined,'可见门洞必须与命中一致');
    const walk=locomotion({buildings:[],sidewalks:[]},[],local.fronts,local.missing);
    function march(origin,direction) {
      const player={x:origin.x,y:0,z:origin.z,yaw:Math.atan2(-direction.x,-direction.z),
        pitch:0,vy:0,grounded:true};
      for(let i=0;i<50;i++) walk(player,0,1,.04,false,1/60);
      return player;
    }
    const entered=march(street,entry);
    assert(Math.abs(entered[cross]-street[cross]-2*sign)<1e-6,'角色应从真实门洞正常进入');
    const origin=new Vector3(p.x,p.y,p.z),direction=new Vector3();
    origin[axis]+=1;
    direction[axis]=-1;
    const hit=local.hit(origin,direction),render=local.render(origin,direction);
    assert.equal(hit.part,p);
    assert(Math.abs(render.distance-hit.distance)<.002,'门面贴图应贴在实际侧开门扇上');
    const blocked=march(origin,direction);
    assert(blocked[axis]>p[axis]+.29,'角色不能穿过已打开的门扇');
    local.missing.add(p.id);
    assert(Math.abs(march(origin,direction)[axis]-origin[axis]+2)<1e-6,'门扇拆除后应撤销碰撞');
    local.missing.delete(p.id);
    const cut={...hit.point,radius:.3};
    local.remnants.set(p.id,carve(p,[cut]));
    local.sync();
    assert.equal(local.hit(origin,direction),undefined);
    assert.equal(local.render(origin,direction),undefined,'凿穿门扇不残留假门面');
    local.remnants.clear();
    local.sync();
    assert.equal(local.hit(origin,direction).part,p);
  }
});

test('真实橱窗仅绘透明玻璃，切口、余料、运动和重建保持一致',()=>{
  const local=fixture((layer,fixed)=>new StreetFront(fixed,8,-7.5,12,-7.5,'b-test',layer,8)
    .storefront(2,1.5,.037,2,2));
  const direction=new Vector3(0,0,-1),origin=x=>new Vector3(x,1.5,-6);
  const {part,point}=local.hit(origin(10),direction);
  const render=local.render(origin(10),direction),glass=render.object;
  assert.equal(part.material,'glass');
  assert.equal(part.role,'window');
  assert.equal(glass.name,'透明店面玻璃');
  assert.equal(glass.material.transparent,true);
  assert(glass.material.opacity>0 && glass.material.opacity<.4);
  assert.equal(glass.material.depthWrite,false);
  assert.equal(glass.material.map,null,'不得把假室内图贴回真实玻璃');
  assert.equal(local.scene.children.filter(m=>m.isMesh).length,1,'不得叠加不透明玻璃底板');
  assert(Math.abs(render.distance-local.hit(origin(10),direction).distance)<1e-6);
  local.remnants.set(part.id,carve(part,[{...point,radius:.34}]));
  local.sync();
  assert.equal(local.hit(origin(10),direction),undefined);
  assert.equal(local.render(origin(10),direction),undefined);
  assert.equal(local.render(origin(10.68),direction).object.material.transparent,true);
  local.missing.add(part.id);
  local.sync();
  assert.equal(local.render(origin(10.68),direction),undefined);
  local.remnants.clear();local.missing.clear();local.sync();
  assert.equal(local.hit(origin(10),direction).part,part);
  // 门窗挂点受刚体变换时，透明批次也必须随所属部件运动。
  const motion=new Attachments(),batch=new Blocks(motion,true),scene=new Scene();
  motion.group(part.x,part.y,part.z,()=>batch.panes.add(part.x,part.y,part.z,
    part.width,part.height,part.depth,part.color),part.id);
  batch.finish(scene,new Texture(),new Texture());
  const moving=scene.children.find(m=>m.name==='透明店面玻璃');
  motion.sync(()=>new Matrix4().makeTranslation(2,0,0));
  const after=new Matrix4();moving.getMatrixAt(0,after);
  assert(Math.abs(after.elements[12]-part.x-2)<1e-6);
  assert(Math.abs(after.elements[14]-part.z)<1e-6);
});

test('20 栋的全部33扇外门记录独立门洞，门洞中心没有遗留门板或外墙',()=>{
  const records=samples();
  let count=0;
  for(const record of records) {
    const parts=record.members.map(m=>({id:m.id,role:m.role,
      ...Object.fromEntries(['x','y','z','width','height','depth'].map((name,i)=>[name,m.box[i]]))}));
    for(const id of record.stories[0].entrances) {
      const member=record.members.find(m=>m.id===id),p=parts.find(p=>p.id===id);
      assert(member.doorway,id+' 缺少门洞数据');
      const [x,y,z,w,,d]=member.doorway;
      const cross=w>d?'z':'x',origin=new Vector3(x,y,z),direction=new Vector3();
      const sign=Math.sign(p[cross]-origin[cross]);
      origin[cross]-=.86*sign;
      direction[cross]=sign;
      assert.equal(cast(parts,new Set(),origin,direction,1.72),undefined,id+' 原门洞中心仍被实体封堵');
      count++;
    }
  }
  assert.equal(count,33);
});

test('正式投影：立面固定余料只绘一次，其他固定余料和脱落玻璃仍正常显示',async()=>{
  // 正式投影沿用浏览器模块路径；内存打包后保留真实 Three 场景，只替换画布与音频入口。
  const {outputFiles}=await build({entryPoints:['src/game/rendering/changes.ts'],bundle:true,
    packages:'external',platform:'node',format:'cjs',write:false});
  const module={exports:{}};
  new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
  const {projection}=module.exports;
  const previous={document:globalThis.document,window:globalThis.window,matchMedia:globalThis.matchMedia};
  const noop=()=>{};
  globalThis.document={createElement(){
    const canvas={getContext:()=>ctx};
    const ctx=new Proxy({canvas,createImageData:()=>({data:[]}),getImageData:()=>({data:[]}),
      createRadialGradient:()=>({addColorStop:noop}),createLinearGradient:()=>({addColorStop:noop})},
      {get:(target,key)=>target[key]??noop});
    return canvas;
  }};
  globalThis.window={addEventListener:noop};
  globalThis.matchMedia=()=>({matches:true});
  try {
    const local=fixture((layer,fixed)=>new StreetFront(fixed,0,0,6,0,'b-test',layer,8).storefront(2,1.5,.037,2,2));
    const pane=local.fronts[0];
    const other={...pane,id:'unmanaged/window',x:5};
    const piece={...pane,width:.4,x:pane.x-.6};
    const rest={...other,width:.5};
    const world={blueprint:{parts:[pane,other]},remnants:new Map([[pane.id,[piece]],[other.id,[rest]]]),
      missing:new Set(),debris:new Set(),ground:()=>0,surfaces:[piece,rest],surfaceRevision:1,generation:0};
    const facade={fronts:local.fronts,syncFronts:local.syncFronts,sync:noop,
      signs:new Map(),frontSigns:new Map(),atlas:new Texture()};
    const view=projection(local.scene,world,facade);
    const read=()=>{
      view.sync();local.scene.updateMatrixWorld();
      const output=[];
      local.scene.traverse(mesh=>{
        if(!mesh.isInstancedMesh||!['透明店面玻璃','体素残件'].includes(mesh.name)||!mesh.visible)return;
        for(let i=0;i<mesh.count;i++) {
          const matrix=new Matrix4();mesh.getMatrixAt(i,matrix);
          if(matrix.elements[0]===0)continue;
          output.push({x:matrix.elements[12],z:matrix.elements[14],width:matrix.elements[0],
            name:mesh.name,material:mesh.material});
        }
      });
      return output;
    };
    const initial=read();
    assert.equal(initial.filter(p=>Math.abs(p.x-piece.x)<1e-6).length,1,'立面玻璃余料叠了两层');
    assert.equal(initial.find(p=>Math.abs(p.x-piece.x)<1e-6).material.opacity,.24);
    assert.equal(initial.filter(p=>Math.abs(p.x-other.x)<1e-6).length,1,'未受立面管理的固定余料被漏绘');
    const moving={boxes:[piece],matrix:new Matrix4().makeTranslation(1,0,0),level:0};
    world.remnants.delete(pane.id);world.missing.add(pane.id);world.debris.add(moving);world.surfaceRevision++;
    const detached=read().filter(p=>Math.abs(p.x-piece.x-1)<1e-6);
    assert.equal(detached.length,1,'脱落玻璃没有正常转交残骸渲染');
    assert.equal(detached[0].name,'体素残件');
    assert.equal(detached[0].material.transparent,true);
    assert.equal(detached[0].material.depthWrite,false);
    moving.matrix.makeTranslation(2,0,0);
    assert.equal(read().filter(p=>Math.abs(p.x-piece.x-2)<1e-6).length,1,'透明残骸移动后位置未同步');
  } finally {
    for(const [key,value] of Object.entries(previous)) {
      if(value===undefined)delete globalThis[key];else globalThis[key]=value;
    }
  }
});
