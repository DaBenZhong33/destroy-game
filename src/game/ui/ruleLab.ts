import {ArrowLeft, FlaskConical, Link2, RotateCcw, Weight, createElement, type IconNode} from 'lucide';
import type {ExperimentRule, VisibleWorld} from '../world/state';
import {occupancy} from '../engine/occupancy';

function button(id:string,label:string,icon:IconNode,action:()=>void) {
  const el=document.createElement('button');
  el.type='button';
  el.id=id;
  el.append(createElement(icon,{'aria-hidden':'true'}),label);
  el.onclick=action;
  return el;
}

export function installRuleLab(world:VisibleWorld,change:(rule?:ExperimentRule)=>void,reset:()=>void) {
  const menu=document.querySelector('dialog')!;
  const rule=world.blueprint.experiment,log=world.cutLog;
  if (!rule || !log) {
    menu.querySelector('#model-import')!.after(button('lab-enter','双柱规则实验',FlaskConical,()=>change('teardown')));
    return;
  }
  const title='双柱规则实验';
  document.title='纽约街角 · '+title;
  document.querySelector('canvas')!.setAttribute('aria-label',title);
  menu.querySelector('#area')!.textContent=title;
  menu.querySelector('p')!.textContent='10 厘米体素 · 双柱试架';
  menu.querySelector('#home')!.lastChild!.textContent='返回起点';
  menu.classList.add('lab-menu');
  const modes=document.createElement('div');
  modes.id='lab-modes';
  modes.setAttribute('role','group');
  modes.setAttribute('aria-label','破坏规则');
  const names={teardown:'体素连通',legacy:'旧承重'};
  for (const mode of ['teardown','legacy'] as const) {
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
  menu.querySelector('#home')!.after(button('lab-reset','重建试架',RotateCcw,()=>{reset();menu.close();}),
    history,button('lab-leave','退出实验',ArrowLeft,()=>change()));

  const hud=document.createElement('div');
  hud.id='lab-stats';
  hud.setAttribute('role','status');
  hud.innerHTML='<header><strong></strong><span></span></header><div></div><small></small>';
  hud.querySelector('strong')!.textContent=names[rule];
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
  const update=()=>{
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
