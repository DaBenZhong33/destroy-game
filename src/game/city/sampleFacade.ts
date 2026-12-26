import {Color} from 'three/webgpu';
import {fireEscape} from './fireEscape.ts';
import type {Blocks} from '../assets/facadeGeometry.ts';
import {shops} from '../assets/facadeTextures.ts';
import {StreetFront,type frontage,type WallJoints} from '../world/frontage.ts';
import {shopTop, type SampleFront, type SamplePlan} from './sample.ts';
import type {Building} from './types.ts';

const iron='#292f32';
type Layer=ReturnType<typeof frontage>;

// 入口与橱窗都从墙上实扣。招牌沿用游戏虚构店名，不复制原照片中的字样。
function ground(f:StreetFront, r:SampleFront) {
  if (!r.doors && !r.shops) return;
  const sections=Math.max(1,r.shops);
  const span=f.length/sections;
  for (let k=0;k<sections;k++) {
    const center=(k+.5)*span;
    const doors=Math.floor(r.doors/sections)+Number(k<r.doors%sections);
    const kind=k===0 && r.style.sign!==undefined?r.style.sign:2+(r.plaque*7+k*3)%(shops.length-2);
    const lobby=r.style.form==='glass' || !r.face.color.value || (k===0 && r.style.sign===undefined && r.plaque%3===0);
    const shutter=r.style.shutter && (k>0 || r.face.id==='r');
    const border=lobby?iron:shutter?'#64564e':shops[kind][1];
    const doorWidth=Math.min(1.13,(span-.65)/(doors+1));
    let x=k*span+.29;
    for (let i=0;i<doors;i++) {
      f.entrance(x+doorWidth/2,doorWidth,lobby || shutter || i<doors-1?49:12);
      f.box(x+doorWidth/2,2.62,.041,doorWidth+.16,.14,.12,iron);
      for (const edge of [x,x+doorWidth]) f.box(edge,1.365,.04,.083,2.45,.12,iron);
      x+=doorWidth+.17;
    }
    const width=span*(k+1)-x-.29, n=Math.max(1,Math.round(width/1.63));
    for (let i=0;i<n;i++) {
      const u=x+width*(i+.5)/n, w=width/n-.08;
      f.panel(u,1.53,.024,w,2.13,lobby?13:shutter?48:[8,10,11][(kind+i)%3]);
      if (!shutter) f.box(u,2.24,.057,w,.072,.115,iron);
      for (const d of [-1,1]) f.box(u+d*(w+.045)/2,1.53,.05,.05,2.19,.12,iron);
    }
    f.strip(x+width/2,.31,.055,width,.295,.146,border);
    f.strip(center,3.115,.089,span-.14,.839,.207,border);
    const signWidth=span-1.85;
    if (!lobby && !shutter && k<r.shops && signWidth>1) {
      f.panel(center+.735,3.115,.202,Math.min(signWidth,6.4),.68,16+kind);
    }
    if (!k) f.panel(.29+doorWidth/2,3.115,.202,.77,.47,r.plaque);
    if (r.style.awning) {
      const w=(span-.25)/Math.max(1,Math.ceil(span/3.5));
      for (let i=0;i<Math.ceil(span/3.5);i++) {
        const u=k*span+.125+(i+.5)*w;
        f.box(u,2.635,.49,w,.058,1.03,r.style.awning,0,.26);
        f.box(u,2.416,.963,w,.187,.066,r.style.awning);
        f.box(u,2.341,.995,w,.023,.027,'#e3d3b0');
      }
    }
  }
  f.strip(f.length/2,3.635,.08,f.length,.144,.31,r.style.trim);
}

function frame(f:StreetFront,r:SampleFront,u:number,y:number,w:number,h:number,i:number,n:number,level:number) {
  const {trim,form}=r.style;
  const bay=form==='bay' && (i<3 || i>=n-3);
  const v=bay ? .19 : .069, depth=2*v+.045;
  const head=y+h/2;
  f.box(u,y-h/2-.047,v,w+.19,.11,depth+.06,trim);
  if (form==='flat') return;
  f.box(u,head+.085,v,w+.22,.17,depth,trim);
  if (form==='carved' || bay) {
    for (const side of [-1,1]) f.box(u+side*(w+.104)/2,y,v,.115,h+.02,depth,trim);
    f.box(u,head+.2,v,.24,.15,depth+.072,trim);
  }
  if (form==='arch' && (!r.key.startsWith('330336/') || level===1 || level===r.rows.length-1)) {
    for (let j=-2;j<=2;j++) f.box(u+j*w*.214,head+.204-.027*j*j,v+.034,w*.226,.105,depth,trim);
  } else if (form==='crown' || form==='carved' || form==='bay') {
    f.box(u,head+.187,v+.029,w+.32,.067,depth+.075,trim);
    if (form==='crown') f.box(u,head+.23,v+.032,.165,.108,depth+.097,r.style.cornice);
  }
}

function windows(f:StreetFront,r:SampleFront) {
  const glass=r.style.form==='glass';
  r.rows.forEach((n,level)=>{
    if (!n) return;
    const span=r.width/n, base=shopTop+level*r.rise;
    const y=base+r.rise*.49;
    const h=glass?r.rise-.134:Math.min(2.04,r.rise*.61);
    const crown=r.key==='719052/o' && n===6;
    for (let i=0;i<n;i++) {
      let u=crown?[.08,.272,.379,.477,.687,.894][i]*r.width:(i+.5)*span;
      let w=glass?span-.074:Math.min(1.165,span*.565);
      if (crown && i===2) w=.586;
      if (r.style.form==='flat' && n<4) {
        w=n===1?r.width-.68:i===1?r.width*.34:r.width*.135;
        if (n===3) u=r.width*[.15,.50,.85][i];
      }
      f.panel(u,y,.023,w,h,glass?13:(i*3+level*5)%8);
      if (glass) {
        f.box(u-span/2,y,.04,.073,r.rise,.15,iron);
      } else {
        frame(f,r,u,y,w,h,i,n,level);
      }
    }
    if (glass) {
      f.strip(r.width/2,base,.04,r.width,.14,.16,iron);
      if (level>1 && level%3===0) for (const pos of [.16,.8]) {
        const u=r.width*pos;
        f.box(u,base+.03,.58,2.37,.135,1.18,'#59616a');
        f.box(u,base+.93,1.117,2.37,.055,.069,iron);
        for (let j=-5;j<=5;j++) f.box(u+.23*j,base+.514,1.116,.034,.868,.057,iron);
      }
    } else if (r.style.form==='bay' || r.style.form==='carved' || r.key.startsWith('552817/')) {
      f.strip(r.width/2,base+.083,.027,r.width,.095,.104,r.style.trim);
    }
  });
}

function trim(f:StreetFront,r:SampleFront) {
  const {form,cornice,trim}=r.style;
  if (form==='flat' || form==='glass') {
    f.strip(r.width/2,r.height-.065,.019,r.width,.13,.141,cornice);
    return;
  }
  f.strip(r.width/2,r.height-.255,.068,r.width,.452,.301,cornice);
  f.strip(r.width/2,r.height-.062,.143,r.width+.15,.124,.572,trim);
  const count=Math.max(1,Math.round(r.width/.54));
  for (let i=0;i<count;i++) f.box((i+.5)*r.width/count,r.height-.23,.218,.142,.258,.204,cornice);
  if (form==='crown') f.strip(r.width/2,r.height-r.rise+.117,.052,r.width,.084,.16,trim);
}

export function sampleFacade(fixed:Blocks,layer:Layer,b:Building,plan:SamplePlan) {
  fixed.walls.roof(b.rings,b.height);
  for (const [index,ring] of b.rings.entries()) {
    type Wall = {f:StreetFront; run?:SampleFront; smooth:boolean; joints:WallJoints};
    const walls:Wall[]=[];
    const edges=new Map<number,Wall>();
    function add(indices:number[],run?:SampleFront) {
      const [x,z]=ring[indices.at(-1)!+1], [a,c]=ring[indices[0]];
      const f=new StreetFront(fixed,x,z,a,c,b.id+'/'+(run?.face.id??'side'),layer,b.height,run?.cap);
      const wall:Wall={f,run,smooth:run?.face.material.value!=='砖',joints:{}};
      walls.push(wall);
      for (const i of indices) edges.set(i,wall);
    }
    if (!index) for (const r of plan.fronts) add(r.edges,r);
    for (let i=0;i<ring.length-1;i++) {
      if (edges.has(i)) continue;
      const [x,z]=ring[i+1], [a,c]=ring[i];
      if (Math.min(Math.abs(x),Math.abs(a),Math.abs(z),Math.abs(c))<=13) add([i]);
      else fixed.walls.quad(x,z,a,c,-.04,b.height+.04,new Color('#847c72'));
    }
    // 反向读取环：当前边末端接前一边起点。只拼凸直角，优先保留临街面。
    for (const [i,a] of edges) {
      const next=edges.get(i===0?ring.length-2:i-1);
      if (!next || a.f.tx*next.f.tz-a.f.tz*next.f.tx>-.999) continue;
      if (a.run && !next.run) {
        a.joints.end=0;
        next.joints.start=a.smooth?b.height:a.run.cap;
      } else {
        a.joints.end=next.smooth?b.height:next.run!.cap;
        next.joints.start=0;
      }
    }
    for (const {f,run:r,smooth,joints} of walls) {
      if (r && r.width>=3) {
        ground(f,r);
        windows(f,r);
        trim(f,r);
        if (r.escape) fireEscape(f,r.rows.length,r.rise,r.style.ladder);
      }
      f.masonry(fixed,b.height,new Color(r?.color??'#847c72'),smooth,joints);
    }
  }
}
