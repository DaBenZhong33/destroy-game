import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixedClock} from '../src/game/app/clock.ts';
import {locomotion} from '../src/game/gameplay/locomotion.ts';
import {spawn} from '../src/game/gameplay/walk.ts';
import {strokes} from '../src/game/gameplay/stroke.ts';
import {controls} from '../src/game/ui/controls.ts';
import {motionCommands,toolCommands} from '../src/game/gameplay/commands.ts';
import {actions} from '../src/game/ui/actions.ts';

// 只替代浏览器表面。事件处理、时钟、碰撞、翻越和落锤均使用游戏代码。
function replay(hz, events, platform = false) {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, Object.assign(new EventTarget(), {
      firstElementChild:{style:{}}, classList:{toggle(){},remove(){}}, setPointerCapture(){},
      getBoundingClientRect:()=>({x:0,y:0,width:100,height:100}),
    }));
    return elements.get(id);
  }
  const canvas = element('canvas');
  globalThis.window = element('window');
  globalThis.document = Object.assign(element('document'), {
    querySelector:element, querySelectorAll:()=>[], getElementById:id=>element('#'+id), hasFocus:()=>true,
  });
  const player = {...spawn(), x:0, y:0, z:0, yaw:0, pitch:0};
  const walk = locomotion({buildings:[],sidewalks:[]}, [], platform ?
    [{id:'step',x:0,y:.5,z:-1.4,width:4,height:1,depth:2}] : []);
  const hits = [], track = [];
  const stroke = strokes(()=>{},(area,single)=>hits.push({tick:track.length,yaw:player.yaw,area,single}));
  const action = toolCommands(stroke.reset);
  const input = motionCommands(player,undefined,id=>ui.turned(id));
  const ui = controls(canvas, player, ()=>{}, (reason,time)=>{
    resetWheel();
    input.clear(reason,time);
    action.cancel();
    walk.cancel();
  },(time,event)=>input.push(time,structuredClone(event)));
  const resetWheel = actions(canvas,(time,event)=>action.push(time,structuredClone(event)),ui.enabled);
  const clock = fixedClock(()=>0);
  let index = 0;
  for (let frame = 1; frame <= hz; frame++) {
    const end = frame * 1000 / hz;
    while (index < events.length && events[index][0] <= end) {
      const [timeStamp,type,detail,target='window'] = events[index++];
      const event = Object.assign(new Event(type), typeof detail === 'string' ? {code:detail} : detail);
      Object.defineProperty(event,'timeStamp',{value:timeStamp});
      element(target).dispatchEvent(event);
    }
    clock(1/hz, (dt,lag)=>{
      const time = end - lag*1000;
      input.step(dt,walk.control,time);
      action.step(time);
      stroke.update(track.length,action.state);
      track.push({...player,tool:action.state.tool,active:action.state.active});
      action.state.pressed = false;
    });
  }
  delete globalThis.window;
  delete globalThis.document;
  return {track,hits};
}

const rates = [60,30,10,120,144];
test('同一时刻前推和起跳：低帧补步不提前消耗翻越',()=>{
  const events = [[90,'keydown','KeyW'],[90,'keydown','Space'],[96,'keyup','Space'],[210,'keyup','KeyW']];
  const runs = rates.map(hz=>replay(hz,events,true));
  assert.deepEqual(runs.map(r=>r.track.at(-1).y),rates.map(()=>1));
  assert.equal(runs[0].track[4].y,0);
  for (const r of runs) assert.deepEqual(r,runs[0]);
});

const mouse = (time,type,x)=>[time,type,{button:1,pointerId:1,pointerType:'mouse',clientX:x,clientY:0},'canvas'];
test('补步不能提前出锤，也不能使用落锤后的转角',()=>{
  const events = [mouse(10,'pointerdown',0),[90,'keydown','KeyF'],[92,'keyup','KeyF'],
    mouse(127,'pointermove',500),mouse(168,'pointermove',1000)];
  const runs = rates.map(hz=>replay(hz,events));
  assert.deepEqual(runs.map(r=>r.hits.map(h=>[h.tick,h.yaw])),rates.map(()=>[[8,-1.1]]));
  for (const r of runs) assert.deepEqual(r,runs[0]);
});

test('短按、松开、同帧切换和按键转向在各自的固定步生效',()=>{
  const events = [[12,'keydown','KeyW'],[22,'keydown','ArrowRight'],[46,'keydown','KeyF'],
    [49,'keyup','KeyF'],[59,'keyup','KeyW'],[67,'keyup','ArrowRight'],
    [116,'keydown','Digit2'],[120,'keydown','KeyF'],[123,'keyup','KeyF']];
  const base = replay(60,events);
  assert.equal(base.track[0].yaw,0);
  assert.equal(base.track[4].yaw,-3*1.9/60);
  assert.equal(base.track[5].tool,0);
  assert.equal(base.track[6].tool,1);
  assert.deepEqual(base.hits.map(h=>[h.tick,h.area]),[[5,false],[7,true]]);
  for (const hz of rates) assert.deepEqual(replay(hz,events),base);
});

test('摇杆、触屏跳跃和精凿共用一步时刻，短触松开不抹掉按下',()=>{
  const pointer = {pointerId:1,clientX:50,clientY:12};
  const events = [[89,'pointerdown',pointer,'#stick'],[90,'pointerdown',{pointerId:2},'#jump'],
    [91,'pointerdown',{pointerId:3},'#fine'],[94,'pointerup',{pointerId:3}],
    [105,'pointerup',pointer,'#stick']];
  const base = replay(60,events,true);
  assert.equal(base.track.at(-1).y,1);
  assert.deepEqual(base.hits,[{tick:8,yaw:0,area:false,single:true}]);
  for (const hz of rates) assert.deepEqual(replay(hz,events,true),base);
});

test('失焦时取消尚未消费的攻击、转向、跳跃和移动',()=>{
  const events = [mouse(1,'pointerdown',0),mouse(2,'pointermove',450),
    [3,'keydown','KeyW'],[4,'keydown','KeyF'],[5,'keydown','Space'],[6,'blur',{}]];
  for (const hz of rates) assert.deepEqual(replay(hz,events),replay(hz,[]));
});

test('在下一步之前主动解锁保留回正转角，但清除未开始的攻击',()=>{
  const events = [mouse(1,'pointerdown',0),mouse(8,'pointermove',100),mouse(30,'pointermove',0),
    [31,'keydown','KeyF'],[32,'pointerlockchange',{},'document']];
  for (const hz of rates) {
    const result = replay(hz,events);
    assert.deepEqual(result.hits,[]);
    assert.equal(result.track.at(-1).yaw,0);
  }
});

test('补步只确认到期转角，暂停清除未消费的转向、跳跃与移动',()=>{
  const pose={yaw:0,pitch:0},ids=[],steps=[]
  const input=motionCommands(pose,undefined,id=>ids.push(id))
  const walk=(_,x,z,distance,jump)=>steps.push({x,z,jump})
  input.push(30,{type:'turn',id:2,dx:.3,dy:.1})
  input.push(10,{type:'turn',id:1,dx:.5,dy:.1})
  input.push(19,{type:'key',code:'KeyW',down:true})
  input.push(20,{type:'jump'})
  input.step(1/60,walk,15)
  input.clear('beforetoggle',22)
  input.step(1/60,walk,45)
  assert.deepEqual(ids,[1])
  assert.deepEqual(pose,{yaw:-.5,pitch:-.1})
  assert.deepEqual(steps,[{x:0,z:0,jump:false},{x:0,z:0,jump:false}])
})

test('同一步换挡取消旧手势，迟到的松手不会抢走新工具',()=>{
  let count=0
  const actions=toolCommands(()=>count++)
  actions.push(10,{type:'press',source:3})
  actions.push(11,{type:'wheel',direction:1})
  actions.push(11,{type:'press',source:'key'})
  actions.push(12,{type:'stop',source:3})
  actions.step(12)
  assert.deepEqual(actions.state,{tool:1,active:true,pressed:true,single:false})
  actions.push(14,{type:'select',index:0})
  actions.cancel()
  actions.step(22)
  assert.equal(count,2)
  assert.deepEqual(actions.state,{tool:1,active:false,pressed:false,single:false})
})
