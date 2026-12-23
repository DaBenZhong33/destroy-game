import {buildArchive,serialize} from './archive.mjs'
import {write} from './io.mjs'
import {readFileSync} from 'node:fs'

// 可指定导出的修正稿试编。只写对照稿，不改工作区的修正表和发行档案。
const filename=process.argv[2]
const patch=filename?JSON.parse(readFileSync(filename,'utf8')):undefined
const archive=buildArchive(patch)
write('checks/nyc/archive.json',serialize(archive))
console.log(archive.scene,archive.buildings.length,'栋',archive.buildings.flatMap(b=>b.faces).length,'面')
