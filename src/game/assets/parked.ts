import * as T from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Obstacle } from '../city/types';
import type { ApartmentPart } from '../world/apartment.ts';
import { propBoxes } from '../world/props.ts';

const black = 0x20242a, rubber = 0x17191b, chrome = 0xb8c0bf;
const halfPi = Math.PI / 2;
type Point = [number, number, number];

// 车头朝局部 +X。各分件在自己的坐标系内造型，再合并为每车一个不透明网格。
class Body {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private ranges: { name: string; start: number; count: number }[] = [];

  part(name: string, build: () => void) {
    const start = this.positions.length / 3;
    build();
    this.ranges.push({ name, start, count: this.positions.length / 3 - start });
  }

  add(geometry: T.BufferGeometry, tint: number, highlight?: number) {
    const { position, normal } = geometry.attributes;
    const color = new T.Color(tint), light = new T.Color(highlight ?? tint);
    for (let i = 0; i < (geometry.index?.count ?? position.count); i++) {
      const j = geometry.index?.getX(i) ?? i;
      this.positions.push(position.getX(j), position.getY(j), position.getZ(j));
      this.normals.push(normal.getX(j), normal.getY(j), normal.getZ(j));
      const c = j >= 2 ? light : color;
      this.colors.push(c.r, c.g, c.b);
    }
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, bevel = 0, roll = 0) {
    const geo = bevel ? new RoundedBoxGeometry(w, h, d, 1, bevel) : new T.BoxGeometry(w, h, d);
    this.add(geo.rotateZ(roll).translate(x, y, z), color);
  }

  glass(a: Point, b: Point, c: Point, d: Point) {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    this.add(geo, 0x1b2931, 0x6d8897);
  }

  pillar(a: Point, b: Point, radius: number, color: number) {
    const v = new T.Vector3(...a), end = new T.Vector3(...b);
    const mid = v.clone().lerp(end, .5);
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), end.clone().sub(v).normalize());
    const geo = new T.CylinderGeometry(radius, radius, v.distanceTo(end), 8);
    this.add(geo.applyQuaternion(rotation).translate(mid.x, mid.y, mid.z), color);
  }

  finish(group: T.Group) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3));
    geometry.userData.parts = this.ranges;
    const mesh = new T.Mesh(geometry, new T.MeshPhongMaterial({ vertexColors: true, shininess: 36, specular: 0x202020 }));
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh);
  }
}

function wheel(body: Body, x: number, side: number, radius: number) {
  const disc = (r: number, z: number, width: number, color: number) => {
    const geo = new T.CylinderGeometry(r, r, width, 32).rotateX(halfPi);
    body.add(geo.translate(x, radius, side * z), color);
  };
  disc(radius, .831, .225, rubber);
  disc(radius * .69, .939, .026, chrome);
  disc(radius * .6, .954, .014, 0x353c42);
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * .4;
    body.box(x + .12 * Math.cos(angle), radius + .12 * Math.sin(angle), side * .965,
      radius * .64, .053, .024, chrome, 0, angle);
  }
  disc(.073, .966, .044, 0x909b9f);
  disc(.035, .991, .009, black);
}

function vehicle(taxi: boolean, props: ApartmentPart[] | undefined, x: number, z: number, yaw: number) {
  const body = new Body();
  const color = taxi ? 0xffae05 : 0x7893a1;
  const radius = taxi ? .345 : .39, level = taxi ? .93 : 1.055;
  const rear = taxi ? -1.64 : -2.22, front = 1.24, top = taxi ? 1.46 : 1.69;
  const roofRear = taxi ? -.98 : -1.93, roofFront = taxi ? .55 : .63;
  const group = new T.Group();
  group.name = taxi ? '黄色出租车' : '银蓝越野车';
  group.position.set(x, 0, z);
  group.rotation.y = yaw;
  group.userData.propId = taxi ? 'car:taxi' : 'car:suv';
  if (props) {
    const {box} = propBoxes(props, group.userData.propId, x, z, yaw);
    // 底盘、前后舱、两侧门板分别可拆。座舱不填实，能从一扇车窗击中另一侧。
    box(0, .317, 0, 4.52, .18, 1.4, black);
    box(0, .232, 0, 2.03, .093, 1.85, taxi ? 0x393732 : black);
    for (const end of [-1, 1]) {
      const hood = end === 1 ? level - .09 : level;
      box(end * 1.705, (.407 + hood)/2, 0, 1.19, hood - .407, 1.4, color);
      box(end * 2.35, .375, 0, .18, .165, 1.79, black);
      box(end * 2.45, .42, 0, .025, .164, .326, 0xf7ac31);
      box(end * 2.35, .458 + (hood - .53)/2, 0, .1, hood - .53, .87, end === 1 ? black : color);
      box(end * .56, .54, 0, .52, .27, 1.3, 0x393e44, 'fabric');
      box(end * .56 - .2, .829, 0, .12, .31, 1.28, 0x2d3238, 'fabric');
    }
    for (const side of [-1, 1]) {
      const doorEdge = 1.47 - radius - .04;
      for (const [left, right] of [[-doorEdge, -.14], [-.14, doorEdge]]) {
        box((left + right)/2, (.278 + level)/2, side * .81, right - left, level - .278, .22, color);
      }
      box(1.01, level + .073, side * .947, .159, .123, .31, color);
      for (const handle of [-.82, .045]) box(handle, level - .119, side * .94, .16, .037, .042, black);
      for (const end of [-1, 1]) {
        const axle = end * 1.47;
        box(axle, radius, side * .812, radius * 2, radius, .224, rubber);
        for (const band of [-1, 1]) {
          box(axle, radius * (1 + band * .75), side * .812, radius * 1.38, radius * .5, .224, rubber);
        }
        box(axle, radius, side * .95, radius * 1.22, radius * 1.22, .052, chrome);
        box(axle, radius, side * .983, .14, .14, .02, 0x353c42);
        const hood = end === 1 ? level - .09 : level;
        box(axle, (2 * radius + hood) / 2, side * .808, radius * 2 + .08, hood - 2 * radius, .216, color);
        const edge = 1.47 + radius + .04;
        box(end * (edge + 2.3)/2, (.29 + hood)/2, side * .81, 2.3 - edge, hood - .29, .22, color);
        box(end * 2.35, level - .251, side * .657, .1, .16, .43, end === 1 ? 0xe1edf0 : 0xb21c16, 'glass');
      }
      box(-.165, (level + top)/2, side * .8, .12, top - level, .115, black);
      if (!taxi) box(-.67, top + .075, side * .59, 2.33, .056, .065, black);
    }
    // 挡风玻璃逐层向内收，前后立柱保持与顶棚和车身相接。
    const h = (top - .047 - level) / 4;
    for (let i = 0; i < 4; i++) {
      const t = (i + .5) / 4, y = level + (i + .5) * h, half = .864 - .135*t;
      const a = rear + (roofRear - rear)*t, b = front + (roofFront - front)*t;
      for (const end of [a,b]) {
        box(end, y, 0, .18, h, 2 * half - .2, 0x517483, 'glass');
        for (const side of [-1, 1]) box(end, y, side * (half - .05), .205, h, .1, color);
      }
      for (const side of [-1, 1]) {
        for (const [left, right] of [[a + .1025, -.225], [-.105, b - .1025]]) {
          box((left + right)/2, y, side * (half - .026), right - left, h, .052, 0x416272, 'glass');
        }
      }
    }
    box((roofRear + roofFront)/2, top, 0, roofFront - roofRear + .13, .094, 1.55, color);
    if (taxi) {
      box(-.135, top + .085, 0, .79, .076, .322, black);
      box(-.135, top + .21, 0, .746, .174, .281, 0xffde80);
    }
  }
  body.part('车身与轮拱', () => {
    const shape = new T.Shape();
    shape.moveTo(-2.36, .29);
    for (const x of [-1.47, 1.47]) {
      shape.lineTo(x - radius - .046, .24);
      shape.absarc(x, radius, radius + .046, Math.PI, 0, true);
      shape.lineTo(x + radius + .046, .24);
    }
    shape.lineTo(2.33, .28);
    shape.lineTo(2.37, .46);
    shape.lineTo(2.28, level - .155);
    shape.lineTo(1.35, level - .027);
    shape.lineTo(-2.18, level);
    shape.lineTo(-2.35, level - .1);
    shape.closePath();
    const hull = new T.ExtrudeGeometry(shape, {
      depth: 1.73, bevelSize: .051, bevelThickness: .053, bevelSegments: 3, curveSegments: 12,
    });
    body.add(hull.translate(0, 0, -.865), color);
    body.box(0, .317, 0, 4.52, .18, 1.36, black, .065);
    body.box(0, .232, 0, 2.03, .093, 1.85, taxi ? 0x393732 : black, .025);
  });
  body.part('驾驶舱与车窗', () => {
    const base = level - .016;
    const foot = (x: number, side: number): Point => [x, base, side * .864];
    const head = (x: number, side: number): Point => [x, top, side * .729];
    for (const side of [-1, 1]) {
      const a = foot(rear, side), b = foot(front, side), c = head(roofFront, side), d = head(roofRear, side);
      if (side === 1) body.glass(a, b, c, d);
      else body.glass(b, a, d, c);
      body.pillar(a, d, taxi ? .073 : .094, color);
      body.pillar(b, c, .047, color);
      body.pillar(foot(-.15, side), head(-.18, side), .061, black);
      if (!taxi) body.pillar(foot(-1.28, side), head(-1.22, side), .054, black);
      body.pillar(a, b, .032, black);
      body.pillar(d, c, .038, color);
    }
    body.glass(foot(front, 1), foot(front, -1), head(roofFront, -1), head(roofFront, 1));
    body.glass(foot(rear, -1), foot(rear, 1), head(roofRear, 1), head(roofRear, -1));
    body.box((roofRear + roofFront) / 2, top, 0, roofFront - roofRear + .13, .094, 1.55, color, .046);
  });
  for (const side of [-1, 1]) {
    for (const x of [-1.47, 1.47]) {
      body.part('轮组:' + x + ':' + side, () => wheel(body, x, side, radius));
    }
    body.part('车门与后视镜:' + side, () => {
      body.box(-.04, .348, side * .924, 1.953, .037, .017, taxi ? 0x413f31 : 0xc0c6c5);
      for (const x of [-1, -.14, 1.024]) {
        body.box(x, (level + .27) / 2, side * .919, .012, level - .32, .005, 0x4a443b);
      }
      for (const x of [-.82, .045]) body.box(x, level - .119, side * .94, .16, .037, .042, black, .015);
      body.box(1.01, level + .05, side * .899, .115, .06, .217, black, .026);
      body.box(1.01, level + .115, side * 1.003, .159, .123, .237, color, .056);
      body.box(.932, level + .115, side * 1.003, .018, .086, .18, 0x92b0b9, .008);
      if (!taxi) {
        body.box(-.67, top + .095, side * .59, 2.33, .054, .065, black, .024);
        for (const x of [-1.73, .38]) body.box(x, top + .06, side * .59, .162, .075, .065, black);
      }
    });
    body.part('灯组:' + side, () => {
      body.box(2.327, level - .251, side * .657, .15, .16, .401, 0xe1edf0, .036);
      body.box(2.324, level - .251, side * .85, .155, .113, .079, 0xf89921, .029);
      body.box(-2.38, level - .217, side * .65, .102, .179, .46, 0xb21c16, .04);
      body.box(-2.434, level - .211, side * .554, .012, .056, .17, 0xffe3ce);
    });
  }
  body.part('格栅与保险杠', () => {
    body.box(2.355, level - .288, 0, .127, .24, .84, black, .032);
    for (let i = -2; i <= 2; i++) body.box(2.425, level - .288 + .04 * i, 0, .014, .012, .78, chrome);
    for (const end of [-1, 1]) {
      body.box(2.347 * end, .375, 0, .192, .165, 1.79, black, .072);
      body.box(2.432 * end, .402, 0, .027, .041, 1.63, chrome);
      body.box(2.458 * end, .419, 0, .028, .164, .326, 0xf7ac31, .011);
      for (let i = -3; i <= 3; i++) body.box(2.474 * end, .419, .036 * i, .006, .062, .017, black);
    }
    for (const side of [-1, 1]) {
      body.box(2.443, .368, side * .69, .034, .061, .18, 0xe1e3d3, .014);
      body.box(-2.357, level - .301, side * .896, .121, .084, .048, 0xba3827, .023);
    }
  });
  if (taxi) {
    body.part('顶灯', () => {
      body.box(-.135, top + .071, 0, .79, .093, .322, black, .035);
      body.box(-.135, top + .191, 0, .746, .211, .281, 0xffde80, .04);
    });
    taxiDecals(group, top);
  }
  body.finish(group);
  return group;
}

function taxiDecals(group: T.Group, top: number) {
  const sheet = document.createElement('canvas');
  sheet.width = 512;
  sheet.height = 384;
  const ctx = sheet.getContext('2d')!;
  ctx.fillStyle = '#19191d';
  ctx.font = '900 152px Arial';
  ctx.fillText('NYC', 8, 170, 295);
  ctx.beginPath();
  ctx.arc(403, 116, 99, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillText('T', 355, 169);
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = '900 125px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('TAXI', 256, 367);
  const map = new T.CanvasTexture(sheet);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshLambertMaterial({ map, alphaTest: .45 });
  for (const roof of [false, true]) {
    const plane = new T.PlaneGeometry(roof ? .69 : .704, roof ? .168 : .31);
    const uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, roof ? uv.getY(i) * .34 : .37 + uv.getY(i) * .63);
    for (const side of [-1, 1]) {
      const sign = new T.Mesh(plane, material);
      sign.rotation.y = side < 0 ? Math.PI : 0;
      sign.position.set(roof ? -.135 : .407, roof ? top + .191 : .61, side * (roof ? .142 : .923));
      sign.receiveShadow = true;
      group.add(sign);
    }
  }
}

export function buildParked(scene: T.Scene, props?: ApartmentPart[]): Obstacle[] {
  // 市政路缘在两处车位分别为 z=4.44、x=-3.24，留出后视镜和路缘的净距。
  const cab = vehicle(true, props, -17.4, 3.11, Math.PI);
  const suv = vehicle(false, props, -1.925, 16, halfPi);
  const surface = document.createElement('canvas');
  surface.width = 256;
  surface.height = 128;
  const ctx = surface.getContext('2d')!;
  ctx.fillStyle = '#101119';
  ctx.filter = 'blur(10px)';
  ctx.fillRect(23, 20, 210, 88);
  const shade = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(surface), transparent: true, opacity: .55, depthWrite: false,
  });
  const plane = new T.PlaneGeometry(5.78, 2.81).rotateX(-halfPi);
  for (const car of [cab, suv]) {
    const shadow = new T.Mesh(plane, shade);
    shadow.position.y = .006;
    car.add(shadow);
  }
  scene.add(cab, suv);
  return [
    { id: cab.userData.propId, x: cab.position.x, z: cab.position.z, halfX: 2.47, halfZ: .99 },
    { id: suv.userData.propId, x: suv.position.x, z: suv.position.z, halfX: .99, halfZ: 2.47 },
  ];
}
