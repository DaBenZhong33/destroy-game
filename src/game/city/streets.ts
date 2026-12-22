import * as THREE from 'three/webgpu';
import { difference, type Geom } from 'polyclip-ts';
import { coverTexture, oneWayTexture, pavement, signTexture } from '../assets/streetTextures.ts';
import type { City, Obstacle } from './types';
import type { ApartmentPart } from '../world/apartment.ts';
import { propBoxes } from '../world/props.ts';
import { roadOutline, roadTiles, roads, type Stamp } from './road.ts';
import { streetLimit } from '../gameplay/walk.ts';
export { roadView } from './road.ts';

const halfTurn = Math.PI / 2;
const steel = 0x717575;
const charcoal = 0x292c2c;
const yellow = 0xe69811;

// 保留标准几何与实例变换，路缘、灯杆和接头不分别提交绘制。
class Instances {
  private readonly parts: { matrix: THREE.Matrix4; color: number; propId?: string }[] = [];
  prop?: ReturnType<typeof propBoxes>;

  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.Material;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material) {
    this.geometry = geometry;
    this.material = material;
  }

  add(x: number, y: number, z: number, width: number, height: number, depth: number,
      color: number, yaw = 0, tilt = 0, blockColor = color) {
    const matrix = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ'));
    matrix.scale(new THREE.Vector3(width, height, depth)).setPosition(x, y, z);
    this.parts.push({ matrix, color, propId: this.prop?.id });
    if (!this.prop || this.geometry instanceof THREE.PlaneGeometry) return;
    // 柱体缩放给的是半径；倾斜的支臂分段包围，避免堵住三角形空隙。
    if (this.geometry instanceof THREE.CylinderGeometry) {
      width *= 2;
      depth *= 2;
    }
    const count = tilt && tilt !== halfTurn ? 5 : 1;
    const cosine = Math.cos(tilt), sine = Math.sin(tilt);
    const swapped = Math.abs(Math.sin(yaw)) > .5;
    const h = height / count * cosine + depth * sine;
    const d = height / count * sine + depth * cosine;
    for (let i = 0; i < count; i++) {
      const offset = ((i + .5) / count - .5) * height;
      this.prop.box(x + Math.sin(yaw) * offset * sine, y + offset * cosine, z + Math.cos(yaw) * offset * sine,
        swapped ? d : width, h, swapped ? width : d, blockColor);
    }
  }

  draw(scene: THREE.Scene, name: string, castsShadow = true) {
    if (!this.parts.length) return;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.parts.length);
    mesh.name = name;
    if (this.parts.some(p => p.propId)) mesh.userData.propIds = this.parts.map(p => p.propId);
    const tint = new THREE.Color();
    this.parts.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, tint.setHex(color));
    });
    mesh.receiveShadow = true;
    mesh.castShadow = castsShadow;
    scene.add(mesh);
  }
}

function makeGround(scene: THREE.Scene, city: City, props?: ApartmentPart[]) {
  const asphalt = pavement('asphalt');
  asphalt.repeat.set(1/8, 1/8);
  const outer = new THREE.Shape([[-160,-160],[160,-160],[160,160],[-160,160]].map(([x,z]) => new THREE.Vector2(x,z)));
  if (props) {
    props.push(...roadTiles(city));
    outer.holes.push(new THREE.Path(roadOutline.map(([x,z]) => new THREE.Vector2(x,-z))));
    const bed = new THREE.Mesh(new THREE.PlaneGeometry(2*streetLimit,2*streetLimit),
      new THREE.MeshLambertMaterial({map:asphalt,color:0x6e625d}));
    const uv = bed.geometry.attributes.uv;
    for (let i=0; i<uv.count; i++) uv.setXY(i,uv.getX(i)*2*streetLimit,uv.getY(i)*2*streetLimit);
    bed.rotation.x = -halfTurn;
    bed.position.y = -.3;
    bed.receiveShadow = true;
    scene.add(bed);
  }
  const ground = new THREE.Mesh(new THREE.ShapeGeometry(outer), new THREE.MeshLambertMaterial({ map: asphalt }));
  ground.name = '沥青路面';
  ground.rotation.x = -halfTurn;
  ground.receiveShadow = true;
  scene.add(ground);

  const distant = city.sidewalks.flatMap(({rings}) => props ? difference(rings as Geom,[roadOutline]) : [rings]);
  const shapes = distant.map(rings => {
    const paths = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x, -z)));
    const shape = new THREE.Shape(paths[0]);
    shape.holes = paths.slice(1).map(points => new THREE.Path(points));
    return shape;
  });
  const slabs = new THREE.ExtrudeGeometry(shapes, { depth: .15, bevelEnabled: false });
  slabs.rotateX(-halfTurn);
  const concrete = pavement('concrete');
  concrete.repeat.set(1 / 6.1, 1 / 6.1);
  const sidewalk = new THREE.Mesh(slabs, new THREE.MeshLambertMaterial({ map: concrete }));
  sidewalk.name = '人行道';
  sidewalk.receiveShadow = true;
  scene.add(sidewalk);
  return {asphalt,concrete};
}

// 在给定的街道断面上，寻找道路中心到指定一侧的第一条路缘。
function curbAt(city: City, alongX: boolean, distance: number, side: number) {
  const axis = alongX ? 0 : 1;
  let closest = Infinity;
  for (const { points } of city.curbs) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if ((a[axis] > distance) === (b[axis] > distance)) continue;
      const t = (distance - a[axis]) / (b[axis] - a[axis]);
      const crossing = a[1 - axis] + (b[1 - axis] - a[1 - axis]) * t;
      if (side * crossing > 0) closest = Math.min(closest, side * crossing);
    }
  }
  return closest;
}

export function buildStreets(scene: THREE.Scene, city: City, props?: ApartmentPart[]): Obstacle[] {
  const ground = makeGround(scene, city, props);
  const obstacles: Obstacle[] = [];
  const enamel = new THREE.MeshLambertMaterial();
  const boxes = new Instances(new THREE.BoxGeometry(), enamel);
  const posts = new Instances(new THREE.CylinderGeometry(1, 1, 1, 16), enamel);
  const lamps = new Instances(new THREE.CylinderGeometry(1, 1, 1, 16), new THREE.MeshBasicMaterial());
  const stripe = pavement('paint'), lid = coverTexture();
  const paint = new Instances(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial({ map: stripe }));
  const covers = new Instances(new THREE.CircleGeometry(1, 40), new THREE.MeshLambertMaterial({ map: lid }));
  const road = {...ground, paint:stripe, cover:lid, stamps:[] as Stamp[]};
  if (props) {
    roads.set(scene,road);
    const ctx = (lid.image as HTMLCanvasElement).getContext('2d')!;
    ctx.resetTransform();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.arc(192,192,192,0,Math.PI*2);
    ctx.fill();
  }
  function mark(x:number,z:number,w:number,d:number,alongX:boolean) {
    if (props) road.stamps.push({x,z,width:alongX?w:d,depth:alongX?d:w,turn:!alongX,cover:false});
    else paint.add(x,.006,z,w,d,1,0xffffff,alongX ? 0 : halfTurn,-halfTurn);
  }
  const blades = ['Rivington', 'Orchard'].map(name =>
    new Instances(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial({ map: signTexture(name) })));
  const arrows = [false, true].map(right =>
    new Instances(new THREE.PlaneGeometry(), new THREE.MeshLambertMaterial({ map: oneWayTexture(right) })));

  function fixture(id: string, x: number, z: number, halfX: number, halfZ: number) {
    obstacles.push({ id, x, z, halfX, halfZ });
    // 远景灯柱在可行走范围及工具射程外，不参加物理模拟。
    const prop = props && Math.max(Math.abs(x), Math.abs(z)) <= 50 ? propBoxes(props, id) : undefined;
    for (const group of [boxes, posts, lamps, ...blades, ...arrows]) group.prop = prop;
  }

  for (const { points } of city.curbs) {
    for (let i = 1; i < points.length; i++) {
      let [x,z] = points[i-1], [u,v] = points[i];
      if (props) {
        const a = Math.max(Math.abs(x),Math.abs(z)), b = Math.max(Math.abs(u),Math.abs(v));
        if (a <= streetLimit && b <= streetLimit) continue;
        if (Math.min(a,b) < streetLimit) {
          const f = (streetLimit-a)/(b-a), px=x+(u-x)*f, pz=z+(v-z)*f;
          if (a < 42) { x=px; z=pz; } else { u=px; v=pz; }
        }
      }
      const dx = u - x, dz = v - z;
      const length = Math.hypot(dx, dz);
      if (length < .002) continue;
      boxes.add(x + dx / 2, .08, z + dz / 2, length + .008, .16, .18, 0xb9b5aa, -Math.atan2(dz, dx));
    }
  }

  function post(x: number, z: number, top: number, radius: number) {
    fixture(`pole:${x.toFixed(3)}:${z.toFixed(3)}`, x, z, radius * 1.95, radius * 1.95);
    posts.add(x, (top + .73) / 2, z, radius, top - .73, radius, steel);
    posts.add(x, .23, z, radius * 1.95, .16, radius * 1.95, 0x4b5050);
    posts.add(x, .49, z, radius * 1.45, .36, radius * 1.45, 0x676d6d);
    posts.add(x, .7, z, radius * 1.6, .06, radius * 1.6, steel);
    posts.add(x, top, z, radius * 1.15, .06, radius * 1.15, 0x5d615e);
  }

  function streetSigns(x: number, z: number) {
    post(x, z, 2.82, .054);
    posts.add(x, 3.247, z, .074, .047, .074, steel);
    blades.forEach((blade, i) => {
      const y = 3.45 - .41 * i, angle = i * halfTurn;
      boxes.add(x, y, z, 1.82, .385, .038, 0x93a69e, angle, 0, 0x076340);
      for (const side of [-1, 1]) {
        blade.add(x + side * Math.sin(angle) * .022, y, z + side * Math.cos(angle) * .022,
          1.81, .375, 1, 0xffffff, side === 1 ? angle : angle + Math.PI);
      }
    });
    const angle = x < 0 ? 0 : halfTurn;
    boxes.add(x, 2.53, z, 1.14, .365, .12, steel, angle, 0, 0x111517);
    for (const side of [-1, 1]) {
      const right = (angle === halfTurn) === (side === 1);
      arrows[Number(right)].add(x + side * Math.sin(angle) * .063, 2.53, z + side * Math.cos(angle) * .063,
        1.14, .365, 1, 0xffffff, side === 1 ? angle : angle + Math.PI);
    }
  }

  function signal(x: number, z: number, alongX: boolean) {
    post(x, z, 6, .091);
    const yaw = alongX ? -Math.sign(x) * halfTurn : z > 0 ? Math.PI : 0;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const reach = alongX ? Math.abs(z) - 1.2 : Math.abs(x) - 1.2;
    const lx = alongX ? x : x - Math.sign(x) * reach;
    const lz = alongX ? z - Math.sign(z) * reach : z;
    posts.add((x + lx) / 2, 5.63, (z + lz) / 2, .063, reach + .26, .063, steel, yaw + halfTurn, halfTurn);
    posts.add(lx, 5.53, lz, .04, .34, .04, charcoal);
    boxes.add(lx, 4.87, lz, .42, 1.16, .32, yellow, yaw);
    boxes.add(lx + dx * .165, 4.87, lz + dz * .165, .375, 1.12, .025, 0x3a3226, yaw);
    for (let i = 0; i < 3; i++) {
      const y = 5.23 - i * .36;
      boxes.add(lx + dx * .26, y + .142, lz + dz * .26, .29, .032, .21, charcoal, yaw);
      posts.add(lx + dx * .19, y, lz + dz * .19, .137, .055, .137, 0x141718, yaw, halfTurn);
      const on = i === (alongX ? 0 : 2);
      const tint = on ? (alongX ? 0xff3826 : 0x4ef2a1) : [0x4b2021, 0x493b22, 0x123a32][i];
      lamps.add(lx + dx * .22, y, lz + dz * .22, .11, .018, .11, tint, yaw, halfTurn);
    }
  }

  function lamp(x: number, z: number, yaw: number) {
    post(x, z, 6.5, .084);
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    posts.add(x + .74 * dx, 6.45, z + .74 * dz, .051, 1.6, .051, steel, yaw, halfTurn);
    posts.add(x + .62 * dx, 6.12, z + .62 * dz, .033, 1.4, .033, steel, yaw, 1.08);
    boxes.add(x + dx * 1.81, 6.43, z + dz * 1.81, .38, .155, .78, 0x545e63, yaw);
    boxes.add(x + dx * 1.81, 6.34, z + dz * 1.81, .335, .046, .66, 0xede6d1, yaw);
  }

  function hydrant(x: number, z: number) {
    fixture('hydrant', x, z, .23, .2);
    const body = 0x34373a, cap = 0xba4825;
    posts.add(x, .57, z, .143, .8, .143, body);
    for (const y of [.19, .45, .88]) posts.add(x, y, z, .178, .065, .178, 0x262b2e);
    posts.add(x, .965, z, .171, .11, .171, cap);
    posts.add(x, 1.04, z, .132, .06, .132, cap);
    boxes.add(x, 1.093, z, .067, .052, .067, body);
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * i / 4;
      posts.add(x + .15 * Math.sin(angle), .93, z + .15 * Math.cos(angle), .017, .04, .017, steel);
    }
    for (const angle of [0, halfTurn, -halfTurn]) {
      const dx = Math.sin(angle), dz = Math.cos(angle);
      posts.add(x + dx * .17, .68, z + dz * .17, .091, .13, .091, body, angle, halfTurn);
      posts.add(x + dx * .225, .68, z + dz * .225, .107, .052, .107, cap, angle, halfTurn);
      boxes.add(x + dx * .26, .68, z + dz * .26, .064, .064, .047, body, angle);
    }
  }

  function mailbox(x: number, z: number) {
    fixture('mailbox', x, z, .28, .26);
    const blue = 0x20528b;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      boxes.add(x + sx * .235, .34, z + sz * .18, .058, .38, .061, blue);
    }
    boxes.add(x, .815, z, .56, .69, .47, blue);
    posts.add(x, 1.16, z, .235, .56, .235, blue, halfTurn, halfTurn);
    boxes.add(x, 1.12, z + .242, .444, .098, .022, 0x162539);
    boxes.add(x, 1.17, z + .269, .46, .04, .079, 0x426b96);
    boxes.add(x, .888, z + .239, .266, .152, .015, 0xe6dfca);
    boxes.add(x, .907, z + .25, .234, .071, .01, 0x39629b);
  }

  for (const [x, z] of [[1.9, -1.3], [-2.5, 12], [-23, .7], [28, -1.75], [.9, -32]]) {
    if (props) road.stamps.push({x,z,width:.77,depth:.77,turn:false,cover:true});
    else covers.add(x, .009, z, .385, .385, 1, 0xffffff, 0, -halfTurn);
  }
  for (const alongX of [true, false]) {
    const point = (along: number, across: number): [number, number] => alongX ? [along, across] : [across, along];
    for (const sign of [-1, 1]) {
      // 过街线避开实测路口四角的弧段；从横断面读取两端路缘。
      const center = sign * 8.8;
      const a = -curbAt(city, alongX, center, -1), b = curbAt(city, alongX, center, 1);
      if (!Number.isFinite(a + b) || b - a > 20) continue;
      const count = Math.floor((b - a) / .9);
      for (let i = 0; i < count; i++) {
        const [x, z] = point(center, (a + b) / 2 + (i - (count - 1) / 2) * .9);
        mark(x,z,2.67,.48,alongX);
      }
      if (sign > 0) {
        const [x, z] = point(center + 2.1, (a + b) / 2);
        mark(x,z,.32,b-a-.7,alongX);
      }
      for (const side of [-1, 1]) {
        const corner = sign * (sign < 0 && side > 0 ? 7.25 : 6.65);
        const [x, z] = point(corner, side * (curbAt(city, alongX, corner, side) + .66));
        if (!Number.isFinite(x + z)) continue;
        if (alongX && side === sign) streetSigns(x, z);
        if (sign < 0 && side > 0) signal(x, z, alongX);
        const curb = curbAt(city, alongX, sign * 10, side);
        if (alongX && side === -sign && curb < 9) {
          const [fx, fz] = point(sign * 10, side * (curb + .62));
          if (side > 0) hydrant(fx, fz);
          else mailbox(fx, fz);
        }
        for (const distance of [19, 38, 57, 76]) {
          const edge = curbAt(city, alongX, sign * distance, side);
          if (edge > 9 || (distance % 2 === 0) !== (side === sign)) continue;
          const [px, pz] = point(sign * distance, side * (edge + .53));
          lamp(px, pz, alongX ? (side === 1 ? Math.PI : 0) : -side * halfTurn);
        }
      }
    }
  }
  boxes.draw(scene, '路缘与街具');
  posts.draw(scene, '灯杆与街具管件');
  lamps.draw(scene, '信号灯透镜', false);
  paint.draw(scene, '人行横道', false);
  covers.draw(scene, '井盖', false);
  blades.forEach((blade, i) => blade.draw(scene, i === 0 ? 'Rivington St' : 'Orchard St', false));
  arrows.forEach(arrow => arrow.draw(scene, '单行道', false));
  return obstacles;
}
