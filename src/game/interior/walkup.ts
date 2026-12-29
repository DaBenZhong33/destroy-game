import type {Part} from '../engine/types.ts';
import type {Rect} from '../city/structureRecord.ts';
import type {generateFloor} from './plan.ts';
import {center} from './grid.ts';
import {instantiate,type ModelId,type Turn} from './furniture.ts';
import {lining} from './styles.ts';
import {triptych} from './triptych.ts';
import {frame} from './layout.ts';

type Plan=ReturnType<typeof generateFloor>;
export const walkupSite='b127667-v1';
const origin=(p:Plan)=>center(p.reserved.find(r=>r.type==='stairs')!.bounds);
const oak=0x996341,iron=0x394b53,plaster=0xefe9dc;

export function stairAxes(plan:Plan) {
  const opening=plan.reserved.find(r=>r.type==='stairs')!.bounds;
  const landing=plan.reserved.find(r=>r.type==='landing')!.bounds;
  const u=opening.x1-opening.x0>opening.z1-opening.z0?'x':'z',v=u==='x'?'z':'x';
  const at=center(opening);
  const reverse=center(landing)[u]>at[u];
  return {...frame(opening,reverse),at,u,v,reverse,sign:reverse?-1:1} as const;
}

export function landingView(plan:Plan) {
  const {rect,length,u,sign}=stairAxes(plan);
  const edge=-length/2;
  const from=center(rect(edge-.8,edge-.8,-.27,-.27));
  const to=center(rect(0,0,-.42,-.42));
  const up=plan.parts.some(p=>p.kind==='step');
  if(!up) {
    const last=center(plan.reserved.find(r=>r.type==='landing')!.bounds);
    return {...last,y:plan.base,yaw:Math.atan2(u==='x'?-sign:0,u==='z'?-sign:0),pitch:-.72,vy:0,grounded:true};
  }
  return {...from,y:plan.base,yaw:Math.atan2(from.x-to.x,from.z-to.z),pitch:-.39,vy:0,grounded:true};
}

export function builder(plan:Plan,blocks:Rect[]) {
  const {x,z}=origin(plan);
  const rect=(a:number,b:number,c:number,d:number)=>({x0:x+a,x1:x+b,z0:z+c,z1:z+d});
  function box(key:string,r:Rect,low:number,high:number,color:number,kind:Part['kind'],material:Part['material']) {
    const p:Part={id:plan.id+'/'+key,...center(r),y:(low+high)/2,width:r.x1-r.x0,
      depth:r.z1-r.z0,height:high-low,kind,material,color};
    plan.parts.push(p);
    return p;
  }
  function wall(key:string,r:Rect,top:number,color=plaster,dado=false) {
    blocks.push(r);
    const id=key==='front-bedroom'?'room/front/wall/2':'room/core/wall/'+key;
    box(id+'/trim',r,plan.base,plan.base+.1,oak,'wall','wood');
    if (dado) {
      box(id+'/panel',r,plan.base+.1,plan.base+1.12,0x527b7c,'wall','wood');
      box(id+'/cap',r,plan.base+1.12,plan.base+1.18,oak,'wall','wood');
    }
    box(id,r,plan.base+(dado?1.18:.1),top,color,'wall','wood');
  }
  return {rect,wall,box};
}

export function encloseStairs(plan:Plan,ceiling:number,blocks:Rect[]) {
  const {wall,box}=builder(plan,blocks);
  const {rect,length,width,u:axis,v:across,at,sign}=stairAxes(plan);
  const steps=plan.parts.filter(p=>p.kind==='step');
  const end=length/2,side=width/2;
  // 狭颈楼贴收窄后的梯井砌墙，让出绕柱步道。
  wall('north',rect(-end-.09,end+.09,-side-.12,-side-.02),ceiling-.28,plaster,true);
  wall('south',rect(-end-.09,end+.09,side+.02,side+.12),ceiling-.28,plaster,true);
  wall('turn',rect(end,end+.09,-side-.02,side+.02),ceiling,0x9ab9b1,true);
  for (const [i,p] of steps.entries()) {
    p.color=i%2?0x839198:0x9ca8a9;
    const run=axis==='x'?p.width:p.depth;
    if (i===steps.length/2-1) continue;
    const offset=width<1.9 ? .035 : .05, grip=offset*.8;
    const u=(p[axis]-at[axis])*sign, v=p[across]<at[across]?-offset:offset, y=p.y+p.height/2;
    const key='rail/'+i;
    box(key+'/post',rect(u-.024,u+.024,v-.022,v+.022),y,y+.86,iron,'rail','metal');
    // 像素扶手沿各级升高，窄竖块连接相邻握杆，不侵占外侧落脚区。
    const a=u-run/2,b=u+run/2;
    box(key+'/cap',rect(a,b,v-grip,v+grip),y+.86,y+.94,oak,'rail','wood');
    if (i && i!==steps.length/2) {
      const low=y-(plan.top-plan.base)/steps.length+.94;
      const k=v<0?a:b-.042;
      box(key+'/rise',rect(k,k+.042,v-grip,v+grip),low,y+.86,oak,'rail','wood');
    }
  }
  if (!steps.length) {
    const edge=rect(-end-.11,-end-.01,-side,0);
    blocks.push(edge);
    for (let i=0;i<6;i++) {
      const v=side*(-.95+i*.18);
      box('rail/end/'+i,rect(-end-.09,-end-.03,v-.025,v+.025),plan.base,plan.base+.9,iron,'rail','metal');
    }
    box('rail/end/cap',edge,plan.base+.9,plan.base+.99,oak,'rail','wood');
  }
}

export function fitFlats(plan:Plan,ceiling:number,blocks:Rect[]) {
  const {rect,wall,box}=builder(plan,blocks);
  const {base,id}=plan, {x,z}=origin(plan);
  const teal=0x658d87,clay=0xbd7356;
  plan.inference.basis='127667 一梯两户试装，前户一室、后户两室';
  // 门两侧的墙身与门楣同组；门洞只预留净空，不放不可穿过的假门。
  function door(key:string,u:number,a:number,b:number,c:number,d:number,tint:number) {
    const strip=(s:number,t:number)=>rect(u-.05,u+.05,s,t);
    wall(key,strip(a,b),ceiling,tint);
    wall(key+'/far',strip(c,d),ceiling,tint);
    box('room/core/wall/'+key+'/head',strip(b,c),base+2.18,ceiling,oak,'wall','wood');
    const opening=strip(b,c);
    plan.reserved.push({type:'door',bounds:opening,source:id+'/room/'+key});
    return opening;
  }
  // 纵墙按本栋不规则外墙各段的内侧收口，走廊沿梯间北侧接后户。
  const front=door('front',-3.75,-3.5499,-1.84,-.72,1.3,teal);
  const rear=door('rear',2.7,-3.5857,-2.96,-1.84,-1.3,clay);
  wall('return',rect(2.48,2.65,-1.4,-1.3),ceiling);
  wall('service',rect(-3.8,2.6,1.3,1.4),ceiling);
  wall('wet',rect(-.05,.05,1.4,3.5857),ceiling);
  const bathA=door('bath-a',-2.55,1.4,1.89,2.85,3.6223,teal);
  const bathB=door('bath-b',2.55,1.4,1.89,2.85,3.5857,clay);
  const bedA=door('bed-a',-4.95,-3.5499,-1.69,-.71,-.05,plaster);
  wall('front-bedroom',rect(-8.0665,-4.9,-.05,.05),ceiling,teal);
  const bedB=door('bed-b',5.16,-3.6591,-1.4,-.42,-.05,plaster);
  const bedC=door('bed-c',5.16,.05,.66,1.64,3.5491,plaster);
  wall('rear-bedrooms',rect(5.11,8.0665,-.05,.05),ceiling,clay);

  function room(key:string,name:string,unit:'front'|'rear',r:Rect,entry:Rect,wet=false) {
    const scope='room/'+key, roomId=id+'/'+scope;
    plan.rooms.push({id:roomId,name,unit,bounds:r,door:entry});
    plan.routeTargets.push({kind:'room',id:roomId,point:center(entry)});
    const floor=box(scope+'/flooring',r,base,base+lining,wet?0xb3ccca:unit==='front'?0xdbb184:0xd4a674,
      'fixture',wet?'concrete':'wood');
    floor.flooring=wet?'tile':unit==='front'?'plank':'parquet';
    box(scope+'/ceiling',r,ceiling-lining,ceiling,0xfff9ee,'fixture','concrete');
    const light=center(r);
    box(scope+'/light/1',{x0:light.x-.3,x1:light.x+.3,z0:light.z-.12,z1:light.z+.12},
      ceiling-lining-.06,ceiling-lining,0xffefc4,'fixture','glass');
    let n=0;
    return (model:ModelId,u:number,v:number,turn:Turn)=>{
      const itemId=roomId+'/'+model+'/'+n++;
      const {parts,bounds,access}=instantiate(model,itemId,x+u,base+lining,z+v,turn);
      plan.parts.push(...parts);
      plan.items.push({id:itemId,model,bounds,access,turn});
      blocks.push(bounds);
      plan.routeTargets.push({kind:'item',id:itemId,point:center(access)});
    };
  }
  const bedroom=room('bed-a','卧室','front',rect(-7.97,-5,-3.48,-.05),bedA);
  bedroom('bed',-6.84,-2.61,1);
  bedroom('nightstand',-7.48,-1.56,1);
  bedroom('wardrobe',-6.58,-.4,2);
  const living=room('front','客厅','front',rect(-7.97,-4.9,.05,3.5),front);
  living('sofa',-7.15,1.67,1);
  living('tvStand',-5.18,1.6,3);
  living('plant',-6.84,3.12,1);
  const kitchen=room('kitchen-a','厨房','front',rect(-4.9,-2.6,1.4,3.5),rect(-4.8,-4,1.4,1.5));
  kitchen('kitchen',-4.17,3.15,2);
  kitchen('fridge',-3.03,3.08,2);
  const master=room('bed-b','主卧','rear',rect(5.21,7.96,-3.48,-.05),bedB);
  master('bed',6.87,-2.37,0);
  master('nightstand',5.65,-3.18,0);
  master('bookcase',7.43,-.26,2);
  const small=room('bed-c','次卧','rear',rect(5.21,7.96,.05,3.5),bedC);
  small('singleBed',7.36,2.4,2);
  small('desk',5.97,3.11,2);
  small('plant',6.05,.45,1);
  const dining=room('kitchen-b','厨房','rear',rect(2.75,5.11,-3.48,-1.3),rear);
  dining('kitchen',4.73,-2.01,3);
  dining('fridge',3.6,-3.1,0);
  const lounge=room('rear','客厅','rear',rect(2.6,5.11,-1.3,3.5),rect(3.1,4.1,-.6,-.5));
  lounge('sofa',3.85,3.02,2);
  lounge('coffeeTable',3.96,1.34,2);
  lounge('tvStand',2.88,.1,1);
  for (const s of [-1,1]) {
    const bath=room(s<0?'bath-a':'bath-b','卫生间',s<0?'front':'rear',
      rect(s<0?-2.5:.05,s<0?-.05:2.5,1.4,3.5),s<0?bathA:bathB,true);
    bath('sink',s*1.94,3.2,2);
    bath('toilet',s*1.12,3.11,2);
    bath('washer',s*.44,3.13,2);
  }
  const hall=box('room/lobby/flooring',rect(-3.7,2.65,-3.48,-1.4),base,base+lining,0xc4c6be,'fixture','concrete');
  hall.flooring='tile';
  const foyer=box('room/entry/flooring',rect(-4.9,-3.8,-3.48,1.4),base,base+lining,0xdbb184,'fixture','wood');
  foyer.flooring='plank';
  // 挂画与承托隔墙使用同一面标识；不借外墙或其他住户的部件作挂点。
  blocks.push(rect(-7.05,-5.93,.05,.06));
  plan.parts.push(...triptych(id+'/room/front',x-6.49,base+1.55,z+.055,true,oak));
}
