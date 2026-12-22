import {readFile,stat,writeFile} from 'node:fs/promises';
import {basename} from 'node:path';
import {disposeModel,loadModel} from '../src/game/engine/load.ts';
import {bake} from '../src/game/engine/recipe.ts';

const [input,output,recipeFile] = process.argv.slice(2);
if (!input || !output) throw new Error('用法：node scripts/bake-model.mjs 模型文件 输出.json [配置.json]');
if ((await stat(input)).size>16*1024*1024) throw new Error('模型超过 16 MiB');
const recipe = recipeFile ? JSON.parse((await readFile(recipeFile,'utf8')).replace(/^\uFEFF/,'')) : {};
const file = await readFile(input);
const root = await loadModel(basename(input),file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
try {
  const asset = bake(root,basename(input),recipe);
  await writeFile(output,JSON.stringify(asset)+'\n',{flag:'wx',encoding:'utf8'});
  console.log(asset.name,'网格',asset.size.join(' × '),'合并盒',asset.boxes.length);
} finally { disposeModel(root); }
