/* 大阪親子行（連結版）：行程唯讀；每一項旁邊可以按喜歡／不喜歡、寫筆記，大家共用。
   網址 #<鑰匙>/<頁>；鑰匙不會送到網頁主機。行程與筆記在 Supabase（schema trip），照片存在瀏覽器的 IndexedDB 快取。 */
"use strict";
(function(){
const API = "https://vtfkmvnksnzxrlpmhidv.supabase.co/rest/v1/rpc/", PUB = "sb_publishable_v9oBuj-TyonYOCt0IzPDnA_73o1DPNT";
const $ = id => document.getElementById(id);
let S = null, PH = {}, FB = {rev:0, notes:[], votes:[]}, KEY = "";
const ui = {page:"home", sel:{}, opt:{}, who:"", comp:null, busy:false};
const ls = {get(k){try{return localStorage.getItem(k)}catch(e){return null}}, set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};
const wideQ = matchMedia("(min-width:980px)");
const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const H = p => "#" + KEY + "/" + p;
const readHash = () => { const m = /^#([a-z0-9]{26})(?:\/([\w-]*))?$/.exec(location.hash); return m ? {key:m[1], page:m[2] || ""} : null; };
async function rpc(fn, body){
  const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch(API + fn, {method:"POST", headers:{apikey:PUB, "content-type":"application/json"}, body:JSON.stringify({p_key:KEY, ...body}), signal:c.signal, referrerPolicy:"no-referrer"});
    if (!r.ok) { let m = ""; try { m = (await r.json()).message; } catch (e) {} throw Object.assign(new Error(m || "http"), {code:m || "http"}); }
    return await r.json();
  } finally { clearTimeout(t); }
}
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const safeUrl = u => /^https:\/\//i.test(u || "") ? u : "";
// 簡單標記：**粗體**、!!紅字!!、[文字](網址)
const md = s => esc(s)
  .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/!!(.+?)!!/g, '<span class="warn">$1</span>');
const plain = s => String(s || "").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\*\*|!!/g, "");

/* ---------- 時間與車程：Google 時間＋5 分；包車一天 10 小時，超過每小時 ¥5,000 ---------- */
const hm = t => { const m = /(\d{1,2})[:：](\d{2})/.exec(t || ""); return m ? +m[1] * 60 + +m[2] : null; };
const fmt = n => `${String(Math.floor(n / 60) % 24).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const dur = v => { const m = /^(?:(\d+)h)?(\d+)?$/.exec(String(v || "").split("～").pop().replace(/\s|分/g, "")); return m && (m[1] || m[2]) ? (+m[1] || 0) * 60 + (+m[2] || 0) : null; };
const fmtDur = n => n >= 60 ? `${Math.floor(n / 60)} 小時${n % 60 ? ` ${n % 60} 分` : ""}` : `${n} 分`;
const leg = it => { const g = dur(it.gm); return g !== null ? g + 5 : dur(it.drive); };
function charter(d){
  if (d.mode[0] !== "charter") return "";
  const mv = d.items.filter(i => i.k === "move" && hm(i.t) !== null), legs = mv.filter(i => i.route && leg(i) !== null && !/^(計程車|走路)/.test(i.txt));
  if (!mv.length || !legs.length) return "";
  const s = hm(mv[0].t), e = Math.max(...legs.map(i => hm(i.t) + leg(i))), over = e - s - 600;
  return `<span class="num${over > 0 ? " over" : ""}">包車 ${fmt(s)}～約 ${fmt(e)}（${fmtDur(e - s)}${over > 0 ? `，超過 10 小時 ${fmtDur(over)}，超時每小時 ¥5,000` : ""}）</span>`;
}
function legsTotal(d){ const l = d.items.filter(i => i.k === "move" && i.gm && leg(i) !== null); return l.length ? `<span class="num">車程共約 ${fmtDur(l.reduce((a, i) => a + leg(i), 0))}</span>` : ""; }

/* ---------- 頁面清單與翻頁 ---------- */
const pages = () => ["home", ...S.days.map(d => d.id), ...(S.shop && S.shop.length ? ["shop"] : []), ...(S.eat && S.eat.length ? ["eat"] : []), "todo", "more"];
const dayOf = id => S.days.find(d => d.id === id);
const label = id => id === "home" ? "總覽" : id === "todo" ? "待辦清單" : id === "more" ? "連結和備註" : id === "shop" ? "超商推薦" : id === "eat" ? "附近吃什麼" : `${dayOf(id).d} ${dayOf(id).title}`;
function jst(){ const p = new Intl.DateTimeFormat("en-CA", {timeZone:"Asia/Tokyo", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hour12:false}).formatToParts(new Date()).reduce((a, x) => (a[x.type] = x.value, a), {}); return {date:`${p.year}-${p.month}-${p.day}`, min:(+p.hour % 24) * 60 + +p.minute}; }
function go(id, push){
  const ps = pages(); if (!ps.includes(id)) id = "home";
  const dir = ps.indexOf(id) - ps.indexOf(ui.page); ui.page = id;
  if (push !== false && location.hash !== H(id)) history.pushState(null, "", H(id));
  render(dir > 0 ? "r" : dir < 0 ? "l" : ""); scrollTo(0, 0); centerTab();
}
function centerTab(){ const t = document.querySelector(".tabs [aria-current]"), bar = document.querySelector(".tabs"); if (t) bar.scrollLeft = t.offsetLeft - (bar.clientWidth - t.offsetWidth) / 2; }
const step = n => { const ps = pages(), i = ps.indexOf(ui.page) + n; if (ps[i] && leave()) { ui.comp = null; go(ps[i]); } };

/* ---------- 共用小零件 ---------- */
const ST = {booked:"已訂", walkin:"當天買票", open:"未定", opt:"有空再去"};
const tag = s => ST[s] ? `<span class="tag ${s}">${ST[s]}</span>` : "";
const mapUrl = (m, name) => !m ? "" : /^\d+$/.test(m) ? `https://maps.google.com/?cid=${m}` : safeUrl(m) || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(m)}`;
const mapBtn = it => it.map ? `<a class="map" href="${esc(mapUrl(String(it.map)))}" target="_blank" rel="noopener">Google 地圖</a>` : "";
const pics = list => (list || []).filter(p => PH[p.k]);
const firstPic = it => { const l = pics(it.photos || (it.picks || []).flatMap(p => p.photos || []).concat((it.options || []).flatMap(o => o.photos || []))); return l[0] ? l[0].k : ""; };
const img = (k, attr) => `<img data-k="${esc(k)}" src="${SRC[k] || BLANK}" ${attr}>`;
function carousel(it){
  const l = pics(it.photos); if (!l.length) return "";
  const pt = l.some(p => PH[p.k].h > PH[p.k].w);
  return `<div class="car" data-caps="${esc(JSON.stringify(l.map(p => p.cap || "")))}"><div class="track${pt ? " pt" : ""}" tabindex="0" aria-label="${esc(it.name)}的照片">${l.map(p => img(p.k, `width="${+PH[p.k].w}" height="${+PH[p.k].h}" alt="${esc(p.cap || it.name)}"`)).join("")}</div>${l.length > 1 ? `<span class="cnt num">1/${l.length}</span><button class="go" data-go="-1" type="button" aria-label="上一張" hidden>‹</button><button class="go" data-go="1" type="button" aria-label="下一張">›</button>` : ""}</div><p class="cap">${esc(l[0].cap)}</p>`;
}
function initCars(root){
  root.querySelectorAll(".car").forEach(c => {
    const t = c.querySelector(".track"), n = t.children.length; if (n < 2) return;
    const caps = JSON.parse(c.dataset.caps), cap = c.nextElementSibling, b = c.querySelectorAll(".go"), cnt = c.querySelector(".cnt"); let cur = 0;
    t.addEventListener("scroll", () => { const i = Math.round(t.scrollLeft / t.clientWidth); if (i === cur || i < 0 || i >= n) return; cur = i; cnt.textContent = `${i + 1}/${n}`; cap.textContent = caps[i]; b[0].hidden = !i; b[1].hidden = i === n - 1; }, {passive:true});
    b.forEach(x => x.addEventListener("click", () => t.scrollTo({left:(cur + +x.dataset.go) * t.clientWidth, behavior:matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth"})));
  });
}
const igLinks = it => (it.ig || []).filter(x => safeUrl(x[1])).map(x => `<a href="${esc(x[1])}" target="_blank" rel="noopener">IG｜${esc(x[0])}</a>`).join("");

/* ---------- 照片：先看瀏覽器裡有沒有，沒有才下載；眼前這頁的先抓，其他的慢慢補 ---------- */
const SRC = {}; let idb = null, pumping = false;
const openDB = () => new Promise(r => { try { const q = indexedDB.open("trip-photos", 1); q.onupgradeneeded = () => q.result.createObjectStore("p"); q.onsuccess = () => r(q.result); q.onerror = () => r(null); } catch (e) { r(null); } });
const okSrc = s => typeof s === "string" && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s);
function put(k, s){ if (!okSrc(s)) return; SRC[k] = s; document.querySelectorAll(`img[data-k="${CSS.escape(k)}"]`).forEach(i => { i.src = s; }); }
async function loadCached(){
  idb = await openDB(); if (!idb) return;
  await new Promise(r => { try { const q = idb.transaction("p").objectStore("p").openCursor(); q.onsuccess = () => { const c = q.result; if (!c) return r(); if (PH[c.key]) put(c.key, c.value); c.continue(); }; q.onerror = () => r(); } catch (e) { r(); } });
}
const miss = new Set();
async function pump(){
  if (pumping) return; pumping = true; let fails = 0;
  while (fails < 3) {
    const want = k => PH[k] && !SRC[k] && !miss.has(k);
    const now = [...new Set([...document.querySelectorAll("img[data-k]")].map(i => i.dataset.k))].filter(want), ks = (now.length ? now : Object.keys(PH).filter(want)).slice(0, 8);
    if (!ks.length) break;
    try { const g = await rpc("trip_photos", {p_ks:ks}); ks.forEach(k => { if (!okSrc(g[k])) return miss.add(k); put(k, g[k]); try { idb && idb.transaction("p", "readwrite").objectStore("p").put(g[k], k); } catch (e) {} }); fails = 0; }
    catch (e) { fails++; await new Promise(r => setTimeout(r, 2500 * fails)); }
  }
  pumping = false;
}

/* ---------- 喜歡／不喜歡、筆記 ---------- */
const CK = "✓";
let IDX = {};
function index(){ IDX = Object.create(null); const a = (o, d, k) => { IDX[o.id] = {o, d, k}; };
  S.days.forEach(d => { a(d, d, "day"); d.items.forEach(i => { a(i, d, i.k); (i.picks || []).forEach(p => a(p, d, "pick")); (i.options || []).forEach(p => a(p, d, "option")); }); });
  [["todo", S.todo], ["unk", S.unk], ["out", S.out]].forEach(([k, l]) => l.forEach(t => a(t, null, k)));
  (S.shop || []).concat(S.eat || []).forEach(c => (c.items || []).forEach(t => a(t, null, "shop"))); }
const notesOf = t => FB.notes.filter(n => n.t === t);
const isDone = t => { const v = FB.votes.find(x => x.t === t.id && x.who === CK); return v ? v.v === 2 : !!t.done; };
const likes = (t, v) => FB.votes.filter(x => x.t === t && x.v === v && x.who !== CK).map(x => x.who);
const when = s => { const d = new Date(s); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
function voteRow(t, name){
  const b = (v, w) => { const l = likes(t, v); return `<button type="button" class="vb ${v > 0 ? "up" : "dn"}" data-a="vote" data-t="${esc(t)}" data-v="${v}" aria-pressed="${l.includes(ui.who)}"><span aria-hidden="true">${v > 0 ? "👍" : "👎"}</span> ${w}${l.length ? `<b>${l.map(esc).join("、")}</b>` : ""}</button>`; };
  return `<div class="vrow">${name ? `<span class="vn">${esc(name)}</span>` : ""}<span class="vbs">${b(1, "喜歡")}${b(-1, "不喜歡")}</span></div>`;
}
function compHTML(){
  const c = ui.comp;
  return `<form class="comp" data-comp><textarea id="cmp" rows="3" maxlength="1000" aria-label="筆記" placeholder="想法、提醒、想問的都可以寫">${esc(c.txt)}</textarea><p class="err" role="alert" ${c.err ? "" : "hidden"}>${esc(c.err)}</p>
    <div class="cbar">${c.id ? `<button type="button" class="btn danger" data-a="n-del" ${ui.busy ? "disabled" : ""}>刪除</button>` : `<button type="button" class="lnk" data-a="who">用「${esc(ui.who)}」寫，換人</button>`}<span class="grp"><button type="button" class="btn quiet" data-a="n-cancel">取消</button><button type="submit" class="btn main" ${ui.busy ? "disabled" : ""}>${ui.busy ? "儲存中…" : "儲存"}</button></span></div></form>`;
}
function fbInner(t){
  const x = IDX[t]; if (!x) return ""; const o = x.o, ns = notesOf(t), c = ui.comp && ui.comp.t === t ? ui.comp : null;
  const vs = x.k === "spot" || x.k === "shop" ? [[t, ""]] : x.k === "meal" ? (o.picks.length ? o.picks.map(p => [p.id, p.name.replace(/（.*?）/g, "")]) : [[t, ""]]) : x.k === "choice" ? o.options.map(p => [p.id, p.name]) : [];
  return vs.map(v => voteRow(v[0], v[1])).join("") + (ns.length ? `<ul class="nts">${ns.map(n => c && c.id === n.id ? `<li>${compHTML()}</li>` : `<li><button type="button" class="nt" data-a="n-edit" data-t="${esc(t)}" data-id="${esc(n.id)}" aria-label="修改${esc(n.who)}的筆記"><b>${esc(n.who)}</b><span class="nx">${esc(n.txt)}</span><small class="num">${when(n.at)}${n.ed ? "，改過" : ""}</small></button></li>`).join("")}</ul>` : "") +
    (c && !c.id ? compHTML() : c ? "" : `<button type="button" class="nadd" data-a="n-new" data-t="${esc(t)}">✎ 寫筆記</button>`);
}
const fb = (t, cls) => `<div class="fb ${cls || ""}" data-fb="${esc(t)}">${fbInner(t)}</div>`;
// 只換有變的那幾塊，正在寫的那塊不動
function refreshFB(){ document.querySelectorAll("[data-fb]").forEach(e => { if (e.querySelector("[data-comp]") && ui.comp && e.dataset.fb === ui.comp.t) return; const h = fbInner(e.dataset.fb); if (e.dataset.h !== h) { const f = document.activeElement, sel = e.contains(f) && f.dataset.a ? `[data-a="${f.dataset.a}"]${f.dataset.t ? `[data-t="${f.dataset.t}"]` : ""}${f.dataset.v ? `[data-v="${f.dataset.v}"]` : ""}` : ""; e.innerHTML = h; e.dataset.h = h; if (sel) e.querySelector(sel)?.focus({preventScroll:true}); } }); }
const cacheAll = () => ls.set("trip-cache-" + KEY.slice(0, 6), JSON.stringify({data:S, photos:PH, fb:FB}));
function take(st){ const same = JSON.stringify([st.notes, st.votes]) === JSON.stringify([FB.notes, FB.votes]); FB = {rev:st.rev, notes:st.notes, votes:st.votes}; if (same) return; cacheAll(); if (["home", "todo"].includes(ui.page) && !ui.comp) render(); else refreshFB(); }
const why = e => ({too_fast:"寫得太快了，等一分鐘再試。", full:"筆記太多，放不下了。", gone:"這則筆記已經不在了。", bad_key:"這個連結失效了，請跟傳給你的人要新的。", bad_input:"名字最多 12 個字，筆記最多 1000 個字。"})[e.code] || "沒有存成功，可能是網路斷了。請再按一次。";

/* ---------- 打開的景點／用餐／二選一 ---------- */
function spotBody(it, extra){
  const lk = mapBtn(it) + igLinks(it);
  return `${carousel(it)}<div class="in">${extra || ""}<div><h2>${esc(it.name)}</h2>${it.jp ? `<span class="jp">${esc(it.jp)}</span>` : ""}</div>
    <p>${tag(it.st)} <span class="num">${esc(it.t)}</span></p>${it.sum ? `<p>${md(it.sum)}</p>` : ""}${lk ? `<div class="links">${lk}</div>` : ""}
    ${(it.det || []).length ? `<ul>${it.det.map(x => `<li>${md(x)}</li>`).join("")}</ul>` : ""}</div>`;
}
const PF = [["where","在哪"],["hours","時間"],["seat","座位"],["kids","小孩"],["price","價位"],["reserve","預約"]];
function detail(it){
  if (it.k === "spot") return `<article class="det">${spotBody(it)}</article>`;
  if (it.k === "meal") return `<article class="det"><div class="in"><div><h2>${esc(it.title)}</h2><span class="num muted">${esc(it.t)}</span></div>${it.lead ? `<p>${md(it.lead)}</p>` : ""}
    ${it.picks.map(p => `<section class="pick">${carousel(p)}<div><h3>${esc(p.name)}</h3>${p.jp ? `<span class="jp">${esc(p.jp)}</span>` : ""}</div>
      <dl>${PF.filter(f => p[f[0]]).map(f => `<dt>${f[1]}</dt><dd>${md(p[f[0]])}</dd>`).join("")}</dl><div class="links">${mapBtn(p)}</div></section>`).join("")}</div></article>`;
  const cur = it.options.find(o => o.id === ui.opt[it.id]) || it.options[0];
  const seg = `<div><span class="tag open">未定</span> <b>${esc(it.title)}</b></div><div class="seg" role="group" aria-label="方案">${it.options.map(o => `<button type="button" data-a="opt" data-id="${esc(it.id)}" data-o="${esc(o.id)}" aria-pressed="${o === cur}">${esc(o.name)}</button>`).join("")}</div>`;
  return `<article class="det"><div class="in" style="padding-bottom:14px">${seg}</div>${spotBody(cur)}</article>`;
}

/* ---------- 一天 ---------- */
function timeHTML(t){ const m = /^(約)?\s*(\d{1,2}:\d{2})(?:[–～-](\d{1,2}:\d{2}))?(.*)$/.exec(t || ""); return m ? `${m[1] ? "<small>約</small>" : ""}${m[2]}${m[3] ? `<small>${m[3]}</small>` : ""}${/同時段/.test(m[4]) ? "<small>同時</small>" : esc(m[4].replace(/[（(].*/, ""))}` : esc(t); }
function rowHTML(d, it, i, nowId){
  const sel = ui.sel[d.id] === it.id, cls = it.id === nowId ? " now" : "", tools = fb(it.id, "sm");
  if (it.k === "note") return `<li><div class="notex">${md(it.txt)}${tools}</div></li>`;
  if (it.k === "step") return `<li class="${cls}"><span class="tm">${timeHTML(it.t)}</span><span class="dot"></span><div class="stepx"><div class="${it.remind ? "remind" : ""}">${md(it.txt)}</div>${tools}</div></li>`;
  if (it.k === "move") {
    const s = hm(it.t), l = leg(it); let more = "";
    if (s !== null && l !== null) {
      const nx = d.items.slice(i + 1).find(x => x.k !== "move" && x.k !== "note" && !x.remind), ns = nx && !/^約/.test(nx.t) ? hm(nx.t) : null, e = s + l;
      more = `<br>${/^走路/.test(it.txt) ? "走" : "車程"}約 ${fmtDur(l)}，<b class="num">${fmt(e)}</b> 左右到${ns !== null && e > ns ? `<span class="late">比下一站排的時間晚 ${e - ns} 分</span>` : ""}`;
    }
    return `<li class="${cls}"><span class="tm">${timeHTML(it.t)}</span><span class="dot"></span><div class="mv"><b>${md(it.txt)}</b>${more}${tools}</div></li>`;
  }
  const im = firstPic(it), name = it.k === "spot" ? it.name : it.title;
  const sub = it.k === "spot" ? plain(it.sum) : it.k === "meal" ? it.picks.map(p => p.name.replace(/（.*?）/g, "")).join("、") : it.options.map(o => o.name).join("　或　");
  const st = it.k === "choice" ? "open" : it.st;
  return `<li class="big${cls}${it.k === "choice" ? " open" : ""}"><span class="tm">${timeHTML(it.t)}</span><span class="dot"></span><div style="min-width:0"><button class="stop${im ? "" : " noimg"}" type="button" data-a="sel" data-id="${esc(it.id)}" aria-expanded="${sel}">${im ? img(im, `alt="" width="84" height="84"`) : ""}<span style="min-width:0"><span class="nm">${esc(name)}</span>${tag(st)}<span class="sb">${esc(sub)}</span></span></button>${fb(it.id)}</div>${sel && !wideQ.matches ? `<div class="under">${detail(it)}</div>` : ""}</li>`;
}
function dayHTML(d){
  if (wideQ.matches && !d.items.some(i => i.id === ui.sel[d.id])) { const f = d.items.find(i => i.k === "spot" || i.k === "choice") || d.items.find(i => i.k === "meal"); if (f) ui.sel[d.id] = f.id; }
  const now = jst(); let nowId = "";
  if (now.date === d.date) d.items.forEach(i => { const t = hm(i.t); if (t !== null && t <= now.min) nowId = i.id; });
  const cur = d.items.find(i => i.id === ui.sel[d.id]);
  return `<header class="dhead"><div class="date">${esc(d.d)}<small>${esc(d.w)}</small></div><div><h1>${esc(d.title)}</h1><div class="meta"><span class="mode ${esc(d.mode[0])}">${esc(d.mode[1])}</span>${charter(d)}${legsTotal(d)}</div></div></header>
    <div class="cols"><div><ol class="tl">${d.items.map((it, i) => rowHTML(d, it, i, nowId)).join("")}</ol>
    <section class="dnote"><h2>這天的筆記</h2>${fb(d.id)}</section></div>
    ${wideQ.matches ? `<aside class="side" aria-label="選到的行程">${cur ? detail(cur) : ""}</aside>` : ""}</div>`;
}

/* ---------- 總覽、待辦、連結 ---------- */
function daySet(d){ const s = new Set([d.id]); d.items.forEach(i => { s.add(i.id); (i.picks || []).concat(i.options || []).forEach(o => s.add(o.id)); }); return s; }
function homeHTML(){
  const open = S.days.flatMap(d => d.items.filter(i => i.k === "choice").map(i => [d, i])), left = S.todo.filter(t => !isDone(t)).length;
  const place = n => { const x = IDX[n.t]; if (!x) return null; return {p:x.d ? x.d.id : x.k === "out" ? "more" : x.k === "shop" ? ((S.eat || []).some(c => c.items.includes(x.o)) ? "eat" : "shop") : "todo", s:x.d ? `${x.d.d} ${x.k === "day" ? "這天" : plain(x.o.name || x.o.title || x.o.txt).slice(0, 18)}` : x.k === "out" ? "沒排進行程的" : x.k === "shop" ? `${(S.eat || []).some(c => c.items.includes(x.o)) ? "附近吃" : "超商推薦"} ${plain(x.o.name).slice(0, 14)}` : "待辦"}; };
  const last = FB.notes.filter(n => IDX[n.t]).slice(-8).reverse();
  return `<div class="hero"><h1>${esc(S.title)}</h1><p class="muted">${esc(S.sub)}</p><dl class="facts">${S.facts.map(f => `<div><dt>${esc(f[0])}</dt><dd class="num">${esc(f[1])}</dd></div>`).join("")}</dl></div>
    <p class="how">每一項下面都可以按喜歡、不喜歡，或寫筆記，大家打開都看得到。</p>
    ${open.map(([d, i]) => `<a class="callout" href="${H(d.id)}" data-j="${esc(i.id)}"><b>還沒定</b>　${esc(d.d)}（${esc(d.w)}）${esc(i.t)}：${i.options.map(o => { const l = likes(o.id, 1); return esc(o.name) + (l.length ? `（${l.map(esc).join("、")}喜歡）` : ""); }).join("　或　")}</a>`).join("")}
    ${left ? `<a class="callout" href="${H("todo")}"><b>待辦 ${left} 件</b>　出發前要處理的事</a>` : ""}
    ${last.length ? `<section class="sect"><h2>最新的筆記</h2><ul class="lst plain">${last.map(n => { const p = place(n); return `<li><a class="nl" href="${H(p.p)}" data-j="${esc(n.t)}"><b>${esc(n.who)}</b>　<span class="muted">${esc(p.s)}</span><span class="nx">${esc(n.txt)}</span></a></li>`; }).join("")}</ul></section>` : ""}
    <div class="dlist">${S.days.map(d => { const k = d.items.map(i => i.k === "spot" || i.k === "choice" ? firstPic(i) : "").find(Boolean), s = daySet(d), c = FB.notes.filter(n => s.has(n.t)).length; return `<a class="dcard" href="${H(d.id)}"><span class="ph">${k ? img(k, 'alt=""') : ""}</span><span class="tx"><span class="dd num">${esc(d.d)}<small>${esc(d.w)}</small></span><span class="tt">${esc(d.title)}</span><span class="mode ${esc(d.mode[0])}">${esc(d.mode[1])}</span>${c ? `<span class="nc">✎ ${c} 則筆記</span>` : ""}</span></a>`; }).join("")}</div>`;
}
function todoHTML(){
  const li = t => `<li><input class="chk" type="checkbox" id="c-${esc(t.id)}" data-chk="${esc(t.id)}" ${isDone(t) ? "checked" : ""} aria-label="做好了"><div><div class="${isDone(t) ? "done" : ""}">${md(t.txt)}</div>${fb(t.id, "sm")}</div></li>`;
  const a = S.todo.filter(t => !isDone(t)), b = S.todo.filter(isDone);
  return `<h1 class="ptitle">出發前要處理</h1>${a.length ? `<ul class="lst">${a.map(li).join("")}</ul>` : `<p>都處理好了。</p>`}
    ${b.length ? `<section class="sect"><h2>已經處理好</h2><ul class="lst">${b.map(li).join("")}</ul></section>` : ""}
    <section class="sect"><h2>出發前再看一次</h2><ul class="lst plain">${S.unk.map(t => `<li><div>${md(t.txt)}${fb(t.id, "sm")}</div></li>`).join("")}</ul></section>`;
}
function moreHTML(){
  const rows = S.days.map(d => { const ls = []; const add = (n, o) => { (o.ig || []).forEach(x => safeUrl(x[1]) && ls.push(`<a href="${esc(x[1])}" target="_blank" rel="noopener">${esc(x[0])}</a>　<span class="muted">${esc(n)}</span>`)); };
    d.items.forEach(i => { add(i.name, i); (i.options || []).forEach(o => add(o.name, o)); }); return ls.length ? `<section class="sect"><h2>${esc(d.d)} ${esc(d.title)}</h2><ul class="lst plain">${ls.map(x => `<li><div>${x}</div></li>`).join("")}</ul></section>` : ""; }).join("");
  const seen = new Set(), src = []; const push = l => pics(l).forEach(p => { const a = PH[p.k]; if (safeUrl(a.page) && !seen.has(a.page)) { seen.add(a.page); src.push(`<a href="${esc(a.page)}" target="_blank" rel="noopener">${esc(a.credit || "照片來源")}</a>`); } });
  S.days.forEach(d => d.items.forEach(i => { push(i.photos); (i.picks || []).concat(i.options || []).forEach(o => push(o.photos)); }));
  (S.shop || []).concat(S.eat || []).forEach(c => (c.items || []).forEach(i => push(i.photos)));
  return `<h1 class="ptitle">連結和備註</h1><section><h2 class="ptitle" style="font-size:22px">沒排進行程的</h2><ul class="lst plain">${S.out.map(t => `<li><div>${md(t.txt)}${fb(t.id, "sm")}</div></li>`).join("")}</ul></section>${rows}
    <section class="sect"><h2>說明</h2><ul class="lst plain"><li><div>車程是 Google 地圖當天那個時間的車程再加 5 分鐘；包車一天 10 小時，超過每小時 ¥5,000。</div></li><li><div>照片來自維基共享資源、景點與餐廳官網、Google 地圖、IG，只給我們家討論行程用，請不要把這個連結貼到公開的地方。</div></li><li><details><summary>照片來源（${src.length}）</summary><p>${src.join("、")}</p></details></li></ul></section>`;
}

function cardsHTML(title, note, cs){
  const card = i => { const p = pics(i.photos)[0];
    return `<article class="scard"><div class="sph">${p ? img(p.k, `width="${+PH[p.k].w}" height="${+PH[p.k].h}" alt="${esc(p.cap || i.name)}" loading="lazy"`) : `<span class="noph" aria-hidden="true">${esc((i.name || "").slice(0, 2))}</span>`}</div>
      <div class="stx"><h3>${esc(i.name)}${i.kid ? `<span class="kid">小孩可以</span>` : ""}</h3>${i.jp ? `<p class="jp" lang="ja">${esc(i.jp)}</p>` : ""}
      <p class="where"><span>${esc(i.where || "")}</span>${i.price ? `<span class="num">${esc(i.price)}</span>` : ""}</p>${i.hours ? `<p class="where"><span>${esc(i.hours)}</span></p>` : ""}${i.why ? `<p class="why">${md(i.why)}</p>` : ""}${mapBtn(i)}${fb(i.id, "sm")}</div></article>`; };
  return `<h1 class="ptitle">${esc(title)}</h1>${note ? `<p class="muted shopnote">${md(note)}</p>` : ""}
    <nav class="shopnav" aria-label="類別">${cs.map(c => `<button type="button" class="chip" data-jump="sc-${esc(c.id)}">${esc(c.name)}</button>`).join("")}</nav>
    ${cs.map(c => `<section class="sect" id="sc-${esc(c.id)}"><h2>${esc(c.name)}</h2>${c.note ? `<p class="muted">${md(c.note)}</p>` : ""}<div class="sgrid">${(c.items || []).map(card).join("")}</div></section>`).join("")}`;
}
const shopHTML = () => cardsHTML("超商推薦購買", S.shopNote, S.shop || []);
const eatHTML = () => cardsHTML("飯店附近吃什麼", S.eatNote, S.eat || []);
document.addEventListener("click", e => { const b = e.target.closest("[data-jump]"); if (b) { const t = document.getElementById(b.dataset.jump); if (t) t.scrollIntoView({behavior:"smooth", block:"start"}); } });

/* ---------- 畫面 ---------- */
function render(anim){
  const ps = pages(), i = ps.indexOf(ui.page), d = dayOf(ui.page), y = scrollY, tb = document.querySelector(".tabs")?.scrollLeft || 0, sd = document.querySelector(".side")?.scrollTop || 0;
  const body = ui.page === "home" ? homeHTML() : ui.page === "todo" ? todoHTML() : ui.page === "more" ? moreHTML() : ui.page === "shop" ? shopHTML() : ui.page === "eat" ? eatHTML() : dayHTML(d);
  const tabs = ps.map(p => { const x = dayOf(p), op = x && x.items.some(k => k.k === "choice"); return `<a href="${H(p)}" ${p === ui.page ? 'aria-current="page"' : ""}><b>${x ? esc(x.d) : p === "home" ? "總覽" : p === "todo" ? "待辦" : p === "shop" ? "超商" : p === "eat" ? "吃什麼" : "連結"}</b>${x ? `<span>${esc(x.w.replace("週", ""))}${op ? "<i>・未定</i>" : ""}</span>` : ""}</a>`; }).join("");
  $("root").innerHTML = `<div class="top"><div class="topin"><div class="bar1"><button class="brand" type="button" data-a="home">${esc(S.title)}</button><button class="btn quiet" type="button" data-a="who">${ui.who ? `我是${esc(ui.who)}` : "我是誰？"}</button></div><nav class="tabs" aria-label="哪一天">${tabs}</nav></div></div>
    <main class="page ${anim || ""}" id="page" tabindex="-1">${body}</main>
    <div class="foot"><div class="pager"><button type="button" data-a="prev" ${i ? "" : "disabled"}><span class="ar">‹</span><span>${i ? esc(label(ps[i - 1])) : ""}</span></button><button type="button" data-a="next" ${i < ps.length - 1 ? "" : "disabled"}><span>${i < ps.length - 1 ? esc(label(ps[i + 1])) : ""}</span><span class="ar">›</span></button></div></div>`;
  document.querySelector(".tabs").scrollLeft = tb; const s2 = document.querySelector(".side"); if (s2 && !anim && !ui.selChanged) s2.scrollTop = sd; ui.selChanged = false;
  if (!anim) scrollTo(0, y);
  initCars($("root")); pump();
}
let toastT;
function toast(msg, btn, f){
  document.querySelector(".toast")?.remove(); clearTimeout(toastT);
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status");
  const s = document.createElement("span"); s.textContent = msg; t.append(s);
  if (btn) { const b = document.createElement("button"); b.type = "button"; b.textContent = btn; b.onclick = () => { t.remove(); f(); }; t.append(b); }
  document.body.append(t); toastT = setTimeout(() => t.remove(), btn ? 8000 : 4200);
}
function askWho(done){
  const bg = document.createElement("div"), back = document.activeElement; bg.className = "sheetbg";
  const names = [...new Set(["爸爸", "媽媽", ...FB.notes.map(n => n.who), ...FB.votes.map(v => v.who)])].filter(n => n !== CK).slice(0, 12);
  bg.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="shT"><header><h2 id="shT">你是誰？</h2></header><form id="shF"><p>選一次就好，大家才知道是誰寫的。</p><div class="names">${names.map(n => `<button type="button" class="btn${n === ui.who ? " main" : ""}" data-n="${esc(n)}">${esc(n)}</button>`).join("")}</div><label class="fld" for="nm"><span>或自己打名字</span><input id="nm" type="text" maxlength="12" autocomplete="off"></label></form><footer><button class="btn quiet" type="button" data-x>取消</button><button class="btn main" type="submit" form="shF">好</button></footer></div>`;
  const close = () => { bg.remove(); document.removeEventListener("keydown", key, true); if (back && back.isConnected) back.focus({preventScroll:true}); };
  const key = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } if (e.key === "Tab") { const f = [...bg.querySelectorAll("button,input")], a = f[0], z = f[f.length - 1]; if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); } } };
  const set = n => { n = n.trim(); if (!n || n === CK) return; ui.who = n; ls.set("trip-who", n); close(); if (!ui.comp) render(); else { document.querySelector(".bar1 .btn").textContent = "我是" + n; const l = document.querySelector('[data-comp] [data-a="who"]'); if (l) l.textContent = `用「${n}」寫，換人`; refreshFB(); } if (done) done(); };
  document.addEventListener("keydown", key, true);
  bg.querySelector("[data-x]").onclick = close;
  bg.addEventListener("click", e => { const b = e.target.closest("[data-n]"); if (b) set(b.dataset.n); else if (e.target === bg) close(); });
  bg.querySelector("form").onsubmit = e => { e.preventDefault(); set(bg.querySelector("#nm").value); };
  document.body.append(bg); (bg.querySelector("[data-n]") || bg.querySelector("input")).focus();
}

/* ---------- 動作 ---------- */
function openComp(c){ ui.comp = {txt:"", err:"", ...c}; document.querySelectorAll("[data-fb]").forEach(e => { if (e.querySelector("[data-comp]") || e.dataset.fb === c.t) { e.innerHTML = fbInner(e.dataset.fb); e.dataset.h = ""; } }); const t = $("cmp"); if (t) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); } }
const redraw = t => { const e = [...document.querySelectorAll("[data-fb]")].find(x => x.dataset.fb === t); if (e) { e.innerHTML = fbInner(t); e.dataset.h = ""; } };
const leave = () => !ui.comp || ui.comp.txt.trim() === (ui.comp.old || "") || (toast("筆記還沒儲存，先按「儲存」或「取消」"), $("cmp")?.focus(), false);
async function writeNote(txt){
  const c = ui.comp; if (!c || ui.busy) return; if (!txt.trim() && !c.del) { c.err = "還沒寫字。"; redraw(c.t); return; }
  ui.busy = true; c.err = ""; redraw(c.t);
  try { const st = await rpc("trip_note", {p_id:c.id || null, p_target:c.t, p_who:ui.who, p_txt:txt}); ui.busy = false; ui.comp = null; take(st); redraw(c.t);
    if (c.del) toast("已刪除這則筆記", "復原", async () => { try { take(await rpc("trip_note", {p_id:c.id, p_target:c.t, p_who:ui.who, p_txt:c.old})); } catch (e) { toast(why(e)); } }); else toast("存好了，大家都看得到"); }
  catch (e) { ui.busy = false; c.err = why(e); c.del = false; if (ui.comp === c) redraw(c.t); else toast(c.err); }
}
let vq = Promise.resolve();
function vote(t, v, who){ // 先變色，存失敗就變回來
  const old = FB.votes, cur = old.find(x => x.t === t && x.who === who); if (cur && cur.v === v) v = 0;
  FB = {...FB, votes:old.filter(x => !(x.t === t && x.who === who)).concat(v ? [{t, who, v}] : [])}; ui.vn = (ui.vn || 0) + 1;
  if (who === CK) render(); else refreshFB();
  vq = vq.then(async () => { try { const st = await rpc("trip_vote", {p_target:t, p_who:who, p_v:v}); if (!--ui.vn) take(st); }
    catch (e) { ui.vn--; FB = {...FB, votes:FB.votes.filter(x => !(x.t === t && x.who === who)).concat(cur ? [cur] : [])}; if (who === CK) render(); else refreshFB(); toast(why(e)); } });
}
const ACT = {
  home(){ leave() && go("home"); }, prev(){ step(-1); }, next(){ step(1); }, who(){ askWho(); },
  sel(b, d){ if (!leave()) return; ui.comp = null; const id = b.dataset.id; ui.sel[d.id] = !wideQ.matches && ui.sel[d.id] === id ? "" : id; ui.selChanged = true; const top = b.getBoundingClientRect().top; render(); const n = document.querySelector(`.stop[data-id="${CSS.escape(id)}"]`); if (n && !wideQ.matches) scrollBy(0, n.getBoundingClientRect().top - top); n?.focus({preventScroll:true}); },
  opt(b){ if (!leave()) return; ui.comp = null; ui.opt[b.dataset.id] = b.dataset.o; render(); },
  vote(b){ const f = () => vote(b.dataset.t, +b.dataset.v, ui.who); ui.who ? f() : askWho(f); },
  "n-new"(b){ if (!leave()) return; const f = () => openComp({t:b.dataset.t}); ui.who ? f() : askWho(f); },
  "n-edit"(b){ if (!leave()) return; const n = FB.notes.find(x => x.id === b.dataset.id); if (!n) return; const f = () => openComp({t:n.t, id:n.id, txt:n.txt, old:n.txt}); ui.who ? f() : askWho(f); },
  "n-cancel"(){ const t = ui.comp.t; ui.comp = null; redraw(t); },
  "n-del"(){ ui.comp.del = true; writeNote(""); }
};

/* ---------- 事件 ---------- */
document.addEventListener("click", e => {
  const b = e.target.closest("[data-a]"); if (b && !b.disabled && ACT[b.dataset.a]) { e.preventDefault(); ACT[b.dataset.a](b, dayOf(ui.page)); return; }
  const a = e.target.closest('a[href^="#"]'); if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (!leave()) return; ui.comp = null; go(a.getAttribute("href").split("/")[1]); const j = a.dataset.j && [...document.querySelectorAll("[data-fb]")].find(x => x.dataset.fb === a.dataset.j); if (j) { j.scrollIntoView({block:"center"}); j.classList.add("hit"); } }
});
document.addEventListener("submit", e => { if (e.target.closest("[data-comp]")) { e.preventDefault(); writeNote($("cmp").value); } });
document.addEventListener("input", e => { if (e.target.id === "cmp" && ui.comp) ui.comp.txt = e.target.value; });
document.addEventListener("change", e => { const id = e.target.dataset && e.target.dataset.chk; if (!id) return; if (!leave()) { e.target.checked = !e.target.checked; return; } ui.comp = null; vote(id, e.target.checked ? 2 : -2, CK); });
document.addEventListener("keydown", e => { if (!S || document.querySelector(".sheetbg") || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.closest?.(".track") || e.altKey || e.ctrlKey || e.metaKey) return; if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); });
let sx = null, sy = 0;
document.addEventListener("touchstart", e => { sx = S && e.touches.length === 1 && !e.target.closest(".track,.tabs,.sheetbg,.foot,textarea,input") ? e.touches[0].clientX : null; sy = e.touches[0].clientY; }, {passive:true});
document.addEventListener("touchend", e => { if (sx === null) return; const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null; if (Math.abs(dx) > 75 && Math.abs(dx) > Math.abs(dy) * 2) step(dx < 0 ? 1 : -1); }, {passive:true});
addEventListener("hashchange", () => { const h = readHash(); if (!h) return; if (h.key !== KEY) return location.reload(); if (S && (h.page || "home") !== ui.page) { if (!leave()) return history.pushState(null, "", H(ui.page)); ui.comp = null; go(h.page || "home", false); } });
addEventListener("beforeunload", e => { if (ui.comp && ui.comp.txt.trim() !== (ui.comp.old || "")) e.preventDefault(); });
wideQ.addEventListener("change", () => S && render());

/* ---------- 開始、每 20 秒看一次有沒有新的 ---------- */
function adopt(r){ S = r.data; PH = r.photos; FB = {rev:r.rev, notes:r.notes, votes:r.votes}; index(); document.title = S.title; cacheAll(); }
async function poll(){
  if (document.hidden || ui.vn || ui.busy) return;
  try { const n0 = JSON.stringify(FB.votes), st = await rpc("trip_state", {}); if (ui.vn || ui.busy || JSON.stringify(FB.votes) !== n0) return;
    if (st.rev !== FB.rev && !ui.comp && !document.querySelector(".sheetbg")) { adopt(await rpc("trip_load", {})); render(); toast("行程剛剛更新了"); } else take({...st, rev:FB.rev}); } catch (e) {}
}
const msg = (h, p) => { $("root").innerHTML = `<main class="page"><h1 class="ptitle">${h}</h1><p>${p}</p></main>`; };
(async () => {
  const h = readHash(), k0 = ls.get("trip-key"); KEY = h ? h.key : /^[a-z0-9]{26}$/.test(k0 || "") && !location.hash ? k0 : "";
  if (!KEY) return msg("連結不完整", "請用傳給你的完整連結打開（網址後面有一長串英文和數字）。");
  ui.who = ls.get("trip-who") || "";
  let off = false;
  try { const r = await rpc("trip_load", {}); if (!r.data.days) throw new Error("empty"); adopt(r); ls.set("trip-key", KEY); }
  catch (e) {
    if (e.code === "bad_key") return msg("這個連結打不開", "連結可能少了一段，或已經換新的。請跟傳給你的人要完整的連結。");
    let c = null; try { c = JSON.parse(ls.get("trip-cache-" + KEY.slice(0, 6))); } catch (x) {}
    if (!c || !c.data) return msg("現在連不上", "請確認網路，再重新整理一次。");
    S = c.data; PH = c.photos; FB = c.fb; index(); off = true;
  }
  const today = S.days.find(d => d.date === jst().date);
  ui.page = h && pages().includes(h.page) ? h.page : today ? today.id : "home";
  history.replaceState(null, "", H(ui.page));
  await Promise.race([loadCached(), new Promise(r => setTimeout(r, 800))]);
  render(); centerTab();
  if (off) toast("現在沒有網路，先顯示上次看到的內容");
  setInterval(poll, 20000); document.addEventListener("visibilitychange", poll); addEventListener("online", () => { poll(); pump(); });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
})();
