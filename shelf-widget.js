// Manga shelf tracker: iPhone widget for the free "Scriptable" app.
// Shows how many volumes you still need to buy, and the next few titles.
// Paste this whole file into a new Scriptable script. On first run it asks for
// your data repo (owner/name) and your token; both are kept in the iPhone's Keychain.

const KEY_REPO = "shelf-repo", KEY_TOKEN = "shelf-token";
const APP_URL = "https://alfyjh.github.io/manga-shelf/";

/* ---------- the same rules the app uses for the shopping list ---------- */
function num(x){ return parseFloat(x); }
function ownedOf(v){ return !!v && (!!v.o || ((v.s === "read" || v.s === "reading") && !v.no)); }
function effTotal(d){
  const i = d.info, c = (i && i.count && i.conf !== "low") ? i.count : null;
  if(d.totalPin && d.total) return d.total;
  return c || d.total || (i && i.count) || null;
}
function perOf(d){ return d.per > 1 ? Math.floor(d.per) : 1; }
function name(d){ return d.title || d.name; }
function ranges(list){
  const out = []; let i = 0;
  while(i < list.length){
    let j = i; while(j + 1 < list.length && list[j + 1] === list[j] + 1) j++;
    out.push(j > i ? list[i] + "\u2013" + list[j] : String(list[i])); i = j + 1;
  }
  return out;
}

function unitsOf(d){
  const p = perOf(d), T = effTotal(d), out = {};
  Object.keys(d.vols || {}).forEach(k => {
    const u = p === 1 ? k : String(Math.ceil(num(k) / p));
    const v = d.vols[k] || {}, cur = out[u] || { s:"", o:true, n:0 };
    cur.n++;
    cur.o = cur.o && ownedOf(v);
    if(v.s === "read" && cur.s !== "reading") cur.s = cur.s === "" || cur.s === "read" ? "read" : cur.s;
    if(v.s === "reading") cur.s = "reading";
    if(v.s === "dnf" && !cur.s) cur.s = "dnf";
    if(v.s === "toread" && !cur.s) cur.s = "toread";
    out[u] = cur;
  });
  return { vols: out, total: T ? Math.ceil(T / p) : null };
}

function summarise(data){
  const buy = [], reading = [];
  let volumes = 0, waiting = 0;
  Object.keys(data).forEach(k => {
    if(k === "meta") return;
    const d = data[k]; if(!d || d.hidden) return;
    const uv = unitsOf(d), V = uv.vols, T = uv.total, keys = Object.keys(V);
    const maxSeen = keys.reduce((m, x) => Math.max(m, num(x)), 0);
    const top = T ? Math.max(T, Math.floor(maxSeen)) : Math.floor(maxSeen);
    const cells = {}; for(let n = 1; n <= top; n++) cells[String(n)] = 1; keys.forEach(x => cells[x] = 1);
    let read = 0, gaps = [], started = false, isReading = false;
    Object.keys(cells).sort((a, b) => num(a) - num(b)).forEach(x => {
      const v = V[x] || { s:"", o:false };
      if(v.s === "read") read++;
      if(v.s === "read" || v.s === "reading") started = true;
      if(v.s === "reading") isReading = true;
      if(!v.o && v.s !== "read" && v.s !== "dnf") gaps.push(num(x));
      if(v.o && v.s !== "read" && v.s !== "dnf" && v.s !== "reading") waiting++;
    });
    if(isReading) reading.push(name(d));
    const done = !!T && read >= T;
    let list = [];
    if(!done){
      if(started){ if(T) list = gaps; }
      else list = keys.filter(x => V[x].s === "toread" && !V[x].o).map(num).sort((a, b) => a - b);
    }
    if(list.length){
      volumes += list.length;
      const single = keys.length === 1 && !T && perOf(d) === 1;
      const ints = list.filter(Number.isInteger), other = list.filter(x => !Number.isInteger(x));
      buy.push({ name: name(d), count: list.length, fav: !!d.fav, single, text: single ? "" : ranges(ints).concat(other.map(String)).join(", ") });
    }
  });
  buy.sort((a, b) => (b.fav - a.fav) || a.name.localeCompare(b.name));
  return { volumes, buy, reading, waiting };
}

/* ---------- Scriptable part ---------- */
async function load(){
  const repo = Keychain.get(KEY_REPO), token = Keychain.get(KEY_TOKEN);
  const req = new Request("https://api.github.com/repos/" + repo + "/contents/data.json");
  req.headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github.raw+json", "X-GitHub-Api-Version": "2022-11-28" };
  const txt = await req.loadString();
  if(req.response.statusCode !== 200) throw new Error("GitHub said " + req.response.statusCode);
  return JSON.parse(txt);
}
async function setup(){
  const a = new Alert();
  a.title = "Connect your shelf"; a.message = "Your data repository (owner/name) and a token that can read it. Both stay in this iPhone's Keychain.";
  a.addTextField("owner/name", Keychain.contains(KEY_REPO) ? Keychain.get(KEY_REPO) : "");
  a.addSecureTextField("token");
  a.addAction("Save"); a.addCancelAction("Cancel");
  if(await a.present() === -1) return false;
  const r = a.textFieldValue(0).trim(), t = a.textFieldValue(1).trim();
  if(!r || !t) return false;
  Keychain.set(KEY_REPO, r); Keychain.set(KEY_TOKEN, t); return true;
}
/* the app's colours: light and dark follow the phone */
const C = {
  bg: Color.dynamic(new Color("#f2f3f7"), new Color("#12141c")),
  surface: Color.dynamic(new Color("#ffffff"), new Color("#1b1e29")),
  ink: Color.dynamic(new Color("#151826"), new Color("#eceef6")),
  muted: Color.dynamic(new Color("#5d6377"), new Color("#9aa1b8")),
  line: Color.dynamic(new Color("#dcdfe8"), new Color("#2d3144")),
  accent: Color.dynamic(new Color("#2f3d9e"), new Color("#8a9aff")),
  want: Color.dynamic(new Color("#a35600"), new Color("#f0a24a"))
};
function build(s, family){
  const w = new ListWidget(); w.url = APP_URL; w.backgroundColor = C.bg; w.setPadding(12, 14, 12, 14);
  if(family === "accessoryCircular"){
    const t = w.addText(String(s.volumes)); t.font = Font.boldSystemFont(24); t.centerAlignText();
    const l = w.addText("to buy"); l.font = Font.systemFont(9); l.centerAlignText(); return w;
  }
  if(family === "accessoryRectangular" || family === "accessoryInline"){
    const t = w.addText(s.volumes + " to buy"); t.font = Font.boldSystemFont(13);
    s.buy.slice(0, 2).forEach(e => { const x = w.addText(e.name + (e.text ? " " + e.text : "")); x.font = Font.systemFont(11); x.lineLimit = 1; });
    return w;
  }
  const small = family === "small", rows = small ? 3 : family === "medium" ? 4 : 10;
  const head = w.addStack(); head.centerAlignContent();
  const t = head.addText("To buy"); t.font = Font.boldSystemFont(small ? 13 : 15); t.textColor = C.ink;
  head.addSpacer();
  const n = head.addText(String(s.volumes)); n.font = Font.boldSystemFont(small ? 15 : 18); n.textColor = C.accent;
  w.addSpacer(small ? 5 : 8);
  if(!s.buy.length){ const e = w.addText("Nothing to buy. You\u2019re all caught up."); e.font = Font.systemFont(13); e.textColor = C.muted; }
  s.buy.slice(0, rows).forEach((e, i) => {
    const r = w.addStack(); r.layoutVertically();
    const top = r.addStack(); top.centerAlignContent();
    const nm = top.addText(e.name); nm.font = Font.semiboldSystemFont(small ? 12 : 13); nm.textColor = C.ink; nm.lineLimit = 1;
    if(!small){ top.addSpacer(); const c = top.addText(e.count > 1 ? "\u00d7" + e.count : ""); c.font = Font.mediumSystemFont(11); c.textColor = C.muted; }
    if(e.text){ const v = r.addText((small ? "" : "Vol ") + e.text); v.font = Font.mediumSystemFont(small ? 11 : 12); v.textColor = C.want; v.lineLimit = 1; }
    if(i < Math.min(rows, s.buy.length) - 1) w.addSpacer(small ? 4 : 6);
  });
  if(s.buy.length > rows){ w.addSpacer(4); const m = w.addText("+ " + (s.buy.length - rows) + " more series"); m.font = Font.systemFont(11); m.textColor = C.muted; }
  if(!small){
    w.addSpacer();
    const f = w.addText(s.waiting + " owned, waiting to be read" + (family === "large" && s.reading.length ? "\nReading: " + s.reading.slice(0, 3).join(", ") : ""));
    f.font = Font.systemFont(11); f.textColor = C.muted; f.lineLimit = 2;
  }
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);
  return w;
}
async function main(){
  if(!Keychain.contains(KEY_REPO) || !Keychain.contains(KEY_TOKEN)){
    if(config.runsInWidget){ const w = new ListWidget(); w.addText("Open this script in Scriptable once to connect your shelf."); Script.setWidget(w); return; }
    if(!await setup()) return;
  }
  let w;
  try{ w = build(summarise(await load()), config.widgetFamily || "medium"); }
  catch(e){
    w = new ListWidget(); const t = w.addText("Couldn’t load your shelf"); t.font = Font.boldSystemFont(13);
    const m = w.addText(String(e.message || e)); m.font = Font.systemFont(11);
    if(!config.runsInWidget){ const a = new Alert(); a.title = "Shelf widget"; a.message = String(e.message || e) + "\nRun again to re-enter your details."; a.addAction("OK"); await a.present(); Keychain.remove(KEY_TOKEN); }
  }
  if(config.runsInWidget) Script.setWidget(w); else await w.presentMedium();
  Script.complete();
}
if(typeof Script !== "undefined"){ main(); }
else if(typeof module !== "undefined"){ module.exports = { summarise }; }
