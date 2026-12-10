/* ============================================================
 * 中国剑道地图 · KENDO MAP OF CHINA
 * FIK（国際剣道連盟）× 全剣連（AJKF）设计语言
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

/* ---------- FIK × 全剣連 地图色板 ---------- */
const MAP_THEMES = {
  light: {
    emptyArea: "#eae7df",
    border: "#f5f3ed",
    activeBorder: "#ffffff",
    emphasisArea: "#262c5c",
    emphasisBorder: "#ffffff",
    emphasisLabel: "#ffffff",
    stops: [
      [1, [196, 203, 219]],  // 浅胜色
      [3, [120, 132, 166]],  // 中胜色
      [6, [55, 65, 110]],    // 浓胜色
      [12, [22, 26, 56]]     // 全剣連 胜色 #161a38
    ],
    marker: "#d6001c",         // 日之丸朱红
    markerFeatured: "#b39251", // FIK 金
    tooltipBg: "#ffffff",
    tooltipBorder: "#161a38",
    tooltipText: "#0c0901",
    tooltipSub: "#666666",
    tooltipAccent: "#b39251",
    tooltipCrimson: "#d6001c"
  },
  dark: {
    emptyArea: "#1b1a16",
    border: "rgba(179, 146, 81, 0.22)",
    activeBorder: "rgba(179, 146, 81, 0.45)",
    emphasisArea: "#b39251",
    emphasisBorder: "#ffffff",
    emphasisLabel: "#0c0901",
    stops: [
      [1, [38, 42, 68]],
      [3, [58, 67, 108]],
      [6, [95, 92, 112]],
      [12, [179, 146, 81]]
    ],
    marker: "#e60012",
    markerFeatured: "#e0be76",
    tooltipBg: "#171510",
    tooltipBorder: "#b39251",
    tooltipText: "#f2efe9",
    tooltipSub: "#a5a096",
    tooltipAccent: "#b39251",
    tooltipCrimson: "#e60012"
  }
};

/* ---------- 全局状态 ---------- */
const state = {
  stage: "light",
  dojos: [],
  byProvince: {},
  level: "china",
  currentProvince: null,
  currentCity: null,
  currentMapArgs: null,
  zoom: 1,
  geoCache: { china: null },
  chart: null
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

/* ---------- 画布底色切换 ---------- */
function applyStage(mode, persist = true) {
  state.stage = mode === "dark" ? "dark" : "light";
  document.documentElement.dataset.stage = state.stage;
  const label = $("theme-label");
  if (label) label.textContent = state.stage === "light" ? "墨黑画布" : "和纸画布";
  if (persist) {
    try { localStorage.setItem("kendo_stage_mode", state.stage); } catch (e) { /* ignore */ }
  }
  if (state.chart && state.currentMapArgs) {
    const { geoJson, mapName, dojos, levelLabel } = state.currentMapArgs;
    renderMap(geoJson, mapName, dojos, levelLabel);
  }
}

function initStage() {
  let saved = "light";
  try {
    const s = localStorage.getItem("kendo_stage_mode");
    if (s === "dark" || s === "light") saved = s;
  } catch (e) { /* ignore */ }
  applyStage(saved, false);
}

/* ---------- 数据装载 ---------- */
async function loadDojos() {
  try {
    const res = await fetch("js/data/dojos.json");
    if (res.ok) state.dojos = (await res.json()).dojos || [];
  } catch (e) { console.warn("官方数据加载失败", e); }

  try {
    const local = JSON.parse(localStorage.getItem("kendo_local_dojos") || "[]");
    state.dojos = [...local, ...state.dojos];
  } catch (e) { /* ignore */ }

  state.dojos.forEach((d, i) => {
    d.id = d.id || `dojo-${i}`;
    d.local = !!d.local;
  });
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
  const t0 = performance.now(), dur = 700;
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

/* ---------- 地图数据 ---------- */
async function getGeo(adcode) {
  if (state.geoCache[adcode]) return state.geoCache[adcode];
  if (adcode === "china") {
    const res = await fetch("assets/geo/china.json");
    if (!res.ok) throw new Error("内置地图数据缺失");
    return (state.geoCache.china = await res.json());
  }
  const local = `assets/geo/${adcode}.json`;
  try {
    const res = await fetch(local);
    if (res.ok) return (state.geoCache[adcode] = await res.json());
  } catch (e) { /* fallthrough */ }
  const res = await fetch(geoUrl(adcode));
  if (!res.ok) throw new Error(`地图数据加载失败（${adcode}）`);
  return (state.geoCache[adcode] = await res.json());
}

function dojoPoints(dojos, featuredOnly) {
  return dojos
    .filter(d => d.lat != null && d.lng != null && Boolean(d.featured) === featuredOnly)
    .map(d => ({ name: d.name, value: [d.lng, d.lat, 1], dojo: d }));
}

function colorByCount(count, palette) {
  if (count <= 0) return palette.emptyArea;
  const stops = palette.stops;
  if (count <= stops[0][0]) return `rgb(${stops[0][1].join(",")})`;
  let lo = stops[0], hi = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (count >= stops[i][0] && count <= stops[i + 1][0]) {
      lo = stops[i]; hi = stops[i + 1]; break;
    }
  }
  if (count >= hi[0]) return `rgb(${hi[1].join(",")})`;
  const t = (count - lo[0]) / Math.max(1, hi[0] - lo[0]);
  const mix = lo[1].map((c, i) => Math.round(c + (hi[1][i] - c) * t));
  return `rgb(${mix.join(",")})`;
}

function baseMapOption(geoJson, mapName, regionData, dojos) {
  const pal = MAP_THEMES[state.stage];
  const countMap = new Map(regionData.map(r => [r.name, r.count]));

  return {
    backgroundColor: "transparent",
    tooltip: {
      trigger: "item",
      confine: true,
      backgroundColor: pal.tooltipBg,
      borderColor: pal.tooltipBorder,
      borderWidth: 1,
      padding: [10, 14],
      extraCssText: "border-radius:0;box-shadow:2px 4px 12px rgba(0,0,0,0.14);",
      textStyle: {
        color: pal.tooltipText,
        fontSize: 12,
        fontFamily: "'Source Han Serif SC','Noto Serif SC','Songti SC',serif"
      },
      formatter: (p) => {
        if ((p.seriesType === "effectScatter" || p.seriesType === "scatter") && p.data?.dojo) {
          const d = p.data.dojo;
          const badge = d.featured
            ? `<span style="display:inline-block;margin-left:6px;padding:0 5px;font-size:10px;color:#fff;background:${pal.tooltipCrimson};">推荐</span>`
            : "";
          return `<div style="max-width:240px;white-space:normal;line-height:1.55;">
            <div style="font-size:11px;font-style:italic;font-weight:700;color:${pal.tooltipAccent};letter-spacing:0.06em;margin-bottom:2px;">${escapeHtml(d.province)} · ${escapeHtml(d.city)}${badge}</div>
            <div style="font-weight:700;font-size:13.5px;color:${pal.tooltipText};margin-bottom:3px;">${escapeHtml(d.name)}</div>
            <div style="font-family:sans-serif;font-size:11.5px;color:${pal.tooltipSub};">${escapeHtml(d.address || "点击查看详情")}</div>
          </div>`;
        }
        const cnt = countMap.get(p.name) || 0;
        const extra = cnt > 0
          ? `<div style="margin-top:3px;font-size:12px;color:${pal.tooltipAccent};font-weight:700;">收录剑道馆 ${cnt} 家</div>`
          : `<div style="margin-top:3px;font-size:11.5px;color:${pal.tooltipSub};">暂无收录</div>`;
        return `<div style="line-height:1.4;"><div style="font-weight:700;font-size:13px;">${escapeHtml(p.name)}</div>${extra}</div>`;
      }
    },
    geo: [{
      map: mapName,
      roam: true,
      zoom: state.zoom,
      scaleLimit: { min: 0.85, max: 6 },
      layoutCenter: ["50%", "50%"],
      layoutSize: state.level === "china" ? "115%" : "84%",
      itemStyle: {
        areaColor: pal.emptyArea,
        borderColor: pal.border,
        borderWidth: 1
      },
      emphasis: {
        label: {
          show: true,
          color: pal.emphasisLabel,
          fontSize: 12,
          fontWeight: 700,
          fontFamily: "'Source Han Serif SC','Noto Serif SC','Songti SC',serif"
        },
        itemStyle: {
          areaColor: pal.emphasisArea,
          borderColor: pal.emphasisBorder,
          borderWidth: 1.4
        }
      },
      select: { disabled: true },
      regions: regionData.map((r) => ({
        name: r.name,
        itemStyle: {
          areaColor: colorByCount(r.count, pal),
          borderColor: r.count > 0 ? pal.activeBorder : pal.border
        }
      }))
    }],
    series: [
      {
        name: "剑道馆",
        type: "scatter",
        coordinateSystem: "geo",
        data: dojoPoints(dojos, false),
        symbolSize: state.level === "china" ? 8 : 11,
        itemStyle: {
          color: pal.marker,
          borderColor: "#ffffff",
          borderWidth: 1.5
        },
        emphasis: { scale: 1.5 },
        zlevel: 2
      },
      {
        name: "推荐道场",
        type: "effectScatter",
        coordinateSystem: "geo",
        data: dojoPoints(dojos, true),
        symbolSize: state.level === "china" ? 10 : 13,
        rippleEffect: {
          period: 4.2,
          scale: 2.8,
          brushType: "stroke"
        },
        showEffectOn: "render",
        itemStyle: {
          color: pal.markerFeatured,
          borderColor: "#ffffff",
          borderWidth: 1.5
        },
        emphasis: { scale: 1.35 },
        zlevel: 3
      }
    ]
  };
}

function regionCounts(geoJson, dojos) {
  const counts = {};
  for (const f of geoJson.features) counts[f.properties.name] = 0;
  const names = Object.keys(counts);
  for (const d of dojos) {
    let hit;
    if (state.level === "china") {
      hit = names.find(n =>
        n === d.province ||
        n === d.province + "省" ||
        n === d.province + "市" ||
        n.startsWith(d.province)
      );
    } else {
      hit = names.find(n =>
        n === d.city + "市" ||
        n === d.city ||
        matchCity(d.city, n)
      );
    }
    if (hit) counts[hit] = (counts[hit] || 0) + 1;
  }
  return geoJson.features.map(f => ({
    name: f.properties.name,
    count: counts[f.properties.name] || 0
  }));
}

async function renderMap(geoJson, mapName, dojos, levelLabel) {
  state.currentMapArgs = { geoJson, mapName, dojos, levelLabel };
  const regionData = regionCounts(geoJson, dojos);
  echarts.registerMap(mapName, geoJson);
  const opt = baseMapOption(geoJson, mapName, regionData, dojos);
  state.chart.setOption(opt, true);
  $("map-hint").textContent = levelLabel;
  $("btn-back-china").hidden = state.level === "china";

  if (state.currentProvince) {
    const cnt = (state.byProvince[state.currentProvince] || []).length;
    $("map-region-name").textContent = `${state.currentProvince.slice(0, 2)}道場`;
    $("map-region-count").textContent = `${state.currentProvince} · 收录 ${cnt} 家`;
  } else {
    $("map-region-name").textContent = "全国道場";
    $("map-region-count").textContent = `全国总览 · ${state.dojos.length} 家`;
  }
}

async function showChina() {
  state.level = "china";
  state.currentProvince = null;
  state.currentCity = null;
  state.zoom = 1;
  clearSearchInput(false);
  renderBreadcrumb();
  renderProvinceList();
  const geo = await getGeo("china");
  await renderMap(geo, "china", state.dojos, "点击省份下钻 · 点击标点查看道场详情");
}

async function showProvince(provName) {
  const adcode = PROVINCE_ADCODE[provName];
  if (!adcode) { toast("暂无该省地图数据"); return; }
  state.level = "province";
  state.currentProvince = provName;
  state.currentCity = null;
  state.zoom = 1;
  clearSearchInput(false);
  renderBreadcrumb();
  renderCityList(provName);
  const dojos = state.byProvince[provName] || [];
  try {
    const geo = await getGeo(adcode);
    await renderMap(geo, `province_${adcode}`, dojos, `${provName} · 点击城市或标点查看道场`);
  } catch (e) {
    toast(e.message, true);
    $("btn-back-china").hidden = false;
    $("map-region-name").textContent = `${provName.slice(0, 2)}道場`;
    $("map-region-count").textContent = `${provName} · 收录 ${dojos.length} 家`;
    $("map-hint").textContent = `${provName} · 地图加载失败，请在左侧名录查看`;
  }
}

/* ---------- 左侧名录 ---------- */
const HEX_ARROW = `<span class="hex-arrow" aria-hidden="true"><svg viewBox="0 0 18 18" fill="none"><polygon points="9,1.5 15.8,5.2 15.8,12.8 9,16.5 2.2,12.8 2.2,5.2" stroke="currentColor" stroke-width="1.1"/><path d="M7.5 6.2L10.8 9 7.5 11.8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;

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
    const prov = document.createElement("span");
    prov.className = "crumb" + (!state.currentCity ? " current" : "");
    prov.textContent = state.currentProvince;
    prov.onclick = () => {
      if (state.currentCity) {
        state.currentCity = null;
        renderBreadcrumb();
        renderCityList(state.currentProvince);
      }
    };
    bc.appendChild(prov);
  }

  if (state.currentCity) {
    bc.appendChild(Object.assign(document.createElement("span"), { textContent: "›", className: "crumb-sep" }));
    const city = document.createElement("span");
    city.className = "crumb current";
    city.textContent = state.currentCity;
    bc.appendChild(city);
  }
}

function setListHeader(title, sub = "") {
  $("list-head").textContent = title;
  $("list-sub").textContent = sub;
}

function renderProvinceList() {
  const provs = Object.keys(state.byProvince)
    .concat(Object.keys(PROVINCE_ADCODE).filter(p => !state.byProvince[p]))
    .filter((v, i, a) => a.indexOf(v) === i)
    .sort((a, b) => (state.byProvince[b]?.length || 0) - (state.byProvince[a]?.length || 0));

  setListHeader("省份名录", `${Object.keys(state.byProvince).length} / ${provs.length}`);

  const box = $("dojo-list");
  box.innerHTML = "";
  if (!provs.length) {
    box.innerHTML = `<div class="empty">暂无收录数据<br>请点击下方「提交道馆」贡献信息</div>`;
    return;
  }

  for (const p of provs) {
    const cnt = (state.byProvince[p] || []).length;
    const row = document.createElement("button");
    row.type = "button";
    row.className = `prov-row ${cnt ? "has-dojo" : "is-empty"}`;
    row.innerHTML = `
      <span class="prov-name">
        <span class="prov-mark" aria-hidden="true"></span>
        <span>${escapeHtml(p)}</span>
      </span>
      <span class="prov-meta">
        <span class="prov-count ${cnt ? "" : "zero"}">${cnt}</span>
        ${HEX_ARROW}
      </span>`;
    row.onclick = () => showProvince(p);
    box.appendChild(row);
  }
}

function renderCityList(provName) {
  const dojos = state.byProvince[provName] || [];
  const box = $("dojo-list");
  box.innerHTML = "";

  if (!dojos.length) {
    setListHeader(`${provName} · 城市`, "0 家");
    box.innerHTML = `<div class="empty">${escapeHtml(provName)} 暂无收录剑道馆<br>欢迎点击下方提交第一家道场</div>`;
    return;
  }

  const byCity = {};
  for (const d of dojos) (byCity[d.city] = byCity[d.city] || []).push(d);
  const cities = Object.keys(byCity).sort((a, b) => byCity[b].length - byCity[a].length);

  if (cities.length === 1) {
    state.currentCity = cities[0];
    renderBreadcrumb();
    renderDojoCards(byCity[cities[0]], `${cities[0]} · 道场名录`);
    return;
  }

  setListHeader(`${provName} · 城市`, `${dojos.length} 家`);
  for (const city of cities) {
    const rows = byCity[city];
    const row = document.createElement("button");
    row.type = "button";
    row.className = "prov-row has-dojo";
    row.innerHTML = `
      <span class="prov-name">
        <span class="prov-mark" aria-hidden="true"></span>
        <span>${escapeHtml(city)}</span>
      </span>
      <span class="prov-meta">
        <span class="prov-count">${rows.length}</span>
        ${HEX_ARROW}
      </span>`;
    row.onclick = () => {
      state.currentCity = city;
      renderBreadcrumb();
      renderDojoCards(rows, `${city} · 道场名录`);
    };
    box.appendChild(row);
  }
}

function renderDojoCards(dojos, head) {
  setListHeader(head, `${dojos.length} 家`);
  const box = $("dojo-list");
  box.innerHTML = "";
  if (!dojos.length) {
    box.innerHTML = `<div class="empty">未找到匹配的剑道馆</div>`;
    return;
  }

  for (const d of dojos) {
    const card = document.createElement("div");
    card.className = "dojo-card";
    const ribbon = d.local
      ? `<span class="dojo-ribbon local">本地</span>`
      : (d.featured ? `<span class="dojo-ribbon">推荐</span>` : "");
    card.innerHTML = `
      <div class="dojo-card-top">
        <span class="dojo-card-cat">${escapeHtml(d.province)} · ${escapeHtml(d.city)}</span>
        ${ribbon}
      </div>
      <div class="dojo-card-body">
        <h3>${escapeHtml(d.name)}</h3>
        ${d.address ? `<div class="d-loc">${escapeHtml(d.address)}</div>` : ""}
        ${d.intro ? `<div class="d-intro">${escapeHtml(d.intro)}</div>` : ""}
        ${d.tags?.length ? `<div class="d-tags">${d.tags.slice(0, 3).map((t, idx) => `<span class="tag ${idx > 0 ? "tag-muted" : ""}">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
      </div>`;
    card.onclick = () => openModal(d);
    box.appendChild(card);
  }
}

function renderSearchResults(q) {
  $("search-clear").hidden = !q;
  if (!q) {
    if (state.level === "china") renderProvinceList();
    else if (state.currentCity) {
      const rows = (state.byProvince[state.currentProvince] || []).filter(d => d.city === state.currentCity);
      renderDojoCards(rows, `${state.currentCity} · 道场名录`);
    } else {
      renderCityList(state.currentProvince);
    }
    return;
  }
  const lower = q.toLowerCase();
  const hit = state.dojos.filter(d =>
    [d.name, d.english, d.province, d.city, d.address, d.intro, (d.tags || []).join(" ")]
      .join(" ")
      .toLowerCase()
      .includes(lower)
  );
  renderDojoCards(hit, `检索「${q}」`);
}

function clearSearchInput(triggerRender = true) {
  const input = $("search");
  if (input.value) input.value = "";
  $("search-clear").hidden = true;
  if (triggerRender) renderSearchResults("");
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
  $("m-featured").hidden = !d.featured;

  const enEl = $("m-en");
  if (d.english) {
    enEl.textContent = d.english;
    enEl.hidden = false;
  } else {
    enEl.hidden = true;
  }

  $("m-address").textContent = d.address || "未公开";
  $("m-phone").innerHTML = d.phone
    ? `<a href="tel:${escapeHtml(d.phone.replace(/[^\d+\-]/g, ""))}">${escapeHtml(d.phone)}</a>`
    : "未公开";
  $("m-hours").textContent = d.hours || "未公开";
  $("m-social").textContent = d.social || "未公开";
  $("m-intro").textContent = d.intro || "暂无道场简介";
  $("m-tags").innerHTML = (d.tags || []).map((t, i) => `<span class="tag ${i > 0 ? "tag-muted" : ""}">${escapeHtml(t)}</span>`).join("");
  $("m-source").textContent = d.source ? `信息来源：${d.source}` : "";

  const mapLink = $("m-map-link");
  if (d.lat != null && d.lng != null) {
    mapLink.href = `https://uri.amap.com/marker?position=${d.lng},${d.lat}&name=${encodeURIComponent(d.name)}`;
    mapLink.style.display = "";
  } else {
    mapLink.style.display = "none";
  }

  $("m-copy").onclick = () => {
    const text = [d.name, d.address, d.phone].filter(Boolean).join(" | ");
    navigator.clipboard?.writeText(text)
      .then(() => toast("已复制联系信息：" + d.name))
      .catch(() => toast("复制失败，请手动选取", true));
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
    name: f.name.value.trim(),
    province: f.province.value.trim(),
    city: f.city.value.trim(),
    address: f.address.value.trim(),
    phone: f.phone.value.trim(),
    intro: f.intro.value.trim(),
    local: true,
    tags: ["本地提交"]
  };
  if (!d.name || !d.province || !d.city) {
    toast("请填写道馆名称、省份与城市", true);
    return;
  }
  const local = JSON.parse(localStorage.getItem("kendo_local_dojos") || "[]");
  local.push(d);
  localStorage.setItem("kendo_local_dojos", JSON.stringify(local));
  closeForm();
  f.reset();
  loadDojos().then(() => {
    renderStats();
    if (state.level === "china") showChina();
    else showProvince(state.currentProvince);
  });
  toast(`已保存「${d.name}」到本地名录`);
});

/* ---------- 地图缩放控制 ---------- */
function adjustZoom(delta) {
  if (!state.chart) return;
  const opt = state.chart.getOption();
  const cur = opt?.geo?.[0]?.zoom || state.zoom || 1;
  const next = Math.min(6, Math.max(0.85, Number((cur * delta).toFixed(2))));
  state.zoom = next;
  state.chart.setOption({ geo: [{ zoom: next }] });
}

function resetZoom() {
  if (!state.chart) return;
  state.zoom = 1;
  state.chart.setOption({ geo: [{ zoom: 1, center: null }] });
}

/* ---------- Toast ---------- */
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
  $("search-clear").onclick = () => { clearSearchInput(true); $("search").focus(); };
  $("btn-theme").onclick = () => applyStage(state.stage === "light" ? "dark" : "light");
  $("btn-back-china").onclick = () => showChina();
  $("btn-zoom-in").onclick = () => adjustZoom(1.28);
  $("btn-zoom-out").onclick = () => adjustZoom(0.78);
  $("btn-zoom-reset").onclick = () => resetZoom();
  $("modal-close").onclick = closeModal;
  $("form-close").onclick = closeForm;
  $("btn-submit").onclick = openForm;
  $("modal-mask").addEventListener("click", (e) => { if (e.target === $("modal-mask")) closeModal(); });
  $("form-mask").addEventListener("click", (e) => { if (e.target === $("form-mask")) closeForm(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeForm(); } });
}

/* ---------- 城市名匹配 ---------- */
function matchCity(city, featureName) {
  if (!city || !featureName) return false;
  if (MUNICIPALITIES.includes(city)) {
    return featureName.startsWith(city) || city.includes(featureName.slice(0, 2));
  }
  return featureName.startsWith(city) || city.startsWith(featureName.replace(/市$/, ""));
}

/* ---------- 启动 ---------- */
async function boot() {
  initStage();
  bindEvents();
  await loadDojos();
  renderStats();
  try {
    await loadScript(ECHARTS_CDNS);
  } catch (e) {
    $("chart").innerHTML = `<div style="display:flex;align-items:center;justify-content:center;height:100%;padding:40px;text-align:center;color:var(--stage-ink-3)">
      <div><h2 style="font-family:var(--font-serif);color:var(--stage-ink);margin-bottom:8px;">地图组件加载失败</h2><p>请检查网络连接后刷新页面（需从 CDN 加载 ECharts）。</p></div></div>`;
    return;
  }

  state.chart = echarts.init($("chart"), null, { renderer: "canvas" });

  state.chart.on("click", (params) => {
    if ((params.seriesType === "scatter" || params.seriesType === "effectScatter") && params.data?.dojo) {
      openModal(params.data.dojo);
      return;
    }
    if (params.seriesType === "geo" || params.componentType === "geo") {
      const name = params.name;
      if (state.level === "china") {
        const provName = name.replace(/省|市|自治区|壮族|回族|维吾尔|特别行政区/g, "").slice(0, 3);
        const match = PROVINCE_ADCODE[provName]
          ? provName
          : Object.keys(PROVINCE_ADCODE).find(k => name.startsWith(k));
        if (match && PROVINCE_ADCODE[match]) showProvince(match);
        else toast(`「${name}」暂无地图数据`);
      } else {
        const dojos = (state.byProvince[state.currentProvince] || [])
          .filter(d => matchCity(d.city, name));
        if (dojos.length) {
          state.currentCity = dojos[0].city;
          renderBreadcrumb();
          renderDojoCards(dojos, `${dojos[0].city} · 道场名录`);
        } else {
          toast(`「${name}」暂无收录剑道馆`);
        }
      }
    }
  });

  addEventListener("resize", () => state.chart && state.chart.resize());
  await showChina();
}

boot();
