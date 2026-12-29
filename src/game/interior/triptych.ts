import type {Part} from '../engine/types.ts';
import {mergeCells} from '../engine/voxelize.ts';

// 落日与湖面。按从上到下、从左到右排列，两侧画幅各裁去上下五行。
const scene=[
  '...............',
  '...............',
  '...*...........',
  '..........*....',
  '...............',
  '............... ............... ...............',
  '..........*.... ............... .....*.........',
  '............... ............... ...............',
  '....+++........ ......ooo...... ...............',
  '..+++++++..++.. .....ooooo..... .......++++....',
  '::::::::::::::: ::::ooooooo:::: ::++:+++++++++:',
  '::::::::::::::: ::::ooooooo:::: :::::::::::::::',
  ':::::A::::::::: ::::ooooooo:::: ::::::::::A::::',
  '::::AAA:::::::: :::::ooooo::::: :::::::::AAA:::',
  ':::AAAAA::::::: ::::::ooo:::::: ::::::A:AAAAA::',
  '::AAAAAAA:::AA: ::::::::::::AAA A::::AAAAAAAAA:',
  'AAAAAAAAAA:AAAA A:::::::::AAAAA AA::AAAAAAAAAAA',
  'AAAAAAAAAAAAAAA AAA:::::AAAAAAA AAAAAAAAAAAAAAA',
  'BBBAAAAAAAAAAAA AAAAAAAAAAAAAAA AAAAAAAAAAAAABB',
  'BBBBBAAAAAAAABB AAAAAAAAAAAAABB BAAAAAAAAAABBBB',
  'BBBBBBBBAAABBBB BBAAAAAAAAABBBB BBBBAAAABBBBBBB',
  'BBBBBBBBBBBBBBB BBBBBBAAABBBBBB BBBBBBBBBBBBBBB',
  '~~~~~~~~~~~~~~~ ~~~~~ooooo~~~~~ ~~~~~~~~~~~~~~~',
  '~~~~~~++~~~~~~~ ~~~+++++++~~~~~ ~~++~~~~~~^^~~~',
  'DD~~~~~~~^^^~~~ ~~~~~~ooo~~~^^~ ~~~~~~^^~~~~~DD',
  'DDDD~~~~~~~~~~~ ~~^^~++++++~~~~ ~~~~~~~~~~~DDDD',
  'DDDDDD~~^^~~~~~ ~~~~~~++~~~~~~~ ~~~~^^~~DDDDDDD',
  'DDDDDDDDDD~~~~~ ~~~^^~~~~~^^~~~ ~~~~DDDDDDDDDDD',
  'DDDDDDDDDDDDDD~ ~~~~~+++~~~~~~~ ~DDDDDDDDDDDDDD',
  'DDDDDDDDDDDDDDD DD~~~~~~~^^~~DD DDDDDDDDDDDDDDD',
  'DDDD~~~^^~DDDDD',
  'DDDDDDD~DDDDDDD',
  'DDDDDDDDDDDDDDD',
  'DDDDDDDDDDDDDDD',
  'DDDDDDDDDDDDDDD',
];
const ink='F.*+:oAB~^D';
const colors=[0x663f2e,0xe48276,0xfff9ce,0xffcf80,0xffaa59,0xfff7ad,
  0xc65558,0x734569,0x408ba0,0x88c9c1,0x18374a];
export const pixelPitch=.02;
const pitch=pixelPitch, cols=17;
const panels=[0,1,2].map(i=>{
  const lines=i===1?scene:scene.slice(5,-5);
  const rows=lines.length+2;
  const cells=new Int32Array(cols*rows).fill(1);
  lines.forEach((line,y)=>{
    const row=line.split(' ')[i]??line;
    if (row.length!==cols-2) throw new Error('三联画行宽错误');
    for (let x=0;x<row.length;x++) {
      const index=ink.indexOf(row[x]);
      if (index<0) throw new Error('三联画色号错误');
      cells[(rows-2-y)*cols+1+x]=index+1;
    }
  });
  const boxes=mergeCells(cells,[cols,rows,1],colors.map(color=>({color,material:'wood'})),false);
  return {rows,boxes};
});

export function triptych(id:string,x:number,y:number,z:number,horizontal:boolean,trim:number):Part[] {
  return panels.map(({rows,boxes},i)=>{
    const panel:Part={id:id+'/print/'+i,kind:'fixture',material:'wood',color:trim,pixelPitch,
      x:x+(horizontal?(i-1)*.39:0),y,z:z+(horizontal?0:(i-1)*.39),
      width:horizontal?cols*pitch:.01,height:rows*pitch,depth:horizontal?.01:cols*pitch};
    // 同一挂画沿用一个命中编号。外盒只给布局定位，彩色实体才是切削和显示的来源。
    panel.profile=boxes.map(b=>{
      const offset=(b.x+(b.w-cols)/2)*pitch;
      return {...panel,color:b.color===colors[0]?trim:b.color,
        x:panel.x+(horizontal?offset:0),y:y+(b.y+(b.h-rows)/2)*pitch,z:panel.z+(horizontal?0:offset),
        width:horizontal?b.w*pitch:.01,height:b.h*pitch,depth:horizontal?.01:b.w*pitch};
    });
    return panel;
  });
}
