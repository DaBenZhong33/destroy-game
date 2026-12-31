import type {Part} from '../engine/types.ts';
import {pitch} from '../engine/pitch.ts';
import {connected,cutGroups} from './connectivity.ts';

export type MaterialResponse = 'glass' | 'wood' | 'brick' | 'concrete' | 'rebar' | 'metal-beam' | 'generic';
export type MaterialRule = {
  material: Part['material'];
  response: MaterialResponse;
  threshold: number;
  grain?: 'x'|'y'|'z';
  pure: boolean;
  reinforced: boolean;
};
export type RebarState = {id:string; axis:'x'|'y'|'z'; exposed:boolean; broken:boolean};
export type MaterialState = {
  response: MaterialResponse;
  grain?: 'x'|'y'|'z';
  brokenBonds: string[];
  rebar: RebarState[];
  exposure?:Contact;
  bend?: {yielded:boolean; broken:boolean; angle:number; pivot:number; segments: number};
};

const thresholds: Record<Part['material'],number> = {
  glass: 2.4, wood: 5.5, brick: 6.5, concrete: 9, metal: 30, fabric: 3,
};
const structuralRoles = new Set(['wall','column','beam','slab','roof']);
const grainAxes = ['x','y','z'] as const;
const dimensions = {x:'width', y:'height', z:'depth'} as const;

function span(boxes: readonly Part[], axis: keyof typeof dimensions) {
  const size = dimensions[axis];
  return Math.max(...boxes.map(p => p[axis] + p[size] / 2)) -
    Math.min(...boxes.map(p => p[axis] - p[size] / 2));
}

function grain(boxes: readonly Part[]): 'x'|'y'|'z' {
  return grainAxes.reduce((best, axis) => span(boxes, axis) > span(boxes, best) ? axis : best, 'x');
}

export function materialRule(boxes: readonly Part[], thresholdScale = 1): MaterialRule {
  if (!boxes.length) throw new Error('材质规则不能接收空部件');
  const material = boxes[0].material;
  const pure = boxes.every(p => p.material === material);
  const reinforced = pure && material === 'concrete' && boxes.some(p => structuralRoles.has(p.role ?? ''));
  let response: MaterialResponse = 'generic';
  if (pure && material === 'glass') response = 'glass';
  else if (pure && material === 'wood') response = 'wood';
  else if (pure && material === 'brick') response = 'brick';
  else if (reinforced) response = 'rebar';
  else if (pure && material === 'concrete') response = 'concrete';
  else if (pure && material === 'metal' && boxes.some(p => p.role === 'beam')) response = 'metal-beam';
  return {material, response, threshold: (response==='metal-beam'?9:thresholds[material]) * thresholdScale, pure, reinforced,
    ...(response === 'wood' ? {grain: grain(boxes)} : {})};
}

function barAxis(box: Part): 'x'|'y'|'z' {
  if (box.role==='column' || box.role==='wall') return 'y';
  return span([box],'x') >= span([box],'z') ? 'x' : 'z';
}

export function createMaterialState(boxes: readonly Part[]): MaterialState {
  const rule = materialRule(boxes);
  const rebar: RebarState[] = [];
  if (rule.response === 'rebar') {
    for (const box of boxes) {
      const axis = barAxis(box);
      const count = box.role==='column'?4:box.role==='beam'?2:Math.max(2,Math.ceil(Math.max(box.width,box.depth)/.4));
      for (let i=0; i<count; i++) rebar.push({id:`${box.id}/rebar/${i}`,axis,exposed:false,broken:false});
    }
  }
  return {response:rule.response, grain:rule.grain, brokenBonds:[], rebar};
}

export function childMaterialState(parent: MaterialState, boxes: readonly Part[]): MaterialState {
  const state = createMaterialState(boxes);
  state.brokenBonds = parent.brokenBonds.filter(bond => boxes.some(box => bond.includes(box.id+'/')));
  state.rebar = state.rebar.map(bar => {
    const previous = parent.rebar.find(item => item.id === bar.id);
    return previous ? {...bar, exposed:previous.exposed, broken:previous.broken} : bar;
  });
  if (state.rebar.length && parent.exposure) state.exposure={...parent.exposure};
  if (parent.bend && state.response === 'metal-beam') state.bend = {...parent.bend};
  return state;
}

export function materialImpact(state: MaterialState, speed: number, point: {x:number;y:number;z:number}, boxes: readonly Part[]) {
  if (state.response === 'brick' && speed > 6.5) {
    const {bonds}=masonry(boxes,point,speed);
    for (const id of bonds) if (!state.brokenBonds.includes(id)) state.brokenBonds.push(id);
  }
  if (state.response === 'rebar' && speed > 9) {
    state.exposure={x:point.x,y:point.y,z:point.z};
    for (const bar of state.rebar) {
      bar.exposed = true;
      if (speed >= 24) bar.broken = true;
    }
  }
  if (state.response === 'metal-beam') {
    const axis=grain(boxes);
    state.bend ??= {yielded:false,broken:false,angle:0,pivot:point[axis],segments:1};
    if (speed > 9) {
      state.bend.yielded = true;
      state.bend.angle = Math.max(state.bend.angle,Math.min(Math.PI/3, (speed-9)/15*Math.PI/3));
      state.bend.segments = 2;
    }
    if (speed >= 24) { state.bend.broken = true; state.bend.segments = 2; }
  }
}

function cutAt(boxes: Part[], axis: 'x'|'y'|'z', plane: number): Part[][] {
  const pieces = cutGroups(boxes, axis, plane).filter(group => group.length);
  return pieces.length > 1 ? pieces : [boxes];
}

function splitAxis(boxes: readonly Part[], axis: 'x'|'y'|'z', point: number) {
  const size = dimensions[axis];
  const low = Math.min(...boxes.map(p => p[axis] - p[size] / 2));
  const high = Math.max(...boxes.map(p => p[axis] + p[size] / 2));
  const cells = Math.floor((high - low + 1e-7) / pitch);
  if (cells < 2) return [boxes.slice() as Part[]];
  const hit = Math.max(low + pitch, Math.min(high - pitch, point));
  const snapped = low + Math.round((hit - low) / pitch) * pitch;
  const plane = Math.max(low + pitch, Math.min(high - pitch, snapped));
  return cutAt([...boxes], axis, plane);
}

type Contact={x:number;y:number;z:number};
function nearest(boxes:readonly Part[],point:Contact) {
  const distance=(b:Part)=>grainAxes.reduce((n,a)=>n+Math.max(0,Math.abs(point[a]-b[a])-b[dimensions[a]]/2)**2,0);
  return boxes.reduce((best,b)=>distance(b)<distance(best)?b:best);
}

function masonry(boxes:readonly Part[],p:Contact,speed:number) {
  const b=nearest(boxes,p),axis=b.width>=b.depth?'x':'z';
  const bottom=b.y-b.height/2, start=b[axis]-b[dimensions[axis]]/2;
  const row=Math.max(0,Math.floor((p.y-bottom)/(2*pitch)));
  const offset=(row&1)*2*pitch;
  const col=Math.floor((p[axis]-start-offset)/(4*pitch));
  const x=start+offset+col*4*pitch, y=bottom+row*2*pitch;
  const split=(parts:Part[],a:'x'|'z'|'y',plane:number)=>parts.flatMap(part=>cutAt([part],a,plane).flat());
  // 仅展开命中附近的两皮砖，远端保留合并盒。
  let parts=[b];
  for(const edge of [y,y+2*pitch,y+4*pitch]) parts=split(parts,'y',edge);
  parts=parts.flatMap(part=>{
    if(part.y<y || part.y>y+4*pitch) return [part];
    const shift=part.y>y+2*pitch?2*pitch:0;
    let strip=[part];
    for(const edge of [x-shift,x+4*pitch-shift,x+8*pitch-shift]) strip=split(strip,axis,edge);
    return strip;
  });
  const hit=nearest(parts,p);
  const strong=speed>=20;
  if(strong) parts=parts.flatMap(part=>part===hit?splitAxis([hit],axis,p[axis]).flat():[part]);
  const key=(part:Part)=>part.id+'/'+grainAxes.map(a=>Math.round(part[a]*1000)).join(',');
  const bond=(a:Part,c:Part)=>[key(a),key(c)].sort().join('|');
  const bonds:string[]=[];
  const target=nearest(parts,p);
  const all=[...boxes.filter(item=>item!==b),...parts];
  for(const other of all) {
    if(other===target || connected([target,other]).length!==1) continue;
    if(speed>=10 || other.y<target.y || Math.abs(other.y-target.y)<1e-6) bonds.push(bond(target,other));
  }
  return {parts:all,bonds,bond};
}

function spall(boxes:readonly Part[],point:Contact,bridged:boolean) {
  const hit=nearest(boxes,point);
  let core=[hit];
  const rest=boxes.filter(b=>b!==hit);
  for (const axis of grainAxes) {
    const size=dimensions[axis], low=hit[axis]-hit[size]/2;
    const cell=Math.min(Math.max(0,Math.floor((point[axis]-low)/pitch)),Math.max(0,Math.floor(hit[size]/pitch)-1));
    for(const edge of [cell,cell+(bridged?1:2)]) {
      const parts=cutAt(core,axis,low+edge*pitch);
      if(parts.length<2) continue;
      const next=parts.find(g=>g.some(b=>Math.abs(b[axis]-(low+(cell+.5)*pitch))<=b[size]/2+1e-6))!;
      rest.push(...parts.filter(g=>g!==next).flat());
      core=next;
    }
  }
  if(!rest.length) return [core];
  return [core.map(p=>({...p,role:undefined})),...(bridged?[rest]:connected(rest))];
}

// 每格保持原尺寸，弯折后的实体盒由渲染、射线和物理共同使用。
export function bendBoxes(boxes:Part[],angle:number) {
  const axis=grain(boxes), lateral=axis==='y'?'x':'y', size=dimensions[axis];
  const pivot=Math.min(...boxes.map(b=>b[axis]-b[size]/2))+span(boxes,axis)/2;
  return boxes.flatMap(b=>{
    const low=b[axis]-b[size]/2;
    const n=Math.max(1,Math.floor((b[size]+1e-7)/pitch));
    return Array.from({length:n},(_,i)=>{
      const len=i===n-1?b[size]-pitch*i:pitch;
      const mid=low+i*pitch+len/2;
      const offset=Math.abs(mid-pivot)*Math.tan(angle/2);
      const segment={...b,[size]:len,[axis]:mid,[lateral]:b[lateral]-offset};
      // 变形改变分段位置，跟随平移格系原点才能保留弯折前的格号。
      const origin=b.grid?.origin;
      if (b.grid && origin) segment.grid={...b.grid,origin:{...origin,[lateral]:origin[lateral]-offset}};
      return segment;
    });
  });
}

/**
 * 碰撞后的材质分派。函数只重分组现有盒，不删除材料，便于残骸继续受击和读档。
 */
export function fractureByMaterial(boxes: readonly Part[], speed: number,
                                   point: Contact = {x:0,y:0,z:0}, state?:MaterialState): Part[][] {
  if (!boxes.length) return [];
  const rule = materialRule(boxes);
  if (!rule.pure || speed <= rule.threshold) return [boxes.slice() as Part[]];
  if (rule.response === 'glass') {
    const area = Math.max(...boxes.map(b=>{
      const axes = [b.width,b.height,b.depth].sort((a,c)=>c-a);
      return axes[0]*axes[1] / .02;
    }));
    const target = Math.min(64, Math.max(2, Math.ceil(area)));
    const pieces: Part[][] = [[...boxes]];
    while (pieces.length < target) {
      const index = pieces.reduce((best, group, i) => span(group, grain(group)) > span(pieces[best], grain(pieces[best])) ? i : best, 0);
      const group = pieces.splice(index,1)[0];
      const axis = grain(group);
      const split = splitAxis(group, axis, point[axis]);
      if (split.length < 2) { pieces.push(group); break; }
      pieces.push(...split);
    }
    return pieces;
  }
  if (rule.response === 'wood') {
    const axis = grainAxes.filter(axis => axis !== rule.grain)
      .sort((a,b) => span(boxes,b) - span(boxes,a))[0];
    return splitAxis(boxes, axis, point[axis]);
  }
  if (rule.response === 'brick') {
    const {parts,bonds,bond}=masonry(boxes,point,speed);
    const broken=new Set(state?.brokenBonds??bonds);
    return connected(parts,(a,b)=>broken.has(bond(a,b)));
  }
  if (rule.response === 'rebar' || rule.response === 'concrete') {
    return spall(boxes,point,rule.reinforced && speed<24);
  }
  if (rule.response === 'metal-beam' && speed >= 24) {
    const axis=grain(boxes);
    return splitAxis(boxes,axis,point[axis]);
  }
  return [boxes.slice() as Part[]];
}

export function materialAudit(parts: readonly Part[]) {
  return parts.map(part => {
    const rule = materialRule([part]);
    return {id:part.id, role:part.role ?? part.kind, material:part.material,
      source:part.materialSource ?? 'scene-default', response:rule.response,
      threshold:rule.threshold, pure:rule.pure, reinforced:rule.reinforced,
      width:part.width, height:part.height, depth:part.depth};
  });
}

export function materialGroups(parts: readonly Part[]) {
  return connected([...parts]).map(group => ({ids:group.map(p=>p.id), rule:materialRule(group)}));
}

export function exposedBars(state:MaterialState,boxes:Part[]) {
  if (!state.exposure || !state.rebar.length) return [];
  const p=state.exposure, b=nearest(boxes,p);
  const bar=state.rebar.find(r=>r.exposed);
  if (!bar) return [];
  const axis=bar.axis, length=dimensions[axis];
  const center={x:p.x,y:p.y,z:p.z};
  for(const a of grainAxes) {
    const half=b[dimensions[a]]/2;
    center[a]=Math.max(b[a]-half,Math.min(b[a]+half,p[a]));
  }
  const rod={...b,...center,material:'metal' as const,color:0x814932,width:.028,height:.028,depth:.028};
  return bar.broken?[-1,1].map(sign=>({...rod,[axis]:center[axis]+sign*.09,[length]:.12}))
    :[{...rod,[length]:.30}];
}
