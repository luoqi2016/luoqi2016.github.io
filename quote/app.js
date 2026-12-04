/* 起点 · 家庭医疗险方案生成器 */
const M = window.MASTER;

/* 合并续保费率补充库（renew-extra.js）：只补缺失的计划，覆盖原版已提取的条目 */
if (window.RENEWAL && window.RENEWAL_EXTRA) {
  Object.keys(window.RENEWAL_EXTRA).forEach((k) => {
    const src = window.RENEWAL_EXTRA[k];
    const dst = window.RENEWAL[k];
    if (!dst) { window.RENEWAL[k] = src; return; }
    dst.rr = dst.rr || {};
    Object.keys(src.rr || {}).forEach((vid) => {
      if (!dst.rr[vid]) dst.rr[vid] = src.rr[vid];
    });
    if (!dst.ns && src.ns) dst.ns = src.ns;
  });
}

const PRODUCTS = M.products;
const ROWS = M.rowsOrder;
const CATS = M.categories;
/* 报价护栏 / 可选附加责任 / 儿童单独投保费率（extra.js） */
const RULES = window.PLAN_RULES || {};
const ADDONS = window.PLAN_ADDONS || {};
const SCHILD = window.SINGLE_CHILD || {};
const SCHILD_R = window.SINGLE_CHILD_RENEW || {};
const pathLabel = (p) => (p && p.priceScopeLabel ? p.priceScopeLabel : '');
const psTag = (p) => (pathLabel(p) ? '<span class="pscope">' + esc(pathLabel(p)) + '</span>' : '');
const $ = (s) => document.querySelector(s);
const money = (n) => {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return '¥' + v.toLocaleString('zh-CN', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const THEMES = [
  { id: 'jade', name: '墨玉', v: {} },
  { id: 'sand', name: '宣纸', v: { '--topbg': '#3A3229', '--topfg': '#F6EFDF', '--ivory': '#F7F3E9', '--gold': '#B08A4A', '--topacc': '#D8BE86' } },
  { id: 'night', name: '夜阑', v: { '--topbg': '#1B2430', '--topfg': '#EDF1F6', '--ivory': '#F2F4F7', '--gold': '#C2A15C', '--topacc': '#CFB57E', '--red': '#A6432F', '--green': '#2C5A57' } },
  { id: 'celadon', name: '青瓷', v: { '--topbg': '#25403A', '--topfg': '#EAF2EC', '--ivory': '#F2F5F0', '--gold': '#9DB08F', '--topacc': '#C7D8B9', '--red': '#A24A3C', '--green': '#2F5A46' } },
  { id: 'ink', name: '素墨', v: { '--topbg': '#22252B', '--topfg': '#ECEFF3', '--ivory': '#F4F4F2', '--gold': '#8E959E', '--topacc': '#C9CFD6', '--red': '#8E3A2E', '--green': '#3A5A50' } },
  { id: 'wine', name: '绛雪', v: { '--topbg': '#2E2029', '--topfg': '#F7EBEF', '--ivory': '#F8F2F0', '--gold': '#C39A76', '--topacc': '#DDBFA4', '--red': '#A43A44', '--green': '#3D5A4B' } }
];

/* ---------------- state ---------------- */
const KEY = 'qidian_plan_v1';
const uid = () => Math.random().toString(36).slice(2, 8);
let S = load();

function blank() {
  return {
    sign: { org: '', name: '', contact: '' },
    members: [
      { id: uid(), name: '本人', age: 40, gender: '女', social: '有社保', b30: true },
      { id: uid(), name: '配偶', age: 40, gender: '男', social: '有社保', b30: true }
    ],
    plans: [{}, {}],
    adds: {},
    samepol: true,
    theme: 'jade',
    tab: 'plan',
    exp: { layout: 'phone', tpl: 'classic', pal: 0, view: 'each', rows: ROWS.slice(), expand: true, renew: 0, reason: '', hosp: true, exam: true, auth: true, edit: false, edits: {} },
    libCat: '全部',
    libTags: [],
    libQ: ''
  };
}
function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY));
    if (!raw || !raw.members) return blank();
    raw.exp = raw.exp || {};
    /* 一次性迁移：老草稿默认打开「每格展开两行全文」（主行+小字标注），与原版观感一致 */
    if (raw.exp.detailMigrated !== true) { raw.exp.expand = true; raw.exp.detailMigrated = true; }
    /* 一次性迁移：数据 2026.10.14.186 起新增「进口药·超适应症」等行，重置选中行；旧模板名换新 */
    if (raw.exp.rowsMigrated !== 'v186') { raw.exp.rows = ROWS.slice(); raw.exp.rowsMigrated = 'v186'; }
    if (raw.exp.tpl === 'dark') raw.exp.tpl = 'gilded';
    if (raw.exp.tpl === 'table') raw.exp.tpl = 'pro';
    if (raw.exp.pal == null) raw.exp.pal = 0;
    /* 老草稿补默认值：0 岁「已满 30 天」默认算已满（原版同口径），加油包勾选表默认空 */
    (raw.members || []).forEach((m) => { if (m.b30 === undefined) m.b30 = true; });
    if (!raw.adds) raw.adds = {};
    return Object.assign(blank(), raw, { exp: Object.assign(blank().exp, raw.exp) });
  } catch (e) { return blank(); }
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

/* ---------------- engine ---------------- */
const prodOf = (pid) => PRODUCTS.find((p) => p.key === pid) || null;
function resolve(pid, vid) {
  const p = prodOf(pid); if (!p) return null;
  let v = {};
  if (p.plans && p.plans.length) { v = (vid && p.plans.find((x) => x.vid === vid)) || p.plans[0]; }
  const m = Object.assign({}, p, v);
  /* 计划级年龄上限：费率表到哪一年就以哪一年为界（如平安 e生保全家保「标准版」只到 70 岁，易保版到 80 岁） */
  const bands = Object.keys(v.rates || {});
  if (bands.length && Array.isArray(p.ageLimit)) {
    let maxB = 0;
    bands.forEach((k) => { const b = Number(String(k).split('-')[1] || String(k).split('-')[0]); if (!isNaN(b)) maxB = Math.max(maxB, b); });
    if (maxB && maxB < p.ageLimit[1]) m.ageLimit = [p.ageLimit[0], maxB];
  }
  m.fullName = p.short + (v.vname ? '（' + v.vname + '）' : '');
  m.varName = v.vname || '';
  return m;
}
function bandRate(tbl, age) {
  if (!tbl) return null;
  for (const k in tbl) { const a = k.split('-').map(Number); if (age >= a[0] && age <= a[1]) return tbl[k]; }
  return null;
}
function rateFor(m, age, social) {
  if (!m) return null;
  let tbl = m.rates;
  if (social === '无社保') tbl = (m.nsPolicy === 'same' ? m.rates : (m.rates_ns || m.rates));
  return bandRate(tbl, age);
}
const canInsure = (p, age) => age >= p.ageLimit[0] && age <= p.ageLimit[1];
function discOf(p, n) {
  if (!p || !p.discount || !n) return 1;
  let best = 1;
  for (const k in p.discount) if (n >= Number(k)) best = p.discount[k];
  return best;
}
const memOf = (id) => S.members.find((m) => m.id === id);

/* 同一方案里选了同一产品的人（用于家庭折扣、儿童单独投保、仅个人单的判断） */
function peersOf(pi, pid) {
  return S.members.filter((mm) => {
    const x = S.plans[pi] && S.plans[pi][mm.id];
    return x && (!pid || x.pid === pid);
  });
}
function childAlone(mem, pi, pid) {
  if ((Number(mem.age) || 0) >= 18) return false;
  return !peersOf(pi, pid).some((mm) => (Number(mm.age) || 0) >= 18);
}

/* 取价：先过报价护栏，再算家庭折扣；失败返回 {msg}（客户看到为什么不出数） */
function priceOf(mid, pi) {
  const it = S.plans[pi] && S.plans[pi][mid]; if (!it) return null;
  const mem = memOf(mid); if (!mem) return null;
  const m = resolve(it.pid, it.vid); if (!m) return null;
  const age = Number(mem.age) || 0;
  const R = RULES[m.key] || {};
  const peersSame = peersOf(pi, it.pid);
  const alone = childAlone(mem, pi, it.pid);

  /* 计划级年龄上限（费率表到哪一年就以哪一年为界） */
  if (age < m.ageLimit[0] || age > m.ageLimit[1])
    return { msg: '超出本计划投保年龄（' + m.ageLimit[0] + '–' + m.ageLimit[1] + ' 岁）' };

  /* 0 岁需确认满 30 天（原版同口径：默认算已满，28／29 天自己取消勾选） */
  if (age === 0 && mem.b30 === false) return { msg: '0 岁需先确认已满 30 天 · 28／29 天请人工核价' };
  /* 仅个人单报价的产品（新燕宝、金医保3号主险） */
  if (R.quoteScope && /^single/.test(R.quoteScope) && peersSame.length > 1)
    return { msg: R.singleQuoteMessage || '本产品仅个人单报价，不支持多人同时投保' };
  /* 儿童单独投保最低年龄（如京东安联卓越全球 7 岁） */
  if (alone && R.childAloneMinAge && age < R.childAloneMinAge)
    return { msg: '儿童单独投保需成人同时投保（' + R.childAloneMinAge + ' 岁起可单独投）' };
  /* MSH 家庭单：须同计划同免赔额；0 岁不报价；6 岁以下不可单独投保 */
  if (m.discGroup === 'msh') {
    if (peersSame.length > 1) {
      const vs = [...new Set(peersSame.map((mm) => { const x = S.plans[pi][mm.id]; return x.pid + ':' + (x.vid || ''); }))];
      if (vs.length > 1) return { msg: '家庭单须选相同计划与相同免赔额 · 本组合不报价' };
    }
    if (age === 0) return { msg: '0 岁投保须按计划核月龄与家庭关系 · 本版不报价' };
    if (age < 6 && peersSame.length === 1) return { msg: '6 岁以下不可单独投保 · 需家庭成员共同投保' };
  }

  /* 儿童单独投保：产品库有独立费率就按独立费率取（成人表的儿童档会低约三成） */
  let base = null, childRate = false;
  if (alone && SCHILD[m.key] && SCHILD[m.key][it.vid] && SCHILD[m.key][it.vid][String(age)] != null) {
    base = SCHILD[m.key][it.vid][String(age)];
    childRate = true;
  }
  if (base == null) base = rateFor(m, age, mem.social);
  if (base == null) {
    if (mem.social === '无社保' && m.nsPolicy !== 'same' && !m.rates_ns) return { msg: '本产品不支持无社保身份投保' };
    return { msg: '该年龄段费率待核对' };
  }

  let n = 1;
  if (S.samepol && m.discGroup) {
    n = peersSame.filter((mm) => {
      const x = S.plans[pi][mm.id]; const mm2 = resolve(x.pid, x.vid);
      return mm2 && mm2.discGroup === m.discGroup && rateFor(mm2, Number(mm.age) || 0, mm.social) != null;
    }).length;
  }
  let famMsg = null;
  /* 家庭折扣须全家同一计划（馨选无忧2026）：计划不一致按基准保费，不静默打折 */
  if (R.familyDiscountSamePlan && peersSame.length > 1) {
    const vs = [...new Set(peersSame.map((mm) => { const x = S.plans[pi][mm.id]; return x.vid || ''; }))];
    if (vs.length > 1) famMsg = R.familyDiscountSamePlanMessage || '家庭折扣须全家同一计划及免赔额 · 本组合按基准保费，未打家庭折扣';
  }
  const d = famMsg ? 1 : discOf(m, n);
  /* 折后按人取整到元、折后恰为半元不报价（北极星） */
  if (d < 1 && R.familyDiscountRounding === 'per-person-yuan') {
    const q = Math.round(base * 100) * Math.round(d * 100);
    if (q % 10000 === 5000) return { base, disc: d, msg: R.familyDiscountRoundingHalfMessage || '折后恰为半元 · 取整规则未核，本组合不报价' };
    return { base, disc: d, price: Math.round(q / 10000), famMsg, childRate };
  }
  const prec = R.moneyPrecision === 2 ? 100 : 10;
  return { base, disc: d, price: Math.round(base * d * prec) / prec, famMsg, childRate };
}
/* ---------------- 可选附加责任（加油包） ----------------
   口径同官方：加油包不参与家庭折扣，主险合计照旧，勾选的加油包按原价另算一行。
   只有官方给了数字的才让勾；「不适用」或该年龄没录的只显示、不给勾，绝不按 0 算。 */
const addKey = (mid, pi, name) => mid + '|' + pi + '|' + name;
function addonRate(series, age, social, gender) {
  const keys = Object.keys(series || {});
  if (!keys.length) return undefined;
  let line = null;
  if (series['有社保'] || series['无社保']) line = social === '无社保' ? series['无社保'] : series['有社保'];
  else if (series['男'] || series['女']) line = gender === '男' ? series['男'] : series['女'];
  else line = series[keys[0]];
  if (!line) return undefined;
  for (const k in line) {
    const a = k.split('-').map(Number);
    if (age >= a[0] && age <= (isNaN(a[1]) ? a[0] : a[1])) return line[k];
  }
  return undefined;
}
/* 这个计划可选的加油包（产品库 addons[].plans 写了适用计划的，只在那些计划下出现） */
function addonList(pid, vid, mem) {
  const list = ADDONS[pid];
  if (!list || !mem) return [];
  const age = Number(mem.age) || 0;
  return list.filter((a) => !Array.isArray(a.plans) || (vid != null && a.plans.includes(vid))).map((a) => {
    const deds = a.dedSeries ? Object.keys(a.dedSeries) : null;
    const vByDed = deds ? Object.fromEntries(deds.map((dd) => [dd, addonRate(a.dedSeries[dd], age, mem.social, mem.gender)])) : null;
    return Object.assign({}, a, { deds, vByDed, v: addonRate(a.series, age, mem.social, mem.gender) });
  });
}
const addonOK = (x) => typeof x.v === 'number';
const addDedOf = (mid, pi, x) => {
  if (!x.deds) return null;
  const v = S.adds[addKey(mid, pi, x.name) + '|ded'];
  return x.deds.includes(v) ? v : x.deds[0];
};
/* 已勾选并计价的加油包（含按免赔档取价、按保额档折算） */
function pickedAddons(mid, pi) {
  const it = S.plans[pi] && S.plans[pi][mid]; if (!it) return [];
  const mem = memOf(mid); if (!mem) return [];
  const pr = priceOf(mid, pi); if (!pr || pr.msg) return [];   /* 主险都投不了，就不谈加油包 */
  return addonList(it.pid, it.vid, mem).filter((x) => addonOK(x) && S.adds[addKey(mid, pi, x.name)]).map((x) => {
    const dd = addDedOf(mid, pi, x);
    const base = dd ? x.vByDed[dd] : x.v;
    const opts = Array.isArray(x.amountOptions) && x.amountPerRate ? x.amountOptions : null;
    if (!opts || typeof base !== 'number') return { label: x.name + (dd ? '·' + dd : ''), v: base, unitRate: base, ded: dd };
    const amt = opts.includes(S.adds[addKey(mid, pi, x.name) + '|amt']) ? S.adds[addKey(mid, pi, x.name) + '|amt'] : opts[0];
    const units = amt / x.amountPerRate;
    const amtTxt = x.amountUnit ? amt + x.amountUnit : amt / 10000 + '万保额';
    return { label: x.name + '（' + amtTxt + '）' + (dd ? '·' + dd : ''), v: Math.round(base * units * 100) / 100, unitRate: base, units, ded: dd };
  });
}
const addonSum = (pi) => S.members.reduce((t, mem) => t + pickedAddons(mem.id, pi).reduce((u, x) => u + x.v, 0), 0);
/* 换产品 / 清空格子时把这格的勾选丢掉，免得同名加油包跟到别的产品上 */
function clearAdds(mid, pi) {
  const pre = mid + '|' + pi + '|';
  Object.keys(S.adds).forEach((k) => { if (k.startsWith(pre)) delete S.adds[k]; });
}
const addonCount = (mid, pi) => {
  const it = S.plans[pi] && S.plans[pi][mid]; if (!it) return 0;
  const mem = memOf(mid); if (!mem) return 0;
  const pr = priceOf(mid, pi); if (!pr || pr.msg) return 0;
  return addonList(it.pid, it.vid, mem).filter(addonOK).length;
};

/* 全家保费行的保费口径标签：所选产品口径一致就写一个，混着就写「含X、Y产品」 */
function sumScope(pi) {
  const ls = [...new Set(S.members.map((mem) => {
    const it = S.plans[pi] && S.plans[pi][mem.id];
    if (!it) return '';
    const pr = priceOf(mem.id, pi);
    if (!pr || pr.price == null) return '';
    return pathLabel(resolve(it.pid, it.vid));
  }).filter(Boolean))];
  return ls.length ? (ls.length === 1 ? ls[0] : '含' + ls.join('、') + '产品') : '';
}

function planTotal(pi) {
  let sum = 0, orig = 0;
  S.members.forEach((mem) => {
    const p = priceOf(mem.id, pi);
    if (p && !p.msg) { sum += p.price; orig += p.base; }
  });
  return { sum, orig, add: addonSum(pi) };
}

/* ---------------- top ---------------- */
function renderThemes() {
  const box = $('#themes');
  box.querySelectorAll('button').forEach((b) => b.remove());
  const nm = $('#themeName'); nm.textContent = (THEMES.find((t) => t.id === S.theme) || THEMES[0]).name + '（默认）';
  THEMES.forEach((t, i) => {
    const b = document.createElement('button');
    b.className = 'dot';
    const v = t.v['--topbg'] || '#232B27';
    const acc = t.v['--red'] || '#AF4A37';
    b.style.background = 'linear-gradient(135deg,' + acc + ' 50%,' + v + ' 50%)';
    b.setAttribute('aria-checked', String(t.id === S.theme));
    b.title = t.name;
    b.onclick = () => { S.theme = t.id; save(); applyTheme(); renderThemes(); };
    box.appendChild(b);
  });
}
function applyTheme() {
  const t = THEMES.find((x) => x.id === S.theme) || THEMES[0];
  const keys = ['--ink', '--sub', '--ivory', '--paper', '--line', '--line2', '--gold', '--gold-l', '--red', '--red-d', '--green', '--topbg', '--topfg', '--topsub', '--topacc', '--topaccfg'];
  keys.forEach((k) => document.documentElement.style.removeProperty(k));
  Object.keys(t.v).forEach((k) => document.documentElement.style.setProperty(k, t.v[k]));
  $('#themeName').textContent = t.name + '（' + (S.theme === 'jade' ? '默认' : '配色') + '）';
}

/* ---------------- sign ---------------- */
function renderSign() {
  /* 客户版会把落款区换成只读一行（输入框不再存在），这里对缺失的节点必须容错 */
  const o = $('#sOrg'), n = $('#sName'), c = $('#sContact');
  if (o) o.value = S.sign.org || '';
  if (n) n.value = S.sign.name || '';
  if (c) c.value = S.sign.contact || '';
  const txt = [S.sign.org, S.sign.name, S.sign.contact].filter(Boolean).join(' · ');
  const pv = $('#signPreview');
  if (pv) pv.textContent = txt || '（还没填）';
  const ok = S.sign.org && S.sign.name;
  const box = $('#signBox');
  if (box) box.classList.toggle('need', !ok);
  const warn = $('#signWarn');
  if (warn) warn.textContent = ok ? '落款已保存，出图时会写在每张图底部。' : '先填你的落款：事务所和顾问姓名会写在每张图底部，客户靠它认出是你做的方案';
}

/* ---------------- family table ---------------- */
/* 一个格子里的内容（桌面表格 / 手机卡片共用） */
function pickPanel(mem, pi, it) {
  if (!it) return { cls: '', inner: '<div class="empty">＋ 点这里选产品</div>' };
  const m = resolve(it.pid, it.vid);
  if (!m) return null;
  const pr = priceOf(mem.id, pi);
  const able = canInsure(m, Number(mem.age));
  const okFee = pr && !pr.msg && pr.price != null;
  const nAdd = able ? addonCount(mem.id, pi) : 0;
  const picked = able ? pickedAddons(mem.id, pi) : [];
  const inner = (able ? '<button class="rm" data-rm="' + mem.id + '" data-pi="' + pi + '">×</button>' : '') +
    '<div class="pn">' + esc(m.fullName) + '</div>' +
    (m.axes ? '<div class="pl">' + esc(axisText(m.axes)) + '</div>' : '') +
    (okFee ? '<div class="fee">' + money(pr.price) + (pr.disc < 1 ? '<span class="off">' + (pr.disc * 10).toFixed(1).replace(/\.0$/, '') + '折</span>' : '') + (pr.childRate ? '<span class="off">儿童单独投保</span>' : '') + psTag(m) + '</div>' : '') +
    (able && pr && pr.msg ? '<div class="cantag">' + esc(pr.msg) + '</div>' : '') +
    (able ? '' : '<div class="cantag">不可投：仅 ' + m.ageLimit[0] + '–' + m.ageLimit[1] + ' 岁</div>') +
    (okFee && nAdd ? '<button class="addbtn" data-add="' + mem.id + '" data-pi="' + pi + '">可选附加责任 ' + nAdd + (picked.length ? ' · 已选 ' + picked.length : '') + '</button>' : '') +
    (picked.length ? '<div class="addl">＋ ' + picked.map((x) => esc(x.label) + ' ' + money(x.v)).join('　＋ ') + '</div>' : '');
  return { cls: able ? '' : ' can', inner: inner };
}

function whoFields(mem) {
  return '<button class="del" data-del-mem="' + mem.id + '" title="删除成员">×</button>' +
    '<input class="nm" value="' + esc(mem.name) + '" data-f="name">' +
    '<div class="line"><input class="age" type="number" min="0" max="120" value="' + mem.age + '" data-f="age">岁' +
    '<select data-f="social"><option' + (mem.social === '有社保' ? ' selected' : '') + '>有社保</option><option' + (mem.social === '无社保' ? ' selected' : '') + '>无社保</option></select>' +
    '<select data-f="gender"><option' + (mem.gender === '女' ? ' selected' : '') + '>女</option><option' + (mem.gender === '男' ? ' selected' : '') + '>男</option></select></div>' +
    (Number(mem.age) === 0 ? '<label class="b30"><input type="checkbox" data-b30="' + mem.id + '"' + (mem.b30 === false ? '' : ' checked') + '>已满 30 天</label>' : '');
}

function totalsCell(i, short) {
  const t = planTotal(i);
  const saved = t.orig - t.sum;
  const tot = t.sum + t.add;
  return '<div class="t">' + (tot ? money(tot) : '—') + '</div>' +
    (saved > 0 ? '<div class="sub">原价 ' + money(t.orig) + ' · 家庭折扣省 ' + money(saved) + '</div>'
      : (t.sum ? '<div class="sub"' + (short ? '' : ' style="white-space:nowrap"') + '>按当前成员与计划计</div>'
        : '<div class="sub">—</div>')) +
    (t.add ? '<div class="sub">主险 ' + money(t.sum) + ' ＋ 加油包 ' + money(t.add) + '</div>' : '');
}

function renderTbl() {
  const host = $('#tblHost');
  const cols = S.plans.length;
  if ((window.innerWidth || 1024) <= 760) return renderTblM(host);

  const tpl = '180px repeat(' + cols + ',1fr)';
  let html = '<div class="tbl" style="grid-template-columns:' + tpl + '">';
  html += '<div class="corner">成员</div>';
  S.plans.forEach((_, i) => {
    html += '<div class="colhead ' + (i === 0 ? 'a' : 'b') + '">方案' + '一二三四五六'[i] + (cols > 1 ? '<button class="colx" data-del-plan="' + i + '" title="删除这个方案">×</button>' : '') + '</div>';
  });
  S.members.forEach((mem) => {
    html += '<div class="who" data-mid="' + mem.id + '">' + whoFields(mem) + '</div>';
    S.plans.forEach((pl, pi) => {
      const r = pickPanel(mem, pi, pl[mem.id]);
      if (!r) return;
      html += '<div class="pick ' + (pi === 0 ? 'a' : 'b') + r.cls + '" data-pick="' + mem.id + '" data-pi="' + pi + '">' + r.inner + '</div>';
    });
  });
  html += '<div class="totalsrow" style="grid-template-columns:' + tpl + '"><div class="lab">全家首年保费</div>';
  S.plans.forEach((_, i) => { html += '<div class="totals ' + (i === 0 ? 'a' : 'b') + '">' + totalsCell(i) + '</div>'; });
  html += '</div></div>';
  host.innerHTML = html;
}

/* 手机：一位成员一张卡，方案改成一列一列往下排，不用左右滑 */
function renderTblM(host) {
  const cols = S.plans.length;
  let html = '';
  S.members.forEach((mem) => {
    html += '<div class="mtbl">';
    html += '<div class="who mwho" data-mid="' + mem.id + '">' + whoFields(mem) + '</div>';
    S.plans.forEach((pl, pi) => {
      const r = pickPanel(mem, pi, pl[mem.id]);
      if (!r) return;
      html += '<div class="mrow">' +
        '<div class="mtag ' + (pi === 0 ? 'a' : 'b') + '">方案' + '一二三四五六'[pi] +
        (cols > 1 ? '<button class="colx" data-del-plan="' + pi + '">×</button>' : '') + '</div>' +
        '<div class="pick ' + (pi === 0 ? 'a' : 'b') + r.cls + '" data-pick="' + mem.id + '" data-pi="' + pi + '">' + r.inner + '</div>' +
        '</div>';
    });
    html += '</div>';
  });
  html += '<div class="mtotals">';
  S.plans.forEach((_, i) => {
    html += '<div class="mtot ' + (i === 0 ? 'a' : 'b') + '"><div class="lab">方案' + '一二三四五六'[i] + ' · 全家首年保费</div>' + totalsCell(i, 1) + '</div>';
  });
  html += '</div>';
  host.innerHTML = html;
}
function axisText(ax) {
  const parts = [];
  if (ax.tier) parts.push(ax.tier);
  if (ax.option) parts.push(ax.option);
  if (ax.svc) parts.push(ax.svc);
  if (ax.ded) parts.push(ax.ded);
  if (ax.region) parts.push(ax.region);
  return parts.join(' · ');
}

/* ---------------- library ---------------- */
const ALL_TAGS = ['免健康告知', '简易健康告知', '保证续保', '既往症可赔', '含特需部', '含普通门诊'];
function tagHit(p, t) {
  const txt = JSON.stringify(p);
  if (t === '免健康告知') return /免健告|免健康告知/.test(txt);
  if (t === '简易健康告知') return /简易健康告知/.test(txt);
  if (t === '保证续保') return /保证续保/.test(txt);
  if (t === '既往症可赔') return /既往症[^"]*可赔/.test(txt);
  if (t === '含特需部') return /特需/.test(txt);
  if (t === '含普通门诊') return /普通门急诊|门急诊/.test(txt);
  return true;
}
function renderLibCats() {
  const cats = ['全部'].concat(CATS, ['老客户续保（2025版）']);
  $('#libCats').innerHTML = cats.map((c) => '<button class="chip' + (S.libCat === c ? ' on' : '') + '" data-cat="' + c + '">' + c + '</button>').join('');
  $('#libTags').innerHTML = ALL_TAGS.map((t) => '<button class="chip mini' + (S.libTags.includes(t) ? ' on' : '') + '" data-tag="' + t + '">' + t + '</button>').join('');
}
function renderLib() {
  renderLibCats();
  const q = (S.libQ || '').trim();
  let list = PRODUCTS.filter((p) => {
    if (S.libCat === '老客户续保（2025版）') { if (!p.old) return false; }
    else if (S.libCat !== '全部') { if (p.category !== S.libCat || p.old) return false; }
    if (S.libTags.length && !S.libTags.every((t) => tagHit(p, t))) return false;
    if (q && !(p.short.includes(q) || p.name.includes(q) || p.co.includes(q))) return false;
    return true;
  });
  $('#libCount').textContent = list.length + ' 款 · 点卡片看方案和条款，或直接拖到上面的格子';
  const groups = {};
  list.forEach((p) => { const g = p.old ? '老客户续保（2025版）' : p.category; (groups[g] = groups[g] || []).push(p); });
  let html = '';
  Object.keys(groups).forEach((g) => {
    html += '<div class="lgrp"><div class="gh"><b>' + g + '</b><span>' + groups[g].length + ' 款</span></div><div class="lgrid">';
    groups[g].forEach((p) => {
      const mem = S.members[0] || { age: 40 };
      const able = canInsure(p, Number(mem.age));
      const ref = p.plans && p.plans.length ? p.plans.map((v) => rateFor(Object.assign({}, p, v), Number(mem.age), '有社保')).filter((x) => x != null) : [];
      const r0 = ref.length ? Math.min.apply(null, ref) : null;
      const tags = productTags(p).slice(0, 4);
      html += '<div class="lcard' + (able ? '' : ' dis') + '" draggable="true" data-pid="' + p.key + '">' +
        '<div class="nm">' + (M.picks && M.picks.includes(p.key) ? '<span class="badge">主推</span>' : '') + esc(p.short) + '</div>' +
        '<div class="co">' + esc(p.co) + ' · ' + (p.plans ? p.plans.length : 1) + ' 个方案</div>' +
        '<div class="pr">' + (r0 ? money(r0) + ' <em>起</em>' + (pathLabel(p) ? '<span class="pscope">' + esc(pathLabel(p)) + '</span>' : '') : '—') + '</div>' +
        '<div class="rg">本人' + mem.age + '岁 · ' + p.ageLimit[0] + '–' + p.ageLimit[1] + '岁</div>' +
        '<div class="tags">' + tags.map((t) => '<span class="tg' + (/特需|门急诊|门诊/.test(t) ? ' p' : '') + '">' + esc(t) + '</span>').join('') + '</div>' +
        (able ? '' : '<div class="no">不可投</div>') + '</div>';
    });
    html += '</div></div>';
  });
  $('#libHost').innerHTML = html || '<p class="muted">没有匹配的产品</p>';
}
function productTags(p) {
  const out = [];
  const rows = (p.plans && p.plans[0] && p.plans[0].rows) || [];
  const txt = JSON.stringify(rows);
  if (/免健康告知|免健告/.test(txt) || /免健告/.test(p.pos || '')) out.push('免健康告知');
  else if (/简易健康告知/.test(txt)) out.push('简易健康告知');
  const px = rows.find((r) => r.row === '既往症');
  if (px) {
    const v = px.s || '';
    /* 只写「不涵盖」当标签客户看不懂，补成能读懂的话 */
    if (/^不(涵盖|赔|保|承保)|^除外/.test(v)) out.push('既往症不赔');
    else if (/可核保|可承保|可投/.test(v)) out.push('既往症可核保');
    else if (v) out.push(v.length > 18 ? v.slice(0, 16) + '…' : v);
  }
  /* 「不保证续保」里也有「保证续保」四个字：只看续保那一行，并排除否定写法 */
  const rn = rows.find((r) => r.row === '续保');
  const rnTxt = rn ? rn.l1 + ' ' + (rn.l2 || '') : '';
  if (/保证续保/.test(rnTxt) && !/不保证续保|非保证续保/.test(rnTxt)) out.push('保证续保');
  /* 门诊只看「门诊」那一行有没有明确写「含普通门诊」；住院前后门急诊不算 */
  const op = rows.find((r) => r.row === '门诊');
  if (op && !/^不含/.test(op.l1) && /含普通门?诊/.test(op.l1)) out.push('含普通门诊');
  /* 特需只看医院范围：写了特需、且没有写「不含特需」才算 */
  const hp = rows.find((r) => r.row === '医院范围');
  const hpTxt = hp ? hp.l1 + ' ' + (hp.l2 || '') : '';
  if (/特需/.test(hpTxt) && !/不含\s*特需/.test(hpTxt)) out.push('含特需部');
  return out.length ? out : ['—'];
}

/* ---------------- drawers ---------------- */
function overlay(inner, cls) {
  const host = $('#ovlHost');
  const ovl = document.createElement('div');
  ovl.className = 'ovl ' + (cls || '');
  ovl.innerHTML = inner;
  ovl.addEventListener('click', (e) => { if (e.target === ovl) closeOvl(); });
  host.appendChild(ovl);
  return ovl;
}
function closeOvl() { $('#ovlHost').innerHTML = ''; }

function openProduct(pid, ctx) {
  const mem = ctx && ctx.mid ? memOf(ctx.mid) : S.members[0];
  const pi = ctx && ctx.pi != null ? ctx.pi : 0;
  let vid = ctx && ctx.vid;
  const p = prodOf(pid);
  if (!p) return;
  const draw = () => {
    const m = resolve(pid, vid);
    const pr = mem ? rateFor(m, Number(mem.age), mem.social) : null;
    const rows = (m.rows || []).map((r) => '<div class="rrow"><div class="k">' + labelHTML(r.row) + '</div><div class="v">' + fmtT(r.l1) + (r.l2 ? '<span class="d">' + fmtT(r.l2) + '</span>' : '') + '</div></div>').join('');
    const opts = (p.plans || []).map((v) => '<option value="' + v.vid + '"' + (v.vid === (m.vid) ? ' selected' : '') + '>' + esc(axisText(v.axes) || v.vname) + '</option>').join('');
    return '<div class="drawer"><div class="dh"><div><div class="t">' + esc(p.short) + ' · ' + esc(p.co) + '</div><div class="s">' + esc(p.pos || '') + '</div></div><button class="x" onclick="closeOvl()">×</button></div>' +
      '<div class="dbody"><div class="muted" style="margin-bottom:8px">这个方案的保障（精简行，来自产品库）</div>' + rows + '</div>' +
      '<div class="dfoot"><div><div class="nm">' + esc(m.fullName) + '</div><div class="pr">' + (mem ? mem.name + ' ' + mem.age + '岁 · ' + (pr != null ? '标准保费 ' + money(pr) : '该年龄无费率') : '') + '</div></div><span class="sp"></span>' +
      (p.plans && p.plans.length > 1 ? '<select class="sel" id="vpick">' + opts + '</select>' : '') +
      '<button class="btn sm" onclick="closeOvl()">取消</button>' +
      '<button class="btn sm pri" id="confirmAdd">放进方案' + '一二三四五六'[pi] + '</button></div></div>';
  };
  const ovl = overlay(draw());
  const bind = () => {
    const sel = ovl.querySelector('#vpick');
    if (sel) sel.onchange = () => { vid = sel.value; ovl.innerHTML = draw(); bind(); };
    ovl.querySelector('#confirmAdd').onclick = () => {
      if (!ctx) { toast('请先在方案表格里选好要放到谁的哪个方案'); return closeOvl(); }
      S.plans[pi][ctx.mid] = { pid: pid, vid: vid || (p.plans && p.plans[0] ? p.plans[0].vid : null) };
      save(); closeOvl(); renderAll(); toast('已放进方案' + '一二三四五六'[pi]);
    };
  };
  bind();
}

function openPicker(mid, pi) {
  const mem = memOf(mid); if (!mem) return;
  let cat = '中端医疗', q = '', tags = [], selPid = null, selVid = null;
  const cur = S.plans[pi][mid];
  if (cur) { selPid = cur.pid; selVid = cur.vid; const p0 = prodOf(cur.pid); if (p0) cat = p0.old ? '老客户续保（2025版）' : p0.category; }
  const draw = () => {
    const list = PRODUCTS.filter((p) => {
      if (cat === '老客户续保（2025版）') { if (!p.old) return false; }
      else { if (p.category !== cat || p.old) return false; }
      if (tags.length && !tags.every((t) => tagHit(p, t))) return false;
      if (q && !(p.short.includes(q) || p.co.includes(q))) return false;
      return canInsure(p, Number(mem.age));
    });
    const cats = CATS.concat(['老客户续保（2025版）']);
    const count = (c) => PRODUCTS.filter((p) => (c === '老客户续保（2025版）' ? p.old : p.category === c && !p.old) && canInsure(p, Number(mem.age))).length;
    let sel = null, axisHtml = '';
    if (selPid) {
      const p = prodOf(selPid); sel = resolve(selPid, selVid);
      const axes = { tier: [], option: [], svc: [], ded: [], region: [] };
      (p.plans || []).forEach((v) => { Object.keys(axes).forEach((k) => { const val = v.axes && v.axes[k]; if (val && !axes[k].includes(val)) axes[k].push(val); }); });
      axisHtml = Object.keys(axes).filter((k) => axes[k].length > 1).map((k) => {
        const label = { tier: '档次', option: '选项', svc: '保障', ded: '免赔额', region: '地区' }[k];
        const cur = (sel.axes || {});
        /* 有方案存在的取值一律可点；若当前其它选项下没有这个组合，点它会联动切换其它维度，
           用虚框标出来（仍可点）。不再 disabled——像「计划二只配 0 免赔」这种一个档次只对应
           一个免赔额的产品，置灰会让第二个计划永远点不到。 */
        const alive = (v) => p.plans.some((x) => x.axes && x.axes[k] === v);
        const exact = (v) => p.plans.some((x) => x.axes && x.axes[k] === v &&
          Object.keys(x.axes).every((kk) => kk === k || !x.axes[kk] || x.axes[kk] === cur[kk]));
        return '<div class="ax"><b>' + label + '</b><div class="chips">' + axes[k].map((v) => {
          const on = cur[k] === v, ok = alive(v), ex = exact(v);
          return '<button class="chip mini' + (on ? ' on' : '') + (ok ? (ex ? '' : ' link') : ' dead') + '"' + (ok ? (ex ? '' : ' title="点它会把其它选项一起切到能对上的组合"') : ' disabled') + ' data-ax="' + k + '" data-val="' + esc(v) + '">' + esc(v) + '</button>';
        }).join('') + '</div></div>';
      }).join('');
    }
    const pr = sel ? rateFor(sel, Number(mem.age), mem.social) : null;
    return '<div class="drawer"><div class="dh"><div><div class="t">' + esc(mem.name) + ' · ' + mem.age + '岁 · ' + mem.social + ' → 方案' + '一二三四五六'[pi] + '</div><div class="s">只列这个年龄能投的产品；选好产品后按档次、免赔一级一级点</div></div><button class="x" onclick="closeOvl()">×</button></div>' +
      '<div class="dbody">' +
      '<div class="pcats">' + cats.map((c) => '<button class="chip' + (cat === c ? ' on' : '') + '" data-c="' + c + '">' + c + ' ' + count(c) + '</button>').join('') + '</div>' +
      '<div class="chips" style="margin-bottom:6px"><span class="muted">只看：</span>' + ALL_TAGS.map((t) => '<button class="chip mini' + (tags.includes(t) ? ' on' : '') + '" data-t="' + t + '">' + t + '</button>').join('') + '</div>' +
      '<div class="pgrid">' + list.map((p) => '<div class="pcard' + (selPid === p.key ? ' on' : '') + '" data-p="' + p.key + '"><div class="nm">' + esc(p.short) + '</div><div class="co">' + esc(p.co) + ' · ' + p.plans.length + ' 个方案</div><div class="tg">' + productTags(p).slice(0, 3).map((t) => '<span>' + esc(t) + '</span>').join('') + '</div></div>').join('') + '</div>' +
      (sel ? '<div class="axes">' + axisHtml + '</div>' : '') +
      '</div>' +
      '<div class="dfoot"><div><div class="nm">' + (sel ? esc(sel.fullName) : '还没选产品') + '</div><div class="pr">' + (sel ? (sel.axes ? esc(axisText(sel.axes)) + ' · ' : '') + (pr != null ? '标准保费 ' + money(pr) : '该年龄无费率') : '') + '</div></div><span class="sp"></span>' +
      '<button class="btn sm" id="pkNone">不选</button><button class="btn sm" onclick="closeOvl()">取消</button><button class="btn sm pri" id="pkOk">确定</button></div></div>';
  };
  const ovl = overlay(draw());
  const bind = () => {
    const rerender = () => { ovl.innerHTML = draw(); bind(); };
    ovl.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => { cat = b.dataset.c; rerender(); });
    ovl.querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { const t = b.dataset.t; tags.includes(t) ? tags.splice(tags.indexOf(t), 1) : tags.push(t); rerender(); });
    ovl.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => {
      const pid = b.dataset.p; const p = prodOf(pid);
      selPid = pid; selVid = p.plans && p.plans[0] ? p.plans[0].vid : null; rerender();
    });
    ovl.querySelectorAll('[data-ax]').forEach((b) => b.onclick = () => {
      const p = prodOf(selPid); const k = b.dataset.ax, val = b.dataset.val;
      const before = (resolve(selPid, selVid) || {}).axes || {};
      const cands = p.plans.filter((v) => v.axes && v.axes[k] === val && v.axes && Object.keys(v.axes).every((kk) => kk === k || !v.axes[kk] || v.axes[kk] === (resolve(selPid, selVid).axes || {})[kk]));
      const nv = cands[0] || p.plans.find((v) => v.axes && v.axes[k] === val) || p.plans[0];
      selVid = nv.vid;
      const moved = Object.keys(nv.axes || {}).filter((kk) => kk !== k && nv.axes[kk] && before[kk] && nv.axes[kk] !== before[kk]);
      rerender();
      if (moved.length) toast('已联动切换为「' + axisText(nv.axes) + '」');
    });
    ovl.querySelector('#pkNone').onclick = () => { delete S.plans[pi][mid]; clearAdds(mid, pi); save(); closeOvl(); renderAll(); };
    ovl.querySelector('#pkOk').onclick = () => {
      if (!selPid) { toast('请先点一个产品卡片再确定'); return; }
      S.plans[pi][mid] = { pid: selPid, vid: selVid }; clearAdds(mid, pi); save(); closeOvl(); renderAll();
      toast('已加入 ' + mem.name + ' 的方案' + '一二三四五六'[pi]);
    };
  };
  bind();
}

/* 可选附加责任（加油包）：只列官方给了数字的；勾上按原价另计，不参与家庭折扣 */
function openAddons(mid, pi) {
  const it = S.plans[pi] && S.plans[pi][mid]; if (!it) return;
  const mem = memOf(mid); if (!mem) return;
  const m = resolve(it.pid, it.vid); if (!m) return;
  const draw = () => {
    const list = addonList(it.pid, it.vid, mem);
    const rows = list.map((x) => {
      const ok = addonOK(x);
      const dd = addDedOf(mid, pi, x);
      const base = ok ? (dd ? x.vByDed[dd] : x.v) : null;
      const opts = Array.isArray(x.amountOptions) && x.amountPerRate ? x.amountOptions : null;
      const amt = opts ? (opts.includes(S.adds[addKey(mid, pi, x.name) + '|amt']) ? S.adds[addKey(mid, pi, x.name) + '|amt'] : opts[0]) : 0;
      const rate = opts && typeof base === 'number' ? Math.round(base * (amt / x.amountPerRate) * 100) / 100 : base;
      const on = !!S.adds[addKey(mid, pi, x.name)] && ok;
      return '<div class="adrow' + (on ? ' on' : '') + (ok ? '' : ' dis') + '">' +
        '<label class="adt"><input type="checkbox" data-ad="' + esc(x.name) + '"' + (on ? ' checked' : '') + (ok ? '' : ' disabled') + '>' +
        '<span class="adn">' + esc(x.name) + '</span></label>' +
        '<div class="adb">' + esc(x.amountLabel || '保额') + ' ' + esc(x.bao || '—') + '　免赔 ' + esc(x.mianpei || '—') + '　等待期 ' + esc(x.wait || '—') + '　<span class="amt">' + (ok ? money(rate) + (x.unit ? ' /' + x.unit.replace('元/', '') : '') : '该年龄不适用') + '</span></div>' +
        (opts ? '<div class="adx">' + esc(x.amountLabel || '保额') + '档：' + opts.map((o) => '<button class="chip mini' + (o === amt ? ' on' : '') + '" data-amt="' + esc(x.name) + '" data-val="' + o + '">' + (x.amountUnit ? o + x.amountUnit : (o / 10000) + '万') + '</button>').join('') + '</div>' : '') +
        (x.deds ? '<div class="adx">门诊免赔：' + x.deds.map((dd2) => '<button class="chip mini' + (dd2 === dd ? ' on' : '') + '" data-ded="' + esc(x.name) + '" data-val="' + esc(dd2) + '">' + esc(dd2) + '</button>').join('') + '</div>' : '') +
        (x.desc ? '<div class="add">' + esc(x.desc) + '</div>' : '') +
        '</div>';
    }).join('');
    const picked = pickedAddons(mid, pi);
    const sum = picked.reduce((t, x) => t + x.v, 0);
    return '<div class="drawer"><div class="dh"><div><div class="t">' + esc(mem.name) + ' · ' + esc(m.short) + ' · 可选附加责任</div>' +
      '<div class="s">官方费率表原价另计，<b>不参与家庭折扣</b>；「该年龄不适用」是官方原表口径，不给勾、不按 0 算</div></div><button class="x" onclick="closeOvl()">×</button></div>' +
      '<div class="dbody">' + (rows || '<div class="muted">这款产品没有登记可选附加责任</div>') + '</div>' +
      '<div class="dfoot"><div><div class="nm">已选 ' + picked.length + ' 项</div><div class="pr">' + (sum ? money(sum) + ' /年（与主险分开合计）' : '未选') + '</div></div><span class="sp"></span>' +
      '<button class="btn sm pri" onclick="closeOvl()">完成</button></div></div>';
  };
  const ovl = overlay(draw());
  const bind = () => {
    const rerender = () => { ovl.innerHTML = draw(); bind(); };
    ovl.querySelectorAll('[data-ad]').forEach((c) => c.onchange = () => {
      const k = addKey(mid, pi, c.dataset.ad);
      if (c.checked) S.adds[k] = true; else delete S.adds[k];
      save(); rerender(); renderTbl();
    });
    ovl.querySelectorAll('[data-ded]').forEach((b) => b.onclick = () => {
      S.adds[addKey(mid, pi, b.dataset.ded) + '|ded'] = b.dataset.val; save(); rerender(); renderTbl();
    });
    ovl.querySelectorAll('[data-amt]').forEach((b) => b.onclick = () => {
      S.adds[addKey(mid, pi, b.dataset.amt) + '|amt'] = Number(b.dataset.val); save(); rerender(); renderTbl();
    });
  };
  bind();
}

/* ---------------- export tab ---------------- */
function renderPanel() {
  const e = S.exp;
  const rowChips = ROWS.map((r) => '<button class="chip mini' + (e.rows.includes(r) ? ' on' : '') + '" data-row="' + esc(r) + '">' + esc(r) + '</button>').join('');
  $('#panel').innerHTML =
    '<h3>出图设置</h3>' +
    '<div class="grp"><b>版式</b><div class="chips">' +
    ['phone|手机竖版', 'a4|A4 竖版 · PDF'].map((x) => { const [v, t] = x.split('|'); return '<button class="chip' + (e.layout === v ? ' on' : '') + '" data-layout="' + v + '">' + t + '</button>'; }).join('') + '</div>' +
    '<div class="hint">手机竖版＝窄幅长图，适合微信直接发给客户；A4 竖版＝按 A4 页宽排版、字号更大，适合打印和发 PDF（点「下载 PDF」会自动切到 A4）。「导出长图」会把整份方案拼成一张竖图，手机上不用一张张存。</div></div>' +
    '<div class="grp"><b>模板</b><div class="chips tplchips">' +
    Object.keys(STYLES).map((k) => '<button class="chip' + (e.tpl === k ? ' on' : '') + '" data-tpl="' + k + '"><b>' + STYLES[k].name + '</b><span>' + STYLES[k].desc + '</span></button>').join('') + '</div></div>' +
    '<div class="grp"><b>配色</b><div class="pal">' +
    PALETTES.map((p, i) => '<button class="' + (e.pal === i ? 'on' : '') + '" data-pal="' + i + '" title="' + p.name + '" style="background:linear-gradient(135deg,' + p.hd + ' 0 50%,' + p.a1 + ' 50% 75%,' + p.pg + ' 75%)"></button>').join('') +
    '</div><div class="hint">当前配色：' + palOf().name + '，任一模板可配任一配色</div></div>' +
    '<div class="grp"><b>展示方式</b><div class="chips">' +
    [['each', '每个人对比'], ['all', '全家一张表']].map((x) => '<button class="chip' + (e.view === x[0] ? ' on' : '') + '" data-view="' + x[0] + '">' + x[1] + '</button>').join('') + '</div></div>' +
    '<div class="grp"><b>显示哪些行</b><div class="chips">' + rowChips + '</div><div class="hint">默认每格一行「精简行」：免赔、分段赔付、医保罚则、特需限制、既往症除外都在这一行里。</div>' +
    '<div class="chips" style="margin-top:6px"><button class="chip mini' + (e.expand ? ' on' : '') + '" data-expand="1">每格展开成两行全文</button><button class="chip mini" data-restore="1">恢复全部原文</button></div></div>' +
    '<div class="grp"><b>改字 / 删行</b><div class="chips"><button class="chip mini' + (e.edit ? ' on' : '') + '" data-edit="1">允许直接改表里的字</button></div>' +
    '<div class="hint">打开后点任意一格就能改；行名后的 × 隐藏该行。只用于这次出图，不改产品库。</div></div>' +
    '<div class="grp"><b>后续保费测算</b><div class="chips">' + [0, 5, 10, 20].map((n) => '<button class="chip' + (e.renew === n ? ' on' : '') + '" data-renew="' + n + '">' + (n ? n + ' 年' : '不出') + '</button>').join('') + '</div></div>' +
    '<div class="grp"><b>附加说明卡</b><div class="chips">' +
      '<button class="chip mini' + (e.hosp ? ' on' : '') + '" data-hosp="1">昂贵医院参考清单</button>' +
      '<button class="chip mini' + (e.exam ? ' on' : '') + '" data-exam="1">门诊大型检查项目</button>' +
      '<button class="chip mini' + (e.auth ? ' on' : '') + '" data-auth="1">事先授权须知</button>' +
    '</div>' +
    '<div class="hint">方案里含欣生代2026 时自动出现在续保测算后面：三张卡分别是备注1 昂贵医院、备注3 大型检查、备注4 事先授权。</div></div>' +
    '<div class="grp"><b>顾问推荐理由（选填）</b><textarea id="reason" placeholder="写给客户的推荐逻辑，会单独出一页">' + esc(e.reason || '') + '</textarea></div>' +
    '<div class="grp"><b>落款</b><div class="muted">' + (S.sign.org && S.sign.name ? esc(S.sign.org) + ' · ' + esc(S.sign.name) + (S.sign.contact ? ' · ' + esc(S.sign.contact) : '') : '（还没填）') + '</div><button class="btn sm" id="editSign" style="margin-top:6px">改落款</button></div>' +
    '<div class="grp grp-exp"><b>导出</b><div class="exp"><button class="btn sm pri" id="expAll">导出长图（整份）</button><button class="btn sm" id="expPdf">下载 PDF</button><button class="btn sm" id="expHtml">导出 HTML</button><button class="btn sm" id="expSave">存进历史方案</button></div></div>';
  $('#reason').onchange = (ev) => { S.exp.reason = ev.target.value; save(); };
  const $$ = (s) => $('#panel').querySelectorAll(s);
  $$('[data-layout]').forEach((b) => b.onclick = () => {
    S.exp.layout = b.dataset.layout; save(); renderPanel(); renderCards();
    toast(b.dataset.layout === 'a4' ? '已切到 A4 竖版：适合打印和发 PDF' : '已切到手机竖版：适合微信发图');
  });
  $$('[data-tpl]').forEach((b) => b.onclick = () => { S.exp.tpl = b.dataset.tpl; save(); renderPanel(); renderCards(); toast('模板：' + STYLES[S.exp.tpl].name); });
  $$('#panel [data-pal]').forEach((b) => b.onclick = () => { S.exp.pal = Number(b.dataset.pal); save(); renderPanel(); renderCards(); toast('配色：' + palOf().name); });
  $$('[data-view]').forEach((b) => b.onclick = () => { S.exp.view = b.dataset.view; save(); renderPanel(); renderCards(); });
  $$('[data-row]').forEach((b) => b.onclick = () => {
    const r = b.dataset.row; const i = S.exp.rows.indexOf(r);
    i >= 0 ? S.exp.rows.splice(i, 1) : S.exp.rows.push(r);
    if (!S.exp.rows.length) S.exp.rows = ROWS.slice();
    save(); renderPanel(); renderCards();
  });
  $$('[data-expand]').forEach((b) => b.onclick = () => { S.exp.expand = !S.exp.expand; save(); renderPanel(); renderCards(); });
  $$('[data-edit]').forEach((b) => b.onclick = () => { S.exp.edit = !S.exp.edit; save(); renderPanel(); renderCards(); toast(S.exp.edit ? '已开启改字：点任意一格直接改' : '已关闭改字'); });
  $$('[data-restore]').forEach((b) => b.onclick = () => { S.exp.rows = ROWS.slice(); S.exp.expand = false; S.exp.edits = {}; EDITS = null; save(); renderPanel(); renderCards(); toast('已恢复全部原文'); });
  $$('[data-renew]').forEach((b) => b.onclick = () => { S.exp.renew = Number(b.dataset.renew); save(); renderPanel(); renderCards(); });
  $$('[data-hosp]').forEach((b) => b.onclick = () => { S.exp.hosp = !S.exp.hosp; save(); renderPanel(); renderCards(); toast(S.exp.hosp ? '已加入昂贵医院参考清单' : '已去掉昂贵医院参考清单'); });
  $$('[data-exam]').forEach((b) => b.onclick = () => { S.exp.exam = !S.exp.exam; save(); renderPanel(); renderCards(); toast(S.exp.exam ? '已加入门诊大型检查项目' : '已去掉门诊大型检查项目'); });
  $$('[data-auth]').forEach((b) => b.onclick = () => { S.exp.auth = !S.exp.auth; save(); renderPanel(); renderCards(); toast(S.exp.auth ? '已加入事先授权须知' : '已去掉事先授权须知'); });
  $('#editSign').onclick = () => { S.tab = 'plan'; save(); renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  $('#expAll').onclick = () => exportAll();
  $('#expPdf').onclick = () => exportPdf();
  $('#expHtml').onclick = () => exportHtml();
  $('#expSave').onclick = () => { pushHistory(); toast('已存进历史方案'); };
}
/* 出图文本排版：分隔处允许换行，金额/免赔/比例/年龄等整块不拆（对齐原版） */
const TOKEN = /(普[\d.]+万?·特[\d.]+万?免赔|[\d.,]+(?:万|元)?(?:内[\d.]+%)?(?:免赔|周岁|岁|天|家|种|次|年)?|[\d.]+%|¥[\d.,]+)/g;
const keepT = (s) => esc(s).replace(TOKEN, (m) => /\d/.test(m) ? '<span class="nb">' + m + '</span>' : m);
function fmtT(text) {
  if (text == null || text === '') return '—';
  if (String(text).indexOf('\n') >= 0) return String(text).split('\n').map(fmtT).join('<br>');
  const parts = String(text).split(/( · | \+ |；|;|，|：)/);
  let out = '';
  for (let i = 0; i < parts.length; i += 2) {
    const sep = parts[i + 1] || '';
    const sp = /^ ?[·+] ?$/.test(sep);
    const segs = parts[i].split(/(?=（)/);
    out += segs.map((x, j) => '<span class="sg">' + keepT(x) + (j === segs.length - 1 ? (sp ? ' ' + esc(sep.trim()) : esc(sep)) : '') + '</span>').join('') + (sp ? ' ' : '');
  }
  return out;
}
const labelHTML = (s) => esc(s).replace(/\//g, '/<wbr>').replace(/与/g, '<wbr>与').replace(/（/g, '<wbr>（');
/* 改字：override 只作用于出图，不改产品库；随方案草稿一起存 */
let EDITS = null;
function editsMap() { if (EDITS === null) EDITS = S.exp.edits || {}; return EDITS; }
function edSpan(key, html) {
  const v = editsMap()[key];
  return '<span data-ed="' + esc(key) + '" class="edtxt' + (v != null ? ' edited' : '') + '"' + (S.exp.edit ? ' contenteditable="true" spellcheck="false"' : '') + '>' + (v != null ? esc(v) : html) + '</span>';
}
/* 责任单元格：精简=c|l1；展开=l1 主行 + l2 小字标注 */
function rowCellOf(pi, mi, rowKey) {
  const it = S.plans[pi] && S.plans[pi][S.members[mi].id];
  const pl = it ? resolve(it.pid, it.vid) : null;
  const row = pl ? (pl.rows || []).find((x) => x.row === rowKey) : null;
  if (!row) return '<td class="ne">—</td>';
  const key = 'p|' + pi + '|' + mi + '|' + rowKey;
  if (!S.exp.expand) return '<td>' + edSpan(key + '|c', fmtT(row.c || row.l1)) + '</td>';
  return '<td>' + edSpan(key + '|1', fmtT(row.l1)) + (row.l2 ? '<span class="d">' + edSpan(key + '|2', fmtT(row.l2)) + '</span>' : '') + '</td>';
}
/* 出图模板（任一模板可配任一配色） */
const STYLES = {
  classic: { name: '安美典雅', desc: '宋体标题、典金细线' },
  gradient: { name: '渐变高级', desc: '渐变抬头、柔光卡片' },
  gilded: { name: '深底鎏金', desc: '深色底、金色字，适合高端客户' },
  pro: { name: '专业表格', desc: '实色表头、行名标签' }
};
/* 配色：a1..a4＝方案一~四；hd→hd2＝抬头；pg＝点缀金 */
const PALETTES = [
  { name: '安美经典', a1: '#C84F23', a2: '#2D6A3F', a3: '#1A56DB', a4: '#7A3E8F', hd: '#4A443D', hd2: '#6B5F52', pg: '#C9A24A' },
  { name: '安美朱红', a1: '#A82F2A', a2: '#1F3A5F', a3: '#2E7D4F', a4: '#B8862E', hd: '#5E1F1B', hd2: '#A82F2A', pg: '#C9A24A' },
  { name: '墨绿金', a1: '#2D6A3F', a2: '#9C6B2E', a3: '#3A5A8C', a4: '#8C3A4A', hd: '#22382B', hd2: '#2E7D4F', pg: '#C9A24A' },
  { name: '藏青金', a1: '#24457A', a2: '#A0522D', a3: '#2D6A3F', a4: '#7A3E8F', hd: '#1E2A3F', hd2: '#1F3A5F', pg: '#C9A96A' },
  { name: '紫檀', a1: '#7A3E8F', a2: '#B8862E', a3: '#2F6F73', a4: '#A82F2A', hd: '#3D2347', hd2: '#7A3E8F', pg: '#D9B44A' },
  { name: '宝蓝', a1: '#0F4C81', a2: '#C0582B', a3: '#2E7D4F', a4: '#7A3E8F', hd: '#0B2F52', hd2: '#0F4C81', pg: '#D4AF37' },
  { name: '石墨金', a1: '#7C6A55', a2: '#3F5E6E', a3: '#8C4A3A', a4: '#4F6B3A', hd: '#2F2A25', hd2: '#5A4D40', pg: '#B08D57' },
  { name: '星夜', a1: '#6A4CF0', a2: '#E2558C', a3: '#1FA5C9', a4: '#E08A2E', hd: '#2B2E83', hd2: '#8E5BE8', pg: '#E7C873' },
  { name: '翡翠', a1: '#0F8C7A', a2: '#D9822B', a3: '#4A6CF7', a4: '#B8336A', hd: '#0E5A55', hd2: '#2DB39A', pg: '#D8B868' }
];
const palOf = () => PALETTES[S.exp.pal] || PALETTES[0];
/* 派生色：mix＝混白，shade＝混黑（html2canvas 不认 color-mix，提前算好） */
function mixC(hex, t) { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map((v) => Math.round(v + (255 - v) * t)); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); }
function shadeC(hex, t) { const n = parseInt(hex.slice(1), 16), c = [n >> 16, n >> 8 & 255, n & 255].map((v) => Math.round(v * (1 - t))); return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join(''); }
function rgbaC(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
function applyCardStyle(host) {
  const p = palOf(), r = host.style;
  host.dataset.style = S.exp.tpl;
  host.dataset.layout = S.exp.layout === 'a4' ? 'a4' : 'phone';
  ['a1', 'a2', 'a3', 'a4', 'hd', 'hd2', 'pg'].forEach((k) => r.setProperty('--' + k, p[k]));
  ['a1', 'a2', 'a3', 'a4'].forEach((k) => {
    const v = p[k];
    r.setProperty('--' + k + 'l', mixC(v, .35)); r.setProperty('--' + k + 's', mixC(v, .93));
    r.setProperty('--' + k + 'b', mixC(v, .6)); r.setProperty('--' + k + 'sh', rgbaC(v, .3));
  });
  r.setProperty('--hd2s', mixC(p.hd2, .9));
  r.setProperty('--dk', shadeC(p.hd, .45));
  r.setProperty('--pgd', rgbaC(p.pg, .28));
}
const CVsi = (si) => '--c:var(--a' + (si + 1) + ');--cl:var(--a' + (si + 1) + 'l);--cs:var(--a' + (si + 1) + 's);--cb:var(--a' + (si + 1) + 'b);--csh:var(--a' + (si + 1) + 'sh)';
const thScheme = (si) => '<th class="sc" style="' + CVsi(si) + '">方案' + '一二三四五六'[si] + '</th>';
/* 出图卡骨架：bar 抬头 + body 表格 + decl 声明落款 */
function sheetCard(id, kicker, title, sub, bodyHtml, cols, atomic) {
  const n = Number(cols) || 0;
  return '<div class="sheetbox"><button class="dlt" data-shot="' + id + '">下载这张图</button>' +
    '<div class="sheet" id="' + id + '"' + (n >= 3 ? ' data-cols="' + Math.min(n, 6) + '"' : '') + (atomic ? ' data-atomic="1"' : '') + '>' +
    '<div class="bar"><div class="k">' + esc(kicker || '') + '</div><b>' + esc(title) + '</b><span>' + esc(sub || '') + '</span></div>' +
    '<div class="body">' + bodyHtml + '</div>' +
    '<div class="decl">' + esc(declText()) + '<br>' + esc(signLine()) + '</div>' +
    '</div></div>';
}
/* 三行关键行：产品 / 计划 / 首年保费。items: [{m:产品resolve结果或null, fee:{price,base,disc}或null, k:列序号}] */
function keyRowsHtml(tag, items) {
  const cell = (fn) => items.map(fn).join('');
  let x = '<tr class="key"><td class="lab">' + labelHTML('产品') + '</td>' + cell((it) => it.m ? '<td><b>' + edSpan(tag + '|' + it.k + '|p', labelHTML(it.m.short)) + '</b></td>' : '<td class="ne">未选</td>') + '</tr>';
  x += '<tr class="key"><td class="lab">' + labelHTML('计划') + '</td>' + cell((it) => it.m ? '<td>' + (axisText(it.m.axes || {}) ? fmtT(axisText(it.m.axes)) : '—') + '</td>' : '<td class="ne">—</td>') + '</tr>';
  x += '<tr class="key"><td class="lab">' + labelHTML('首年保费') + '</td>' + cell((it) => {
    if (!it.m) return '<td class="ne">—</td>';
    const f = it.fee;
    if (f && f.price != null) return '<td class="fee">' + edSpan(tag + '|' + it.k + '|f', money(f.price)) + psTag(it.m) + (f.disc < 1 ? '<s>' + money(f.base) + '</s>' : '') + (f.childRate ? '<span class="d">儿童单独投保费率</span>' : '') + '</td>';
    return '<td class="ne">' + esc((f && f.msg) || '—') + '</td>';
  }) + '</tr>';
  /* 已选附加责任：另计保费，不参与家庭折扣 */
  if (items.some((it) => (it.adds || []).length)) {
    x += '<tr class="key"><td class="lab">' + labelHTML('已选附加责任') + '<span class="d">另计保费，不参与家庭折扣</span></td>' + cell((it) =>
      (it.adds || []).length ? '<td>' + it.adds.map((a) => '<div>' + esc(a.label) + ' <b>' + money(a.v) + '</b></div>').join('') + '</td>' : '<td class="ne">—</td>') + '</tr>';
  }
  return x;
}
/* ——— 后续保费测算（对齐原版）：只用产品库已录续保费率；第1年为首年原价，之后按当年年龄取续保价；没录的不推算 ——— */
const PROJ_NOTE = '按现行费率表测算；费率可调产品以后可能调价；一年期产品不保证续保。第1年为首年保费（原价），第2年起按各产品原件续保（免除等待期／重新投保）标准费率、按当年年龄取价；未计家庭折扣、无理赔优惠等，不含可选加油包。';
/* 续保特殊口径：个别产品没有逐年续保表（按浮动规则定价），需单独说明；
   maxAge = 条款允许的最高续保年龄，超过须转保同类成人计划 */
const RENEW_SPECIAL = {
  xsd_2026: {
    maxAge: 17,
    note: '欣生代2026 无逐年续保费率表，续保按 MSH「优客计划」浮动：门诊 0–3 次且未发生住院理赔 −10%（最多累计 −20%），0–3 次但发生住院理赔按标准涨幅，计划B 门诊 4–10 次／计划C 4–15 次按标准涨幅，计划B ≥11 次／计划C ≥16 次为标准涨幅 +20%。标准涨幅每年公布（2024 版整体 2%–7%，含昂贵医院约 10%），本表未计入。优客仅适用计划B／C 且门诊就诊限第四部分，仅住院方案是否参与官方无明确表述，需以续保通知为准。计划C 另含疫苗全额赔付、儿保限额等保障，官方未单列疫苗责任费率，本表按计划书公示保费口径计算。条款约定 0–17 周岁、不保证续保，18 岁起需转保成人计划（京东安联成长优享）。'
  }
};
function renewalFee(key, vid, age, sb, childAlone) {
  const sp = RENEW_SPECIAL[key];
  if (sp && sp.maxAge != null && age > sp.maxAge) return { msg: '超龄需转成人计划' };
  /* 儿童单独投保走独立续保费率（与主表差约三成） */
  if (childAlone && SCHILD_R[key]) {
    const t = SCHILD_R[key][vid] || SCHILD_R[key]['default'];
    if (t && t[String(age)] != null) return { fee: t[String(age)], childRate: true };
  }
  const R = window.RENEWAL && window.RENEWAL[key], t = R && R.rr[vid || 'default'];
  if (!t) return { msg: '续保费率未录' };
  /* 与首年取价口径一致：产品没录无社保表时回退同一套（见 feeOf 里的 m.rates_ns || m.rates） */
  const tbl = sb === '无社保' && R.ns !== 'same' ? (t.rates_ns || t.rates) : t.rates;
  if (!tbl) return { msg: '续保费率未录' };
  let minA = Infinity, minV;
  for (const k in tbl) {
    const parts = k.split('-');
    const a = Number(parts[0]), b = parts[1] === undefined || parts[1] === '' ? a : Number(parts[1]);
    if (age >= a && age <= b) return { fee: tbl[k] };
    if (a < minA) { minA = a; minV = tbl[k]; }
  }
  /* 部分产品续保表从 1 岁起（0 岁首年投保、续保时已满 1 岁），下探到最低档即可 */
  if (age < minA && minV !== undefined) return { fee: minV };
  return { msg: '续保表无此年龄' };
}
/* 昂贵医院参考清单（源：MSH欣生代2026 计划书 第8页 备注1，2025-11-25 版） */
const HOSP_TIERS = [
  ['和睦家医疗集团', '除上海、广州、深圳、北京和睦家京北妇儿'],
  ['北京协和医院国际部', '含西单院区'],
  ['百汇医疗集团', '除香港外的其它城市；不含百汇馨康品牌旗下机构；不含上海百汇医院'],
  ['上海东方国际医疗中心', ''],
  ['莱佛士医疗', '深圳／天津／天津泰达／南京／大连诊所（含深圳／天津／天津泰达／南京／大连国际 SOS 救援中心）'],
  ['全国新世纪集团旗下医疗机构', '包括但不限于：北京新世纪儿童医院、北京新世纪妇儿医院、北京新世纪荣和门诊部、天津新世纪妇儿医院、苏州新世纪儿童医院、成都新世纪妇女儿童医院、青岛新世纪妇儿医院、深圳怡和桥香门诊部、北京新世纪温榆门诊部、佛山禅城怡和门诊部、秦皇岛新世纪滨海门诊部、北京怡德医院'],
  ['北京崔玉涛诊所', ''],
  ['港安医院 · 养和医院 · 明德医院', '中国香港'],
  ['伊丽莎白医院 · 鹰阁医院 · 伊丽莎白诺维娜医院', '新加坡']
];
function hospBodyHtml() {
  let x = '<div class="hosp-grid">';
  HOSP_TIERS.forEach(([name, note], i) => {
    x += '<div class="hosp-item">' +
      '<div class="no">' + String(i + 1).padStart(2, '0') + '</div>' +
      '<div class="nm">' + esc(name) + '</div>' +
      (note ? '<div class="nt">' + esc(note) + '</div>' : '') +
      '</div>';
  });
  x += '</div>';
  x += '<div class="hosp-tip">' +
    '计划A、计划B／C 的「选项一」均为<b>不含昂贵医院</b>；只有「选项二 含昂贵医院」才覆盖下列机构，其中<b>全国新世纪集团旗下医院自付比例 50%</b>。' +
    '清单为参考性质，最终以 MSH 及保险公司最新公布的《昂贵医院参考列表》与保险合同为准。' +
    '</div>';
  return x;
}
/* 门诊大型检查项目（源：MSH欣生代2026 计划书 第8页 备注3；限额见第3页福利表第四部分） */
const BIG_EXAMS = [
  ['计算机断层扫描', 'CT'],
  ['正电子发射计算机断层扫描', 'PET'],
  ['核磁共振检查', 'MRI'],
  ['内窥镜检查', '胃镜、结肠镜、膀胱镜等'],
  ['磁共振血管成像', 'MRA'],
  ['计算机辅助断层成像', 'CTA'],
  ['数字减影血管造影', 'Digital Subtraction Angiography · DSA'],
  ['磁共振胰胆管成像', 'MRCP'],
  ['消化道造影', ''],
  ['穿刺活检术', '']
];
function bigExamBodyHtml() {
  let x = '<div class="hosp-grid">';
  BIG_EXAMS.forEach(([name, note], i) => {
    x += '<div class="hosp-item">' +
      '<div class="no">' + String(i + 1).padStart(2, '0') + '</div>' +
      '<div class="nm">' + esc(name) + '</div>' +
      (note ? '<div class="nt">' + esc(note) + '</div>' : '') +
      '</div>';
  });
  x += '</div>';
  x += '<div class="hosp-tip">' +
    '以上项目属<b>门诊第四部分「大型检查」</b>项下，按年限额赔付：计划A <b>不涵盖</b>，计划B <b>年限额 10,000 元</b>，计划C <b>年限额 20,000 元</b>；' +
    '髋关节 B 超、脑电图、心脏彩超、肺功能检查、鼻内镜按同一限额口径。' +
    '限额与门诊就诊次数规则同时适用，具体以保险合同及福利表为准。' +
    '</div>';
  return x;
}
/* 事先授权（源：MSH欣生代2026 计划书 第8页 备注4） */
const PRE_AUTH = [
  ['住院治疗', ''],
  ['需全身麻醉的门诊手术，化学治疗，放射治疗，肿瘤内分泌疗法、肿瘤免疫疗法、质子重离子治疗，血液或腹膜透析', ''],
  ['购买或租用非一次性耐用医疗设备', '包括但不限于胰岛素泵及其配套器械'],
  ['牙科意外伤害修补治疗', ''],
  ['每剂超过 3,000 元的药剂或疫苗', '']
];
function preAuthBodyHtml() {
  let x = '<div class="auth-list">';
  PRE_AUTH.forEach(([tx, note], i) => {
    x += '<div class="auth-row">' +
      '<div class="no">' + String(i + 1).padStart(2, '0') + '</div>' +
      '<div class="tx">' + esc(tx) + (note ? '<span class="nt">' + esc(note) + '</span>' : '') + '</div>' +
      '</div>';
  });
  x += '</div>';
  x += '<div class="hosp-tip">' +
    '做上述治疗前须先取得 MSH 书面许可，确认该项费用能否理赔、按什么标准赔；<b>未获书面许可即接受治疗的，按总赔付金额的 60% 赔付</b>。' +
    '紧急情况可先在就近的网络或非网络医疗机构接受治疗，但须在<b>开始治疗后 48 小时内</b>通知医疗服务供应商审核。' +
    '</div>';
  return x;
}
/* 一个方案的续保表：成员做列（列头=成员名+产品短名），第1..N年做行，末列当年合计，末行N年合计 */
function projBody(pi, n) {
  const rows = S.members.map((mem) => {
    const it = S.plans[pi] && S.plans[pi][mem.id];
    const m = it ? resolve(it.pid, it.vid) : null;
    const pr = m ? priceOf(mem.id, pi) : null;
    return { mem, m, fee: pr ? pr.base : null, alone: it ? childAlone(mem, pi, it.pid) : false };
  }).filter((r) => r.m && r.fee != null);
  if (!rows.length) return '';
  let sum = 0, all = true;
  const missSet = {};
  let x = '<table class="xl"><tr><th class="corner">' + (S.plans.length === 1 ? '年度' : '方案' + '一二三四五六'[pi]) + '</th>' +
    rows.map((r) => '<th class="mem" style="' + CVsi(pi) + '">' + esc(r.mem.name) + '<span class="d" style="color:inherit">' + esc(r.m.short) + '</span></th>').join('') +
    '<th class="sc" style="' + CVsi(pi) + '">当年合计</th></tr>';
  for (let k = 1; k <= n; k++) {
    const cells = rows.map((r) => {
      const age = Number(r.mem.age) + k - 1;
      const rf = k === 1 ? { fee: r.fee } : renewalFee(r.m.key, r.m.vid, age, r.mem.social, r.alone);
      return { age: age, fee: rf.fee != null ? rf.fee : null, msg: rf.msg || null };
    });
    const ok = cells.every((c) => c.fee != null);
    const tot = cells.reduce((a, c) => a + (c.fee || 0), 0);
    if (ok) sum += tot; else all = false;
    cells.forEach((c) => { if (c.msg) missSet[c.msg] = (missSet[c.msg] || 0) + 1; });
    x += '<tr><td class="lab">' + labelHTML('第' + k + '年') + '</td>' +
      cells.map((c) => '<td>' + (c.fee != null ? '<span class="fee">' + money(c.fee) + '</span><span class="d">' + c.age + '岁</span>' : '<span class="ne">' + esc(c.msg || '—') + '</span>') + '</td>').join('') +
      '<td class="fee">' + (ok ? money(tot) : '—') + '</td></tr>';
  }
  const miss = [...new Set(rows.filter((r) => !(window.RENEWAL && window.RENEWAL[r.m.key] && window.RENEWAL[r.m.key].rr[r.m.vid || 'default'])).map((r) => r.m.short))];
  x += '<tr class="sum"><td class="lab">' + n + '年合计</td><td colspan="' + (rows.length + 1) + '" style="' + CVsi(pi) + '">' + (all ? money(sum) : '有年份缺续保费率，不出合计') +
    (miss.length ? '<span class="d">续保费率未录：' + esc(miss.join('、')) + '</span>' : '') + '</td></tr>';
  x += '</table>';
  /* 出现「未录 / 无此年龄」时在表下补一句口径说明，避免客户以为是漏算 */
  const msgList = Object.keys(missSet);
  const spNotes = [...new Set(rows.map((r) => RENEW_SPECIAL[r.m.key]).filter((s) => s && s.note).map((s) => s.note))];
  const missPlain = miss.filter((s) => !rows.some((r) => r.m.short === s && RENEW_SPECIAL[r.m.key]));
  let note = PROJ_NOTE;
  if (msgList.length) {
    const noRate = msgList.filter((m) => m !== '超龄需转成人计划');
    if (noRate.length) {
      note += ' 表中「' + noRate.join('」「') + '」表示该产品未收录可用的续保费率表' +
        (missPlain.length ? '（' + missPlain.join('、') + ' 无逐年续保费率表）' : '') +
        '；为避免低估保费，一律不做推算，可让顾问人工测算后补入。';
    }
    if (msgList.includes('超龄需转成人计划')) {
      note += ' 表中「超龄需转成人计划」表示该续保年度已超过条款约定的最高投保年龄，须转保同类成人计划，不出保费。';
    }
  }
  if (spNotes.length) note += ' ' + spNotes.join(' ');
  x += '<div class="d" style="padding:8px 2px;line-height:1.7">' + esc(note) + '</div>';
  return x;
}
function declText() {
  const d = new Date();
  return '保障责任、免责条款及核保结果以保险合同和保险公司审核为准 ' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function signLine() {
  if (!S.sign.org && !S.sign.name) return '完成人：待填落款';
  return [S.sign.org, S.sign.name, S.sign.contact].filter(Boolean).join(' · ');
}
/* 分段布局：一整张表的产品都属于同一分类、且产品库登记了原责任图排列时，按分段+展示名出 */
function segmentsFor(items) {
  const cats = new Set(items.filter((it) => it.m).map((it) => it.m.category));
  if (cats.size !== 1) return null;
  return (M.categoryLayouts || {})[[...cats][0]] || null;
}
function hnetOf(it) {
  if (!it.m) return [];
  return (it.m.hospitalNetworks || []).filter((x) => !Array.isArray(x.plans) || x.plans.includes(it.m.vid));
}
function hnetRow(items) {
  if (!items.some((it) => hnetOf(it).length)) return '';
  return '<tr class="hnetrow"><td class="lab">' + labelHTML('医院名单查询') + '<span class="d">扫码看官方名单</span></td>' +
    items.map((it) => {
      const es = hnetOf(it);
      if (!es.length) return '<td class="ne">—</td>';
      return '<td class="hnet">' + es.map((x) => '<a href="' + esc(x.url) + '" target="_blank" rel="noopener"><img src="' + esc(x.qr) + '" alt="' + esc(x.label) + '"><span class="d">' + esc(x.label) + '</span></a>').join('') + '</td>';
    }).join('') + '</tr>';
}
/* 一张对比表的主体行：分段（含医院名单插槽）/ 平铺两种 */
function cmpBody(items, cellOf, edit) {
  const e = S.exp;
  const list = ROWS.filter((r) => e.rows.includes(r));
  const extra = [];
  items.forEach((it) => (it.m && it.m.rows || []).forEach((r) => { if (!ROWS.includes(r.row) && !extra.includes(r.row)) extra.push(r.row); }));
  const all = list.concat(extra);
  const seg = segmentsFor(items);
  let x = '';
  const rowHtml = (k) => '<tr><td class="lab">' + labelHTML((seg && seg.displayLabel && seg.displayLabel[k]) || k) +
    (edit ? '<button class="rowx" data-hide="' + esc(k) + '" title="隐藏这一行">×</button>' : '') + '</td>' +
    items.map((it) => cellOf(it, k)).join('') + '</tr>';
  if (seg && seg.sections) {
    seg.sections.forEach((sc) => {
      const rs = sc.rows.filter((r) => (r === '@hospitalNetworks' ? items.some((it) => hnetOf(it).length) : all.includes(r)));
      if (!rs.length) return;
      x += '<tr class="secrow"><td colspan="' + (items.length + 1) + '">' + esc(sc.title) + '</td></tr>';
      rs.forEach((r) => { x += r === '@hospitalNetworks' ? hnetRow(items) : rowHtml(r); });
    });
    const usedKeys = new Set([].concat.apply([], seg.sections.map((s) => s.rows)));
    all.filter((r) => !usedKeys.has(r)).forEach((r) => { x += rowHtml(r); });
  } else {
    all.forEach((r) => { x += rowHtml(r); });
    x += hnetRow(items);
  }
  return x;
}

function renderCards() {
  const host = $('#cards');
  const e = S.exp;
  applyCardStyle(host);
  const memLine = S.members.map((m) => m.name + ' ' + m.age + '岁').join(' · ');
  const firm = S.sign.org || '';
  let html = '';

  /* 总览卡：成员 × 方案 */
  {
    const body = '<table class="xl"><colgroup><col class="lc">' + S.plans.map(() => '<col>').join('') + '</colgroup>' +
      '<tr><th class="corner">成员</th>' + S.plans.map((_, i) => thScheme(i)).join('') + '</tr>' +
      S.members.map((mem, mi) => {
        return '<tr><td class="lab">' + labelHTML(mem.name) + '<span class="d">' + mem.age + '岁 · ' + mem.social + '</span></td>' +
          S.plans.map((pl, pi) => {
            const it = pl[mem.id];
            if (!it) return '<td class="ne">未选</td>';
            const m = resolve(it.pid, it.vid); const pr = priceOf(mem.id, pi);
            const adds = pickedAddons(mem.id, pi);
            return '<td><b>' + edSpan('ov|' + pi + '|' + mi + '|p', labelHTML(m.short)) + '</b>' +
              '<span class="d">' + esc(axisText(m.axes || {}) || '—') + '</span>' +
              (pr && pr.price != null ? '<div class="fee">' + money(pr.price) + psTag(m) + '</div>' : (pr && pr.msg ? '<div class="ne">' + esc(pr.msg) + '</div>' : '')) +
              adds.map((x) => '<span class="d">＋ ' + esc(x.label) + ' ' + money(x.v) + '</span>').join('') + '</td>';
          }).join('') + '</tr>';
      }).join('') +
      '<tr class="sum"><td class="lab">全家保费<span class="d">首年合计</span></td>' +
      S.plans.map((_, i) => {
        const t = planTotal(i); const sv = t.orig - t.sum; const tot = t.sum + t.add;
        return '<td class="fee" style="' + CVsi(i) + '">' + (tot ? money(tot) : '—') + (sumScope(i) ? '<span class="pscope">' + esc(sumScope(i)) + '</span>' : '') +
          (sv > 0 ? '<span class="d">原价' + money(t.orig) + ' 家庭折扣省' + money(sv) + '</span>' : '') +
          (t.add ? '<span class="d">主险' + money(t.sum) + ' ＋ 加油包' + money(t.add) + '</span>' : '') + '</td>';
      }).join('') +
      '</tr></table>';
    html += sheetCard('pv0', firm, '家庭医疗险方案', memLine, body, 1 + S.plans.length);
  }

  if (e.view === 'each') {
    S.members.forEach((mem, mi) => {
      const items = S.plans.map((pl, pi) => {
        const it = pl[mem.id];
        return { m: it ? resolve(it.pid, it.vid) : null, fee: it ? priceOf(mem.id, pi) : null, adds: it ? pickedAddons(mem.id, pi) : [], k: pi };
      });
      const used = items.filter((it) => it.m);
      const head = used.length === 1
        ? '<th class="sc" style="' + CVsi(items.findIndex((it) => it.m)) + '">所选方案</th>'
        : S.plans.map((_, i) => thScheme(i)).join('');
      let body = '<table class="xl"><colgroup><col class="lc">' + S.plans.map(() => '<col>').join('') + '</colgroup>' +
        '<tr><th class="corner">' + esc(mem.name) + '</th>' + head + '</tr>' +
        keyRowsHtml('e|' + mi, items) +
        cmpBody(items, (it, k) => rowCellOf(it.k, mi, k), e.edit) +
        '</table>';
      const ttl = used.length === 1 ? mem.name + ' · 保障责任' : mem.name + ' · 方案对比';
      html += sheetCard('pv' + (mi + 1), firm, ttl, mem.age + '岁 · ' + mem.social, body, 1 + (used.length === 1 ? 1 : S.plans.length));
    });
  }

  if (e.view === 'all') {
    const single = S.plans.length === 1;
    S.plans.forEach((pl, si) => {
      const hasAny = S.members.some((m) => pl[m.id]);
      if (!hasAny) return;
      const items = S.members.map((mem, mi) => {
        const it = pl[mem.id];
        return { m: it ? resolve(it.pid, it.vid) : null, fee: it ? priceOf(mem.id, si) : null, adds: it ? pickedAddons(mem.id, si) : [], k: mi };
      });
      let body = '<table class="xl"><colgroup><col class="lc">' + S.members.map(() => '<col>').join('') + '</colgroup>' +
        '<tr><th class="corner">' + (single ? '保障' : '方案' + '一二三四五六'[si]) + '</th>' +
        S.members.map((m) => '<th class="mem" style="' + CVsi(si) + '">' + esc(m.name) + '<span class="d">' + m.age + '岁·' + m.social + '</span></th>').join('') + '</tr>' +
        keyRowsHtml('f|' + si, items) +
        cmpBody(items, (it, k) => rowCellOf(si, it.k, k), e.edit);
      const t = planTotal(si); const sv = t.orig - t.sum; const tot = t.sum + t.add;
      body += '<tr class="sum"><td class="lab">全家保费<span class="d">首年合计</span></td>' +
        '<td colspan="' + S.members.length + '" style="' + CVsi(si) + '">' + (tot ? money(tot) : '—') + (sumScope(si) ? '<span class="pscope">' + esc(sumScope(si)) + '</span>' : '') +
        (sv > 0 ? '<span class="d">原价' + money(t.orig) + ' · 家庭折扣省' + money(sv) + '</span>' : '') +
        (t.add ? '<span class="d">主险' + money(t.sum) + ' ＋ 已选加油包' + money(t.add) + '（加油包不参与家庭折扣）</span>' : '') +
        '</td></tr></table>';
      const ttl = single ? '全家保障一览' : '方案' + '一二三四五六'[si] + ' · 全家保障一览';
      html += sheetCard('pvA' + si, single ? firm : [firm, '方案' + '一二三四五六'[si]].filter(Boolean).join(' · '), ttl, memLine, body, 1 + S.members.length);
    });
  }

  if (e.renew) {
    const rbody = S.plans.map((pl, si) => projBody(si, e.renew)).filter(Boolean).join('<div style="height:12px"></div>');
    /* 续保表每张 = 1 个年度列 + 有产品的成员列 + 1 个当年合计列 */
    const rcols = 2 + Math.max(1, ...S.plans.map((pl) => S.members.filter((m) => pl[m.id]).length));
    if (rbody) {
      html += sheetCard('pvR', firm, '后续保费测算', '未来 ' + e.renew + ' 年', rbody, rcols);
    } else {
      html += sheetCard('pvR', firm, '后续保费测算', '未来 ' + e.renew + ' 年', '<div class="muted" style="padding:6px 2px">先在方案里配上产品，再生成续保测算。</div>');
    }
  }
  const hasXsd = S.plans.some((pl) => S.members.some((m) => pl[m.id] && pl[m.id].pid === 'xsd_2026'));
  if (e.hosp && hasXsd) {
    html += sheetCard('pvH', firm, '昂贵医院参考清单', 'MSH 欣生代2026 · 仅选项二「含昂贵医院」适用', hospBodyHtml(), 1, true);
  }
  if (e.exam && hasXsd) {
    html += sheetCard('pvE', firm, '门诊大型检查项目', 'MSH 欣生代2026 · 备注3 · 按年限额赔付', bigExamBodyHtml(), 1, true);
  }
  if (e.auth && hasXsd) {
    html += sheetCard('pvP', firm, '事先授权须知', 'MSH 欣生代2026 · 备注4 · 未获许可按 60% 赔付', preAuthBodyHtml(), 1, true);
  }
  if (e.reason) {
    html += sheetCard('pvS', firm, '顾问推荐理由', '', '<div style="font-size:13px;line-height:1.9;white-space:pre-wrap;padding:4px 2px">' + esc(e.reason) + '</div><div class="muted" style="padding:4px 2px;font-size:10.5px">以上为顾问个人观点，不属于保险责任。</div>');
  }
  host.innerHTML = html;
  host.classList.toggle('editing', !!e.edit);
  host.querySelectorAll('[data-shot]').forEach((b) => b.onclick = () => shot(b.dataset.shot));
  host.querySelectorAll('[data-hide]').forEach((b) => b.onclick = () => {
    const r = b.dataset.hide; const i = e.rows.indexOf(r);
    if (i >= 0) e.rows.splice(i, 1);
    save(); renderPanel(); renderCards();
  });
}

/* ---------------- export ---------------- */
/* 导出必须按「设计稿宽度」出图：手机视口只有 366px，直接截会把表格压扁、字挤在一起，
   PDF 再放大到 A4 就是花的。这里把卡片克隆到屏外、按原设计宽度（430 或 794）重排后再截。
   cols: 传 [{el, isLast}] 便于一次性量好高度、决定倍率。 */
const CANVAS_MAX_PIX = 15000000;   // iOS Safari 单张画布上限约 1600 万像素，留点余量
function offscreenHost() {
  const host = $('#cards');
  const box = document.createElement('div');
  box.id = 'cards';                       // 复用 #cards 的版式/配色规则，原节点临时改名避让
  box.className = 'cards';
  box.setAttribute('data-style', host.getAttribute('data-style') || '');
  box.setAttribute('data-layout', host.getAttribute('data-layout') || '');
  box.style.cssText = 'position:absolute;left:-99999px;top:0;width:1400px;background:#fff;pointer-events:none;' +
    (host.getAttribute('style') || '');
  const restore = () => { box.remove(); host.id = 'cards'; };
  host.id = 'cardsLive';
  document.body.appendChild(box);
  return { box, restore };
}
/* PDF 用：把中间的免责声明收掉，只在最后一张保留，读起来才像一份方案书而不是一叠传单 */
function cloneForExport(el, keepDecl) {
  const c = el.cloneNode(true);
  c.removeAttribute('id');
  c.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id'));
  c.style.width = '';
  c.style.maxWidth = '';
  if (!keepDecl) { const d = c.querySelector('.decl'); if (d) d.remove(); }
  return c;
}
function sheetCanvases(canvases, gap) {
  const W = Math.max(...canvases.map((c) => c.width));
  const H = canvases.reduce((s, c) => s + c.height, 0) + gap * Math.max(0, canvases.length - 1);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
  let y = 0;
  canvases.forEach((c, i) => {
    ctx.drawImage(c, Math.round((W - c.width) / 2), y);
    y += c.height + (i < canvases.length - 1 ? gap : 0);
  });
  return out;
}
function downloadCanvas(cv, name) {
  const done = (url) => {
    const a = document.createElement('a');
    a.download = name; a.href = url;
    document.body.appendChild(a); a.click(); a.remove();
  };
  if (cv.toBlob) cv.toBlob((b) => done(URL.createObjectURL(b)), 'image/png');
  else done(cv.toDataURL('image/png'));
}
/* 微信内置浏览器不给下载文件，只能长按存图 —— 这两步是手机端真正能落地的路径 */
const inWeChat = () => /MicroMessenger/i.test(navigator.userAgent);
/* 手机上统一走预览层：微信根本不给下载，Safari 下载又常被拦，长按存图才是能落地的路径 */
const onPhone = () => inWeChat() || ('ontouchstart' in window && innerWidth < 900);
let previewUrl = '';
function previewImage(url, name) {
  if (previewUrl) { try { URL.revokeObjectURL(previewUrl); } catch (e) {} }
  previewUrl = url;
  closeOvl();
  const mask = document.createElement('div');
  mask.className = 'imgv-mask';
  mask.innerHTML = '<div class="imagev">' +
    '<div class="hint2">长按图片 → 保存到相册</div>' +
    '<div class="scroll"><img alt="方案长图" src="' + url + '"></div>' +
    '<div class="acts">' +
      (inWeChat() ? '' : '<a class="btn sm" href="' + url + '" download="' + esc(name) + '">下载图片</a>') +
      '<button class="btn sm pri" data-close>知道了</button></div>' +
    '</div>';
  const shut = () => { mask.remove(); if (previewUrl === url) { try { URL.revokeObjectURL(url); } catch (e) {} previewUrl = ''; } };
  mask.addEventListener('click', (e) => { if (e.target === mask || e.target.hasAttribute('data-close')) shut(); });
  document.body.appendChild(mask);
}
function deliverCanvas(cv, name) {
  const toUrl = (fn) => (cv.toBlob ? cv.toBlob((b) => fn(URL.createObjectURL(b)), 'image/png') : fn(cv.toDataURL('image/png')));
  /* 手机上统一走预览层：微信根本不给下载，Safari 下载又常被拦，长按存图才是能落地的路径 */
  if (onPhone()) {
    toUrl((url) => previewImage(url, name));
    return;
  }
  toUrl((url) => {
    const a = document.createElement('a');
    a.download = name; a.href = url;
    document.body.appendChild(a); a.click(); a.remove();
  });
}
function shot(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const h = offscreenHost();
  const c = cloneForExport(el, true);
  h.box.appendChild(c);
  html2canvas(c, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 1400 })
    .then((cv) => { deliverCanvas(cv, '方案-' + id + '.png'); pushHistory(); if (!onPhone()) toast('图片已生成'); })
    .catch((err) => {
      console.warn('shot failed', err);
      toast('这张图太大，手机生成失败：改用「下载 PDF」或减少成员后再试');
    })
    .then(() => h.restore());
}
/* 全部导出 = 一整张竖版长图（手机上逐张下载既麻烦又常被浏览器拦） */
async function exportAll() {
  const els = [...document.querySelectorAll('#cards .sheet')];
  if (!els.length) { toast('还没有可导出的内容'); return; }
  const btn = $('#expAll');
  const old = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '正在合成…'; }
  const h = offscreenHost();
  try {
    const clones = els.map((el, i) => cloneForExport(el, i === els.length - 1));
    clones.forEach((c) => h.box.appendChild(c));
    await new Promise((r) => setTimeout(r, 60));           // 等布局落定
    /* 统一宽度：各卡片列数不同（430/600/740），拼成一张时宽度不统一就会左右参差；
       宽度还要按手机来定——430 是手机竖版的设计宽，微信里铺满屏幕时字正好是正常阅读大小，
       图再宽就会被缩放成小字，得双指放大才看得清 */
    const w = (S.exp.layout === 'a4') ? 794 : 430;
    clones.forEach((c) => { c.style.width = w + 'px'; c.style.maxWidth = w + 'px'; });
    await new Promise((r) => setTimeout(r, 40));
    const gapCss = Math.round(w * 0.03);
    const totalCss = clones.reduce((s, c) => s + c.offsetHeight, 0) + gapCss * (clones.length - 1);
    let scale = 2;
    while (w * scale * totalCss * scale > CANVAS_MAX_PIX && scale > 1.1) scale -= 0.25;
    const list = [];
    for (const c of clones) list.push(await html2canvas(c, { scale, backgroundColor: '#ffffff', useCORS: true, windowWidth: 1400 }));
    const cv = sheetCanvases(list, Math.round(gapCss * scale));
    const who = (S.sign.name || '客户').replace(/[\\/:*?"<>|]/g, '');
    deliverCanvas(cv, '家庭医疗方案-' + who + '.png');
    pushHistory();
    if (!onPhone()) toast(clones.length > 1 ? '已合成 1 张长图，共 ' + clones.length + ' 段' : '图片已生成');
  } catch (err) {
    console.warn('exportAll failed', err);
    toast('长图生成失败：试试「下载 PDF」，或关掉其他应用腾出内存');
  } finally {
    h.restore();
    if (btn) { btn.disabled = false; btn.textContent = old; }
  }
}
/* 交给 jsPDF 前先降采样：整张 1600px 宽的大图直接塞进去，jsPDF 序列化会慢到假死 */
function fitJpeg(cv, targetPt) {
  const px = Math.min(cv.width, Math.max(700, Math.round(targetPt * 2)));
  if (px >= cv.width) return cv.toDataURL('image/jpeg', 0.92);
  const h = Math.round(cv.height * px / cv.width);
  const out = document.createElement('canvas');
  out.width = px; out.height = h;
  const c = out.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, px, h);
  c.drawImage(cv, 0, 0, cv.width, cv.height, 0, 0, px, h);
  return out.toDataURL('image/jpeg', 0.92);
}
/* PDF：自动切 A4 版式；整份文档连续排版，页满才断页，切分点优先落在表格行边界 */
function exportPdf() {
  if (!window.jspdf) { toast('PDF 组件没加载，先用截图下载'); return exportAll(); }
  const needSwitch = S.exp.layout !== 'a4';
  if (needSwitch) { S.exp.layout = 'a4'; save(); renderPanel(); renderCards(); }
  const run = async () => {
    const els = [...document.querySelectorAll('#cards .sheet')];
    if (!els.length) { toast('还没有可导出的内容'); return; }
    const h = offscreenHost();
    try {
      const { jsPDF } = window.jspdf;
      /* PDF 一律按 A4 版心 794px 重排：手机上视口只有 366px，直接截会把三列表压成一条缝，
         再放大到 A4 就满页糊字——这是之前「PDF 看着乱」的真正原因。 */
      const clones = els.map((el, i) => cloneForExport(el, i === els.length - 1));
      clones.forEach((c) => h.box.appendChild(c));
      await new Promise((r) => setTimeout(r, 60));
      const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
      const PW = pdf.internal.pageSize.getWidth(), PH = pdf.internal.pageSize.getHeight();
      const M = 26, CW = PW - M * 2, BOT = PH - M, PAGEH = PH - M * 2;
      let y = M;                     // 当前页已用到的纵向位置
      for (const el of clones) {
        const cv = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true, windowWidth: 1400 });
        const box = el.getBoundingClientRect();
        const cssW = box.width || cv.width;
        const ratio = cv.width / cssW;       // 画布像素 / CSS 像素
        const ptPerCss = CW / cssW;          // 每 CSS 像素合多少 pt
        const totalCss = cv.height / ratio;
        const cardPt = totalCss * ptPerCss;  // 这张卡在 PDF 上的高度
        const PAGE_ONE = PAGEH - 2;
        const rowBottoms = [...el.querySelectorAll('tr')]
          .map((tr) => tr.getBoundingClientRect().bottom - box.top)
          .filter((v) => v > 0);
        /* 表头高度：续页时重复这一段，避免第二页只看到半张没有列名、也没有产品名的表。
           取到「首年保费」那一行为止（含产品/计划/首年保费三条关键行），并限制不超过可用高度的 30% */
        const allTr = [...el.querySelectorAll('tr')];
        const keyTr = allTr.find((tr) => /首年保费/.test(tr.textContent)) || allTr[0];
        const headCss = keyTr ? Math.min(Math.max(0, keyTr.getBoundingClientRect().bottom - box.top), ((BOT - M) / ptPerCss) * 0.3) : 0;
        const drawSlice = (cssFrom, cssTo, atY) => {
          const sy = Math.round(cssFrom * ratio), sh = Math.max(1, Math.round((cssTo - cssFrom) * ratio));
          const slice = document.createElement('canvas');
          slice.width = cv.width; slice.height = sh;
          slice.getContext('2d').drawImage(cv, 0, sy, cv.width, sh, 0, 0, cv.width, sh);
          pdf.addImage(slice.toDataURL('image/jpeg', 0.94), 'JPEG', M, atY, CW, (cssTo - cssFrom) * ptPerCss, undefined, 'FAST');
        };
        if (cardPt <= PAGE_ONE) {
          /* ① 一页装得下：接在当前页后面，放不下就整张换页 —— 责任表永远不跨页断开 */
          if (y > M + 1 && BOT - y < cardPt) { pdf.addPage(); y = M; }
          pdf.addImage(fitJpeg(cv, CW), 'JPEG', M, y, CW, cardPt, undefined, 'FAST');
          y += cardPt + 10;
          continue;
        }
        if (cardPt <= PAGE_ONE * 1.45) {
          /* ② 略超一页（一张完整的责任表）：单独起页，整张等比缩到一页内。
             不切成两半，客户翻 PDF 时看到的是一整张表，不是"上半页+下半页" */
          if (y > M + 1) { pdf.addPage(); y = M; }
          const k = PAGE_ONE / cardPt;
          const wPt = CW * k;
          pdf.addImage(fitJpeg(cv, wPt), 'JPEG', M + (CW - wPt) / 2, M, wPt, PAGE_ONE, undefined, 'FAST');
          y = PH - M;
          continue;
        }
        /* ③ 真超长（一张表顶一页半以上）：单独起页，按表格行切分，续页重复表头 */
        if (y > M + 1) { pdf.addPage(); y = M; }
        let start = 0, seg = 0;
        while (start < totalCss - 1) {
          if (BOT - y < 90) { pdf.addPage(); y = M; }
          const head = seg > 0 && headCss > 0 ? headCss : 0;
          const availCss = (BOT - y) / ptPerCss - head;
          if (availCss < 50) { pdf.addPage(); y = M; continue; }
          let take = Math.min(availCss, totalCss - start);
          if (take < totalCss - start) {                   // 需要断页：找最近的行下沿
            const cand = rowBottoms.filter((b) => b > start + availCss * 0.45 && b <= start + availCss);
            if (cand.length) take = Math.max(...cand) - start;
          }
          if (head) { drawSlice(0, head, y); y += head * ptPerCss; }
          drawSlice(start, start + take, y);
          y += take * ptPerCss;
          start += take;
          seg++;
          if (start < totalCss - 1) { pdf.addPage(); y = M; }
        }
        y += 10;                                             // 卡片间距
      }
      /* 页码（ASCII，避免中文字体缺失） */
      const total = pdf.internal.getNumberOfPages();
      for (let i = 1; i <= total; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8); pdf.setTextColor(150);
        pdf.text(i + ' / ' + total, PW / 2, PH - 12, { align: 'center' });
      }
      const who = (S.sign.name || '客户').replace(/[\\/:*?"<>|]/g, '');
      pdf.save('家庭医疗方案-' + who + '.pdf');
      toast(inWeChat() ? '已生成 ' + total + ' 页；微信存不了 PDF，点右上角「在浏览器中打开」再下载' : 'PDF 已生成，共 ' + total + ' 页');
      pushHistory();
    } catch (e) {
      console.warn('pdf failed', e);
      toast('PDF 生成失败，改用「导出长图」试试');
    } finally {
      h.restore();
    }
  };
  needSwitch ? setTimeout(run, 300) : run();
}
function exportHtml() {
  const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n');
  const body = document.getElementById('cards').innerHTML;
  /* 模板／版式／配色都挂在 #cards 上（data-style、data-layout、内联 --a1…），导出的静态页要原样带上，否则打开是默认样式 */
  const host = document.getElementById('cards');
  const attrs = ' id="cards" class="cards" data-style="' + esc(host.dataset.style || '') + '"' +
    ' data-layout="' + esc(host.dataset.layout || '') + '" style="' + esc(host.getAttribute('style') || '') + '"';
  const doc = '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + esc(S.sign.name || '方案') + ' · 家庭医疗险方案</title><style>' + css + 'body{background:#fff;padding:24px;margin:0}.cards{display:block}' + '</style></head><body><div' + attrs + '>' + body + '</div></body></html>';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
  a.download = '方案.html'; a.click();
  pushHistory();
}

/* ---------------- history ---------------- */
const HKEY = 'qidian_history_v1';
function pushHistory() {
  const list = JSON.parse(localStorage.getItem(HKEY) || '[]');
  list.unshift({ id: uid(), at: Date.now(), name: (S.members.map((m) => m.name).join('·')) || '方案', total: planTotal(0).sum, snap: JSON.parse(JSON.stringify(S)) });
  localStorage.setItem(HKEY, JSON.stringify(list.slice(0, 30)));
}
function openHistory() {
  const list = JSON.parse(localStorage.getItem(HKEY) || '[]');
  const body = list.length ? list.map((h) => {
    const d = new Date(h.at);
    return '<div class="hitem"><div><div class="hn">' + esc(h.name) + ' · ' + money(h.total) + '</div><div class="hs">' + d.toLocaleString('zh-CN') + '</div></div><span class="sp"></span><button class="btn sm" data-res="' + h.id + '">载入</button></div>';
  }).join('') : '<p class="muted">还没有存过方案。出图、PDF、HTML 时会自动存一份。</p>';
  const ovl = overlay('<div class="modal"><div class="mh">历史方案<button onclick="closeOvl()">×</button></div><div class="mb">' + body + '<p class="muted" style="margin-top:10px">只存在这台电脑的浏览器里。</p></div></div>', 'center');
  ovl.querySelectorAll('[data-res]').forEach((b) => b.onclick = () => {
    const all = JSON.parse(localStorage.getItem(HKEY) || '[]');
    const hit = all.find((x) => x.id === b.dataset.res);
    if (hit) { S = hit.snap; save(); closeOvl(); renderAll(); toast('已载入历史方案'); }
  });
}
function toast(msg, ms) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms || 1800);
}

/* ---------------- wire ---------------- */
function renderAll() {
  $('#ver').textContent = '数据 ' + M.dataVersion + ' · ' + PRODUCTS.length + ' 款';
  applyTheme(); renderThemes(); renderSign(); renderTbl(); renderLib();
  $('#tabPlan').hidden = S.tab !== 'plan';
  $('#tabExport').hidden = S.tab !== 'export';
  document.querySelectorAll('#steps button').forEach((b) => b.classList.toggle('on', b.dataset.tab === S.tab));
  if (S.tab === 'export') { renderPanel(); renderCards(); }
  $('#samepol').checked = !!S.samepol;
}
function bindStatic() {
  ['org', 'name', 'contact'].forEach((k) => {
    $('#s' + k[0].toUpperCase() + k.slice(1)).onchange = (e) => {
      S.sign[k] = e.target.value.trim(); save(); renderSign();
      if (S.tab === 'export') { renderPanel(); renderCards(); }
    };
  });
  document.querySelectorAll('#steps button').forEach((b) => b.onclick = () => { S.tab = b.dataset.tab; save(); renderAll(); window.scrollTo({ top: 0 }); });
  $('#btnHistory').onclick = openHistory;
  $('#samepol').onchange = (e) => { S.samepol = e.target.checked; save(); renderTbl(); };
  $('#addMember').onclick = () => {
    if (S.members.length >= 6) return toast('最多 6 位成员');
    S.members.push({ id: uid(), name: '成员' + (S.members.length + 1), age: 30, gender: '男', social: '有社保' });
    save(); renderTbl();
  };
  $('#addPlan').onclick = () => {
    if (S.plans.length >= 4) return toast('最多 4 个方案');
    S.plans.push({}); save(); renderTbl();
  };
  $('#delPlan').onclick = () => {
    if (S.plans.length <= 1) return toast('至少保留一个方案');
    S.plans.pop(); save(); renderTbl();
  };
  $('#copyPlan').onclick = () => {
    if (S.plans.length < 2) return toast('先加一个方案');
    const src = JSON.parse(JSON.stringify(S.plans[0]));
    for (let i = 1; i < S.plans.length; i++) S.plans[i] = JSON.parse(JSON.stringify(src));
    save(); renderTbl(); toast('已复制到其他方案');
  };
  $('#goExport').onclick = () => { S.tab = 'export'; save(); renderAll(); window.scrollTo({ top: 0 }); };
  $('#libSearch').onchange = (e) => { S.libQ = e.target.value; save(); renderLib(); };
  $('#libSearch').oninput = (e) => { S.libQ = e.target.value; renderLib(); };

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-cat],[data-tag],[data-del-mem],[data-del-plan],[data-pick],[data-rm],[data-add],[data-pid]');
    if (!t) return;
    if (t.dataset.cat) { S.libCat = t.dataset.cat; save(); renderLib(); return; }
    if (t.dataset.tag) { const g = t.dataset.tag; const i = S.libTags.indexOf(g); i >= 0 ? S.libTags.splice(i, 1) : S.libTags.push(g); save(); renderLib(); return; }
    if (t.dataset.delMem) {
      if (S.members.length <= 1) return toast('至少保留一位成员');
      const id = t.dataset.delMem;
      S.members = S.members.filter((m) => m.id !== id);
      S.plans.forEach((pl) => delete pl[id]);
      save(); renderTbl(); return;
    }
    if (t.dataset.add) { e.stopPropagation(); openAddons(t.dataset.add, Number(t.dataset.pi)); return; }
    if (t.dataset.delPlan) { S.plans.splice(Number(t.dataset.delPlan), 1); save(); renderTbl(); return; }
    if (t.dataset.rm) { delete S.plans[Number(t.dataset.pi)][t.dataset.rm]; clearAdds(t.dataset.rm, Number(t.dataset.pi)); save(); renderTbl(); return; }
    if (t.dataset.pick && !t.dataset.rm) { openPicker(t.dataset.pick, Number(t.dataset.pi)); return; }
    if (t.dataset.pid && !t.closest('.pgrid')) { openProduct(t.dataset.pid, { mid: S.members[0].id, pi: 0 }); return; }
  });

  document.addEventListener('change', (e) => {
    if (e.target.dataset && e.target.dataset.b30) {
      const mem = memOf(e.target.dataset.b30);
      if (mem) { mem.b30 = !!e.target.checked; save(); setTimeout(renderTbl, 0); }
      return;
    }
    const who = e.target.closest('.who'); if (!who) return;
    const mem = memOf(who.dataset.mid); if (!mem) return;
    const f = e.target.dataset.f;
    if (!f) return;
    mem[f] = f === 'age' ? Math.max(0, Math.min(120, Number(e.target.value) || 0)) : e.target.value;
    save();
    /* change 往往由失焦触发（用户点别处/点开弹窗）：此刻浏览器还没提交完 DOM 变更，
       直接重绘会把正在失焦的输入框从树上摘掉，Chrome 报 "node to be removed is no longer a child"。
       推迟一帧再重绘，规避掉这个时序冲突。 */
    setTimeout(() => { renderTbl(); renderLib(); }, 0);
  });

  document.addEventListener('dragstart', (e) => {
    const c = e.target.closest('.lcard'); if (!c) return;
    e.dataTransfer.setData('text/plain', c.dataset.pid);
    e.dataTransfer.effectAllowed = 'copy';
    c.classList.add('dragging');
  });
  document.addEventListener('dragend', (e) => { const c = e.target.closest('.lcard'); if (c) c.classList.remove('dragging'); document.querySelectorAll('.dropok').forEach((x) => x.classList.remove('dropok')); });
  document.addEventListener('dragover', (e) => { const p = e.target.closest('.pick'); if (!p) return; e.preventDefault(); p.classList.add('dropok'); });
  document.addEventListener('dragleave', (e) => { const p = e.target.closest('.pick'); if (p) p.classList.remove('dropok'); });
  document.addEventListener('drop', (e) => {
    const p = e.target.closest('.pick'); if (!p) return;
    e.preventDefault(); p.classList.remove('dropok');
    const pid = e.dataTransfer.getData('text/plain'); if (!pid) return;
    const prod = prodOf(pid); if (!prod) return;
    const mem = memOf(p.dataset.pick);
    if (!canInsure(prod, Number(mem.age))) return toast('该产品不覆盖 ' + mem.age + ' 岁');
    S.plans[Number(p.dataset.pi)][mem.id] = { pid: pid, vid: prod.plans && prod.plans[0] ? prod.plans[0].vid : null };
    save(); renderTbl(); toast('已放入 ' + mem.name + ' 的方案' + '一二三四五六'[Number(p.dataset.pi)]);
  });

  /* 改字：焦点离开格子时把改后的文字存进 override（不动产品库） */
  $('#cards').addEventListener('focusout', (ev) => {
    const sp = ev.target && ev.target.closest ? ev.target.closest('[data-ed]') : null;
    if (!sp) return;
    const key = sp.dataset.ed;
    const txt = sp.innerText.replace(/\u00a0/g, ' ').trim();
    const E = editsMap();
    if (!txt) delete E[key]; else E[key] = txt;
    S.exp.edits = E; save();
    sp.classList.toggle('edited', !!txt);
  });
}
bindStatic();
renderAll();
window.closeOvl = closeOvl;
/* 全局报错兜底：任何异常都弹提示，避免"点了没反应" */
window.addEventListener('error', (e) => toast('出错了：' + e.message, 6000));
window.addEventListener('unhandledrejection', (e) => toast('出错了：' + (e.reason && e.reason.message || e.reason), 6000));
