import {ArrowLeft,Building2,MapPinned,Route,createElement,type IconNode} from 'lucide';
import photos from '../../../data/nyc/photos.json' with {type:'json'};
import type {SampleFront,SamplePlan} from '../city/sample.ts';

function button(id:string,label:string,icon:IconNode) {
  const b=document.createElement('button');
  b.id=id;
  b.type='button';
  b.append(createElement(icon,{'aria-hidden':'true'}),label);
  return b;
}

function link(label:string,url:string) {
  const a=document.createElement('a');
  a.href=url;
  a.textContent=label;
  a.target='_blank';
  a.rel='noopener noreferrer';
  return a;
}

function sources() {
  const panel=document.createElement('details');
  panel.innerHTML=`<summary>数据来源与照片署名</summary>
    <p>纽约市开放数据。建筑、地块和层数取自 2026-12-22 的小样本，经投影、单位换算、逐栋关联和简化建模。街道沿用本地快照，原采集日未知。</p>`;
  const tables=[['OTI 建筑','5zhs-2jue'],['OTI 街轴','inkn-q76z'],['OTI 人行道','52n9-sdep'],['OTI 路缘','5xvt-8cbk'],
    ['DCP 地块 26v3','64uk-42ks'],['HPD 法定层数','kj4p-ruqc'],['DOB 申请','ic3t-wcy2']];
  for (const [name,id] of tables) panel.append(link(name+' '+id,'https://data.cityofnewyork.us/api/views/'+id+'.json'),' ');
  const info=document.createElement('p');
  info.textContent='2006 至 2023 年的街景仅用于楼面核对、选区取色和特征估计。游戏未嵌入照片。以下原页和许可链接需联网打开。';
  panel.append(info);
  for (const [key,p] of Object.entries(photos)) {
    const row=document.createElement('p');
    const license=p.license.split('/licenses/')[1].replace(/\/$/,'').replace('/',' ').toUpperCase();
    row.append(key+' · ',link(p.title,p.page),' · '+p.author+' · '+p.date+' · ',link('CC '+license,p.license));
    panel.append(row);
  }
  return panel;
}

export function installSampleGuide(plans:ReadonlyMap<string,SamplePlan>|undefined, switchStreet:()=>void,
                                   visit:(runs:SampleFront[])=>boolean) {
  const dialog=document.querySelector('dialog')!;
  const change=button('sample-toggle',plans?'返回原街角':'探索 20 栋实楼',Building2);
  const hint=document.createElement('small');
  hint.id='street-note';
  hint.textContent='场景独立存档，切换前请手动备份。';
  dialog.querySelector('#home')!.after(change,hint);
  change.onclick=switchStreet;
  if (!plans) return;
  const entry=button('sample-guide','逐栋导览与资料',Route);
  const badge=button('sample-locator','实楼导览',MapPinned);
  document.body.append(badge);
  change.before(entry);
  const panel=document.createElement('section');
  panel.id='guide-panel';
  panel.hidden=true;
  panel.innerHTML=`<header><h2 id="guide-title">20 栋实楼</h2><span>24 个临街面</span></header>
    <p>选择楼面前往对街。可拆下层外墙，楼顶和高层为远景。色块是主墙底色，虚线表示缺色。窗位、铺面和装饰含模板补全。</p>
    <div id="guide-list"></div><output id="guide-message" role="status"></output>`;
  const back=button('guide-back','',ArrowLeft);
  back.setAttribute('aria-label','返回暂停菜单');
  panel.querySelector('header')!.prepend(back);
  const list=panel.querySelector<HTMLElement>('#guide-list')!;
  const message=panel.querySelector('output')!;
  function show() {
    document.exitPointerLock?.();
    if (!dialog.open) dialog.showModal();
    panel.hidden=false;
    dialog.classList.add('guide-open');
    dialog.setAttribute('aria-labelledby','guide-title');
    message.textContent='';
    back.focus();
  }
  function close() {
    panel.hidden=true;
    dialog.classList.remove('guide-open');
    dialog.setAttribute('aria-labelledby','area');
    if (dialog.open) entry.focus();
  }
  let timer:number;
  const entries=[...plans.values()].flatMap(plan=>plan.record.faces.map(face=>{
    const runs=plan.fronts.filter(r=>r.face.id===face.id);
    return {record:plan.record,face,runs};
  })).sort((a,b)=>a.face.id.localeCompare(b.face.id)||parseInt(a.record.address)-parseInt(b.record.address));
  for (const {face,runs,record} of entries) {
    const row=document.createElement('button');
    row.type='button';
    row.dataset.face=runs[0].key;
    const swatch=document.createElement('i');
    if (face.color.value) swatch.style.backgroundColor=face.color.value;
    const text=document.createElement('span'),sub=document.createElement('small');
    const street=face.id==='o'?'Orchard':'Rivington';
    const name=record.address.replace(' STREET','').replace('RIVINGTON','Rivington').replace('ORCHARD','Orchard');
    text.textContent=name;
    if (record.faces.length>1) text.append(face.id==='o'?' · Orchard 侧':' · 正面');
    const color=face.color.value ? (face.color.confidence==='low'?'色待核':'照片色') : '模板色';
    sub.textContent=record.height.value.toFixed(1)+' 米 · '+record.floors.value+' 层 · '+(face.material.value??'材质未知')+' · '+color;
    text.append(sub);
    row.append(swatch,text,'›');
    row.onclick=()=>{
      if (!visit(runs)) {
        message.textContent='附近落脚点被挡住，请先清理残骸。';
        return;
      }
      badge.lastChild!.textContent=record.faces.length>1 && face.id==='o'?name+' · '+street+' 侧':name;
      clearTimeout(timer);
      timer=window.setTimeout(()=>{badge.lastChild!.textContent='实楼导览';},3800);
      dialog.close();
    };
    list.append(row);
  }
  panel.append(sources());
  dialog.append(panel);
  entry.onclick=badge.onclick=show;
  back.onclick=close;
  dialog.addEventListener('close',()=>{ if (!panel.hidden) close(); });
  window.addEventListener('keydown',e=>{
    if (panel.hidden || !dialog.open || (e.code!=='Escape' && e.code!=='KeyP')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) close();
  },true);
}
