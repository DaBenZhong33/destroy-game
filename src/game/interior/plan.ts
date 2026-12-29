import type {Rect,structureRecord} from '../city/structureRecord.ts';
import type {Part} from '../engine/types.ts';
import {center,floorGrid,intersects,pad,type Point} from './grid.ts';
import {finish,lining,styles,type StyleId} from './styles.ts';
import {template} from './identity.ts';
import {walkupScene} from '../city/types.ts';
import {walkupSite,encloseStairs,fitFlats} from './walkup.ts';
import {fitWings} from './wings.ts';
import {daylight} from './daylight.ts';
import {bays,frame,gallery,partition,placements,program,stairFlight,
  type Use,type Reservation,type Item,type Room} from './layout.ts';

export type InteriorRecord=ReturnType<typeof structureRecord> & {
  shopEvidence?:{face:string;value:number|null;method:string}[];
};
export {template};
const eps=1e-6;
export type NavigationTarget={kind:'entry'|'landing'|'room'|'item';id:string;point:Point};
export type EntryRoute={source:string;outside:Point;inside:Point};
export type ShopAccess={entrance:string;room:string;path:Point[]};
function footprint([x,,z,w,,d]:number[]) {
  return {x0:x-w/2,x1:x+w/2,z0:z-d/2,z1:z+d/2};
}
function same(a:Rect,b:Rect) {
  return Math.max(Math.abs(a.x0-b.x0),Math.abs(a.x1-b.x1),Math.abs(a.z0-b.z0),Math.abs(a.z1-b.z1))<eps;
}

// 默认首层商铺、楼上住宅只是混合用途的游戏假设；测试覆盖不回写档案。
export function generateFloor(record:InteriorRecord,level:number,override?:Use,styleId?:StyleId) {
  const story=record.stories.find(s=>s.level===level);
  if (!story) throw new RangeError(record.id+' 无此楼层 '+level);
  const {base,top}=story;
  const use=override??(level===1?'shop':'home');
  const walkup=record.layout===walkupScene;
  const seed=[...record.id].reduce((s,c)=>s+c.charCodeAt(0),level);
  if (styleId!==undefined && !Object.hasOwn(styles,styleId)) throw new RangeError('未知装修 '+styleId);
  const style=styleId?styles[styleId]:Object.values(styles)[seed%4];
  if (!['home','shop','office'].includes(use)) throw new RangeError('未知用途 '+use);
  const evidence=record.shopEvidence??[];
  const basis=override?'显式测试用途':level>1?'上层住宅模板':
    evidence.some(e=>e.value!==null && e.value>0)?'立面有商铺候选，推断首层营业':'首层商铺模板，缺少商铺实证';
  const id=template+'/'+record.id+'/'+level;
  const rooms:Room[]=[], items:Item[]=[], reserved:Reservation[]=[], parts:Part[]=[], diagnostics:string[]=[];
  const entryRoutes:EntryRoute[]=[], routeTargets:NavigationTarget[]=[], shopAccess:ShopAccess[]=[];
  const skipped:{bounds:Rect;reason:string}[]=[];
  const plan={id,level,base,top,use,template,style:{...style},building:record.id,layout:record.layout,
    inference:{method:'template',confidence:'low',basis,shopEvidence:evidence.map(e=>({...e})),
      fields:['use','rooms','partitions','stairs','items','style']},
    rooms,items,reserved,parts,routes:[] as Point[][],routeTargets,entryRoutes,shopAccess,diagnostics,skipped};
  function fail(reason:string) {
    diagnostics.push(id+'：'+reason);
    return plan;
  }
  const upper=record.stories.find(s=>s.level===level+1);
  const down=story.holes.find(h=>h.type==='stairs'),up=upper?.holes.find(h=>h.type==='stairs');
  const hole=down??up;
  if (!hole || (level>1 && !down) || (upper && !up)) return fail('缺少相邻层楼梯洞口');
  if (upper && Math.abs(upper.base-top)>eps) return fail('相邻标高未对齐');
  if (upper && down && (upper.holes.length!==story.holes.length ||
    story.holes.some(a=>!upper.holes.some(b=>a.type===b.type && same(a,b))))) return fail('相邻洞口未对齐');
  const deck:Rect[]=[], fixed:Rect[]=[], overhead:Rect[]=[], walls:Rect[]=[];
  let ceiling=top;
  const windows:Reservation[]=[];
  for (const m of record.members) {
    const [,y,,,h]=m.box, lo=y-h/2, hi=y+h/2;
    if ((m.role==='ground'||m.role==='slab') && Math.abs(hi-base)<eps) deck.push(footprint(m.box));
    if (hi<=base+eps || lo>=top-eps) continue;
    if (m.role==='slab'||m.role==='roof') {
      if (upper?.holes.some(r=>intersects(r,footprint(m.box)))) return fail('上方楼板封堵洞口');
      ceiling=Math.min(ceiling,lo);
      continue;
    }
    const r=footprint(m.box);
    if (m.role==='wall') walls.push(r);
    if (lo>=base+1.8) overhead.push(r);
    else fixed.push(r);
    if (m.role==='window') windows.push({type:'window',source:m.id,bounds:pad(r,walkup && level>1 ? .24 : .65)});
  }
  if (!deck.length) return fail('没有可用楼板');
  if (story.holes.some(r=>deck.some(t=>intersects(r,t)))) return fail('本层楼板封堵洞口');
  if (ceiling-base<=2.1) return fail('净高不足以容纳房门');
  if (level===1 && !story.entrances.length) return fail('首层没有入口');
  // 在狭颈楼，楼梯背侧不一定能绕行。整栋以同一首层门位选择折返端。
  const first=record.stories.find(s=>s.level===1);
  const firstId=first?.entrances.slice().sort()[0];
  const entry=record.members.find(m=>m.id===firstId);
  const entryBox=entry?.doorway??entry?.box;
  const reverse=!!entryBox && (hole.x1-hole.x0>hole.z1-hole.z0 ?
    entryBox[0]>center(hole).x : entryBox[2]>center(hole).z);
  const {opening,plates}=gallery(hole,reverse,walls,id,base);
  for (const h of down?story.holes:upper!.holes) {
    if (h.type!=='stairs' && h.type!=='lift') return fail('未知洞口类型 '+h.type);
    if ([...fixed,...overhead].some(r=>intersects(r,h))) return fail('结构侵入洞口 '+h.type);
    const bounds=h.type==='stairs'?opening:h;
    reserved.push({type:h.type,bounds:{...bounds}});
    fixed.push(bounds);
  }
  if (down) for (const p of plates) {
    parts.push(p);
    deck.push(footprint([p.x,p.y,p.z,p.width,p.height,p.depth]));
  }
  const grid=floorGrid(deck,fixed);
  const {rect,length,width}=frame(opening,reverse);
  const blocks:Rect[]=[],targets:Point[]=[];
  for (const key of [...story.entrances].sort()) {
    const m=record.members.find(p=>p.id===key && p.role==='door');
    if (!m) return fail('入口缺少门件 '+key);
    const door=m.doorway??m.box;
    const [x,y,z,w,h,d]=door;
    if (Math.max(w,d)<.64 || y-h/2>base+eps || y+h/2<base+1.8) return fail('入口尺寸不足 '+key);
    // 从门的两侧实际查找内侧板面，不能按整栋朝向猜测转角门的法向。
    const sides=[1,-1].map(s=>({s,p:{x:x+(w<d ? .86*s:0),z:z+(w<d ? 0:.86*s)}}));
    const chosen=sides.find(({p})=>grid.routes([], [p]));
    if (!chosen) return fail('门内缺少落脚点 '+key);
    const {s,p}=chosen;
    const space=pad(footprint(door),1.32);
    // 侧开叶扇约一米深，末端之后还要留出角色转身的宽度。
    space[w<d?(s>0?'x1':'x0'):(s>0?'z1':'z0')]+=.4*s;
    reserved.push({type:'entry',source:key,bounds:space});
    targets.push(p);
    entryRoutes.push({source:key,inside:p,
      outside:{x:x+(w<d ? -.86*s:0),z:z+(w<d ? 0:-.86*s)}});
    routeTargets.push({kind:'entry',id:key,point:p});
  }
  for (const sign of [-1,1]) {
    if (sign<0 ? !up:!down) continue;
    const bounds=rect(-length/2-1.2,-length/2,0,sign*width/2);
    reserved.push({type:'landing',bounds});
    const point=center(bounds);
    targets.push(point);
    routeTargets.push({kind:'landing',id:id+'/landing/'+(sign<0?'up':'down'),point});
  }
  if (!grid.routes(blocks,targets)) return fail('入口与梯前区不连通');
  if (up) {
    const steps=stairFlight(opening,id,base,top,reverse);
    if (!steps.length) return fail('洞口长度或宽度不足以排布踏步');
    parts.push(...steps);
  }
  reserved.push(...windows.sort((a,b)=>a.source! < b.source! ? -1:1));
  if (walkup) {
    encloseStairs(plan,ceiling,blocks);
    if (level>1 && use==='home') {
      if (record.id===walkupSite) fitFlats(plan,ceiling,blocks);
      else fitWings(plan,hole,reverse,ceiling,grid,blocks,overhead);
      const paths=grid.routes(blocks,routeTargets.map(t=>t.point),true);
      if (!paths) return fail('试装户型通路受阻');
      plan.routes=paths;
      return plan;
    }
  }
  const variant=seed%3;
  const slots=bays(hole,grid.span,r=>grid.fits(r) && !overhead.some(s=>intersects(r,s)) &&
    !blocks.some(s=>intersects(r,s)) &&
    !reserved.some(s=>intersects(r,s.bounds)),plates.length?0:variant);
  nextBay: for (const bay of slots) {
    const key=id+'/room/'+rooms.length;
    const streetRoom=use==='shop' && level===1 && reserved.some(r=>
      (r.type==='window'||r.type==='entry') && intersects(pad(bay.bounds,1),r.bounds));
    const business=['收银区','卖场','生鲜区','展示间'];
    let spec=program(use,rooms.length,variant,bay.area/10);
    if (streetRoom && !business.includes(spec[0])) spec=program('shop',1,variant,bay.area/10);
    const [name,...models]=spec;
    let reason='分隔后门或既有目标不可达';
    const offsets=[bay.width/2,.85,bay.width-.85];
    for (let n=0;n<offsets.length;n++) {
      const offset=offsets[(n+variant+rooms.length)%offsets.length];
      const open=use==='shop' && business.includes(name);
      const wall=partition(bay,key,base,ceiling,offset,open);
      if (!grid.routes([...blocks,...wall.walls],[...targets,wall.target])) continue;
      reason=name+'主件无法兼顾占地与通路';
      const room={id:key,name,bounds:bay.bounds,door:wall.door,obstacles:wall.obstacles,open};
      const placed:Item[]=[], pieces:Part[]=[];
      const obstacles=[...blocks,...wall.walls], goals=[...targets,wall.target];
      for (const [i,model] of models.entries()) {
        for (const {item,parts:boxes} of placements(model,key+'/'+model+'/'+i,base+lining,room,placed)) {
          const point=center(item.access);
          if (!grid.routes([...obstacles,item.bounds],[...goals,point])) continue;
          obstacles.push(item.bounds);
          goals.push(point);
          placed.push(item);
          pieces.push(...boxes);
          break;
        }
        if (!placed.length) break;
      }
      if (!placed.length) continue;
      reserved.push({type:'door',bounds:room.door,source:key});
      rooms.push(room);
      parts.push(...finish(style,[...wall.parts,...pieces],base,ceiling,room.bounds,{id:key,open}));
      items.push(...placed);
      blocks.push(...wall.walls,...placed.map(p=>p.bounds));
      targets.push(wall.target,...placed.map(p=>center(p.access)));
      routeTargets.push({kind:'room',id:key,point:wall.target});
      for (const item of placed) routeTargets.push({kind:'item',id:item.id,point:center(item.access)});
      continue nextBay;
    }
    skipped.push({bounds:bay.bounds,reason});
  }
  if (!rooms.length) return fail('无可连通且可容纳主要陈设的开间');
  plan.routes=grid.routes(blocks,targets,true)!;
  if (use==='shop') for (const entry of entryRoutes) {
    // 每扇街门都关联可达的营业区；后勤房间不能冒充进店目标。
    const sales=rooms.filter(r=>['收银区','卖场','生鲜区','展示间'].includes(r.name));
    const choices=sales.flatMap(room=>{
      const target=routeTargets.find(t=>t.kind==='room' && t.id===room.id)!;
      const path=grid.routes(blocks,[entry.inside,target.point],true)?.[1];
      return path?[{room:room.id,path,length:path.reduce((n,p,i)=>n+(i?
        Math.hypot(p.x-path[i-1].x,p.z-path[i-1].z):0),0)}]:[];
    }).sort((a,b)=>a.length-b.length || a.room.localeCompare(b.room,'en'));
    if (!choices.length) return fail('街门没有可达营业区 '+entry.source);
    shopAccess.push({entrance:entry.source,room:choices[0].room,path:choices[0].path});
  }
  if (level>1) {
    const panes=record.members.filter(m=>m.level===level && m.role==='window' && m.material==='glass')
      .map(({id,box:[x,y,z,width,height,depth]}):Part=>({id,x,y,z,width,height,depth,
        kind:'fixture',material:'glass',color:0x648292}));
    parts.splice(0,parts.length,...daylight(parts,panes,base));
  }
  return plan;
}
