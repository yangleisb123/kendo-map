# 中国剑道地图 · KENDO MAP OF CHINA

全国剑道道场分布地图：省份下钻 → 城市 → 道馆详情（简介 / 地址 / 联系方式 / 训练时间）。
炫酷暗色霓虹风格，粒子背景 + ECharts 地图 + 涟漪道馆标记。

## 快速开始

```bash
# 任意静态服务器
python3 -m http.server 8080
# 或
npx serve .
```

打开 http://localhost:8080

> 需要 HTTP 服务（fetch 加载数据），直接双击 index.html 可能因 file:// 限制无法加载地图数据。

## 功能

- **全国视图**：34 个省级行政区，有道馆的省份按数量发光渐变（青色系），涟漪标记标出道馆位置
- **省份下钻**：点击省份（或侧栏省份列表）→ 显示该省各市分布；点击城市 → 道馆卡片列表
- **道馆详情**：简介、详细地址、电话（可点击拨号）、训练时间、公众号/社交渠道、高德地图导航链接、复制联系方式
- **搜索**：侧栏搜索框支持按道馆名 / 城市 / 省份 / 地址 / 简介模糊匹配
- **提交道馆**：右上角「提交道馆」按钮，数据存 localStorage（本地收藏）；正式入库请联系站长
- **面包屑**：全国 › 省份，随时返回上级

## 数据

- `js/data/dojos.json`：剑道馆数据（整理自公开网络信息：协会会员名单、官网、公众号、点评平台 POI，仅供参考，以道馆实际信息为准）
- 新增道馆：编辑 `js/data/dojos.json`，字段说明：

```json
{
  "name": "道馆名称", "english": "英文名",
  "province": "江苏", "city": "南京",
  "address": "详细地址", "phone": "电话",
  "hours": "训练时间", "social": "公众号/社交",
  "intro": "简介", "tags": ["标签"],
  "lat": 32.02, "lng": 118.81,       // 经纬度（用于地图标记）
  "featured": true,                   // 可选，特色道馆
  "source": "数据来源"
}
```

- 地图 GeoJSON：DataV GeoAtlas（`assets/geo/` 内置全国+主要省份，其余省份在线加载）

## 技术栈

纯静态站点（HTML + CSS + 原生 JS + ECharts 5），无构建步骤，可直接部署到 Cloudflare Pages / GitHub Pages / 任意静态托管。

## 部署（Cloudflare Pages）

```bash
npx wrangler pages deploy . --project-name=kendo-map
# 绑定自定义域名：Cloudflare Dashboard → Pages → kendo-map → 自定义域名 → kendoblog.com
```

## 目录结构

```
├── index.html          # 页面结构
├── css/style.css       # 暗色霓虹主题
├── js/app.js           # 地图下钻 + 交互逻辑
├── js/data/dojos.json  # 剑道馆数据
└── assets/geo/         # 内置地图 GeoJSON（全国 + 主要省份）
```

## 数据声明

剑道馆信息整理自公开渠道，可能存在滞后或误差（电话/地址以道场实际为准）。
本页面为爱好者整理的非商业项目，联系方式仅用于方便爱好者找到道场。

## 更新日志
- 2026-12-10: 接入 Cloudflare Pages Git 自动部署（生产分支 master），以后 push 即自动上线
