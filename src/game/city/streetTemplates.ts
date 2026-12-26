import type { City } from './types.ts';
import { sides, streetBands, streetSection, type Segment, type Side } from './streetSegments.ts';

export type StreetKind = 'pole' | 'tree' | 'hydrant' | 'bin' | 'car' | 'mailbox';
export interface Style {
  mix: StreetKind[];
  spacing: number;
  parking: number;
  enamel: number[];
}

export const templates: Record<Segment['use'],Style> = {
  shops: {mix:['tree','bin','pole','tree','hydrant','bin','pole'], spacing:5.3, parking:14,
    enamel:[0x274e41,0x384449,0x365653]},
  residential: {mix:['tree','mailbox','tree','pole','hydrant'], spacing:7, parking:19,
    enamel:[0x3b5868,0x434a54]},
};

export type Candidate = {
  id:string; kind:StreetKind; segment:Segment['id']; side:Side; distance:number;
  yaw:number; color:number; scale:number; seed:number;
};

export function slotSeed(key:string) {
  let hash=2166136261;
  for (let i=0;i<key.length;i++) hash=Math.imul(hash^key.charCodeAt(i),16777619);
  return hash>>>0;
}

export function candidates(city:City, segment:Segment, style=templates[segment.use]) {
  const result:Candidate[]=[];
  for (const side of sides) {
    const row=segment.id+':'+side, phase=slotSeed(row+'mix')>>>3;
    const extent=Math.max(...segment.frontage.filter(f=>f.side===side).map(f=>f.to));
    for (const parking of [false,true]) {
      const spacing=parking ? style.parking : style.spacing;
      const origin=streetBands.start+(parking ? 3 : 1)+(phase%230)/100;
      for (let i=0;origin+i*spacing<extent+1;i++) {
        const slot=row+':'+i, seed=slotSeed(slot+(parking?'p':'v'));
        const distance=origin+i*spacing+((seed>>>8)%181-90)/100;
        const section=streetSection(city,segment,side,distance);
        if (!section) continue;
        const {width,face}=section;
        const kind=parking ? 'car' : style.mix[(phase+i)%style.mix.length];
        if (parking && (width<streetBands.lane+streetBands.parking || (side===1 &&
          width<streetBands.lane+2*streetBands.parking))) continue;
        if (kind==='bin' && !face.shops) continue;
        const yaw=parking ? (segment.alongX ? Math.PI : Math.PI/2)
          : segment.alongX ? (side>0 ? Math.PI : 0) : -side*Math.PI/2;
        const color=kind==='hydrant' ? [0xbb4624,0xc75a32][seed%2] : style.enamel[seed%style.enamel.length];
        result.push({id:kind+':'+slot,kind,segment:segment.id,side,distance,yaw,color,scale:.88+seed%19/100,seed});
      }
    }
  }
  return result;
}
