import type {Rect} from '../city/structureRecord.ts';
import type {generateFloor} from './plan.ts';
import {frame,placements,type Room} from './layout.ts';
import {center,intersects,pad,type floorGrid} from './grid.ts';
import type {ModelId} from './furniture.ts';
import {builder} from './walkup.ts';
import {lining} from './styles.ts';

type Grid=ReturnType<typeof floorGrid>;
type Plan=ReturnType<typeof generateFloor>;
type Zone={room:Room;models:ModelId[]};
type RectAt=ReturnType<typeof frame>['rect'];

// 沿原洞口长轴逐条量净宽。保留连续板带的公共范围，不能用外接框跨过凹口或井道。
function envelope(side:number,rect:RectAt,grid:Grid,excluded:Rect[]) {
  const strips=[];
  // 梯柱外缘距中心 2.48 米，柱后至少留 0.8 米供转身。
  const start=side<0?34:33;
  for (let i=start;i<grid.span;i++) {
    const extent=(s:number)=>{
      let a=0,b=68;
      while(a<b) {
        const n=Math.ceil((a+b)/2), r=rect(side*i/10,side*(i+1)/10,0,s*n/10);
        if (grid.fits(r)&&!excluded.some(t=>intersects(r,t))) a=n;
        else b=n-1;
      }
      return a;
    };
    strips.push({i,low:extent(-1),high:extent(1)});
  }
  let best;
  for(const [i,{i:first}] of strips.entries()) {
    let lo=Infinity,hi=Infinity;
    for(const s of strips.slice(i)) {
      lo=Math.min(lo,s.low);hi=Math.min(hi,s.high);
      if(Math.min(lo,hi)<8||lo+hi<43) break;
      const depth=s.i+1-first;
      if(depth<24)continue;
      const score=depth*(lo+hi)-4*(first-start);
      if(!best||score>best.score)best={score,from:first/10,lo:lo/10,width:(lo+hi)/10,depth:depth/10};
    }
  }
  return best;
}

export function fitWings(plan:Plan,hole:Rect,reverse:boolean,ceiling:number,grid:Grid,blocks:Rect[],overhead:Rect[]) {
  const {base,style,routeTargets}=plan;
  const {rect}=frame(hole,reverse);
  const {box,wall}=builder(plan,blocks);
  const excluded=[...overhead,...plan.reserved.map(r=>r.bounds),...blocks];
  const zones:Zone[]=[];
  const variant=plan.level%3;
  plan.inference.basis='一梯两户试装，按梯井两侧的连续板面分隔住宅';
  // 走廊收在梯柱外侧。遇到电梯井或窄颈外墙时截短，不跨空铺砖。
  for(const s of [-1,1]) {
    let corridor;
    for(let i=14;i<=36;i++) {
      const r=rect(-3.4,3.3,1.3*s,i*s/10);
      if(!grid.fits(r)||excluded.some(t=>intersects(t,r)))break;
      corridor=r;
    }
    if(corridor) {
      const tile=box('room/hall'+s+'/flooring',corridor,base,base+lining,0xc2d0c9,'fixture','concrete');
      tile.flooring='tile';
    }
  }
  for(const s of [-1,1]) {
    const unit=s<0?'front':'rear';
    const space=envelope(s,rect,grid,excluded);
    if(!space) {
      plan.diagnostics.push(plan.id+' 缺少可连通的分户板面 '+unit);
      continue;
    }
    const {from,lo,depth,width}=space;
    const broad=width>depth;
    const length=Math.max(width,depth),span=Math.min(width,depth);
    const at:RectAt=(a,b,c,d)=>broad?rect(s*(from+c),s*(from+d),a-lo,b-lo):
      rect(s*(from+a),s*(from+b),c-lo,d-lo);
    const accent=s<0?style.accent:0xc77d59;
    // 有凹口时，房间的矩形边界并不总是外墙。沿墙线延伸到板边或窗前。
    function reach(strip:(l:number,h:number)=>Rect,start:number,sign:number) {
      let end=start;
      for(let n=1;n<=grid.span;n++) {
        const next=start+sign*n/20;
        const r=strip(start,next);
        if(!grid.fits(r)||excluded.some(t=>intersects(t,r)))break;
        end=next;
      }
      return end;
    }
    // 分户门一侧始终朝楼梯。短边入户用纵向布置，长边入户时把卧室移到侧端。
    function divide(key:string,cross:boolean,x:number,a:number,b:number,mid:number,gap=.96) {
      const strip=(l:number,h:number)=>cross?at(x-.05,x+.05,l,h):at(l,h,x-.05,x+.05);
      const id=unit+'-'+key, left=mid-gap/2,right=mid+gap/2;
      if(a===0)a=reach(strip,a,-1);
      if(b===(cross?span:length))b=reach(strip,b,1);
      wall(id,strip(a,left-.06),ceiling,accent);
      wall(id+'/far',strip(right+.06,b),ceiling,accent);
      blocks.push(strip(left-.06,left),strip(right,right+.06));
      box('room/core/wall/'+id+'/jamb',strip(left-.06,left),base,ceiling,style.trim,'wall','wood');
      box('room/core/wall/'+id+'/far/jamb',strip(right,right+.06),base,ceiling,style.trim,'wall','wood');
      const door=strip(left,right);
      box('room/core/wall/'+id+'/head',door,base+2.15,ceiling,style.trim,'wall','wood');
      plan.reserved.push({type:'door',source:plan.id+'/room/'+id,bounds:door});
      return door;
    }
    function zone(key:string,name:string,r:Rect,door:Rect,models:ModelId[]) {
      const path='room/'+unit+'-'+key,id=plan.id+'/'+path;
      const room:Room={id,name,unit,bounds:r,door};
      zones.push({room,models});
      plan.rooms.push(room);
      routeTargets.push({kind:'room',id,point:center(door)});
      const tile=key==='bath'||key==='kitchen';
      const board=box(path+'/flooring',r,base,base+lining,tile?0xbaceca:style.floor,'fixture',tile?'concrete':'wood');
      board.flooring=tile?'tile':style.pattern;
      box(path+'/ceiling',r,ceiling-lining,ceiling,style.ceiling,'fixture','concrete');
      const {x,z}=center(r);
      box(path+'/light/1',{x0:x-.28,x1:x+.28,z0:z-.12,z1:z+.12},
        ceiling-lining-.06,ceiling-lining,0xffefc4,'fixture','glass');
    }
    const compact=span<4.1;
    // 床长、操作面和两侧留缝共需 3.08 米，窄端不足时不再一分为二。
    const two=span>=5.6 && length>=7.6;
    const split=length-Math.min(3.65,Math.max(compact?3.17:2.5,length*.38));
    const entry=divide('entry',!broad,.05,0,broad?length:span,broad?Math.min(length/2,split-1):span/2,1.08);
    const a=broad?0:.1,c=broad?.1:0;
    const wash=compact?1.65:1.92;
    const washEnd=compact?span:broad?2.14:Math.min(2.42,span/2-.52);
    let bathDoor;
    if(compact||broad) {
      bathDoor=divide('bath',true,wash,c,washEnd,c+(washEnd-c)/2,.86);
      if(!compact) {
        const strip=(l:number,h:number)=>at(l,h,washEnd,washEnd+.1);
        wall(unit+'-wet',strip(reach(strip,0,-1),wash+.05),ceiling);
      }
    } else {
      bathDoor=divide('bath',false,washEnd,a,wash-.05,(a+wash-.05)/2,.86);
      const strip=(l:number,h:number)=>at(wash-.05,wash+.05,l,h);
      wall(unit+'-wet',strip(reach(strip,0,-1),washEnd+.05),ceiling);
      const foyer=at(a,wash+.05,washEnd+.05,span/2);
      box('room/'+unit+'-foyer/flooring',foyer,base,base+lining,style.floor,'fixture','wood').flooring=style.pattern;
    }
    zone('bath','卫生间',at(a,wash-.05,c,compact?span:broad?washEnd:washEnd-.05),
      bathDoor,['toilet','sink','washer']);
    const living=broad?at(wash+.05,split-.05,c,span):at(a,split-.05,span/2,span);
    if(!compact) {
      const kitchen=broad?at(0,wash-.05,washEnd+.1,span):at(wash+.05,split-.05,0,span/2);
      const pass=broad?at(wash-.2,wash-.1,washEnd+.3,span-.2):at(wash+.2,split-.2,span/2-.15,span/2-.05);
      zone('kitchen','厨房',kitchen,pass,['kitchen','fridge','stove','table','plant']);
    }
    zone('living',compact?'客厅兼厨房':'客厅',living,entry,compact?
      ['kitchen','armchair','fridge','chair','plant']:['sofa','tvStand','coffeeTable','table','plant','bookcase']);
    const beds=two?2:1;
    for(let i=0;i<beds;i++) {
      const l=c+i*(span-c)/beds, h=c+(i+1)*(span-c)/beds;
      const door=divide('bed'+i,true,split,l,h,(l+h)/2+(variant-1)*.14);
      const r=at(split+.05,length,l+(i?.05:0),h-(i===beds-1?0:.05));
      zone('bed'+i,i?'次卧':two?'主卧':'卧室',r,door,
        i?['singleBed','desk','bookcase','plant']:['bed','wardrobe','nightstand','desk','plant']);
    }
    if(two) {
      const strip=(l:number,h:number)=>at(l,h,(span+c)/2-.05,(span+c)/2+.05);
      wall(unit+'-beds',strip(split+.05,reach(strip,length,1)),ceiling);
    }
  }
  // 每次试摆要保持两户所有门洞和已摆物品的操作面可达。
  const goals=routeTargets.map(t=>t.point);
  const held=plan.reserved.filter(r=>r.type==='door').map(r=>r.bounds);
  for(const {room,models} of zones) {
    const before=plan.items.length;
    for (const [index,model] of models.entries()) {
      if(model==='chair'&&plan.items.slice(before).some(p=>p.model==='armchair'))continue;
      for(const {item,parts} of placements(model,room.id+'/'+model+'/'+index,base+lining,room,plan.items.slice(before))) {
        const point=center(item.access);
        if(held.some(r=>intersects(item.bounds,pad(r,.12)))||!grid.routes([...blocks,item.bounds],[...goals,point]))continue;
        plan.items.push(item);
        plan.parts.push(...parts);
        blocks.push(item.bounds);
        goals.push(point);
        routeTargets.push({kind:'item',id:item.id,point});
        break;
      }
      if(!index&&before===plan.items.length) {
        plan.diagnostics.push(room.id+' 无法安放主件 '+model);
        break;
      }
    }
  }
}
