import * as T from 'three/webgpu';
import { Attachments, Blocks, Front } from '../assets/facadeGeometry.ts';
import { tileBounds } from '../assets/facadeTextures.ts';
import { streetHalfWidth, streetLimit } from '../gameplay/walk.ts';
import type { ApartmentPart as Part } from './apartment.ts';
import type { VisibleWorld } from './state.ts';
import type { Track } from '../rendering/motion.ts';
import {awningProfile} from './awning.ts';

const white = new T.Color(0xffffff);
const top = 10.58;
const wallDepth = .28;
// 直角两端共用轮廓顶点。0 表示通长，正数表示退让一墙厚直到相邻厚墙的顶面。
export type WallJoints = { start?: number; end?: number };
type Draw = (batch: Blocks, part: Part) => void;
type Opening = { left: number; right: number; bottom: number; top: number };

function clearBatch(group: T.Group) {
  for (const mesh of group.children) {
    if (mesh instanceof T.InstancedMesh) mesh.dispose();
    if (mesh instanceof T.Mesh) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
  group.clear();
}

// 完整件、固定切口、脱落墙体分批绘制；刚体运动不重建静态网格。
export function frontage() {
  const mounts = new Attachments();
  const whole = new Blocks(mounts, true);
  const fronts: Part[] = [];
  const writers = new Map<string, Draw>();
  const counts = new Map<string, number>();
  function add(building: string, box: Omit<Part, 'id'|'kind'>, draw: Draw) {
    const index = counts.get(building) ?? 0;
    counts.set(building, index + 1);
    const id = `front/${building}/${index}`;
    const part: Part = { ...box, kind: 'fixture', id };
    fronts.push(part);
    writers.set(id, draw);
    mounts.group(box.x, box.y, box.z, () => draw(whole, part), id);
    return part;
  }
  function finish(scene: T.Scene, atlas: T.Texture, brick: T.Texture) {
    whole.finish(scene, atlas, brick);
    const changed = new T.Group();
    const profiles = new Set(fronts.map(p=>p.profile).filter(Boolean));
    changed.name = '周边楼房切口';
    const falling = new T.Group();
    falling.name = '脱落外墙';
    scene.add(changed,falling);
    const bindings = new Map<Part,ReturnType<Attachments['group']>>();
    function syncWalls(walls: ReadonlyMap<Part,T.Matrix4>, track: Track) {
      // 同号墙体可切成多块，按实体盒而非编号绑定原始表皮与断面。
      if (walls.size !== bindings.size || [...walls.keys()].some(box => !bindings.has(box))) {
        clearBatch(falling);
        bindings.clear();
        const links = new Attachments(), batch = new Blocks(links,true);
        for (const box of walls.keys()) {
          const draw = writers.get(box.id)!;
          bindings.set(box,links.group(box.x,box.y,box.z,()=>draw(batch,box)));
        }
        batch.finish(falling,atlas,brick);
      }
      for (const [box,pose] of walls) {
        const mount = bindings.get(box)!;
        Attachments.move(mount,pose);
        track(pose,()=>Attachments.move(mount,pose));
      }
    }
    let last = new Map<string, Part[] | undefined>();
    function syncFronts(world: VisibleWorld, moving?: {walls: ReadonlyMap<Part,T.Matrix4>; track: Track}) {
      if (moving) syncWalls(moving.walls,moving.track);
      const current = new Map<string, Part[] | undefined>();
      for (const [id, boxes] of world.remnants) if (writers.has(id) && !profiles.has(boxes)) current.set(id, boxes);
      for (const id of world.missing) if (writers.has(id)) current.set(id, undefined);
      if (current.size === last.size && [...current].every(([id,b]) => last.has(id) && last.get(id) === b)) return;
      last = current;
      mounts.sync(p => current.has(p.fixture!) ? null : undefined);
      clearBatch(changed);
      const batch = new Blocks();
      for (const [id, boxes] of current) {
        if (boxes) for (const b of boxes) writers.get(id)!(batch, b);
      }
      batch.finish(changed, atlas, brick);
    }
    return { fronts, syncFronts, frontSigns:mounts.signs };
  }
  return { add, finish, fronts };
}

// 路口轮廓带有约半度的测绘偏转。碰撞和切削用短轴对齐分段，贴图仍沿测绘方向连续取样。
export class StreetFront extends Front {
  readonly openings: Opening[] = [];
  private readonly horizontal: boolean;
  private readonly along: number;
  private readonly inward: number;
  private readonly id: string;
  private readonly layer: ReturnType<typeof frontage>;
  private readonly limit: number;

  constructor(batch: Blocks, x: number, z: number, nx: number, nz: number, id: string,
              layer: ReturnType<typeof frontage>, height: number, cap = top) {
    super(batch, x, z, nx, nz, 3);
    this.horizontal = Math.abs(this.tx) > .9;
    this.along = Math.sign(this.horizontal ? this.tx : this.tz);
    this.inward = this.horizontal ? -this.along : this.along;
    this.id = id;
    this.layer = layer;
    this.limit = Math.min(cap, height);
  }

  reachable(occupied: (x: number, z: number) => boolean, extent = streetLimit) {
    const x = this.x + this.tx * this.length / 2, z = this.z + this.tz * this.length / 2;
    const normal = Math.abs(this.horizontal ? z : x);
    const nearest = Math.abs(this.horizontal ? x : z) - this.length / 2;
    if (Math.max(Math.abs(this.tx), Math.abs(this.tz)) < .999) return false;
    if (this.street) return normal < streetHalfWidth + 5 && nearest < extent + 5;
    if (normal > extent + 4 || nearest > streetHalfWidth + 3) return false;
    // 地块共用的侧墙藏在建筑内部，无需给每层窗户都分配碰撞体。
    const u = this.cornerLeft ? Math.min(1, this.length/2) : Math.max(this.length-1, this.length/2);
    return !occupied(this.x + u*this.tx - this.tz*.45, this.z + u*this.tz + this.tx*.45);
  }

  private solid(u: number, y: number, v: number, w: number, h: number, d: number,
                paint: T.ColorRepresentation, material: Part['material'], tile?: number, roll = 0, pitch = 0,
                corner?: number, role: Part['role'] = 'trim', transparent = false) {
    const x = this.x + this.tx * u - this.tz * v, z = this.z + this.tz * u + this.tx * v;
    const span = Math.abs(w * Math.cos(roll)) + Math.abs(h * Math.sin(roll));
    const depth = Math.abs(d * Math.cos(pitch)) + Math.abs(h * Math.sin(pitch));
    const height = Math.abs(h * Math.cos(pitch) * Math.cos(roll)) + Math.abs(d * Math.sin(pitch)) + Math.abs(w * Math.sin(roll));
    const tint = new T.Color(paint);
    const box = { x, y, z, width: this.horizontal ? span : depth, depth: this.horizontal ? depth : span,
      height, material, color: tint.getHex(), ...(this.id.startsWith('b') && {role}) };
    // 轴对齐的端盒从同一角点量距，避免测绘偏角使不同长度的端盒相互穿入。
    if (corner !== undefined) {
      box.x = this.x + this.tx * corner + (this.horizontal ? this.along * (u-corner) : -this.inward * v);
      box.z = this.z + this.tz * corner + (this.horizontal ? -this.inward * v : this.along * (u-corner));
    }
    const wall = material === 'brick';
    const panel = this.layer.add(this.id, box, (batch, b) => {
      if (transparent) {
        // 透明片与碰撞、余料共用实际盒子；不再叠放不透明底板或假室内图。
        batch.panes.add(b.x,b.y,b.z,b.width,b.height,b.depth,tint);
        return;
      }
      const len = this.horizontal ? b.width : b.depth, thick = this.horizontal ? b.depth : b.width;
      const du = this.along * (this.horizontal ? b.x - box.x : b.z - box.z);
      const dv = -this.inward * (this.horizontal ? b.z - box.z : b.x - box.x);
      const bx = x + du * this.tx - dv * this.tz, bz = z + du * this.tz + dv * this.tx;
      if (b.slope) {
        batch.trim.add(bx,b.y,bz,len,b.height,thick/Math.cos(pitch),tint,this.angle,0,pitch);
        return;
      }
      const intact = len === span && b.height === height && thick === depth;
      const body = tint.clone();
      if (wall) body.multiplyScalar(intact ? .66 : .57 + .11 * Math.sin(b.x*31 + b.y*79 + b.z*19));
      batch.trim.add(bx, b.y, bz, intact ? w : len, intact ? h : b.height, intact ? d : thick,
        body, this.angle, intact ? roll : 0, intact ? pitch : 0);
      // 只给仍处在原表面的材料贴图；凿进去后显露的芯材不重复显示招牌或窗户。
      if ((!wall && tile === undefined) || dv + thick / 2 < depth / 2 - 1e-5) return;
      const left = du - len / 2, right = du + len / 2, bottom = b.y - b.height / 2;
      const px = x - (depth / 2 + .0015) * this.tz, pz = z + (depth / 2 + .0015) * this.tx;
      let uv: number[];
      if (tile === undefined) {
        uv = [(u + left)/3.52, (bottom + .04)/3.6, (u + right)/3.52, (bottom + b.height + .04)/3.6];
      } else {
        const [tx, ty, tw, th] = tileBounds(tile);
        const s = (offset: number) => (tx + 3 + (offset/w + .5) * (tw-6)) / 2048;
        const t = (elevation: number) => 1 - (ty + 3 + (.5 - (elevation-y)/h) * (th-6)) / 2048;
        uv = [s(left), t(bottom), s(right), t(bottom + b.height)];
      }
      (wall ? batch.walls : batch.glass).quad(px + this.tx * left, pz + this.tz * left,
        px + this.tx * right, pz + this.tz * right, bottom, b.height, wall ? tint : white, tile, uv);
    });
    if (pitch>0) panel.profile = awningProfile(panel,this.angle,pitch,h,d);
  }

  entrance(u:number, w:number, tile=12) {
    const h=2.39, y=.16+h/2;
    this.openings.push({left:u-w/2,right:u+w/2,bottom:.16,top:.16+h});
    const doorway={x:this.x+this.tx*u+this.tz*.018,y,z:this.z+this.tz*u-this.tx*.018,
      width:this.horizontal?w:.078,height:h,depth:this.horizontal?.078:w};
    const leaf=w-.08, thick=.064, hinge=u-w/2+thick/2, v=-.018-leaf/2;
    const box={x:this.x+this.tx*hinge-this.tz*v,y,z:this.z+this.tz*hinge+this.tx*v,
      width:this.horizontal?thick:leaf,height:h,depth:this.horizontal?leaf:thick,
      material:'wood' as const,color:0x394249,doorway,...(this.id.startsWith('b') && {role:'door' as const})};
    this.layer.add(this.id,box,(batch,b)=>{
      batch.trim.add(b.x,b.y,b.z,b.width,b.height,b.depth,b.color);
      // 两侧门面沿已打开的门扇绘制；切口仍按原门面比例取样。
      const axis=this.horizontal?'z':'x', cross=this.horizontal?'x':'z';
      const length=this.horizontal?b.depth:b.width, depth=this.horizontal?b.width:b.depth;
      const offset=b[axis]-box[axis], left=offset-length/2, right=offset+length/2;
      const [tx,ty,tw,th]=tileBounds(tile);
      const s=(value:number)=>(tx+3+(value/leaf+.5)*(tw-6))/2048;
      const t=(value:number)=>1-(ty+3+(.5-(value-y)/h)*(th-6))/2048;
      for(const sign of [-1,1]) {
        if (sign*(b[cross]-box[cross])+depth/2<thick/2-1e-5) continue;
        const face=b[cross]+sign*(depth/2+.0015), half=length/2;
        const dir=this.horizontal?-sign:sign;
        const a=b[axis]-half*dir,c=b[axis]+half*dir;
        batch.glass.quad(this.horizontal?face:a,this.horizontal?a:face,
          this.horizontal?face:c,this.horizontal?c:face,b.y-b.height/2,b.height,white,tile,
          [s(dir>0?left:right),t(b.y-b.height/2),s(dir>0?right:left),t(b.y+b.height/2)]);
      }
    });
  }

  storefront(u:number,y:number,v:number,w:number,h:number) {
    this.window(u,y,v,w,h,0x94bfcb);
  }

  // 实楼各层共用真实玻璃，保留原窗体盒子、颜色和编号以兼容已有损坏。
  window(u:number,y:number,v:number,w:number,h:number,color=0x648292) {
    this.openings.push({left:u-w/2,right:u+w/2,bottom:y-h/2,top:y+h/2});
    this.solid(u,y,v-.023,w,h,.046,color,'glass',undefined,0,0,undefined,'window',true);
  }

  override panel(u: number, y: number, v: number, w: number, h: number, tile: number) {
    if (y + h/2 > this.limit) return super.panel(u, y, v, w, h, tile);
    const glass = tile < 12 || tile === 13;
    const shutter = tile === 48;
    if (glass || shutter) this.openings.push({ left: u-w/2, right: u+w/2, bottom: y-h/2, top: y+h/2 });
    const depth = glass || shutter ? .046 : .009;
    this.solid(u, y, v-depth/2, w, h, depth, glass ? 0x648292 : shutter ? 0x858480 : 0x726150,
      glass ? 'glass' : shutter ? 'metal' : 'wood', tile,0,0,undefined,glass || shutter ? 'window' : 'trim');
  }

  override box(u: number, y: number, v: number, w: number, h: number, d: number,
               color: T.ColorRepresentation, roll = 0, pitch = 0) {
    if (y-h/2 > this.limit) return super.box(u, y, v, w, h, d, color, roll, pitch);
    const material = pitch > 0 ? 'fabric' : color === '#c9bba4' ? 'concrete' : h > .6 && w > 1 ? 'wood' : 'metal';
    this.solid(u, y, v, w, h, d, color, material, undefined, roll, pitch);
  }

  // 按各排实窗高度切成水平带，避开整张玻璃后的实心砖墙。
  masonry(fixed: Blocks, height: number, color: T.Color, smooth = false, joints: WallJoints = {}) {
    const edges = [...new Set([-.04, this.limit, ...this.openings.flatMap(p => [p.bottom, p.top])])].sort((a,b) => a-b);
    for (let i=1; i<edges.length; i++) {
      const y = (edges[i] + edges[i-1]) / 2, h = edges[i] - edges[i-1];
      let start = 0;
      const fill = (end: number) => {
        const aligned = Math.max(Math.abs(this.tx),Math.abs(this.tz)) >= .999;
        const count = Math.ceil((end-start) / (aligned ? 3.2 : .12));
        if (end-start < .005 || h < .005) return;
        const width = (end-start) / count;
        for (let k=0; k<count; k++) {
          // 只截端块，保留原有分段、开口和部件编号。
          const first = start===0 && k===0 && joints.start!==undefined;
          const last = end===this.length && k===count-1 && joints.end!==undefined;
          const left = first && joints.start ? wallDepth : 0;
          const right = last && joints.end ? wallDepth : 0;
          const span = width-left-right;
          if (span <= 0) throw new Error('墙角退让超出端块 '+this.id);
          this.solid(start + (k+.5)*width + (left-right)/2, y, -wallDepth/2, span, h, wallDepth,
            color, smooth?'concrete':'brick', undefined, 0, 0, first ? 0 : last ? this.length : undefined,'wall');
        }
      };
      for (const p of this.openings.filter(p => p.bottom < y && p.top > y).sort((a,b) => a.left-b.left)) {
        fill(p.left);
        start = Math.max(start, p.right);
      }
      fill(this.length);
    }
    if (height > this.limit) {
      if (smooth) {
        // 相邻砖墙在可拆区以上只有薄片，侧墙须在该高度恢复全长。
        const levels = [joints.start??0,joints.end??0,height].filter(y=>y>this.limit).sort((a,b)=>a-b);
        let bottom = this.limit;
        for (const y of new Set(levels)) {
          const left = (joints.start??0)>=y ? wallDepth : 0;
          const right = (joints.end??0)>=y ? wallDepth : 0;
          super.box((this.length+left-right)/2,(y+bottom)/2,-wallDepth/2,this.length-left-right,y-bottom,wallDepth,color);
          bottom = y;
        }
        return;
      }
      fixed.walls.quad(this.x, this.z, this.x + this.tx*this.length, this.z + this.tz*this.length,
        this.limit, height-this.limit, color, undefined, [0, (this.limit+.04)/3.6, this.length/3.52, (height+.04)/3.6]);
    }
  }
}
