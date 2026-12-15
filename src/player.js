import {Vector3,MathUtils} from 'three';

export function createPlayer(world,camera,audio) {
  const feet=new Vector3(), keys=new Set(), stick={x:0,y:0};
  const radius=.255;
  let speedY=0,grounded=false,eye=0,bob=0,travel=0,phase=0;
  const player={feet,keys,stick,spawn,move,jump,clear,look,updateView,yaw:0,pitch:0,
    get bob(){return bob;}, get indoor(){return feet.z<0&&feet.z>-12&&feet.x>-10&&feet.x<6;}};
  function spawn(x=8,y=-.13,z=13,yaw=.49,pitch=.165) {
    clear();feet.set(x,y,z);eye=y+1.65;speedY=0;grounded=true;
    player.yaw=yaw;player.pitch=pitch;updateView();
  }
  function clear(){keys.clear();stick.x=stick.y=bob=travel=0;}
  function jump(){if(grounded){speedY=5.2;grounded=false;}}
  function look(x,y) {
    player.yaw-=x;
    player.pitch=MathUtils.clamp(player.pitch-y,-1.46,1.46);
    updateView();
  }
  function updateView(){
    camera.position.set(feet.x,eye+Math.sin(phase*2)*.025*bob,feet.z);
    camera.rotation.set(player.pitch,player.yaw,0,'YXZ');
  }
  function overlaps({min,max}) {
    const x=Math.max(min.x-feet.x,0,feet.x-max.x);
    const z=Math.max(min.z-feet.z,0,feet.z-max.z);
    return x*x+z*z<radius*radius;
  }
  // Resolve lateral axes independently, allowing one tread of step-up at a time.
  function slide(axis,delta) {
    if(!delta)return;
    const from=feet[axis],low=axis==='x'?-31:-19,high=axis==='x'?30:22;
    feet[axis]=MathUtils.clamp(from+delta,low,high);
    let step=feet.y,ceiling=Infinity;
    for(const {group,bounds:b} of world.colliders){
      if(!group.active||!overlaps(b)||b.max.y<=feet.y+.0001)continue;
      if(b.min.y>=feet.y+1.8)ceiling=Math.min(ceiling,b.min.y);
      else if(grounded&&b.max.y<=feet.y+.235)step=Math.max(step,b.max.y);
      else {feet[axis]=from;return;}
    }
    if(step+1.8>ceiling)feet[axis]=from;
    else feet.y=step;
  }
  function move(dt) {
    const on=k=>Number(keys.has(k));
    const forward=on('KeyW')-on('KeyS')-stick.y;
    const side=on('KeyD')-on('KeyA')+stick.x;
    const speed=(on('ShiftLeft')||on('ShiftRight')?6.3:3.85)/Math.max(1,Math.hypot(side,forward));
    player.yaw+=(on('ArrowLeft')-on('ArrowRight'))*dt*1.9;
    player.pitch=MathUtils.clamp(player.pitch+(on('ArrowUp')-on('ArrowDown'))*dt*1.47,-1.46,1.46);
    const c=Math.cos(player.yaw),s=Math.sin(player.yaw);
    const x=feet.x,z=feet.z;
    slide('x',(side*c-forward*s)*dt*speed);
    slide('z',(-side*s-forward*c)*dt*speed);
    speedY-=15.5*dt;
    let next=feet.y+speedY*dt;
    grounded=false;
    for(const {bounds:b,group} of world.colliders) {
      if(!group.active||!overlaps(b))continue;
      if(speedY<=0&&feet.y+.001>=b.max.y&&next<=b.max.y){
        grounded=true;next=b.max.y;speedY=0;
      }else if(speedY>0&&feet.y+1.799<=b.min.y&&next+1.8>b.min.y){
        next=b.min.y-1.8;speedY=0;
      }
    }
    feet.y=next;
    if(next< -5)spawn();
    const dist=grounded?Math.hypot(feet.x-x,feet.z-z):0;
    phase+=dist*3.6;travel+=dist;
    if(travel>.88){audio.step(player.indoor);travel=0;}
    bob=MathUtils.damp(bob,dist>.001?1:0,11,dt);
    eye=MathUtils.damp(eye,feet.y+1.65,22,dt);
    updateView();
  }
  spawn();
  return player;
}
