import type {Point} from '../destruction/damage.ts';
import type {Part} from '../engine/types.ts';

export const playerRadius = .30;
const cell = (x:number)=>Math.floor(x/2);
const key = (i:number,j:number)=>i*256+j;
type Bucket = {parts:Part[]; boxes?:Part[]};

// 固定件只能在原包围盒内切削，脱落后转入残骸系统。因此分格关系不随切削变化。
export class SurfaceIndex {
  private readonly cells = new Map<number,Bucket>();
  private readonly pages:Bucket[] = [];
  private readonly links = new Map<string,Bucket[]>();
  private readonly order = new Map<Part,number>();
  private readonly missing:ReadonlySet<string>;
  private readonly remnants:ReadonlyMap<string,readonly Part[]>;

  constructor(parts:readonly Part[],missing:ReadonlySet<string>=new Set(),
              remnants:ReadonlyMap<string,readonly Part[]>=new Map()) {
    this.missing=missing;
    this.remnants=remnants;
    for (const [index,p] of parts.entries()) {
      const page = this.pages[index>>7] ??= {parts:[]};
      page.parts.push(p);
      const buckets=[page];
      this.links.set(p.id,buckets);
      this.order.set(p,index);
      const w=p.width/2+playerRadius, d=p.depth/2+playerRadius;
      for (let i=cell(p.x-w);i<=cell(p.x+w);i++) for (let j=cell(p.z-d);j<=cell(p.z+d);j++) {
        const k=key(i,j);
        let bucket=this.cells.get(k);
        if (!bucket) this.cells.set(k,bucket={parts:[]});
        bucket.parts.push(p);
        buckets.push(bucket);
      }
    }
  }

  invalidate(ids:Iterable<string>) {
    for (const id of ids) for (const bucket of this.links.get(id) ?? []) bucket.boxes=undefined;
  }

  private boxes(bucket:Bucket) {
    if (bucket.boxes) return bucket.boxes;
    const boxes:Part[]=[];
    for (const p of bucket.parts) {
      if (this.missing.has(p.id)) continue;
      const rest=this.remnants.get(p.id);
      if (rest) boxes.push(...rest);
      else boxes.push(p);
    }
    return bucket.boxes=boxes;
  }

  // 旧快照仍由渲染和特效持有。只展开有改动的页，再沿蓝图顺序拼出新快照。
  snapshot() {
    return ([] as Part[]).concat(...this.pages.map(page=>this.boxes(page)));
  }

  at(x:number,z:number) {
    const bucket=this.cells.get(key(cell(x),cell(z)));
    return bucket && this.boxes(bucket);
  }

  along(origin:Point,dir:Point,range:number) {
    const x=origin.x+dir.x*range, z=origin.z+dir.z*range;
    const boxes:Part[]=[];
    for (let i=cell(Math.min(x,origin.x));i<=cell(Math.max(x,origin.x));i++) {
      for (let j=cell(Math.min(z,origin.z));j<=cell(Math.max(z,origin.z));j++) {
        const bucket=this.cells.get(key(i,j));
        if (bucket) boxes.push(...this.boxes(bucket));
      }
    }
    return boxes;
  }

  nearby({x,z}:Point,range:number) {
    const parts=new Set<Part>();
    for (let i=cell(x-range);i<=cell(x+range);i++) for (let j=cell(z-range);j<=cell(z+range);j++) {
      const bucket=this.cells.get(key(i,j));
      if (bucket) for (const p of bucket.parts) parts.add(p);
    }
    return [...parts].sort((a,b)=>this.order.get(a)!-this.order.get(b)!);
  }
}
