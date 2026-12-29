import * as T from 'three/webgpu';
import { brickTexture, frontageTexture, tileBounds } from './facadeTextures.ts';
import type { ApartmentPart } from '../world/apartment';
import {awningProfile} from '../world/awning.ts';

type Point = { x: number; y: number; z: number; fixture?: string };
type Mount = { point: Point; previous: T.Matrix4; write: ((offset: T.Matrix4) => void)[] };
export type SignFace = {
  x:number; z:number; bottom:number; height:number; width:number;
  horizontal:boolean; direction:number; u0:number; v0:number; u1:number; v1:number;
};
const identity = new T.Matrix4(), hidden = new T.Matrix4().makeScale(0, 0, 0);

// 同一挂点的实例和贴片共用一次归属查询。始终从初始位置变换，重建和多次读档不会积累误差。
export class Attachments {
  private mounts: Mount[] = [];
  private active?: Mount;
  readonly fixtures: ApartmentPart[] = [];
  readonly signs = new Map<string,SignFace>();

  // 店招面板与底板、每一幅雨棚与包边分别共用挂点和命中件。
  fixture(x:number,y:number,z:number,w:number,h:number,d:number,color:T.ColorRepresentation,
          yaw:number,roll:number,pitch:number) {
    const mount = this.at(x,y,z);
    const horizontal = Math.abs(Math.cos(yaw))>.5;
    const span = Math.abs(w*Math.cos(roll))+Math.abs(h*Math.sin(roll));
    const depth = Math.abs(d*Math.cos(pitch))+Math.abs(h*Math.sin(pitch));
    const height = Math.abs(h*Math.cos(pitch)*Math.cos(roll))+Math.abs(d*Math.sin(pitch))+Math.abs(w*Math.sin(roll));
    const box = {x,y,z,width:horizontal?span:depth,height,depth:horizontal?depth:span};
    if (mount.point.fixture) {
      const panel = this.fixtures[this.fixtures.length-1];
      // 垂布和金色包边与斜布共用编号，但不能把三者之间的空气当成材料。
      panel.profile?.push({...box,id:panel.id,kind:panel.kind,material:panel.material,color:new T.Color(color).getHex()});
      for (const [a,s] of [['x','width'],['y','height'],['z','depth']] as const) {
        const lo = Math.min(panel[a]-panel[s]/2,box[a]-box[s]/2);
        const hi = Math.max(panel[a]+panel[s]/2,box[a]+box[s]/2);
        panel[a]=(lo+hi)/2;
        panel[s]=hi-lo;
      }
    } else {
      const id = 'decor/'+this.fixtures.length;
      mount.point.fixture = id;
      const panel:ApartmentPart = {...box,id,kind:'fixture',color:new T.Color(color).getHex(),
        material:pitch ? 'fabric' : color==='#c9bba4' ? 'concrete' : height>.6 && span>1 ? 'wood' : 'metal'};
      if (pitch>0) panel.profile = awningProfile(panel,yaw,pitch,h,d);
      this.fixtures.push(panel);
    }
    return mount;
  }

  at(x: number, y: number, z: number): Mount {
    if (this.active) return this.active;
    const mount = {point: {x, y, z}, previous: new T.Matrix4(), write: []};
    this.mounts.push(mount);
    return mount;
  }
  group(x: number, y: number, z: number, build: () => void, fixture?: string) {
    const previous = this.active;
    const mount = this.active = this.at(x, y, z);
    if (fixture) this.active.point.fixture = fixture;
    build();
    this.active = previous;
    return mount;
  }
  static move(mount: Mount, offset: T.Matrix4) {
    if (mount.previous.equals(offset)) return;
    mount.previous.copy(offset);
    for (const write of mount.write) write(offset);
  }
  sync(owner: (point: Point) => T.Matrix4 | null | undefined) {
    for (const mount of this.mounts) {
      const pose = owner(mount.point);
      Attachments.move(mount,pose === null ? hidden : pose ?? identity);
    }
  }
}

export class Surfaces {
  readonly xyz: number[] = [];
  readonly uv: number[] = [];
  readonly rgb: number[] = [];
  readonly indices: number[] = [];
  private mounts: Mount[] = [];
  private readonly motion?: Attachments;
  constructor(motion?: Attachments) { this.motion = motion; }

  quad(a: number, b: number, x: number, z: number, y: number, h: number,
       tint: T.Color, tile?: number, region?: readonly number[]) {
    const index = this.xyz.length / 3;
    const mount = this.motion?.at((a + x) / 2, y + h / 2, (b + z) / 2);
    if (mount) this.mounts.push(mount);
    this.xyz.push(a, y, b, x, y, z, x, y + h, z, a, y + h, b);
    this.indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
    for (let i = 0; i < 4; i++) this.rgb.push(tint.r, tint.g, tint.b);
    if (region) {
      const [l, bottom, r, t] = region;
      this.uv.push(l, bottom, r, bottom, r, t, l, t);
    } else if (tile === undefined) {
      const u = Math.hypot(a - x, b - z) / 3.52;
      this.uv.push(0, 0, u, 0, u, h / 3.6, 0, h / 3.6);
    } else {
      const [tx, ty, w, height] = tileBounds(tile);
      const l = (tx + 3) / 2048, r = (tx + w - 3) / 2048;
      const t = 1 - (ty + 3) / 2048, bottom = 1 - (ty + height - 3) / 2048;
      this.uv.push(l, bottom, r, bottom, r, t, l, t);
    }
    // 门牌和店招印刷面通常比底板窄，单独记下实际边距和图集坐标。
    if (this.motion && mount?.point.fixture && tile !== undefined && tile >= 14) {
      const horizontal = Math.abs(x-a)>Math.abs(z-b);
      const [u0,v0,,,u1,v1] = this.uv.slice(-8);
      this.motion.signs.set(mount.point.fixture,{
        x:(a+x)/2,z:(b+z)/2,bottom:y,height:h,width:Math.hypot(x-a,z-b),
        horizontal,direction:Math.sign(horizontal ? x-a : z-b),u0,v0,u1,v1,
      });
    }
  }

  roof(rings: number[][][], y: number) {
    const contours = rings.map(ring => ring.map(([x, z]) => new T.Vector2(x, z)));
    const triangles = T.ShapeUtils.triangulateShape(contours[0], contours.slice(1));
    const base = this.xyz.length / 3;
    for (const points of contours) {
      for (const v of points) {
        this.xyz.push(v.x, y, v.y);
        this.uv.push(v.x * 0.15, v.y * 0.15);
        this.rgb.push(0.16, 0.17, 0.18);
      }
    }
    for (const [a, b, c] of triangles) this.indices.push(base + c, base + b, base + a);
  }

  add(scene: T.Object3D, map: T.Texture, name: string, cast: boolean) {
    if (!this.indices.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({
      map, vertexColors: true, side: cast && !this.motion ? T.DoubleSide : T.FrontSide,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    }));
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    if (this.motion) {
      mesh.frustumCulled = false;
      const {position, normal} = geometry.attributes;
      const v = new T.Vector3();
      this.mounts.forEach((mount, i) => {
        const n = new T.Vector3().fromBufferAttribute(normal, i * 4);
        mount.write.push(offset => {
          v.copy(n).transformDirection(offset);
          for (let j = 4 * i; j < 4 * i + 4; j++) normal.setXYZ(j, v.x, v.y, v.z);
          for (let j = 4 * i; j < 4 * i + 4; j++) {
            v.fromArray(this.xyz, 3 * j).applyMatrix4(offset);
            position.setXYZ(j, v.x, v.y, v.z);
          }
          position.needsUpdate = normal.needsUpdate = true;
        });
      });
    }
    scene.add(mesh);
    return mesh;
  }
}

class Details {
  private matrices: T.Matrix4[] = [];
  private colors: T.Color[] = [];
  private helper = new T.Object3D();
  private mounts: Mount[] = [];
  private readonly motion?: Attachments;
  private readonly interactive: boolean;
  constructor(motion?: Attachments, interactive=false) {
    this.motion = motion;
    this.interactive = interactive;
  }

  add(x: number, y: number, z: number, w: number, h: number, d: number,
      color: T.ColorRepresentation, yaw = 0, roll = 0, pitch = 0) {
    this.helper.position.set(x, y, z);
    this.helper.rotation.set(pitch, yaw, roll, 'YXZ');
    this.helper.scale.set(w, h, d);
    this.helper.updateMatrix();
    this.matrices.push(this.helper.matrix.clone());
    this.colors.push(new T.Color(color));
    if (this.motion) this.mounts.push(this.interactive
      ? this.motion.fixture(x,y,z,w,h,d,color,yaw,roll,pitch) : this.motion.at(x,y,z));
  }

  finish(scene: T.Object3D, geometry: T.BufferGeometry, name: string, glass = false) {
    if (!this.matrices.length) return;
    const material = glass ? new T.MeshPhongMaterial({specular:0xffffff,shininess:72,
      transparent:true,opacity:.24,depthWrite:false}) : new T.MeshLambertMaterial();
    const mesh = new T.InstancedMesh(geometry, material, this.matrices.length);
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow = !glass;
    mesh.frustumCulled = !this.motion;
    const transformed = new T.Matrix4();
    this.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, this.colors[i]);
      this.mounts[i]?.write.push(offset => {
        mesh.setMatrixAt(i, transformed.multiplyMatrices(offset, matrix));
        mesh.instanceMatrix.needsUpdate = true;
      });
    });
    scene.add(mesh);
  }
}

// 水塔仍按原来的半径和挂点定位；罐身、束带与顶盖使用同一阶梯轮廓。
class TowerBlocks extends Details {
  private readonly roof: boolean;
  constructor(motion?: Attachments, roof = false) {
    super(motion);
    this.roof = roof;
  }

  override add(x:number,y:number,z:number,rx:number,h:number,rz:number,color:T.ColorRepresentation) {
    const tint = new T.Color(color);
    const layers = this.roof ? 5 : 1;
    const wood = !this.roof && h > .1;
    for (let i=0; i<layers; i++) {
      const scale = 1 - i/layers;
      const mid = y-h/2+(i+.5)*h/layers;
      const shade = this.roof ? .82 + i*.08 : 1;
      // 12 格宽，木条逐格分色；金属箍与屋面将相邻的等长格合并。
      for (let j=0; j<12;) {
        const edge = Math.min(j,11-j);
        const depth = edge === 0 ? 8 : edge === 1 ? 10 : 12;
        const span = !wood && j===2 ? 8 : 1;
        const value = wood ? [.87,1.12,1,.76,1.04][j%5] : shade;
        super.add(x+rx*scale*((j+span/2)/6-1),mid,z,
          rx*scale*span/6,h/layers,rz*scale*depth/6,tint.clone().multiplyScalar(value));
        j += span;
      }
    }
  }
}

export class Blocks {
  walls: Surfaces;
  glass: Surfaces;
  trim: Details;
  panes: Details;
  tanks: Details;
  caps: Details;

  readonly motion?: Attachments;
  constructor(motion?: Attachments, frontage = false) {
    this.motion = motion;
    this.walls = new Surfaces(frontage ? motion : undefined);
    this.glass = new Surfaces(motion);
    this.trim = new Details(motion, !frontage);
    this.panes = new Details(motion);
    this.tanks = new TowerBlocks(motion);
    this.caps = new TowerBlocks(motion,true);
  }

  finish(scene: T.Object3D, atlas: T.Texture = frontageTexture(), brick?: T.Texture) {
    if (this.walls.indices.length) this.walls.add(scene, brick ?? brickTexture(), '建筑轮廓与屋面', true);
    this.glass.add(scene, atlas, '门窗与店招', false);
    this.trim.finish(scene, new T.BoxGeometry(), '立面构件');
    this.panes.finish(scene, new T.BoxGeometry(), '透明建筑玻璃', true);
    this.tanks.finish(scene, new T.BoxGeometry(), '水塔与束带');
    this.caps.finish(scene, new T.BoxGeometry(), '水塔顶盖');
    return atlas;
  }
}

const white = new T.Color(0xffffff);

// 立面局部坐标：u 沿墙从左到右，v 沿外法线朝街道。
export class Front {
  readonly angle: number;
  readonly length: number;
  readonly tx: number;
  readonly tz: number;
  readonly street: boolean;
  readonly distance: number;
  readonly cornerLeft: boolean;

  private readonly batch: Blocks;
  private readonly stripLength: number;
  protected readonly x: number;
  protected readonly z: number;
  constructor(batch: Blocks, x: number, z: number, x2: number, z2: number,
              stripLength = batch.motion ? 1.9 : Infinity) {
    this.batch = batch;
    this.stripLength = stripLength;
    this.x = x;
    this.z = z;
    this.length = Math.hypot(x2 - x, z2 - z);
    this.tx = (x2 - x) / this.length;
    this.tz = (z2 - z) / this.length;
    this.angle = -Math.atan2(this.tz, this.tx);
    const midX = (x + x2) / 2, midZ = (z + z2) / 2;
    this.distance = Math.hypot(midX, midZ);
    this.cornerLeft = Math.hypot(x, z) < Math.hypot(x2, z2);
    this.street = Math.abs(this.tx) > 0.9
      ? midZ * this.tx < 0 && Math.abs(midZ) < 14
      : Math.abs(this.tz) > 0.9 && midX * this.tz > 0 && Math.abs(midX) < 14;
  }

  panel(u: number, y: number, v: number, w: number, h: number, tile: number, side = 0) {
    const x = this.x + u * this.tx - v * this.tz, z = this.z + u * this.tz + v * this.tx;
    const dx = (side ? side * this.tz : this.tx) * w / 2;
    const dz = (side ? -side * this.tx : this.tz) * w / 2;
    this.batch.glass.quad(x - dx, z - dz, x + dx, z + dz, y - h / 2, h, white, tile);
  }

  mount(u: number, y: number, build: () => void) {
    if (this.batch.motion) this.batch.motion.group(this.x + u * this.tx, y, this.z + u * this.tz, build);
    else build();
  }

  strip(u: number, y: number, v: number, w: number, h: number, d: number, color: T.ColorRepresentation) {
    const count = Math.max(1, Math.ceil(Math.max(w, h) / this.stripLength));
    for (let i = 0; i < count; i++) {
      const offset = (i + .5) / count - .5;
      if (w > h) this.box(u + w * offset, y, v, w / count, h, d, color);
      else this.box(u, y + h * offset, v, w, h / count, d, color);
    }
  }

  box(u: number, y: number, v: number, w: number, h: number, d: number,
      color: T.ColorRepresentation, roll = 0, pitch = 0) {
    this.batch.trim.add(this.x + u * this.tx - v * this.tz, y, this.z + u * this.tz + v * this.tx,
      w, h, d, color, this.angle, roll, pitch);
  }
}
