/* ============================================================
 * 中国剑道地图 · KENDO MAP OF CHINA
 * ECharts 中国地图下钻 + 道馆数据
 * ============================================================ */
"use strict";

/* ---------- 省市 adcode（DataV GeoAtlas） ---------- */
const PROVINCE_ADCODE = {
  "北京": 110000, "天津": 120000, "河北": 130000, "山西": 140000, "内蒙古": 150000,
  "辽宁": 210000, "吉林": 220000, "黑龙江": 230000, "上海": 310000, "江苏": 320000,
  "浙江": 330000, "安徽": 340000, "福建": 350000, "江西": 360000, "山东": 370000,
  "河南": 410000, "湖北": 420000, "湖南": 430000, "广东": 440000, "广西": 450000,
  "海南": 460000, "重庆": 500000, "四川": 510000, "贵州": 520000, "云南": 530000,
  "西藏": 540000, "陕西": 610000, "甘肃": 620000, "青海": 630000, "宁夏": 640000,
  "新疆": 650000, "台湾": 710000, "香港": 810000, "澳门": 820000
};
const MUNICIPALITIES = ["北京", "天津", "上海", "重庆"];

/* ---------- 全局状态 ---------- */
const state = {
  dojos: [],            // 全部道馆
  byProvince: {},       // province -> [dojo]
  level: "china",      // china | province
  currentProvince: null,
  geoCache: { china: null }, // adcode/full -> geojson
  chart: null,
  search: ""
};

const $ = (id) => document.getElementById(id);
const geoUrl = (adcode) => `https://geo.datav.aliyun.com/areas_v3/bound/${adcode}_full.json`;

/* ---------- ECharts CDN 兜底加载 ---------- */
const ECHARTS_CDNS = [
  "https://cdn.jsdelivr.net/npm/echarts@5.5.1/dist/echarts.min.js",
  "https://cdn.bootcdn.net/ajax/libs/echarts/5.5.1/echarts.min.js",
  "https://unpkg.com/echarts@5.5.1/dist/echarts.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/echarts/5.5.1/echarts.min.js"
];
function loadScript(urls) {
  return new Promise((resolve, reject) => {
    const tryNext = (i) => {
      if (i >= urls.length) return reject(new Error("所有 CDN 均加载失败"));
      const s = document.createElement("script");
      s.src = urls[i];
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); tryNext(i + 1); };
      document.head.appendChild(s);
    };
    tryNext(0);
  });
}

/* ---------- 粒子背景（飘落的「剣」字） ---------- */
function initParticles() {
  const cv = $("bg-particles"), ctx = cv.getContext("2d");
  let W, H, glyphs = [];
  const GLYPH = ["剣", "道", "剣道", "気", "礼", "和"];
  function resize() {
    W = cv.width = innerWidth; H = cv.height = innerHeight;
    const n = Math.min(26, Math.floor(W * H / 65000));
    glyphs = Array.from({ length: n }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      s: 12 + Math.random() * 26,
      v: 0.15 + Math.random() * 0.45,
      a: 0.04 + Math.random() * 0.07,
      g: GLYPH[(Math.random() * GLYPH.length) | 0],
      hue: Math.random() < 0.3 ? "gold" : "cyan"
    }));
  }
  resize(); addEventListener("resize", resize);
  (function tick() {
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (const p of glyphs) {
      p.y += p.v;
      if (p.y > H + 40) { p.y = -40; p.x = Math.random() * W; }
      ctx.font = `${p.s}px serif`;
      ctx.fillStyle = p.hue === "gold"
        ? `rgba(251,191,36,${p.a})`
        : `rgba(34,211,238,${p.a})`;
      ctx.fillText(p.g, p.x, p.y);
    }
    requestAnimationFrame(tick);
  })();
}

/* ---------- 数据装载 ---------- */
async function loadDojos() {
  try {
    const res = await fetch("js/data/dojos.json");
    if (res.ok) state.dojos = (await res.json()).dojos || [];
  } catch (e) { console.warn("官方数据加载失败", e); }
  // 本地提交的（localStorage）合并在前
  try {
    const local = JSON.parse(localStorage.getItem("kendo_local_dojos") || "[]");
    state.dojos = [...local, ...state.dojos];
  } catch (e) { /* ignore */ }
  state.dojos.forEach((d, i) => { d.id = d.id || `local-${i}`; d.local = !!d.local; });
  indexDojos();
}

function indexDojos() {
  state.byProvince = {};
  for (const d of state.dojos) {
    (state.byProvince[d.province] = state.byProvince[d.province] || []).push(d);
  }
}

/* ---------- 统计 ---------- */
function animateNum(el, target) {
  const t0 = performance.now(), dur = 1200;
  (function step(t) {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(target * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  })(t0);
}
function renderStats() {
  const provs = Object.keys(state.byProvince).length;
  const cities = new Set(state.dojos.map(d => d.city)).size;
  animateNum($("stat-dojos"), state.dojos.length);
  animateNum($("stat-provinces"), provs);
  animateNum($("stat-cities"), cities);
}

/* ---------- 地图 ---------- */
async function getGeo(adcode) {
  if (state.geoCache[adcode]) return state.geoCache[adcode];
  if (adcode === "china") {
    const res = await fetch("assets/geo/china.json");
    if (!res.ok) throw new Error("内置地图数据缺失");
    return (state.geoCache.china = await res.json());
  }
  // 省份地图：优先缓存/本地，失败则在线拉取
  const local = `assets/geo/${adcode}.json`;
  try {
    const res = await fetch(local);
    if (res.ok) return (state.geoCache[adcode] = await res.json());
  } catch (e) { /* fallthrough */ }
  const res = await fetch(geoUrl(adcode));
  if (!res.ok) throw new Error(`地图数据加载失败（${adcode}）`);
  return (state.geoCache[adcode] = await res.json());
}

function dojoPoints(dojos) {
  return dojos
    .filter(d => d.lat != null && d.lng != null)
    .map(d => ({ name: d.name, value: [d.lng, d.lat, 1], dojo: d }));
}

/* 按道馆数量计算区域颜色：越多越亮（深蓝 → 青） */
const COLOR_STOPS = [
  [0, [13, 24, 48]],     // #0d1830
  [1, [18, 52, 82]],     // #123452
  [3, [21, 94, 117]],    // #155e75
  [6, [34, 211, 238]]    // #22d3ee
];
function colorByCount(count) {
  if (count <= 0) return "#0a1122";
  let lo = COLOR_STOPS[0], hi = COLOR_STOPS[COLOR_STOPS.length - 1];
  for (let i = 0; i < COLOR_STOPS.length - 1; i++) {
    if (count >= COLOR_STOPS[i][0] && count <= COLOR_STOPS[i + 1][0]) {
      lo = COLOR_STOPS[i]; hi = COLOR_STOPS[i + 1]; break;
    }
  }
  const t = (count - lo[0]) / Math.max(1, hi[0] - lo[0]);
  const mix = lo[1].map((c, i) => Math.round(c + (hi[1][i] - c) * t));
  return `rgb(${mix.join(",")})`;
}

function baseMapOption(geoJson, mapName, regionData, dojos, levelLabel) {
  return {
    backgroundColor: "transparent",
    tooltip: {
      backgroundColor: "rgba(8,14,26,0.92)",
      borderColor: "rgba(34,211,238,0.4)",
      borderWidth: 1,
      textStyle: { color: "#e2e8f0", fontSize: 12 },
      formatter: (p) => {
        if (p.seriesType === "effectScatter" && p.data.dojo) {
          const d = p.data.dojo;
          return `<b style="color:#22d3ee">${d.name}</b><br/>${d.province} · ${d.city}<br/><span style="color:#8fa3bf">${d.address || "地址未公开"}</span>`;
        }
        const cnt = regionData[p.dataIndex] || 0;
        const extra = cnt > 0 ? `<br/><span style="color:#fbbf24">收录剑道馆 ${cnt} 家</span>` : `<br/><span style="color:#64748b">暂无收录</span>`;
        return `<b>${p.name}</b>${extra}`;
      }
    },
    geo: [{
      map: mapName,
      roam: true,
      layoutCenter: ["50%", "50%"],
      layoutSize: "118%",
      itemStyle: {
        areaColor: "#0d1830",
        borderColor: "rgba(94, 168, 224, 0.55)",
        borderWidth: 0.8,
        shadowColor: "rgba(34, 211, 238, 0.35)",
        shadowBlur: 18
      },
      emphasis: {
        label: { show: true, color: "#fff", fontSize: 13, fontWeight: 700 },
        itemStyle: {
          areaColor: "#155e75",
          borderColor: "#22d3ee",
          borderWidth: 1.6,
          shadowColor: "rgba(34, 211, 238, 0.8)",
          shadowBlur: 26
        }
      },
      select: { disabled: true },
      regions: regionData.map((r) => ({
        name: r.name,
        itemStyle: {
          areaColor: colorByCount(r.count),
          borderColor: r.count > 0 ? "rgba(34,211,238,0.5)" : "rgba(70,90,120,0.4)"
        }
      }))
    }],
    series: [{
      type: "effectScatter",
      coordinateSystem: "geo",
      data: dojoPoints(dojos),
      symbolSize: 11,
      rippleEffect: { period: 3.6, scale: 3.4, brushType: "stroke" },
      showEffectOn: "render",
      itemStyle: {
        color: "#22d3ee",
        shadowBlur: 12, shadowColor: "rgba(34,211,238,0.9)"
      },
      zlevel: 2
    }]
  };
}

function regionCounts(geoJson, dojos) {
  // 每个 region 的道馆数（省/市级名去掉“市/省”匹配）
  const counts = {};
  for (const f of geoJson.features) counts[f.properties.name] = 0;
  for (const d of dojos) {
    const names = Object.keys(counts);
    const hit = names.find(n => n === d.province + "省" || n === d.province + "市" ||
                                n === d.province || n === d.city + "市" || n === d.city);
    if (hit) counts[hit] = (counts[hit] || 0) + 1;
  }
  return geoJson.features.map(f => ({ name: f.properties.name, count: counts[f.properties.name] || 0 }));
}

async function renderMap(geoJson, mapName, dojos, levelLabel) {
  const regionData = regionCounts(geoJson, dojos);
  echarts.registerMap(mapName, geoJson);
  const opt = baseMapOption(geoJson, mapName, regionData, dojos, levelLabel);
  state.chart.setOption(opt, true);
  $("map-hint").textContent = levelLabel;
}

async function showChina() {
  state.level = "china"; state.currentProvince = null;
  renderBreadcrumb();
  renderProvinceList();
  const geo = await getGeo("china");
  await renderMap(geo, "china", state.dojos, "点击省份查看各市剑道馆分布");
}

async function showProvince(provName) {
  const adcode = PROVINCE_ADCODE[provName];
  if (!adcode) { toast("暂无该省地图数据"); return; }
  state.level = "province"; state.currentProvince = provName;
  renderBreadcrumb();
  renderCityList(provName);
  const dojos = state.byProvince[provName] || [];
  try {
    const geo = await getGeo(adcode);
    await renderMap(geo, `province_${adcode}`, dojos, `${provName} · 点击城市查看剑道馆`);
  } catch (e) {
    toast(e.message, true);
    // 兜底：仅展示侧栏列表
    $("map-hint").textContent = `${provName} · 地图加载失败，请在侧栏查看剑道馆`;
  }
}

/* ---------- 侧栏 ---------- */
function renderBreadcrumb() {
  const bc = $("breadcrumb");
  bc.innerHTML = "";
  const root = document.createElement("span");
  root.className = "crumb" + (state.level === "china" ? " current" : "");
  root.textContent = "全国";
  root.onclick = () => { if (state.level !== "china") showChina(); };
  bc.appendChild(root);
  if (state.currentProvince) {
    bc.appendChild(Object.assign(document.createElement("span"), { textContent: "›", className: "crumb-sep" }));
    const cur = document.createElement("span");
    cur.className = "crumb current";
    cur.textContent = state.currentProvince;
    bc.appendChild(cur);
  }
}

function renderProvinceList() {
  $("list-head").textContent = "省份列表 · 点击进入";
  const box = $("dojo-list");
  box.innerHTML = "";
  // 排序：有道馆的在前
  const provs = Object.keys(state.byProvince)
    .concat(Object.keys(PROVINCE_ADCODE).filter(p => !state.byProvince[p]))
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort((a, b) => (state.byProvince[b]?.length || 0) - (state.byProvince[a]?.length || 0));

  if (!provs.length) {
    box.innerHTML = `<div class="empty"><span class="big">🗺️</span>暂无收录数据<br>点击右上角「提交道馆」贡献数据</div>`;
    return;
  }
  for (const p of provs) {
    const cnt = (state.byProvince[p] || []).length;
    const row = document.createElement("button");
    row.className = "prov-row";
    row.innerHTML = `<span class="prov-name"><span class="kanji">剣</span>${p}</span>
      <span class="prov-count ${cnt ? "" : "zero"}">${cnt}</span>`;
    row.onclick = () => showProvince(p);
    box.appendChild(row);
  }
}

function renderCityList(provName) {
  $("list-head").textContent = `${provName} · 城市列表`;
  const box = $("dojo-list");
  box.innerHTML = "";
  const dojos = state.byProvince[provName] || [];
  if (!dojos.length) {
    box.innerHTML = `<div class="empty"><span class="big">📭</span>${provName} 暂无收录剑道馆<br>欢迎提交第一家！</div>`;
    return;
  }
  // 按城市分组
  const byCity = {};
  for (const d of dojos) (byCity[d.city] = byCity[d.city] || []).push(d);
  for (const city of Object.keys(byCity).sort((a, b) => byCity[b].length - byCity[a].length)) {
    const rows = byCity[city];
    const row = document.createElement("button");
    row.className = "prov-row city-row";
    row.innerHTML = `<span class="prov-name">${city}</span>
      <span class="prov-count">${rows.length}</span>`;
    row.onclick = () => renderDojoCards(rows, `${city} 的剑道馆`);
    box.appendChild(row);
  }
}

function renderDojoCards(dojos, head) {
  $("list-head").textContent = head;
  const box = $("dojo-list");
  box.innerHTML = "";
  if (!dojos.length) {
    box.innerHTML = `<div class="empty"><span class="big">🔍</span>未找到匹配的剑道馆</div>`;
    return;
  }
  for (const d of dojos) {
    const card = document.createElement("div");
    card.className = "dojo-card";
    card.innerHTML = `
      <h3>${escapeHtml(d.name)}${d.local ? '<span class="badge-new">本地提交</span>' : ""}</h3>
      <div class="d-loc">📍 ${escapeHtml(d.province)} · ${escapeHtml(d.city)}${d.address ? " · " + escapeHtml(d.address) : ""}</div>
      ${d.intro ? `<div class="d-intro">${escapeHtml(d.intro)}</div>` : ""}
      ${d.tags?.length ? `<div class="d-tags">${d.tags.map(t => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>` : ""}`;
    card.onclick = () => openModal(d);
    box.appendChild(card);
  }
}

function renderSearchResults(q) {
  const box = $("dojo-list");
  if (!q) { state.level === "china" ? renderProvinceList() : renderCityList(state.currentProvince); return; }
  $("list-head").textContent = `搜索「${q}」`;
  const hit = state.dojos.filter(d =>
    [d.name, d.province, d.city, d.address, d.intro].join(" ").toLowerCase().includes(q.toLowerCase()));
  renderDojoCards(hit, `找到 ${hit.length} 家剑道馆`);
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

/* ---------- 详情弹窗 ---------- */
function openModal(d) {
  $("m-name").textContent = d.name;
  $("m-loc").textContent = `${d.province} · ${d.city}`;
  $("m-kanji").textContent = (d.name || "剣").slice(0, 1);
  $("m-address").textContent = d.address || "未公开";
  $("m-phone").innerHTML = d.phone
    ? `<a href="tel:${escapeHtml(d.phone)}">${escapeHtml(d.phone)}</a>` : "未公开";
  $("m-hours").textContent = d.hours || "未公开";
  $("m-social").textContent = d.social || "未公开";
  $("m-intro").textContent = d.intro || "暂无简介";
  $("m-tags").innerHTML = (d.tags || []).map(t => `<span class="tag">${escapeHtml(t)}</span>`).join("");
  $("m-source").textContent = d.source ? `数据来源：${d.source}` : "";
  const mapLink = $("m-map-link");
  if (d.lat != null && d.lng != null) {
    mapLink.href = `https://uri.amap.com/marker?position=${d.lng},${d.lat}&name=${encodeURIComponent(d.name)}`;
    mapLink.style.display = "";
  } else { mapLink.style.display = "none"; }
  $("m-copy").onclick = () => {
    const text = [d.name, d.address, d.phone].filter(Boolean).join(" | ");
    navigator.clipboard?.writeText(text).then(() => toast("已复制：" + d.name)).catch(() => toast("复制失败", true));
  };
  $("modal-mask").hidden = false;
}
function closeModal() { $("modal-mask").hidden = true; }

/* ---------- 提交表单 ---------- */
function openForm() { $("form-mask").hidden = false; }
function closeForm() { $("form-mask").hidden = true; }
$("submit-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  const d = {
    name: f.name.value.trim(), province: f.province.value.trim(), city: f.city.value.trim(),
    address: f.address.value.trim(), phone: f.phone.value.trim(),
    intro: f.intro.value.trim(), local: true, tags: ["本地提交"]
  };
  if (!d.name || !d.province || !d.city) { toast("请填写名称、省份、城市", true); return; }
  const local = JSON.parse(localStorage.getItem("kendo_local_dojos") || "[]");
  local.push(d);
  localStorage.setItem("kendo_local_dojos", JSON.stringify(local));
  closeForm(); f.reset();
  loadDojos().then(() => { renderStats(); if (state.level === "china") renderProvinceList(); });
  toast(`已保存「${d.name}」到本地浏览器`);
});

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, isErr) {
  const t = $("toast");
  t.textContent = msg;
  t.className = "toast" + (isErr ? " err" : "");
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2600);
}

/* ---------- 事件绑定 ---------- */
function bindEvents() {
  $("search").addEventListener("input", (e) => renderSearchResults(e.target.value.trim()));
  $("modal-close").onclick = closeModal;
  $("form-close").onclick = closeForm;
  $("btn-submit").onclick = openForm;
  $("modal-mask").addEventListener("click", (e) => { if (e.target === $("modal-mask")) closeModal(); });
  $("form-mask").addEventListener("click", (e) => { if (e.target === $("form-mask")) closeForm(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeForm(); } });
  $("m-copy").addEventListener("click", () => {}); // 占位，openModal 中覆写
}

/* ---------- 启动 ---------- */
async function boot() {
  initParticles();
  bindEvents();
  await loadDojos();
  renderStats();
  try {
    await loadScript(ECHARTS_CDNS);
  } catch (e) {
    document.body.innerHTML = `<div style="padding:60px;text-align:center;color:#8fa3bf">
      <h2>地图组件加载失败</h2><p>请检查网络后刷新（本页面需要访问 CDN 加载 ECharts）。</p></div>`;
    return;
  }
  state.chart = echarts.init($("chart"), null, { renderer: "canvas" });
  // 地图区域点击 → 下钻
  state.chart.on("click", (params) => {
    if (params.seriesType === "geo" || params.componentType === "geo") {
      const name = params.name;
      if (state.level === "china") {
        const provName = name.replace(/省|市|自治区|壮族|回族|维吾尔|特别行政区/g, "").slice(0, 2) || name;
        if (PROVINCE_ADCODE[provName]) showProvince(provName);
        else toast(`「${name}」暂无地图数据`);
      } else {
        // 城市级：直接展示该市道馆卡片
        const dojos = (state.byProvince[state.currentProvince] || [])
          .filter(d => matchCity(d.city, name));
        if (dojos.length) renderDojoCards(dojos, `${name} 的剑道馆`);
        else toast(`「${name}」暂无收录剑道馆`);
      }
    }
  });
  addEventListener("resize", () => state.chart && state.chart.resize());
  await showChina();
}

/* 城市名匹配：南京市 / 南京 / 玄武区 */
function matchCity(city, featureName) {
  if (MUNICIPALITIES.includes(city)) return featureName.startsWith(city) || city.includes(featureName.slice(0, 2));
  return featureName.startsWith(city) || city.startsWith(featureName.replace(/市$/, ""));
}

boot();
