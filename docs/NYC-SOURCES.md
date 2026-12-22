# NYC-001 纽约建筑数据来源与权限核查

核查日为 2026-12-22。范围是 Orchard Street 与 Rivington Street 一带的 20 栋验证，目标用途包括离线处理和随游戏发布派生结果。本次只查公开说明、元数据和一组建筑与地块记录，未批量取数、下载街景或更新快照。

| 用途 | 来源与结论 | 下一步 |
| --- | --- | --- |
| 轮廓、相对楼高、街轴 | 可用。纽约市 OTI 建筑与街道图层 | 保留完整源几何与版本，将裁剪分片单列 |
| 年代、层数、材质线索 | 可用。建筑自身属性、DCP 地块表、LPC 历史建筑表 | 核对关联和时间，冲突保留原值 |
| 临街外墙 | Wikimedia Commons 逐图有条件可用，Mapillary 自动获取待确认，Google Street View 禁用于本流程 | NYC-006 按固定样本和朝向核查，缺图可补拍 |

## 市政数据的共同条件

[纽约市开放数据常见问题](https://www.nyc.gov/opendata/get-started/FAQs)说明开放数据可自由使用。[门户条款](https://data.cityofnewyork.us/stories/s/Terms-of-Use/k9k7-3cje)和[市政府网站条款第 IV 节](https://www.nyc.gov/main/terms-of-use)同时适用，还须核对供数方附加条款。以下清单中的公开数据可用于筛选、投影、关联、生成及再分发游戏数据。授权范围不延伸到市徽、网页素材、第三方照片或测量时用过的商业影像。市方不保证精度或持续保留旧版。

- **署名与版本**　[技术标准手册](https://cityofnewyork.github.io/opendatatsm/publicpolicies.html)说明市方可能要求标明来源、版本及修改。项目在随包来源表逐层写机构、数据集名与编号、链接、版本或抓取日、修改步骤。未发现下列门户数据统一指定的署名句式。旧快照没有抓取日期，不能用本次核查日补填。
- **访问与批量**　下表链接是字段元数据。按编号使用门户导出或 `https://data.cityofnewyork.us/resource/{id}.json`，小样本只选所需列并按范围或编号筛选。批量优先导出固定版本，分页时用[稳定排序](https://dev.socrata.com/docs/queries/order)和唯一键，核对更新时点与总数，防止跨版漏行。遵守[接口限流](https://dev.socrata.com/docs/app-tokens)，遇 HTTP 429 降频退避。令牌不入库。现有脚本的 5000 条是本地截断检查。

## 几何与建筑属性

| 供数方与字段表 | 取用字段、单位与限制 |
| --- | --- |
| OTI [BUILDING · 5zhs-2jue](https://data.cityofnewyork.us/api/views/5zhs-2jue.json) | `the_geom` 多面含内孔。用 `doitt_id` 找源要素，保留 `bin` 建筑编号、`feature_code` 类型、`geom_source` 来源和 `last_edited_date`。普通楼代码 2100，占位三角形 1003 排除。BIN 可重复或为区号加六个零，不能单独据此数楼。 |
| OTI [建筑字段与采集说明](https://github.com/CityOfNewYork/nyc-geo-metadata/blob/main/Metadata/Metadata_BuildingFootprints.md) | `height_roof` 是屋顶离地高度（英尺），乘 0.3048 得米。零或空表示未知，无需再减 `ground_elevation`（楼脚最低地面高程，英尺）。`construction_year` 为竣工年，零或空未知，2002 年前的记录可能只精确到年代。 |
| OTI [Centerline · inkn-q76z](https://data.cityofnewyork.us/api/views/inkn-q76z.json)、[Sidewalk · 52n9-sdep](https://data.cityofnewyork.us/api/views/52n9-sdep.json)、[Curbs · 5xvt-8cbk](https://data.cityofnewyork.us/api/views/5xvt-8cbk.json) | 中心线按 `street_name` 和 `physicalid` 定街轴，另两层用 `source_id`。三层 `the_geom` 依次为多线、多面、多线。当前 JSON 经纬度按经度、纬度（度）读取。 |
| DCP [PLUTO · 64uk-42ks](https://data.cityofnewyork.us/api/views/64uk-42ks.json)，核查版 26v3 | 按地块 `bbl` 查询，保存 `version`、`numbldgs`（栋）、`numfloors`（最高楼的层数，可有小数）、`yearbuilt`（年，可能仅年代可靠，零或空未知）。空层数不填零。旧版或需地块面时查 [DCP 的 PLUTO 与 MapPLUTO 档案](https://www.nyc.gov/content/planning/pages/resources/datasets/mappluto-pluto-change)，记录选用版本。 |
| LPC [地标与历史街区建筑 · gpmc-yuvp](https://data.cityofnewyork.us/api/views/gpmc-yuvp.json) | 仅对指定地标和历史街区补查。用 `bin`、`bbl`、`des_addres`、`the_geom` 交叉确认，编号可能过期或占位。取 `date_low` 至 `date_high`（建造年份区间）及 `mat_prim`（认定报告中的主要建材）。不据此推定当前每面墙的颜色。 |

**NYC-005 补充**　以下两表同样按上述市政数据条件获取、处理、署名与发布。HPD [管辖建筑 · kj4p-ruqc](https://data.cityofnewyork.us/api/views/kj4p-ruqc.json) 按 `bin` 查 `recordstatusid=1` 的有效记录，保留 `buildingid`、门牌与物理地块，`legalstories` 是法定层数。DOB [工程申请 · ic3t-wcy2](https://data.cityofnewyork.us/api/views/ic3t-wcy2.json) 按 `bin__` 汇总既有层数 `existingno_of_stories`，只用于佐证差异，不取个人资料或拟建层数。具体处理见[逐栋关联](nyc/attributes.md)。

**关联规则**　保留建筑所在的物理地块 `base_bbl`，另用 `mappluto_bbl` 关联 PLUTO 计费地块。公寓楼可能跨物理地块共用计费编号。只对数值无损的整数表示去掉全零小数尾，校验十位编号，保留原值。多楼、缺键或冲突时记录候选关系，逐栋复核。PLUTO 部分年份已经采用 LPC 数据，不作独立双重验证。

**坐标与快照**　开放数据 GeoJSON 使用 WGS84（EPSG:4326），其他下载格式先核对坐标系。[现有导入器](../scripts/import-city.mjs)以 Rivington 16713 和 Orchard 16753 的公共端点为原点，转到街轴后按米裁剪。旧快照只有局部环、编号和楼高，不能从裁剪边界恢复完整轮廓。若接口不可用，改用 OTI 字段说明所列 NYCMapHub 的同源导出并核对版本、坐标系及下载条款。没有可靠高度时保留未知。

### 单条复核

1. [查询建筑 719052](https://data.cityofnewyork.us/resource/5zhs-2jue.json?$select=doitt_id,bin,base_bbl,mappluto_bbl,construction_year,ground_elevation,height_roof,feature_code,geom_source&doitt_id=719052&$limit=1) 得 BIN `1005498`，两种 BBL 均为 `1004150063`。楼高 55.04 英尺，换算为 16.776192 米，按快照精度为 16.776 米，与[街区测试](../tests/city.test.mjs)口径一致。地面高程 37 英尺单列。
2. [查询该地块](https://data.cityofnewyork.us/resource/64uk-42ks.json?$select=bbl,numbldgs,numfloors,yearbuilt,version&$limit=1&bbl=1004150063) 得 `1004150063.00000000`、1 栋、5 层、1900 年、26v3。建筑表也给出 1900 年。这里只验证字段和关联路径，未锁定样本或确认精确竣工年。

## 街景与立面

按照片分别核实获取、离线分析、派生结果发布和原图再分发。留存文件标识与链接、作者、许可版本与核查日、拍摄日期、机位经纬度（度）、朝向（真北顺时针度）、尺寸（像素）和可见面。缺值留空，上传日期不能代替拍摄日期。原图默认不进仓库或游戏包。

| 来源 | 获取和批量访问 | 处理、发布与署名 |
| --- | --- | --- |
| **逐图可用** · [Wikimedia Commons 复用规则](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) | 文件页或 [imageinfo](https://www.mediawiki.org/wiki/API:Imageinfo) 查作者、来源、尺寸和许可，再核原页。自动访问按[基金会规则](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines)标识客户端和联系方式、服从限流，大规模另遵机器人规则。 | 优先权属清楚的公有领域或 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 文件。后者允许商业加工、再分发，保留作者、来源、许可链接及改动说明。BY-SA 改编件另须按相应版本同方式共享。人物、招牌作品等第三方权利另核。 |
| **待确认** · [Mapillary 影像说明](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) | [服务条款](https://www.mapillary.com/terms)与[开发接口](https://www.mapillary.com/developer/api-documentation)在本次公开访问中提示登录。尚未确认自动获取、配额、元数据许可及缓存条件，暂不抓取。 | 帮助页指向 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)，允许分享与改编照片。按图列标题、原图链接、用户名与主页、许可和改动，发布改编件须同方式共享。先核实服务条件和拟发布资产的许可兼容性。 |
| **本流程禁用** · [Google Maps Platform 条款 §3.2.3](https://cloud.google.com/maps-platform/terms) | 不调用 Street View 获取离线素材，不批量下载、缓存或转发全景和截图。 | 标准条款限制提取与基于其内容创建新内容。排除取色、立面标注、建模及训练验证。添加署名无法解除这些限制。 |
| **补缺方案** · 自摄或委托拍摄 | 按楼和朝向补拍，原片通过权利人直接交付，不依赖平台批量接口。尚无本项目授权样本。 | 留存作者及授权凭据，明确离线分析、商业改编、派生资产发行和署名方式。原图展示或再分发单独核对，授权未覆盖的用途不做。 |

**NYC-006 补充**　[逐面可用性与照片索引](nyc/coverage.md)记录 2026-12-22 实际核对的输入。除 Commons 外，新增两类来源。

- [KartaView 使用条款](https://kartaview.org/terms)（2025-06-17 版）将街景照片与三维空间数据按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 提供。按[官方接口说明](https://kartaview.org/doc/faq)查询局部公开照片，记录 id、sequenceId、sequenceIndex、shotDate、经纬度及 heading（度）。匹配后坐标与原值分列，仅取已模糊样图，本次不批量镜像。照片分析及改编分享按许可，保留作者、链接、许可和改动，改编件同方式共享。平台其他内容不随之授权。
- 经 [Openverse API](https://api.openverse.org/v1/) 的开放许可过滤器查找 Flickr 线索，遵守查询限流。逐张回原页核查作者和许可，不依据搜索摘要放行。按文件页取拍摄时间、尺寸和图像，机位缺失不填实测。所选 [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)、[CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0/) 均可分析、改编、分享，标明标题、作者、原页、许可和改动，后者改编件保持同方式共享。不批量抓取作者相册。

若发布裁剪或标注图，按对应版本履行署名与共享要求。本次仅登记建筑事实、分析数值与证据索引。游戏派生资产是否构成改编须按实际产物复核。

**NYC-006 验收边界**　锁定 20 栋后逐栋、逐朝向记录可见性、年代、许可和用途。旧照只能佐证相应时期。未获准或缺图的面记为未知，不能用屋顶或模板色充当实景。若无可用影像，阻塞 NYC-007 及依赖任务，几何和属性仍可独立核对。
