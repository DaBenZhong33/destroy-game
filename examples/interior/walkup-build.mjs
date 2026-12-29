import {build} from 'esbuild'
import {readFile,writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {samples} from '../../scripts/interior/samples.mjs'
import {walkupScene} from '../../src/game/city/types.ts'
import {walkupSite} from '../../src/game/interior/walkup.ts'

const path=name=>fileURLToPath(new URL(name,import.meta.url))
const record=samples().find(r=>r.id===walkupSite)
record.layout=walkupScene
const {outputFiles}=await build({entryPoints:[path('walkup-view.mjs')],bundle:true,minify:true,
  platform:'browser',target:'es2022',charset:'utf8',write:false})
const html=(await readFile(path('walkup-template.html'),'utf8'))
  .replace('/*DATA*/',()=>JSON.stringify(record,(k,v)=>k==='supports'?undefined:v).replaceAll('<','\\u003c'))
  .replace('/*JS*/',()=>outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
await writeFile(path('walkup.html'),html,'utf8')
console.log(path('walkup.html'))
