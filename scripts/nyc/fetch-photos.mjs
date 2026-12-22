import {mkdirSync,existsSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {photos,photoFile,verifyPhoto} from './photos.mjs'

const tags=new Set(process.argv.slice(2))
if(!tags.size || [...tags].some(tag=>!Object.hasOwn(photos,tag))) throw Error('请指定照片代号，例如 A B')
mkdirSync(new URL('../../checks/nyc/photos/',import.meta.url),{recursive:true})
for(const tag of tags) {
  const dest=photoFile(tag)
  if(existsSync(dest)) {
    verifyPhoto(tag)
    continue
  }
  const response=await fetch(photos[tag].download,{
    headers:{'User-Agent':'OrchardArchitecture/1.0 (individual study of Lower East Side facades)'},
    signal:AbortSignal.timeout(45000)
  })
  if(!response.ok) throw Error(tag+' HTTP '+response.status+'，暂停读取')
  const bytes=verifyPhoto(tag,new Uint8Array(await response.arrayBuffer()))
  writeFileSync(dest,bytes,{flag:'wx'})
  await wait(1200)
}
