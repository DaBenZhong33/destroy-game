import { prepare } from '../gameplay/walk.ts';
import type { Part } from '../engine/types.ts';
import type { City } from './types.ts';
import { sides, streetBands, streetPoint, streetSection, type Segment } from './streetSegments.ts';
import { candidates, templates, slotSeed, type Candidate, type Style } from './streetTemplates.ts';

export type Placement = Candidate & {x:number; z:number};
export const footprint = {pole:.18,tree:.645,hydrant:.3,bin:.33,car:2.47,mailbox:.34};

// 街具避让原门洞，不能把侧开门扇的薄边当成入口宽度。
export function shopDoors(fronts: readonly Part[]) {
  return fronts.filter(p=>p.role==='door' || (p.material==='wood' && p.height===2.39))
    .map(p=>p.doorway?{...p,...p.doorway}:p);
}

type Override = {grade:'A'; style:Style} | {grade:'S'; source:string;
  pins: Pick<Candidate,'id'|'side'|'distance'|'yaw'|'color'>[]};
type Overrides = Partial<Record<Segment['id'],Override>>;

// 仅演示配置能力，非现场观测。指定点以本段里程和路缘外 0.7 米定位。
export const exampleOverrides: Overrides = {
  'r-': {grade:'A',style:{...templates.shops,mix:['tree','mailbox','pole','tree','hydrant','bin','pole'],
    enamel:[0x215287,0x216b78]}},
  'o-': {grade:'S',source:'V2.10 演示点位',pins:[
    {id:'heritage',side:-1,distance:20.5,yaw:Math.PI/2,color:0xa83923},
  ]},
};

export function streetLayout(city: City, segments:Segment[], fronts:readonly Part[], overrides:Overrides={}) {
  const sidewalks=city.sidewalks.map(prepare), buildings=city.buildings.map(prepare);
  const doors=shopDoors(fronts);
  const result: Placement[]=[];
  for (const s of segments) {
    function place(c:Candidate, distance:number) {
      const {kind,side}=c, half=footprint[kind], car=kind==='car';
      const section=streetSection(city,s,side,distance);
      if (!section || distance-half<streetBands.start) return;
      const across=section.curb+(car ? -1.17 : .7);
      const [x,z]=streetPoint(s,distance,side*across);
      if (!car && doors.some(d=>{
        const along=s.alongX ? d.x : d.z, cross=s.alongX ? d.z : d.x;
        return Math.sign(cross)===side && Math.abs(cross)>6 &&
          Math.abs(along-s.sign*distance)<half+.35+(s.alongX ? d.width : d.depth)/2;
      })) return;
      for (const end of sides) {
        const at=distance+end*half;
        const edge=streetSection(city,s,side,at);
        if (!edge) return;
        if (car) {
          if (across+1.1>edge.curb || edge.width<streetBands.lane+streetBands.parking*(side===1?2:1)) return;
        } else {
          if (across+half>edge.curb+streetBands.verge) return;
          const lane=streetPoint(s,at,side*(edge.curb+streetBands.verge+streetBands.walk/2));
          if (buildings.some(touches=>touches(...lane,streetBands.walk/2))) return;
        }
        for (const dir of sides) {
          const point=streetPoint(s,at,side*(across+dir*(car ? 1.1 : half)));
          if (sidewalks.some(inside=>inside(...point,0))===car) return;
        }
      }
      if (car && result.some(p=>p.segment===s.id && p.side===side && p.kind==='hydrant' &&
        Math.abs(p.distance-distance)<half+1)) return;
      if (result.some(p=>p.segment===s.id && p.side===side && (p.kind==='car')===car &&
        Math.abs(p.distance-distance)<half+footprint[p.kind]+(car ? 1 : 1.5))) return;
      result.push({...c,distance,x,z});
      return true;
    }
    const rule=overrides[s.id];
    const pins=rule?.grade==='S' ? rule.pins : [];
    for (const pin of pins) {
      const id='pole:'+s.id+':pin:'+pin.id;
      if (!/^[a-z0-9-]+$/.test(pin.id) || result.some(p=>p.id===id) ||
          !Number.isInteger(pin.yaw/(Math.PI/2)) || !place({...pin,id,kind:'pole',segment:s.id,
            seed:slotSeed(id),scale:1},pin.distance)) throw new Error('无效街景指定点 '+id);
    }
    for (const c of candidates(city,s,rule?.grade==='A' ? rule.style : undefined)) {
      if (c.kind!=='car' && pins.some(p=>p.side===c.side && Math.abs(c.distance-p.distance)<2.5)) continue;
      for (const shift of [0,1,-1,2,-2]) if (place(c,c.distance+shift)) break;
    }
  }
  return result;
}
