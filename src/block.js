import * as THREE from 'three';
import {randomStream} from './world.js';

const halfPi = Math.PI / 2;
const palette = ['#ba704d', '#d7bc92', '#965042', '#d59a67', '#af6350', '#acaaa0', '#b78b65', '#835042'];
const iron = '#313940';
const brass = '#f6a51d';
const cream = '#fff1ce';

// The background buildings share a single atlas and a single draw call.
function streetscape(scene, random) {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = canvas.height = size * 4;
  const ctx = canvas.getContext('2d');
  const rect = (x, y, w, h, color) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const wash = (x, y, w, h, a, b) => {
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, a);
    g.addColorStop(1, b);
    rect(x, y, w, h, g);
  };
  for (let i = 0; i < 16; i++) {
    ctx.save();
    ctx.translate(i % 4 * size, Math.floor(i / 4) * size);
    ctx.beginPath();
    ctx.rect(0, 0, size, size);
    ctx.clip();
    if (i < 8) {
      rect(0, 0, size, size, palette[i]);
      for (let j = 0; j < 128; j++) {
        rect(0, j * 4, size, .65, '#fce2c83a');
        for (let k = -1; k < 42; k++) {
          const x = k * 13 + (j % 2) * 6.5;
          rect(x, j * 4 + .5, .75, 3.5, '#fbd8c334');
          rect(x + .75, j * 4 + .6, 12, 3.4, random() < .5 ? '#3e110e16' : '#ffedc908');
        }
      }
      const trim = ['#f7d8ac', '#ede0c4', '#c29273', '#ffe0b6'][i % 4];
      for (let floor = 0; floor < 4; floor++) {
        for (let j = 0; j < 4; j++) {
          const x = j * 128 + 33, y = floor * 128 + 20;
          const frame = i % 3 === 1 ? '#cfcbc2' : '#303434';
          rect(x - 7, y - 4, 77, 93, '#482a265c');
          rect(x - 3, y - 2, 69, 90, frame);
          wash(x + 2, y + 3, 59, 79, '#21333b', '#65818a');
          if (random() > .5) rect(x + 2, y + 4, 59, random() * 50 + 6, random() < .4 ? '#b7b7a9' : '#596565');
          if (random() > .8) rect(x + 2, y + 3, 59, 79, '#d79b5299');
          rect(x + 2, y + 3, 59, 6, '#101e2860');
          rect(x, y + 42, 62, 4, frame);
          if (i % 2 === 0) rect(x + 30, y, 3, 82, frame);
          rect(x - 9, y + 85, 79, 6, trim);
          wash(x - 9, y + 91, 79, 8, '#411e1ea6', '#4b201800');
          rect(x - 10, y - 10, 82, 8, trim);
          rect(x - 11, y - 11, 84, 2, '#fff0cc77');
          wash(x - 10, y - 2, 82, 6, '#402723aa', '#421f1e00');
          if (random() > .74) {
            rect(x + 9, y + 70, 45, 19, '#b2aca1');
            rect(x + 12, y + 73, 28, 12, '#5c6263');
            for (let k = 0; k < 5; k++) rect(x + 12, y + 73 + k * 2.5, 28, 1, '#95958c');
          }
        }
      }
      wash(0, 0, size, 32, '#2f1414a8', '#432c2800');
    } else if (i < 12) {
      const c = i - 8;
      rect(0, 0, size, size, ['#a8b4b7', '#a69a92', '#778d9b', '#ccc6b5'][c]);
      for (let r = 0; r < 16; r++) {
        for (let j = 0; j < 12; j++) {
          const x = j * size / 12, y = r * 32;
          rect(x + 4, y + 3, c === 3 ? 25 : 37, c % 2 ? 21 : 26, random() < .3 ? '#516776' : '#344859');
          rect(x + 5, y + 4, 2, 20, '#1a282f60');
          if (random() < .05) rect(x + 5, y + 3, 24, 21, '#e1bc7caa');
        }
      }
      wash(0, 0, size, size, '#a5d4ef88', '#72829000');
    } else {
      const frame = ['#283539', '#5f3c30', '#243c40', '#343841'][i % 4];
      rect(0, 0, size, size, frame);
      for (let j = 0; j < 5; j++) {
        const x = 12 + j * 100;
        wash(x, 33, 90, 403, '#102431', '#557281');
        rect(x, 344, 90, 92, '#18252f');
        for (let s = 0; s < 8; s++) {
          const h = 50 + random() * 140;
          rect(x + 3 + 11 * s, 367 - h, 10, h, '#38444d');
        }
        rect(x, 367, 90, 11, '#645140');
        rect(x, 107, 90, 12, frame);
        rect(x + 10, 65, 55, 5, '#fff1bdac');
        rect(x + 2, 120, 4, 315, '#98bece50');
        if (j === 3) {
          rect(x, 432, 90, 46, '#212d34');
          rect(x + 8, 247, 4, 90, '#d5ccaf');
          rect(x + 17, 174, 52, 48, '#efe6bf');
          rect(x + 21, 182, 44, 33, '#b14734');
        }
      }
      wash(0, 0, size, 147, '#11131de0', '#1a192200');
    }
    ctx.restore();
  }
  const positions = [], uv = [], indices = [];
  function panel(x, y, z, width, height, angle, tile) {
    const dx = Math.cos(angle) * width / 2, dz = -Math.sin(angle) * width / 2;
    const start = positions.length / 3;
    positions.push(x - dx, y, z - dz, x + dx, y, z + dz,
      x + dx, y + height, z + dz, x - dx, y + height, z - dz);
    const u = tile % 4 / 4, v = .75 - Math.floor(tile / 4) / 4, e = .0008;
    uv.push(u + e, v + e, u + .25 - e, v + e, u + .25 - e, v + .25 - e, u + e, v + .25 - e);
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  }
  function finish() {
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({map: texture}));
    mesh.name = 'Street facades';
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return {panel, finish};
}

function paving(w) {
  const white = '#e9e5ce', yellow = '#e9a839';
  w.box(0, -.35, 0, 260, .44, 260, '#54565a', {texture: 'asphalt', solid: true});
  const paint = (x, z, sx, sz, c = white) => w.box(x, -.126, z, sx, .008, sz, c);
  // Maintain a continuous walkable slab underneath each curb and building.
  for (const [x, sx] of [[9, -1], [17, 1]]) {
    for (const [z, sz] of [[3.4, -1], [14, 1]]) {
      w.box(x + sx * 44, -.101, z + sz * 44, 88, .198, 88, '#c2beb3', {texture: 'concrete', solid: true});
      w.box(x + sx * 44, -.066, z + sz * .095, 88, .132, .19, '#dbd4bf');
      w.box(x + sx * .095, -.066, z + sz * 44, .19, .132, 88, '#dbd4bf');
      w.box(x + sx * 35, -.129, z - sz * .1, 70, .004, .2, '#363a3f');
      w.box(x - sx * .1, -.129, z + sz * 35, .2, .004, 70, '#363a3f');
      for (let i = 0; i < 22; i++) {
        const d = 1.78 * i;
        w.box(x + sx * d, -.001, z + sz * 1.8, .016, .004, 3.25, '#858783');
        w.box(x + sx * 1.54, -.001, z + sz * d, 2.75, .004, .016, '#858783');
      }
      w.box(x + sx * 28, -.001, z + sz * 1.68, 56, .004, .017, '#868784');
      w.box(x + sx * 1.47, -.001, z + sz * 28, .018, .004, 56, '#868784');
    }
  }
  for (const [x, dir] of [[9, -1], [17, 1]]) {
    for (let i = 0; i < 10; i++) paint(x + dir * 1.6, 4.18 + i, 2.4, .48);
    for (const off of [-.11, .11]) paint(x + dir * 45, 8.7 + off, 82, .093, yellow);
    paint(x + dir * 3.66, 8.7 - dir * 2.6, .36, 4.95);
    for (const z of [5.62, 11.78]) for (let i = 0; i < 11; i++) paint(x + dir * (6 + i * 6), z, 2.55, .094);
  }
  for (const [z, dir] of [[3.4, -1], [14, 1]]) {
    for (let i = 0; i < 8; i++) paint(9.5 + i, z + dir * 1.5, .48, 2.34);
    for (const off of [-.095, .095]) paint(13 + off, z + dir * 45, .084, 82, yellow);
    paint(13 + dir * 2, z + dir * 3.63, 3.86, .37);
  }
  for (const [x,z] of [[1.45, 10.6], [11, 5.33], [-15, 6.8], [14.8, -6.2], [24, 9.84]]) {
    w.cyl(x, -.124, z, .39, .4, .009, '#323538');
    w.cyl(x, -.116, z, .345, .345, .009, '#555653');
    for (let k = -3; k <= 3; k++) w.box(x, -.11, z + k * .073, .54 - Math.abs(k) * .056, .005, .022, '#323437');
  }
}

const shops = [
  ['ORCHARD  BOOKS', '#295965'], ['NEW  YORK  PIZZA', '#a53e31'], ['GROCERY', '#28513d'],
  ['B R O O M E', '#252e39'], ['LAUNDRY', '#337991'], ['FRESH  BAGELS', '#933b2e'],
  ['MARKET', '#33514b'], ['CORNER   CAFE', '#623e33'], ['RECORDS', '#a0482d'],
];

function buildings(w, atlas, random) {
  function building(x, z, width, depth, height, angle, id, detailed, corner = 0) {
    const s = Math.round(Math.sin(angle)), c = Math.round(Math.cos(angle));
    const tile = id % 8, color = palette[tile], [title, trim] = shops[id % shops.length];
    function box(dx, y, dz, a, b, d, tint, opt) {
      w.box(x + dx * c + dz * s, y, z - dx * s + dz * c, c ? a : d, b, c ? d : a, tint, opt);
    }
    function face(dx, y, dz, span, h, spin, material) {
      atlas.panel(x + dx * c + dz * s, y, z - dx * s + dz * c, span, h, angle + spin, material);
    }
    box(0, height / 2, -depth / 2, width, height, depth, color, {solid: detailed, texture: 'brick'});
    face(0, 3.52, .018, width, height - 3.52, 0, tile);
    face(0, .04, .018, width - .23, 2.82, 0, 12 + id % 4);
    box(0, 3.12, .067, width, .85, .17, trim);
    box(0, height - .23, -depth / 2, width + .25, .38, depth + .45, iron);
    box(0, height, -depth / 2, width + .39, .13, depth + .62, '#cdc0a4');
    if (corner) {
      face(corner * (width / 2 + .021), 3.52, -depth / 2, depth, height - 3.52, corner * halfPi, tile);
      face(corner * (width / 2 + .022), .04, -depth / 2, depth, 2.82, corner * halfPi, 12 + id % 4);
      box(corner * width / 2, 3.12, -depth / 2, .17, .85, depth, trim);
    }
    if (!detailed) return;
    const signW = Math.min(width * .83, title.length * .46);
    w.sign(x + s * .163, 3.14, z + c * .163, signW, .58, title, cream, trim, {ry: angle});
    box(0, 3.58, .1, width + .18, .15, .42, '#c6ac91');
    box(0, 2.72, .11, width, .12, .4, iron);
    for (let i = -2; i <= 2; i++) box(i * (width - .21) / 4, 1.36, .069, .17, 2.72, .18, trim);
    if (id % 2) {
      box(0, 2.6, .47, width - .3, .13, 1.1, trim, c ? {rx: c * .26} : {rz: -s * .26});
      box(0, 2.36, .98, width - .3, .24, .08, trim);
      box(0, 2.27, .985, width - .28, .045, .09, '#efcf92');
    } else {
      // Fire escapes stand off the masonry to give nearby windows real shadows.
      const pitch = (height - 3.52) / 4;
      for (let j = 0; j < 4; j++) {
        const y = 3.52 + (j + .27) * pitch;
        box(0, y, .51, 4.6, .1, 1.03, iron);
        box(0, y + .84, 1, 4.6, .059, .056, iron);
        for (let k = -8; k <= 8; k++) box(k * .284, y + .42, 1, .031, .84, .035, iron);
        for (const edge of [-1, 1]) {
          box(edge * 2.26, y + .84, .5, .055, .058, 1, iron);
          if (j < 3) {
            const turn = j % 2 ? 1 : -1;
            const slope = -turn * Math.atan2(2.85, pitch);
            box(0, y + pitch / 2, .49 + edge * .28, .078, Math.hypot(pitch, 2.85), .075, iron, c ? {rz: c * slope} : {rx: s * slope});
          }
        }
      }
    }
    if (id % 3 === 0) {
      const tx = x - s * 4.5, tz = z - c * 4.5;
      for (const i of [-1,1]) for (const j of [-1,1]) w.box(tx + i * .97, height + .8, tz + j * .97, .13, 1.68, .13, iron);
      w.cyl(tx, height + 3.2, tz, 1.68, 1.68, 3.3, '#956b4c', {texture: 'wood'});
      for (let k = 0; k < 4; k++) w.cyl(tx, height + 1.67 + k * .98, tz, 1.705, 1.705, .078, iron);
      w.cyl(tx, height + 5.39, tz, .04, 1.91, 1.12, '#455156');
    }
  }

  building(-15.45, -.25, 10.9, 15, 19.5, 0, 1, true);
  building(-27, -.1, 12.2, 15, 16.4, 0, 2, true);
  building(5.95, -20.95, 13.1, 15, 17.8, halfPi, 4, true, -1);
  building(20, -6.65, 13.3, 15, 18.6, -halfPi, 3, true, 1);
  building(20, -19.2, 11.8, 15, 15.2, -halfPi, 6, true);
  building(-.06, 17.38, 12, 16, 16.5, Math.PI, 5, true, -1);
  building(-12.45, 17.54, 12.8, 16, 17.7, Math.PI, 6, true);
  building(-25.3, 17.32, 12.9, 16, 21, Math.PI, 0, true);
  building(26.9, 17.36, 13.8, 16, 15.5, Math.PI, 8, true, 1);
  for (let j = 0; j < 4; j++) {
    const h = () => 12 + random() * 12;
    building(-39.55 - j * 12.9, 0, 12.9, 17, h(), 0, 4 + j);
    building(-38.2 - j * 12.9, 17.4, 12.9, 15, h(), Math.PI, 3 + j);
    building(41.45 + j * 12.9, 0, 12.9, 15, h(), 0, j);
    building(41.15 + j * 12.9, 17.34, 12.9, 15, h(), Math.PI, 5 + j);
    building(6, -34 - j * 13, 13, 15, h(), halfPi, j + 3);
    building(20, -31.6 - j * 13, 13, 15, h(), -halfPi, j);
    building(6, 39.95 + j * 13, 13, 15, h(), halfPi, j + 1);
    building(20, 39.87 + j * 13, 13, 15, h(), -halfPi, 7 - j);
  }

  // Art deco setbacks and glazed towers terminate the street vistas.
  function tower(x, z, width, h, tile, spire) {
    w.box(x, h / 2, z, width, h, width, '#788992');
    for (let k = 0; k < 4; k++) {
      const a = k * halfPi;
      const count = Math.max(1, Math.round(h / 37));
      for (let j = 0; j < count; j++) {
        atlas.panel(x + Math.sin(a) * (width / 2 + .054), h * j / count,
          z + Math.cos(a) * (width / 2 + .054), width, h / count, a, tile);
      }
    }
    w.box(x, h + 1.1, z, width * .76, 2.25, width * .76, '#89969d');
    if (spire) {
      w.box(x, h + 4, z, width * .6, 6, width * .6, '#beb9ac');
      w.box(x, h + 8, z, width * .36, 4, width * .36, '#b0b3ae');
      w.cyl(x, h + 12, z, .35, width * .185, 5, '#8a969e');
      w.cyl(x, h + 17, z, .055, .32, 9, '#6a7a86');
    }
  }
  for (let i = 0; i < 24; i++) {
    const a = Math.PI * 2 * i / 24, r = 84 + random() * 18;
    tower(7 + r * Math.sin(a), 6 + r * Math.cos(a), 15 + random() * 10, 24 + random() * 36, 8 + i % 4, i % 7 === 0);
  }
  tower(-48, -31, 13, 37, 11, true);
  tower(11.5, -72, 14, 39, 9, true);
}

function streetFurniture(w) {
  let id = 0;
  function fixture(x, z, kind = 'metal') {
    const group = 'street-' + id++;
    return {
      box: (dx,y,dz,a,b,c,color,opt) => w.box(x + dx,y,z + dz,a,b,c,color,{group,kind,...opt}),
      cyl: (dx,y,dz,rt,rb,h,color,opt) => w.cyl(x + dx,y,z + dz,rt,rb,h,color,{group,kind,...opt}),
      sign: (dx,y,dz,a,b,text,color,bg,opt) => w.sign(x + dx,y,z + dz,a,b,text,color,bg,{group,kind,...opt})
    };
  }
  const green = '#09613f';
  function signal(x, z, direction) {
    const {box, cyl, sign} = fixture(x, z);
    cyl(0, .21, 0, .16, .26, .42, '#454b4f');
    cyl(0, 2.91, 0, .076, .116, 5.7, '#556064', {solid:true});
    cyl(0, 5.79, 0, .07, .105, .18, '#89918c');
    const dx = direction * 3.05;
    box(dx / 2, 5.44, 0, 3.29, .091, .109, '#747d7b');
    box(dx / 2, 5.1, 0, 3.2, .056, .065, '#7c8280', {rz: direction * .19});
    box(0,4.77,-.24 * direction,.08,.089,.49,'#747d7b');
    for (const [offset, depth, angle] of [[dx,0,0],[0,-.45 * direction, halfPi]]) {
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const y = angle ? 4.68 : 4.83;
      box(offset,y,depth,angle ? .35 : .47,1.29,angle ? .47 : .35,brass);
      for (const side of [1,-1]) {
        box(offset + sin * side * .185,y,depth + cos * side * .185,angle ? .025 : .373,1.17,angle ? .373 : .025,'#322a20');
        for (let j = 0; j < 3; j++) {
          const lit = j === (angle ? 2 : 0);
          const color = lit ? (angle ? '#17f69b' : '#ff3420') : ['#642425','#6e4a23','#16473f'][j];
          cyl(offset + sin * side * .21,y + .378 * (1 - j),depth + cos * side * .21,.137,.137,.03,color,{unlit:lit,rx:halfPi,ry:angle});
          box(offset + sin * side * .286,y + .17 + .378 * (1 - j),depth + cos * side * .286,angle ? .19 : .34,.03,angle ? .34 : .19,brass);
        }
      }
    }
    box(.32 * direction,2.33,0,.48,.57,.33,brass);
    box(.32 * direction,2.33,.176,.414,.493,.048,'#20262a');
    box(.32 * direction,2.29,.208,.159,.14,.019,'#ff6320',{unlit:true});
    for (let i = 0; i < 4; i++) box((.265 + i * .036) * direction,2.388,.208,.022,.117,.019,'#ff6320',{unlit:true});
    box(.424 * direction,2.31,.208,.035,.112,.02,'#ff6320',{unlit:true,rz: -.6 * direction});
    for (const [y, a, street] of [[3.58,0,'Broome St'],[3.16,halfPi,'Orchard St']]) {
      const tx = a ? 0 : -1.04 * direction, tz = a ? -1.04 * direction : 0;
      box(tx,y,tz,a ? .05 : 1.97,.399,a ? 1.97 : .05,'#e7eadb');
      box(tx,y,tz,a ? .064 : 1.929,.363,a ? 1.929 : .064,green);
      for (const side of [1,-1]) {
        sign(tx + Math.sin(a) * side * .041,y,tz + Math.cos(a) * side * .041,1.86,.347,street,'#ffffff',green,{ry:a+(side < 0 ? Math.PI : 0)});
      }
    }
  }
  signal(8.26,2.83,1);
  signal(17.67,14.57,-1);
  function lamp(x,z,side) {
    const {box, cyl, sign} = fixture(x,z);
    cyl(0,.35,0,.135,.211,.7,iron);
    cyl(0,3.11,0,.055,.102,6.2,'#677778',{solid:true});
    cyl(0,5.81,0,.1,.1,.13,iron);
    box(0,6.3,.9 * side,.097,.096,2.04,'#788486',{rx:-side * .175});
    box(0,6.45,2.01 * side,.392,.16,.857,'#77807f');
    box(0,6.364,2.01 * side,.32,.041,.638,'#e8eddf',{unlit:true});
    if (side > 0) {
      box(0,2.2,0,.5,.79,.085,'#f5efdc');
      sign(0,2.4,.048,.464,.235,'SPEED','#202526',cream);
      sign(0,2.11,.048,.42,.433,'25','#202526',cream);
    }
  }
  lamp(-12.93,2.91,1);
  lamp(-24.8,14.74,-1);
  lamp(4.55,14.55,-1);
  lamp(24.4,2.95,1);
  function hydrant(x,z) {
    const {cyl} = fixture(x,z);
    const red = '#c43624';
    cyl(0,.067,0,.203,.229,.134,'#522c27');
    cyl(0,.447,0,.152,.17,.74,red,{solid:true});
    cyl(0,.786,0,.199,.199,.071,'#91261e');
    cyl(0,.882,0,.083,.19,.133,red);
    cyl(0,.976,0,.055,.055,.061,'#a7a297',{segments:6});
    for (const side of [-1,1]) {
      cyl(side * .17,.536,0,.09,.09,.158,red,{rz:halfPi});
      cyl(side * .252,.536,0,.1,.1,.052,'#3c3c39',{rz:halfPi});
    }
    cyl(0,.431,.165,.124,.124,.139,'#b42c20',{rx:halfPi});
    cyl(0,.431,.25,.057,.057,.087,'#762d27',{rx:halfPi,segments:6});
  }
  hydrant(3.37,2.73);
  hydrant(-18.8,2.8);
  hydrant(18.3,15.29);
  for (const [x,z] of [[5.86,2.6], [-15.96,2.62], [18.12,1.76], [-2.21,14.77], [7.73,-11.6]]) {
    const {box,cyl,sign} = fixture(x,z);
    cyl(0,.409,0,.379,.288,.813,'#234840',{solid:true});
    for (let j=0;j<14;j++) {
      const a = Math.PI * 2 * j / 14;
      box(.338*Math.cos(a),.425,.338*Math.sin(a),.029,.672,.029,'#1b332f');
    }
    cyl(0,.842,0,.388,.39,.089,'#172e29');
    cyl(0,.895,0,.318,.318,.032,'#131d1f');
    sign(0,.592,.366,.32,.169,'NYC',cream,'#1d443b');
  }
  for (const [x,z,tint,head] of [[-6.65,2.63,'#194774','NEWS'],[-5.98,2.63,'#e09415','DAILY'],[7.62,-2.35,'#14598a','METRO'],[-17.34,14.95,'#a2382a','NEWS']]) {
    const {box,sign} = fixture(x,z);
    box(0,.35,0,.31,.677,.353,tint);
    box(0,.046,0,.54,.092,.501,iron);
    box(0,.831,0,.6,.642,.474,tint,{solid:true});
    box(0,.787,.241,.505,.43,.029,'#303c3f');
    sign(0,1.075,.245,.55,.16,head,'#ffffff',tint);
    box(0,.784,.263,.423,.345,.017,'#e1ddcf');
    sign(0,.89,.277,.373,.104,'NEW YORK',iron,'#e1ddcf');
    box(-.087,.755,.275,.178,.141,.012,'#6e7775');
    for(let k = 0; k<5; k++) box(.094,.818 - k*.034,.275,.154,.012,.015,'#787773');
  }
}

export function buildBlock(w) {
  const random = randomStream(25611);
  const atlas = streetscape(w.scene, random);
  paving(w);
  buildings(w, atlas, random);
  streetFurniture(w);
  atlas.finish();
}
