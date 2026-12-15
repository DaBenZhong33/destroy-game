import * as T from 'three/webgpu';
import { brickTexture, frontageTexture, tileBounds } from './facadeTextures';

class Surfaces {
  readonly xyz: number[] = [];
  readonly uv: number[] = [];
  readonly rgb: number[] = [];
  readonly indices: number[] = [];

  quad(a: number, b: number, x: number, z: number, y: number, h: number,
       tint: T.Color, tile?: number) {
    const index = this.xyz.length / 3;
    this.xyz.push(a, y, b, x, y, z, x, y + h, z, a, y + h, b);
    this.indices.push(index, index + 1, index + 2, index, index + 2, index + 3);
    for (let i = 0; i < 4; i++) this.rgb.push(tint.r, tint.g, tint.b);
    if (tile === undefined) {
      const u = Math.hypot(a - x, b - z) / 3.52;
      this.uv.push(0, 0, u, 0, u, h / 3.6, 0, h / 3.6);
    } else {
      const [tx, ty, w, height] = tileBounds(tile);
      const l = (tx + 3) / 2048, r = (tx + w - 3) / 2048;
      const t = 1 - (ty + 3) / 2048, bottom = 1 - (ty + height - 3) / 2048;
      this.uv.push(l, bottom, r, bottom, r, t, l, t);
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

  add(scene: T.Scene, map: T.Texture, name: string, cast: boolean) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, new T.MeshLambertMaterial({ map, vertexColors: true }));
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    scene.add(mesh);
  }
}

class Details {
  private matrices: T.Matrix4[] = [];
  private colors: T.Color[] = [];
  private helper = new T.Object3D();

  add(x: number, y: number, z: number, w: number, h: number, d: number,
      color: T.ColorRepresentation, yaw = 0, roll = 0, pitch = 0) {
    this.helper.position.set(x, y, z);
    this.helper.rotation.set(pitch, yaw, roll, 'YXZ');
    this.helper.scale.set(w, h, d);
    this.helper.updateMatrix();
    this.matrices.push(this.helper.matrix.clone());
    this.colors.push(new T.Color(color));
  }

  finish(scene: T.Scene, geometry: T.BufferGeometry, name: string) {
    if (!this.matrices.length) return;
    const mesh = new T.InstancedMesh(geometry, new T.MeshLambertMaterial(), this.matrices.length);
    mesh.name = name;
    mesh.receiveShadow = mesh.castShadow = true;
    this.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, this.colors[i]);
    });
    scene.add(mesh);
  }
}

export class Blocks {
  walls = new Surfaces();
  glass = new Surfaces();
  trim = new Details();
  tanks = new Details();
  caps = new Details();

  finish(scene: T.Scene) {
    this.walls.add(scene, brickTexture(), '建筑轮廓与屋面', true);
    this.glass.add(scene, frontageTexture(), '门窗与店招', false);
    this.trim.finish(scene, new T.BoxGeometry(), '立面构件');
    this.tanks.finish(scene, new T.CylinderGeometry(1, 1, 1, 24), '水塔与束带');
    this.caps.finish(scene, new T.ConeGeometry(1, 1, 24), '水塔顶盖');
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

  constructor(private batch: Blocks, private x: number, private z: number, x2: number, z2: number) {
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

  box(u: number, y: number, v: number, w: number, h: number, d: number,
      color: T.ColorRepresentation, roll = 0, pitch = 0) {
    this.batch.trim.add(this.x + u * this.tx - v * this.tz, y, this.z + u * this.tz + v * this.tx,
      w, h, d, color, this.angle, roll, pitch);
  }
}
