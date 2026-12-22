import {fetchTable,json,write} from './io.mjs'

const keys=json('data/nyc/sites.json').map(b=>b.key)
const fields='doitt_id,bin,base_bbl,mappluto_bbl,feature_code,geom_source,the_geom,last_edited_date,height_roof,ground_elevation,construction_year'
const data=await fetchTable('5zhs-2jue',fields,'doitt_id in ('+keys.join(',')+')','doitt_id')
write('checks/nyc/buildings.json',data)
