import * as T from 'three/webgpu';
import type { Obstacle } from '../city/types';
import type { ApartmentPart } from '../world/apartment.ts';
import { propBoxes } from '../world/props.ts';
import type { Placement } from '../city/streetLayout.ts';

const black = 0x20242a, rubber = 0x17191b, chrome = 0xc8d1d4;
const windshield = [0x37566a, 0x4a7084, 0x749bad, 0x98bbc7];
const windowGlass = [0x243c50, 0x335568, 0x507487, 0x6990a3];

// 车头朝局部 +X。完整车辆与断口都用同一批实体盒，登记顺序决定旧存档中的子件编号。
function vehicle(props: ApartmentPart[], taxi: boolean, x: number, z: number, scene:T.Scene, slot?:Placement): Obstacle {
  const {id, box} = propBoxes(props, slot?.id ?? (taxi ? 'car:taxi' : 'car:suv'), x, z, slot?.yaw ?? (taxi ? Math.PI : Math.PI / 2));
  const doors:ApartmentPart[]=[];
  const color = taxi ? 0xffae05 : slot ? [0x7893a1,0x984e42,0xd2d0c5,0x37474d][slot.seed%4] : 0x7893a1;
  const radius = taxi ? .345 : .39, level = taxi ? .93 : 1.055;
  const rear = taxi ? -1.64 : -2.22, front = 1.24, top = taxi ? 1.46 : 1.69;
  const roofRear = taxi ? -.98 : -1.93, roofFront = taxi ? .55 : .63;
  const tint=(n:number)=>new T.Color(color).multiplyScalar(n).getHex();
  const highlight = taxi ? 0xffc03c : slot ? tint(1.26) : 0x96b0be;
  const shade = taxi ? 0xe99512 : slot ? tint(.78) : 0x627f90;

  // 底盘、前后舱、两侧门板分别可拆。座舱不填实，能从一扇车窗击中另一侧。
  box(0, .317, 0, 4.52, .18, 1.4, black);
  box(0, .232, 0, 2.03, .093, 1.85, taxi ? 0x393732 : black);
  for (const end of [-1, 1]) {
    const hood = end === 1 ? level - .09 : level;
    box(end * 1.705, (.407 + hood)/2, 0, 1.19, hood - .407, 1.4, highlight);
    box(end * 2.35, .375, 0, .18, .165, 1.79, black);
    box(end * 2.45, .42, 0, .025, .164, .326, 0xf7ac31);
    box(end * 2.35, .458 + (hood - .53)/2, 0, .1, hood - .53, .87, end === 1 ? black : color);
    box(end * .56, .54, 0, .52, .27, 1.3, 0x393e44, 'fabric');
    box(end * .56 - .2, .829, 0, .12, .31, 1.28, 0x2d3238, 'fabric');
  }
  for (const side of [-1, 1]) {
    const doorEdge = 1.47 - radius - .04;
    for (const [left, right] of [[-doorEdge, -.14], [-.14, doorEdge]]) {
      box((left + right)/2, (.278 + level)/2, side * .81, right - left, level - .278, .22, left < -.14 ? shade : color);
      if (taxi && right>0) doors.push(props.at(-1)!);
    }
    box(1.01, level + .073, side * .947, .159, .123, .31, color);
    for (const handle of [-.82, .045]) box(handle, level - .119, side * .94, .16, .037, .042, black);
    for (const end of [-1, 1]) {
      const axle = end * 1.47;
      box(axle, radius, side * .812, radius * 2, radius, .224, rubber);
      for (const band of [-1, 1]) {
        box(axle, radius * (1 + band * .75), side * .812, radius * 1.38, radius * .5, .224, band > 0 ? 0x30343a : 0x111315);
      }
      box(axle, radius, side * .95, radius * 1.22, radius * 1.22, .052, chrome);
      box(axle, radius, side * .983, .14, .14, .02, taxi ? 0x5a5040 : 0x353c42);
      const hood = end === 1 ? level - .09 : level;
      box(axle, (2 * radius + hood) / 2, side * .808, radius * 2 + .08, hood - 2 * radius, .216, color);
      const edge = 1.47 + radius + .04;
      box(end * (edge + 2.3)/2, (.29 + hood)/2, side * .81, 2.3 - edge, hood - .29, .22, color);
      box(end * 2.35, level - .251, side * .657, .1, .16, .43, end === 1 ? 0xfff5d0 : 0xe11e16, 'glass');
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
      box(end, y, 0, .18, h, 2 * half - .2, windshield[i], 'glass');
      for (const side of [-1, 1]) box(end, y, side * (half - .05), .205, h, .1, color);
    }
    for (const side of [-1, 1]) {
      for (const [left, right] of [[a + .1025, -.225], [-.105, b - .1025]]) {
        box((left + right)/2, y, side * (half - .026), right - left, h, .052, windowGlass[i], 'glass');
      }
    }
  }
  box((roofRear + roofFront)/2, top, 0, roofFront - roofRear + .13, .094, 1.55, highlight);
  if (taxi) {
    box(-.135, top + .085, 0, .79, .076, .322, black);
    box(-.135, top + .21, 0, .746, .174, .281, 0xffde80);
    lettering(scene,doors,props.at(-1)!);
  }
  return {id, x, z, halfX: taxi ? 2.47 : .99, halfZ: taxi ? .99 : 2.47};
}

function lettering(scene:T.Scene, doors:ApartmentPart[], roof:ApartmentPart) {
  const glyphs=[
    '11111 01110 10001 111',
    '00100 10001 01010 010',
    '00100 11111 00100 010',
    '00100 10001 01010 010',
    '00100 10001 10001 111',
  ];
  const ink=new Uint8Array(glyphs.reverse().join('').split('').flatMap(pixel=>
    pixel==='1' ? [23,25,27,255] : [0,0,0,0]));
  const map=new T.DataTexture(ink,glyphs[0].length,glyphs.length);
  map.colorSpace=T.SRGBColorSpace;
  map.needsUpdate=true;
  const labels=new T.InstancedMesh(new T.PlaneGeometry(),new T.MeshLambertMaterial({map,alphaTest:.5}),4);
  labels.name='出租车字样';
  const panels=[...doors,roof,roof];
  labels.userData.partIds=panels.map(p=>p.id);
  panels.forEach((p,i)=>{
    const side=i%2===0 ? 1 : -1;
    labels.setMatrixAt(i,new T.Matrix4().makeRotationY(side>0 ? 0 : Math.PI)
      .scale(p===roof ? new T.Vector3(.53,.11,1) : new T.Vector3(.65,.16,1))
      .setPosition(p.x,p.y,p.z+side*(p.depth/2+.002)));
  });
  scene.add(labels);
}

export function buildParked(scene:T.Scene, props: ApartmentPart[], layout?:Placement[]): Obstacle[] {
  if (layout) return layout.filter(p=>p.kind==='car').map(p=>vehicle(props,p.yaw===Math.PI,p.x,p.z,scene,p));
  // 市政路缘在两处车位分别为 z=4.44、x=-3.24，留出后视镜和路缘的净距。
  return [vehicle(props, true, -17.4, 3.11,scene), vehicle(props, false, -1.925, 16,scene)];
}
