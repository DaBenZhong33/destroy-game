import * as T from 'three';
import {randomStream} from './world.js';

export function scenery(w) {
  const dice=randomStream(186);
  const spot=document.createElement('canvas');
  spot.width=spot.height=128;
  const c=spot.getContext('2d'), falloff=c.createRadialGradient(64,64,15,64,64,64);
  falloff.addColorStop(0,'rgba(20,14,25,.72)');falloff.addColorStop(1,'rgba(20,14,25,0)');
  c.fillStyle=falloff;c.fillRect(0,0,128,128);
  const shade=new T.MeshBasicMaterial({map:new T.CanvasTexture(spot), transparent:true,depthWrite:false});
  function contact(x,y,z,sx,sz,group) {
    const m=new T.Mesh(new T.PlaneGeometry(sx,sz),shade);
    m.rotation.x=-Math.PI/2;m.position.set(x,y+.01,z);
    group.add(m);
  }
  function tree(x,z,scale,hue) {
    const group='tree'+x+':'+z;
    const extra=new T.Group();
    w.scene.add(extra);
    const bark=0x59463a;
    w.box(x,.012,z,1.16,.028,1.2,0x6f5742);
    for (let k=-4;k<5;k++) w.box(x+k*.126,.04,z,.045,.022,1.17,0x343835);
    const root=w.cyl(x,1.38*scale,z,.115*scale,.19*scale,2.76*scale,bark,{group,solid:true,kind:'wood'});
    root.group.extra=extra;
    contact(x,.04,z,1.45,1.45,extra);
    const count=64;
    const leaves=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshLambertMaterial({flatShading:true}),count);
    const d=new T.Object3D(),color=new T.Color();
    for(let i=0;i<6;i++) {
      const angle=i*2.4;
      const t=Math.sin(angle)*.53,u=Math.cos(angle)*.53;
      w.cyl(x+t*scale,3*scale,z+u*scale,.047,.11,2.45*scale,bark,{group,rz:-t,rx:u});
    }
    for(let i=0;i<count;i++) {
      const a=i*2.4, r=Math.sqrt(dice())*1.96;
      const dy=dice()*1.45+(2-r)*.71;
      const s=(.52+dice()*.74)*scale;
      d.position.set(x+Math.cos(a)*r*scale, (3.18+dy)*scale,z+Math.sin(a)*r*scale);
      d.rotation.set(dice()*6,dice()*6,dice()*6);d.scale.set(s,s*.81,s);
      d.updateMatrix();leaves.setMatrixAt(i,d.matrix);
      color.setHSL(hue+dice()*.052, .49+dice()*.21, .23+dy*.075+dice()*.11,T.SRGBColorSpace);
      leaves.setColorAt(i,color);
    }
    leaves.castShadow=true;leaves.receiveShadow=true;extra.add(leaves);
    for(let i=0;i<38;i++) {
      const dx=dice()*5-2.5,dz=dice()*1.98-.99;
      w.box(x+dx,.017,z+dz,.05+dice()*.065,.007,.06,dice()<.55?0xbca038:0xb47330,{ry:dice()*Math.PI});
    }
  }
  tree(-10.5,2.25,1.1,.19); tree(-24,2.45,1.32,.064);
  tree(7.5,-6.6,1.17,.205);tree(7.55,-18,1.02,.145);
  tree(18.2,-1.3,1.28,.175);tree(-5,15.48,1.18,.207);tree(22,15.35,.97,.066);
  function car(x,z,angle,paint,taxi=false){
    const group='car'+x+':'+z;const o={group};
    const cos=Math.cos(angle),sin=Math.sin(angle);
    const point=(u,y,v)=>[x+u*cos+v*sin,y-.13,z-u*sin+v*cos];
    const box=(u,y,v,l,h,b,color,opts)=>w.box(...point(u,y,v),l,h,b,color,{...o,ry:angle,...opts});
    const body=box(0,.57,0,4.52,.6,1.84,paint,{kind:'metal',solid:true});
    const extra=new T.Group();w.scene.add(extra);body.group.extra=extra;
    contact(x,-.126,z,4.1*Math.abs(cos)+2.8,4.1*Math.abs(sin)+2.8,extra);
    box(0,.35,0,4.62,.15,1.86,0x252a2e);
    box(0,.83,0,4.35,.17,1.8,paint);
    box(-.19,1.17,0,2.06,.58,1.73,0x2d495a,{solid:true});
    box(-.19,1.46,0,2.14,.09,1.77,paint);
    for(const side of [-1,1]) {
      box(-.19+side*1.2,1.159,0,.105,.78,1.69,0x344e5c,{rz:side*.63});
      box(-.19+side*1.13,1.02,0,.51,.24,1.68,0x344e5c);
      box(2.26*side,.608,0,.06,.225,.84,0x272e37);
      box(2.31*side,.45,0,.048,.15,1.81,0xa9afb0);
      box(2.34*side,.47,0,.023,.16,.34,0xffae2c);
      for(const s of [-1,1]) {
        box(2.26*side,.706,s*.68,.058,.18,.41,side===1?0xfaf9e4:0xe23e27);
        const u=1.46*side;
        for(const [r,offset,clr] of [[.359,.855,0x202327],[.215,.961,0xa5abb3],[.097,.981,0x424751]]) {
          w.cyl(...point(u,.36,s*offset),r,r,offset<.9?.21:.04,clr,{...o,rx:Math.PI/2,ry:angle,segments:16});
        }
        box(-.19+side*.96,.68,s*.932,.16,.034,.024,0x24282d);
        box(-.19+side*1.2,1.16,s*.841,.078,.79,.063,paint,{rz:side*.63});
      }
      box(.87,1.013,side*.98,.24,.112,.21,paint);
      box(-.21,1.175,side*.875,.097,.54,.044,0x20292c);
      box(-.21,.56,side*.929,.018,.555,.026,0x37373b);
      if(taxi) {
        w.sign(...point(.33,.625,side*.94),.72,.33,'Ⓣ NYC','#1a1a17','transparent',{...o,ry:side===1?angle:angle+Math.PI});
        for(let i=0;i<12;i++) box(-1.05+i*.082,.655+(i%2)*.073,side*.938,.078,.07,.015,0x2d2d29);
      }
    }
    if(taxi) {
      box(-.14,1.58,0,.76,.195,.54,0xffdb76);
      for (const s of [-1,1]) w.sign(...point(-.14,1.583,s*.282),.71,.185,'TAXI','#19181a','#ffeaaa',{...o,ry:s===1?angle:angle+Math.PI});
    }
  }
  car(-7.5,4.54,0,0xffaf08,true);car(-20,4.56,0,0x41616b);
  car(-13.9,12.75,Math.PI,0xa53824);car(26,12.75,Math.PI,0xe2e2e1);
  car(10.24,-8,Math.PI/2,0xab5549);car(15.8,-15,-Math.PI/2,0xffad10,true);
}

export function daylight(scene) {
  const sky = new T.Mesh(new T.SphereGeometry(220,28,16),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 vDir;
    void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec3 vDir;
      float hash(vec2 p){p=fract(p*vec2(223.17,347.43));p+=dot(p,p.yx+27.17);return fract(p.x*p.y);}
      float noise(vec2 p){vec2 i=floor(p);vec2 a=fract(p);a*=a*(3.-2.*a);
        return mix(mix(hash(i),hash(i+vec2(1,0)),a.x),mix(hash(i+vec2(0,1)),hash(i+1.),a.x),a.y);}
      void main(){
        vec3 d=normalize(vDir);float h=max(0.,d.y);
        vec3 col=mix(vec3(.85,.933,.99),vec3(.21,.61,.94),pow(smoothstep(.0,.83,h),.47));
        vec2 p=d.xz/(h+.056)*2.2;
        float cloud=noise(p)*.55+noise(p*2.1)*.28+noise(p*4.3)*.13+noise(p*9.)*.06;
        col=mix(col,vec3(1.,.993,.971),smoothstep(.57,.755,cloud)*smoothstep(.025,.22,h)*.92);
        gl_FragColor=vec4(col,1.);
      }`
  }));
  sky.renderOrder=-100;scene.add(sky);
  scene.fog=new T.FogExp2(0xc6dcea,.0109);
  const hemi=new T.HemisphereLight(0xd9ebff,0xffe3cc,1.82);
  const sun=new T.DirectionalLight(0xfff0d4,2.38);
  sun.position.set(24,37,25);sun.target.position.set(-2,0,-2);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-28,right:28,top:26,bottom:-26,near:1,far:106});
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.032;sun.shadow.bias=-.00018;
  sun.shadow.autoUpdate=false;sun.shadow.needsUpdate=true;
  scene.add(hemi,sun,sun.target);
  return {sun,sky};
}
