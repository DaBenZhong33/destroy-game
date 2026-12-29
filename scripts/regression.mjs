import {spawnSync} from 'node:child_process';
import {readdirSync} from 'node:fs';

// 预览冒烟测试由 test:preview 执行。其余浏览器用例串行跑，避免争抢显卡。
const daily = ['blade','awning','shop-signs','interior-entry','interior-strike','storefront','upper-windows'];
const both = [...daily,'look','touch-tools','occlusion','moving','endurance','windows','strokes','rubble','chips','collapse','sample','sample-damage','streetscape'];
const standalone = ['continuation','street','depth','workshop','fallback'];
const release = process.argv.includes('--release');
const suite = ['parts',...(release ? [...both,...standalone] : daily)];
const unlisted = readdirSync('scripts').filter(file=>file.startsWith('check-') && file.endsWith('.mjs') &&
  !['preview','parts',...both,...standalone].some(name=>file==='check-'+name+'.mjs'));
if (unlisted.length) throw new Error('请把新用例加入回归清单：'+unlisted.join(', '));

const failed = [];
for (const name of suite) {
  const variants = both.includes(name) ? [[],['--webgl']] : release && name==='parts' ? [[],['--sample']] : [[]];
  for (const args of variants) {
    const command = ['scripts/check-'+name+'.mjs',...args];
    const label = 'node '+command.join(' ');
    console.log('运行：'+label);
    const run = spawnSync(process.execPath,command,{stdio:'inherit'});
    if (run.error) throw run.error;
    if (run.status!==0) failed.push(label);
  }
}
if (failed.length) {
  console.error('失败用例，请单独复测：\n'+failed.join('\n'));
  process.exitCode = 1;
}
