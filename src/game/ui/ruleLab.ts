import {ArrowLeft, Building2, FlaskConical, Layers, Link2, PanelsTopLeft, RotateCcw, Weight, createElement, type IconNode} from 'lucide';
import type {ExperimentRule, VisibleWorld} from '../world/state';
import {occupancy} from '../engine/occupancy';
import {materials} from '../engine/materials';
import type {gridCell} from '../engine/localGrid';
import type {sixSpots} from '../world/sixLab';

function button(id:string,label:string,icon:IconNode,action:()=>void) {
  const el=document.createElement('button');
  el.type='button';
  el.id=id;
  el.append(createElement(icon,{'aria-hidden':'true'}),label);
  el.onclick=action;
  return el;
}

export function installRuleLab(world:VisibleWorld,change:(rule?:ExperimentRule|'six')=>void,reset:()=>void,
                               visit?:(spot:keyof typeof sixSpots)=>boolean) {
  const menu=document.querySelector('dialog')!;
  const rule=world.blueprint.experiment,log=world.cutLog;
  if (!rule || !log) {
    const entries=document.createElement('div');
    entries.id='lab-entries';
    entries.append(button('lab-enter','双柱规则实验',FlaskConical,()=>change('teardown')),
      button('lab-six','六层样楼',Building2,()=>change('six')));
    menu.querySelector('#model-import')!.after(entries);
    return;
  }
  const title=visit?'六层样楼':'双柱规则实验';
  document.title='纽约街角 · '+title;
  document.querySelector('canvas')!.setAttribute('aria-label',title);
  menu.querySelector('#area')!.textContent=title;
  const subtitle=menu.querySelector('p')!;
  subtitle.textContent=visit?'15298 · 10 厘米体素':'10 厘米体素 · 双柱试架';
  menu.querySelector('#home')!.lastChild!.textContent=visit?'返回外墙':'返回起点';
  menu.classList.add('lab-menu');
  const modes=document.createElement('div');
  modes.id='lab-modes';
  modes.setAttribute('role','group');
  modes.setAttribute('aria-label',visit?'样楼位置':'破坏规则');
  const names={teardown:'体素连通',legacy:'旧承重'};
  if (visit) {
    const go=(spot:'slab'|'room')=>{
      if (!visit(spot)) {subtitle.textContent='落脚处已损坏或被挡住';return;}
      subtitle.textContent='15298 · 10 厘米体素';
      menu.close();
    };
    modes.append(button('lab-slab','二层楼板',Layers,()=>go('slab')),
      button('lab-room','室内隔墙',PanelsTopLeft,()=>go('room')));
  } else for (const mode of ['teardown','legacy'] as const) {
    const control=button('lab-'+mode,names[mode],mode==='teardown'?Link2:Weight,()=>change(mode));
    control.setAttribute('aria-pressed',String(rule===mode));
    control.disabled=rule===mode;
    if (!control.disabled) control.title='切换规则并重建试架';
    modes.append(control);
  }
  menu.querySelector('#resume')!.before(modes);
  const history=document.createElement('details');
  history.id='lab-log';
  history.innerHTML=`<summary></summary>
    <label><input type="checkbox">仅统计命中对象</label><div><table>
    <thead><tr><th>次序</th><th>体素</th><th>分量</th><th>刚体</th><th>脱离</th></tr></thead>
    <tbody></tbody></table></div>`;
  const caption=history.querySelector('summary')!,body=history.querySelector('tbody')!;
  const scope=history.querySelector('input')!;
  menu.querySelector('#home')!.after(button('lab-reset',visit?'重建样楼':'重建试架',RotateCcw,()=>{reset();menu.close();}),
    history,button('lab-leave','退出实验',ArrowLeft,()=>change()));

  const hud=document.createElement('div');
  hud.id='lab-stats';
  hud.setAttribute('role','status');
  hud.innerHTML='<header><strong></strong><span></span></header><div></div><small></small>';
  hud.querySelector('strong')!.textContent=visit?'六层样楼':names[rule];
  const reading=document.createElement('footer');
  if (visit) hud.append(reading);
  document.body.append(hud);
  const total=world.blueprint.parts.reduce((n,p)=>n+occupancy(p).count,0);
  const rows=()=>{
    for (let i=body.rows.length;i<log.length;i++) {
      const {before,after}=scope.checked?log[i].shape:log[i];
      const row=body.insertRow(0);
      for (const text of [i+1,before.voxels+'→'+after.voxels,before.components+'→'+after.components,
        before.bodies+'→'+after.bodies,log[i].detached.length]) row.insertCell().textContent=String(text);
    }
  };
  scope.onchange=()=>{body.replaceChildren();rows();};
  history.ontoggle=()=>{if (history.open) rows();};
  let shown=-1;
  const update=(cell?:ReturnType<typeof gridCell>)=>{
    if (visit) {
      const label=cell ? materials[cell.material].label+' · 格 ('+[cell.x,cell.y,cell.z].join(', ')+')' : '射程内无目标';
      if (reading.textContent!==label) reading.textContent=label;
    }
    if (shown===log.length) return;
    shown=log.length;
    const last=log.at(-1);
    hud.querySelector('span')!.textContent=last?'第 '+shown+' 次':'初始';
    hud.querySelector('div')!.textContent=last?
      `体素 ${last.before.voxels} → ${last.after.voxels} · 删 ${last.removed} 格`:`体素 ${total} · 格距 10 厘米`;
    hud.querySelector('small')!.textContent=last?
      `分量 ${last.after.components} · 刚体 ${last.after.bodies} · 脱离 ${last.detached.length}`:'分量 1 · 刚体 1 · 脱离 0';
    caption.textContent='切削记录 · '+shown;
    history.hidden=!shown;
    if (!shown) {
      history.open=false;
      body.replaceChildren();
    }
    if (history.open) rows();
  };
  update();
  return update;
}
