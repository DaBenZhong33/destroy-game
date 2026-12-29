import type {Rect} from '../city/structureRecord.ts';
import type {Part} from '../engine/types.ts';
import {center,contains,pad,intersects} from './grid.ts';
import {catalog,instantiate,type Turn,type ModelId} from './furniture.ts';

export type Use='home'|'shop'|'office';
export type Room={id:string;name:string;bounds:Rect;door:Rect;unit?:'front'|'rear';obstacles?:Rect[];open?:boolean};
export type Item={id:string;model:ModelId;bounds:Rect;access:Rect;turn:Turn};
export type Reservation={type:'entry'|'window'|'stairs'|'lift'|'landing'|'door';bounds:Rect;source?:string};

// 楼梯长轴为 u；同一局部坐标系生成两个方向的户型。
export function frame(hole:Rect,reverse=false) {
  const {x,z}=center(hole);
  const alongX=hole.x1-hole.x0>hole.z1-hole.z0;
  const length=alongX?hole.x1-hole.x0:hole.z1-hole.z0;
  const width=alongX?hole.z1-hole.z0:hole.x1-hole.x0;
  function rect(a:number,b:number,c:number,d:number) {
    const u0=reverse?-Math.max(a,b):Math.min(a,b), u1=reverse?-Math.min(a,b):Math.max(a,b);
    const v0=Math.min(c,d), v1=Math.max(c,d);
    return alongX ? {x0:x+u0,x1:x+u1,z0:z+v0,z1:z+v1} : {x0:x+v0,x1:x+v1,z0:z+u0,z1:z+u1};
  }
  return {rect,length,width};
}

function part(id:string,kind:'wall'|'step',r:Rect,base:number,top:number,color:number):Part {
  return {id,kind,...center(r),width:r.x1-r.x0,depth:r.z1-r.z0,y:(base+top)/2,height:top-base,
    material:kind==='step'?'metal':'wood',color};
}

export function stairFlight(hole:Rect,id:string,base:number,top:number,reverse:boolean) {
  const {length,width,rect}=frame(hole,reverse);
  const n=Math.ceil((top-base)/.38), run=length-Math.min(width/2,1);
  if (width<1.7 || run/n<.23) return [];
  const parts:Part[]=[];
  const at=(t:number)=>-length/2+run*t;
  function step(i:number,r:Rect) {
    const y=base+(top-base)*i/(2*n);
    const rise=(top-base)/(2*n);
    parts.push(part(id+'/step/'+i,'step',r,Math.max(base,y-rise-.05),y,0x65757b));
  }
  // 低跑最后一阶是通宽平台；高跑折回同端，落在另一侧的梯前区。
  for (let i=1;i<n;i++) step(i,rect(at((i-1)/(n-1)),at(i/(n-1)),-width/2,0));
  step(n,rect(at(1),length/2,-width/2,width/2));
  for (let i=1;i<=n;i++) step(n+i,rect(at(1-i/n),at(1-(i-1)/n),0,width/2));
  return parts;
}

// 若梯前两柱外侧均不足 0.8 米，原洞内收进双跑梯，给负 v 侧补一条绕柱步道。
export function gallery(hole:Rect,reverse:boolean,walls:Rect[],id:string,base:number) {
  const {rect,length,width}=frame(hole,reverse);
  const a=-length/2,b=length/2,c=-width/2,d=width/2;
  const narrow=[1,-1].every(s=>walls.some(w=>intersects(w,rect(a-.43,a-.09,s*1.3,s*2.1))));
  if (!narrow) return {opening:hole,plates:[]};
  const opening=rect(a+.9,b,c+.28,d);
  const plates=[rect(a,a+.9,c,d),rect(a+.9,b,c,c+.28)].map((r,i):Part=>({
    id:id+'/gallery/'+i,kind:'floor',material:'metal',color:0x83969a,...center(r),
    width:r.x1-r.x0,depth:r.z1-r.z0,y:base-.06,height:.12,
  }));
  return {opening,plates};
}

// 从中央通道向外探测每条 10 cm 宽板带的可用深度。长条动态分段，
// 优先覆盖面积，减少不足一个开间的余段；遇凹口、门窗或井道可以跳过。
export function bays(hole:Rect,span:number,fits:(r:Rect)=>boolean,variant=0) {
  const {rect}=frame(hole), out=[];
  // 宽楼的梯侧可另排开间，给柱外留 1.12 m 横通道。
  const strips=[[-span,-34,.72],[34,span,.72],[-25,25,2.42]];
  for (const side of [-1,1]) for (const [from,to,start] of strips) {
    const bay=(a:number,b:number,d:number)=>rect((a+from)/10,(b+from)/10,start*side,(start+d/10)*side);
    const depths=[];
    for (let i=0;i<to-from;i++) {
      let lo=0,hi=55;
      while (lo<hi) {
        const mid=Math.ceil((lo+hi)/2);
        if (fits(bay(i,i+1,mid))) lo=mid;
        else hi=mid-1;
      }
      depths.push(lo);
    }
    const score=new Float64Array(depths.length+1);
    const best=new Map<number,{end:number;depth:number}>();
    for (let i=depths.length-1;i>=0;i--) {
      score[i]=score[i+1];
      let depth=55;
      for (let j=i;j<Math.min(i+58,depths.length);j++) {
        depth=Math.min(depth,depths[j]);
        if (depth<20) break;
        const width=j-i+1;
        if (width<26) continue;
        // 相邻楼层在大开间、均分及小开间间交替，狭颈楼的原始分隔保持不动。
        const target=[44,37,51][variant];
        const value=score[j+1]+width*depth-80-.8*(width-target)**2;
        if (value>score[i]) {
          score[i]=value;
          best.set(i,{end:j+1,depth});
        }
      }
    }
    for (let i=0;i<depths.length;) {
      const pick=best.get(i);
      if (!pick) {i++; continue;}
      const {depth,end}=pick, a=(i+from)/10, b=(end+from)/10;
      out.push({bounds:bay(i,end,depth),area:(b-a)*depth,
        local:(u:number,v:number,s:number,t:number)=>rect(a+u,a+v,side*(start+s),side*(start+t)),
        width:b-a,depth:depth/10});
      i=end;
    }
  }
  return out.sort((a,b)=>b.area-a.area);
}

export function partition(bay:ReturnType<typeof bays>[number],id:string,base:number,ceiling:number,offset:number,open=false) {
  const {width:w,depth:d,local:r}=bay;
  if (open) {
    // 营业区是连续卖场的功能分区，不能再用朝走廊开门的四面房间遮住临街视线。
    return {walls:[] as Rect[],parts:[] as Part[],obstacles:[] as Rect[],
      door:r(.22,w-.22,-.58,1.12),target:center(r(.22,w-.22,.5,.6))};
  }
  const a=offset-.55,b=offset+.55;
  const walls=[r(0,.1,0,d),r(w-.1,w,0,d),r(.1,w-.1,d-.1,d),r(.1,a,0,.1),r(b,w-.1,0,.1)];
  // 门框从门侧墙体中拆出，既有墙/3、墙/4与门框共用承托组，不叠加材料。
  const masonry=[...walls];
  masonry[3]=r(.1,a-.055,0,.1);
  masonry[4]=r(b+.055,w-.1,0,.1);
  const parts=masonry.map((wall,i)=>part(id+'/wall/'+i,'wall',wall,base,ceiling,0xdad7ca));
  parts.push(part(id+'/lintel','wall',r(a,b,0,.1),base+2.1,ceiling,0xa38468));
  parts.push(part(id+'/wall/3/jamb','wall',r(a-.055,a,0,.1),base,ceiling,0xa38468),
    part(id+'/wall/4/jamb','wall',r(b,b+.055,0,.1),base,ceiling,0xa38468));
  // 固定敞开的门扇沿门洞左侧向室内展开，保留原有 1.1 米通行净宽。
  const leaf=r(a-.06,a,.1,1.05),handle=r(a-.085,a-.06,.88,.98);
  const obstacles=[leaf,handle];
  parts.push({...part(id+'/door/leaf','wall',leaf,base+.02,base+2.06,0xa38468),kind:'fixture'},
    {...part(id+'/door/handle','wall',handle,base+.98,base+1.08,0xbca56b),kind:'fixture',material:'metal'});
  walls.push(...obstacles);
  // 主题墙中央的壁画也占用净宽。
  walls.push(r(w/2-.56,w/2+.56,d-.11,d-.1));
  return {walls,parts,obstacles,door:r(a,b,-.58,1.12),target:center(r(a,b,.5,.6))};
}

type Program=[name:string,...models:ModelId[]];
const programs:Record<Use,Program[]>={
  home:[['卧室','bed','nightstand','wardrobe'],['起居室','sofa','tvStand','coffeeTable','plant'],
    ['厨房','fridge','stove','kitchen','sink'],['卫浴','toilet','sink','washer'],
    ['书房','desk','officeChair','bookcase'],['次卧','singleBed','nightstand','wardrobe'],
    ['餐厅','table','chair','chair','plant'],['阅读室','armchair','bookcase','plant']],
  shop:[['收银区','checkout','shelf','plant'],['卖场','shelf','cooler','shelf'],['备货间','shelf','file','table'],
    ['值班室','desk','officeChair','printer'],['休息室','sofa','fridge','plant'],
    ['冷藏区','cooler','cooler','shelf'],['展示间','bookcase','armchair','coffeeTable']],
  office:[['办公区','desk','officeChair','desk','file'],['会议室','table','chair','chair','chair'],
    ['档案室','file','file','printer'],['茶水间','fridge','kitchen','table'],['接待室','sofa','plant','armchair'],
    ['专注室','desk','officeChair','bookcase'],['打印间','printer','file','table']],
};
export function program(use:Use,index:number,variant:number,area:number):Program {
  const list=programs[use];
  if (use==='home' && index>=4 && area<10) return ['阅读室','armchair','bookcase','plant'];
  if (use==='home' && index===0 && (variant===1 || area<9)) return ['卧室','singleBed','nightstand','desk','plant'];
  if (use==='home' && index===1 && variant===2 && area>15) return ['起居室','sectional','tvStand','plant'];
  if (use==='shop' && index===1 && variant===1) return ['生鲜区','shelf','cooler','plant'];
  if (use==='office' && index===1 && variant===2) return ['洽谈室','armchair','coffeeTable','armchair','plant'];
  return list[index%list.length];
}

// 窄于角色的单品也必须从网格落点一直走到正面，不能先撞上旁边的物体。
function approach(access:Rect,turn:Turn) {
  const p=center(access);
  const x=Math.round(p.x*10)/10,z=Math.round(p.z*10)/10;
  return turn%2 ? {...access,z0:z-.32,z1:z+.32} : {...access,x0:x-.32,x1:x+.32};
}

// 靠四面内壁试放，从角落向中部取样。操作面可以共享，但不得落在其他家具下。
export function* placements(model:ModelId,id:string,base:number,room:Room,items:Item[]) {
  const r=pad(room.bounds,-.115), spec=catalog[model];
  const living=room.name==='起居室';
  const sofa=items.find(i=>i.model==='sofa'||i.model==='sectional');
  const tv=items.find(i=>i.model==='tvStand');
  const seating=living && (model==='sofa'||model==='sectional');
  const sideDoor=room.door.x1-room.door.x0>room.door.z1-room.door.z0;
  const turns:Turn[]=seating && !sideDoor ? [1,3,0,2]:[0,2,1,3];
  for (const turn of turns) {
    if (sofa && model==='tvStand' && turn!==(sofa.turn+2)%4) continue;
    const dx=(turn%2?spec.depth:spec.width)/2, dz=(turn%2?spec.width:spec.depth)/2;
    const length=turn%2?r.z1-r.z0-2*dz:r.x1-r.x0-2*dx;
    if (length<0) continue;
    const offsets=[0,1,.5,.25,.75,.125,.875,.375,.625];
    if (seating || model==='tvStand') offsets.unshift(.5);
    const candidates=offsets.map(f=>({
      x:turn%2 ? (turn===1?r.x0+dx:r.x1-dx) : r.x0+dx+length*f,
      z:turn%2 ? r.z0+dz+length*f : (turn===0?r.z0+dz:r.z1-dz),
    }));
    if (model==='coffeeTable' && sofa && tv) {
      const a=center(sofa.access), b=center(tv.access);
      if (turn%2!==sofa.turn%2) continue;
      candidates.unshift({x:(a.x+b.x)/2,z:(a.z+b.z)/2});
    }
    for (const {x,z} of candidates) {
      if (sofa && model==='tvStand' && Math.abs(turn%2 ? center(sofa.bounds).z-z : center(sofa.bounds).x-x)>.5) continue;
      const instance=instantiate(model,id,x,base,z,turn);
      const {bounds,access}=instance;
      if (!contains(r,bounds) || !contains(r,access) || !contains(r,approach(access,turn)) ||
          intersects(bounds,room.door)) continue;
      if (room.obstacles?.some(obstacle=>intersects(bounds,obstacle) || intersects(access,obstacle) ||
          intersects(approach(access,turn),obstacle))) continue;
      if (items.some(i=>intersects(bounds,pad(i.bounds,.025)) || intersects(bounds,i.access) ||
        intersects(access,i.bounds) || intersects(approach(access,turn),i.bounds) ||
        intersects(bounds,approach(i.access,i.turn)))) continue;
      yield {item:{model,id,turn,bounds,access},parts:instance.parts};
    }
  }
}
