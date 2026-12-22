import { View, P_HEX } from "./view.js";
import { Session, revive, snap } from "./session.js";
import { Host, Guest, randomKey } from "./net.js";
import { TILES, B_NAMES, COLOR_NAMES, yen } from "./board.js";
import { sfx, sound } from "./sound.js";

// ---- 小道具 ----
const $ = (s) => document.querySelector(s), ui = $("#ui"), body = document.body;
/** 文字は必ず文字として入れる(名前などをHTMLとして解釈しない) */
function h(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v == null) continue; if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (k === "css") e.style.cssText = v; else if (k === "value") e.value = v; else e.setAttribute(k, v === true ? "" : v); }
  e.append(...kids.flat().filter((x) => x != null && x !== false)); return e;
}
const btn = (label, onclick, cls = "", extra = {}) => h("button", { type: "button", class: cls, onclick: (e) => { sfx("tap"); onclick(e); }, ...extra }, label);
const store = (s) => ({ get(k) { try { return JSON.parse(s().getItem("bsugo." + k)); } catch { return null; } }, set(k, v) { try { v == null ? s().removeItem("bsugo." + k) : s().setItem("bsugo." + k, JSON.stringify(v)); } catch { /* 保存できない環境でも遊べる */ } } });
const disk = store(() => localStorage), tab = store(() => sessionStorage);
const short = (n) => `${Math.floor(n / 1000) / 10}万`, strip = (s) => String(s).replace(/§./g, ""), css = (i) => `--c:${P_HEX[i] ?? "#57371e"}`;
const cleanName = (s, d) => (String(s ?? "").replace(/[\u0000-\u001f§<>]/g, "").trim().slice(0, 8) || d);
const ONLINE = $("meta[name=online]").content === "1";
const cid = disk.get("cid") ?? randomKey(); disk.set("cid", cid);
let myName = disk.get("name") ?? "", fast = disk.get("fast") ?? false; sound.on = disk.get("sound") ?? true;

const view = new View($("#view"), tapTile);
const S = { mode: null, lobby: null, session: null, net: null, you: -1, g: null, map: false, ask: null, log: [], running: false };
Object.assign(window, { __S: S, __view: view, __apply: () => apply(revive(snap(S.session.game)), true) }); // 動作確認用

// ---- 画面の土台 ----
function screen(...els) { ui.replaceChildren(...els); body.classList.remove("sheeted"); }
function modal(...els) { const m = $("#modal"); m.hidden = false; m.replaceChildren(h("div", { role: "dialog", "aria-modal": "true" }, ...els)); m.onclick = (e) => { if (e.target === m && !m.dataset.lock) closeModal(); }; delete m.dataset.lock; }
function closeModal() { $("#modal").hidden = true; }
const confirmBox = (t, b, yes, f) => modal(h("h2", {}, t), h("p", {}, b), h("div", { class: "row" }, btn("やめる", closeModal, "quiet"), btn(yes, () => { closeModal(); f(); }, "gold")));
let toastT; function toast(t, ms = 1900) { clearTimeout(toastT); $("#toast").replaceChildren(h("div", {}, t)); toastT = setTimeout(() => $("#toast").replaceChildren(), ms); }
let banT; function banner(a, b = "", ms = 1100) { clearTimeout(banT); $("#banner").replaceChildren(h("div", {}, h("b", {}, a), b)); banT = setTimeout(() => $("#banner").replaceChildren(), ms / pace()); }
const pace = () => (queue.length > 6 ? 8 : fast ? 2.2 : 1);
const wait = (ms) => new Promise((r) => setTimeout(r, ms / pace()));
function insets() {
  const hud = $(".hud"), sh = $(".sheet") ?? $(".panel"), wide = innerHeight <= 520 && innerWidth >= 560;
  view.setInset(hud ? hud.offsetHeight : 0, sh && !wide ? Math.min(sh.offsetHeight, innerHeight * 0.6) : hud ? 46 : 0, sh && wide && hud ? 340 : 0);
}
addEventListener("resize", insets);

// ---- タイトル ----
function demoBoard() {
  const s = { players: P_HEX.map((_, i) => ({ name: "", i, cash: 0, pos: [0, 5, 13, 27][i], laps: 0, jail: 0 })), tiles: TILES.map(() => ({ owner: -1, b: [false, false, false, false, false], visits: 0, festival: false, off: 0, half: 0 })), expo: { tile: 15, count: 1 }, round: 1, maxRounds: 30, order: [0, 1, 2, 3], reach: [] };
  const own = (o, l) => { for (const [i, b] of l) { s.tiles[i].owner = o; s.tiles[i].b = [..."01234"].map((k) => b.includes(k)); } };
  own(0, [[1, "0123"], [3, "01"], [31, "01234"]]); own(1, [[10, "012"], [15, "0123"], [14, "0"]]); own(2, [[6, "01234"], [5, "01"], [22, "03"]]); own(3, [[17, "012"], [19, "01"], [26, "0123"]]);
  view.turn = null; view.setState(revive(s), true); view.mark(); view.overview();
}
function title() {
  S.mode = null; S.g = null; demoBoard();
  const save = disk.get("save");
  screen(h("div", { class: "title" },
    h("h1", { class: "logo" }, h("span", {}, "ゲットリッチ風"), "すごろく"),
    h("div", { class: "stack" },
      save?.snap && btn(`つづきから (ターン${save.snap.round})`, () => resume(save), "gold big"),
      btn("CPUと対戦", () => localLobby(1), "go big"),
      ONLINE && btn("友だちとオンライン対戦", onlineMenu, "gold big"),
      btn("1台をみんなで回して遊ぶ", () => localLobby(2), ONLINE ? "" : "big"),
      btn("遊び方", help, "quiet"),
      !ONLINE && h("p", { class: "note" }, "離れた友だちとのオンライン対戦は、このページではできません"))));
  view.setInset(innerHeight * 0.2, innerHeight * 0.36);
}
function help() {
  const ul = (...l) => h("ul", {}, l.map((x) => h("li", {}, x)));
  modal(h("h2", {}, "遊び方"),
    h("p", {}, "サイコロ2個で盤面を回り、止まった都市を買って、ほかの人から通行料を集めます。持ち金は200万から始まります。"),
    h("h3", {}, "勝ち方"), ul("自分以外が全員破産", "同じ色をそろえる「カラー独占」を3色", "1つの辺の都市と観光地を全部", "観光地5つを全部", "ターンが終わったときに総資産1位"),
    h("h3", {}, "都市"), ul("マンション、ビル、ホテルを建てられます。ホテルは2周目から", "3つ全部あるところにもう一度止まるとランドマーク。買収されません", "ほかの人の都市は、通行料を払ったあと建設費の2倍で買収できます", "同じ色をそろえると通行料が2倍"),
    h("h3", {}, "マス"), ul("スタート: 通ると給料30万。ぴったり止まると、好きな自分の都市に建設", "襲撃者の牢屋: 3ターン休み。ダブルか20万で脱出", "花火大会: 5万で、自分の1か所の通行料を最大5倍に", "トロッコ旅行: 次のターンに5万で好きなマスへ", "ダブルでもう一度。3回連続で牢屋へ"),
    h("h3", {}, "画面"), ul("指でなぞると回転、2本指で拡大", "マスをタップすると値段がわかります"),
    btn("とじる", closeModal, "go"));
}

// ---- 準備画面 ----
const empty = () => ({ type: "none", name: "" });
const nameField = (v, set, label = "あなたの名前") => h("label", { class: "field" }, label, h("input", { id: "name", value: v, maxlength: 8, placeholder: "8文字まで", autocomplete: "off", oninput: (e) => set(e.target.value) }));
const saveName = (v) => { myName = v; disk.set("name", v); };
function localLobby(humans) {
  S.mode = "local"; const n = cleanName(myName, "プレイヤー1");
  S.lobby = { rounds: 30, limit: 0, seats: [{ type: "human", name: n }, humans > 1 ? { type: "human", name: "プレイヤー2" } : { type: "cpu" }, { type: humans > 1 ? "none" : "cpu" }, { type: "none" }] };
  drawLobby();
}
const seg = (label, opts, cur, set) => h("div", { class: "field" }, label, h("div", { class: "seg" }, opts.map(([v, t]) => btn(t, () => { set(v); drawLobby(); }, "", { "aria-pressed": String(v === cur) }))));
function drawLobby() {
  const L = S.lobby, host = S.mode !== "guest", online = S.mode !== "local"; if (!L) return;
  const cpuNo = (k) => L.seats.slice(0, k + 1).filter((s) => s.type === "cpu").length;
  const seats = L.seats.map((s, k) => {
    let main, side;
    if (s.type === "human" && !online) main = h("input", { value: s.name, maxlength: 8, "aria-label": `${k + 1}人目の名前`, onfocus: (e) => e.target.select(), oninput: (e) => { s.name = e.target.value; if (k === 0) saveName(e.target.value); } });
    else main = h("b", {}, s.type === "human" ? s.name + (k === S.you ? " (あなた)" : "") : s.type === "cpu" ? `CPU${cpuNo(k)}` : online ? "友だちを待っています" : "なし", s.away ? h("small", {}, "接続が切れています。戻るのを待っています") : null);
    if (host && k > 0) {
      const next = online ? { none: "cpu", cpu: "none", human: "none" }[s.type] : { none: "cpu", cpu: "human", human: "none" }[s.type];
      const lab = online ? { none: "CPUにする", cpu: "空ける", human: s.away ? "外す" : null }[s.type] : "きりかえ";
      if (lab) side = btn(lab, () => { L.seats[k] = next === "human" ? { type: "human", name: `プレイヤー${k + 1}` } : { type: next }; changed(); });
    }
    return h("div", { class: "seat" + (s.type === "none" ? " none" : ""), css: css(k) }, h("i"), main, side ?? h("span"));
  });
  const ok = L.seats.filter((s) => s.type !== "none").length >= 2;
  screen(h("section", { class: "panel" },
    h("div", { class: "head" }, h("h2", {}, online ? "オンライン対戦の部屋" : "対戦の準備"), btn(online ? "退室" : "もどる", () => (online ? confirmBox("部屋を出ますか?", host ? "部屋がなくなり、友だちも出ることになります。" : "もう一度入るときは、同じ合言葉を使います。", "出る", quit) : title()), "quiet")),
    online && h("div", { class: "word" }, "合言葉", h("b", {}, S.word)),
    online && host && btn("友だちにURLを送る", share, "gold"),
    online && h("p", { id: "net" }, netText()),
    h("div", { class: "seats" }, seats),
    host && seg("ターン数", [[10, "10 (短め)"], [20, "20"], [30, "30 (通常)"]], L.rounds, (v) => { L.rounds = v; changed(); }),
    !host && h("p", {}, `${L.rounds}ターン。部屋を作った人が始めるのを待っています`),
    host && btn(ok ? "ゲームスタート" : "2人以上でスタートできます", start, "go big", { disabled: !ok })));
  view.setInset(0, innerHeight * 0.55);
}
function changed() { if (S.mode === "host") { S.persist(); castLobby(); } drawLobby(); }

// ---- オンライン ----
let netState = "wait";
const netText = () => S.mode === "host"
  ? { open: "合言葉かURLで友だちが入れます。この画面を開いたまま待ってください", wait: "部屋を準備しています…", lost: "通信が切れました。つなぎ直しています…" }[netState]
  : { open: "部屋につながりました", wait: "部屋をさがしています…", lost: "つなぎ直しています…", missing: "部屋が見つかりません。合言葉が合っているか、部屋を作った人が画面を開いているか確認してください。自動でさがし続けます" }[netState];
function onNet(s) { netState = s; const e = $("#net"); if (e) e.textContent = netText(); if (S.running) { if (s !== "open") toast(netText(), 6000); else toast("つながりました", 1000); } }
function onlineMenu() {
  let word = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  const err = h("p", { class: "err", role: "alert" });
  const make = h("section", { class: "panel" },
    h("div", { class: "head" }, h("h2", {}, "友だちとオンライン対戦"), btn("もどる", title, "quiet")),
    nameField(myName, saveName),
    h("label", { class: "field" }, "合言葉", h("input", { id: "word", value: word, maxlength: 16, autocomplete: "off", oninput: (e) => { word = e.target.value; } }), h("small", {}, "作る人は好きな言葉に変えられます。入る人は教わった合言葉を入れてください")),
    err,
    h("div", { class: "row" }, btn("部屋を作る", () => go(host), "gold big"), btn("部屋に入る", () => go(join), "go big")));
  const go = (f) => { word = word.normalize("NFKC").trim(); if (word.length < 4) { err.textContent = "合言葉は4文字以上にしてください"; return; } f(word); };
  screen(make); view.setInset(0, innerHeight * 0.5);
}
function joinScreen(word) {
  S.mode = null;
  screen(h("section", { class: "panel" }, h("h2", {}, "オンライン対戦に招待されています"), h("div", { class: "word" }, "合言葉", h("b", {}, word)), nameField(myName, saveName),
    h("div", { class: "row" }, btn("やめる", () => { clearHash(); title(); }, "quiet big"), btn("部屋に入る", () => join(word), "go big"))));
  view.setInset(0, innerHeight * 0.45);
}
const clearHash = () => history.replaceState(null, "", location.pathname + location.search);
async function share() {
  const url = `${location.origin}${location.pathname}#${encodeURIComponent(S.word)}`, text = `すごろくで遊ぼう! 合言葉は「${S.word}」`;
  try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); toast("コピーしました。友だちに貼り付けて送ってください"); } catch { modal(h("h2", {}, "このURLを送ってください"), h("p", { css: "user-select:text;-webkit-user-select:text;overflow-wrap:anywhere" }, url), btn("とじる", closeModal, "go")); }
}
const failed = (t) => { quit(); modal(h("h2", {}, "オンライン対戦"), h("p", {}, t), btn("とじる", closeModal, "go")); };

function host(word, saved) {
  S.mode = "host"; S.you = 0; S.word = word; netState = "wait"; S.token = saved?.token ?? randomKey();
  S.lobby = saved?.lobby ?? { rounds: 30, limit: 45, seats: [{ type: "human", name: cleanName(myName, "部屋主") }, empty(), empty(), empty()] };
  S.persist = (snap = S.snap) => { S.snap = snap; const v = { mode: "host", word, token: S.token, lobby: S.lobby, snap, at: Date.now() }; tab.set("live", v); if (snap) disk.set("save", v); };
  S.persist(saved?.snap ?? null);
  S.net = new Host(word, S.token, { state: onNet, fail: failed, message: fromGuest, gone });
  S.net.reclaim = !!saved;
  if (!saved?.snap) drawLobby();
}
const seatOf = (c) => S.lobby.seats.findIndex((s) => s.type === "human" && s.cid && s.cid === c.cid);
function castLobby() { for (const c of S.net.conns) if (c.joined) S.net.to(c, { t: "lobby", you: seatOf(c), rounds: S.lobby.rounds, seats: S.lobby.seats.map(({ type, name, away }) => ({ type, name, away })) }); }
function fromGuest(c, m) {
  const L = S.lobby; if (S.mode !== "host" || !L) return;
  if (m.t === "hello") {
    if (typeof m.cid !== "string" || !m.cid || m.cid.length > 60) return;
    c.cid = m.cid; let k = seatOf(c);
    if (k < 0) {
      k = S.running ? -1 : L.seats.findIndex((s) => s.type === "none");
      if (k < 0) { S.net.to(c, { t: "no", why: S.running ? "この部屋はもうゲームが始まっています" : "この部屋は満員です" }); return; }
      let n = cleanName(m.name, `プレイヤー${k + 1}`); if (L.seats.some((s) => s.name === n)) n = n.slice(0, 7) + (k + 1);
      L.seats[k] = { type: "human", name: n, cid: c.cid };
    }
    for (const o of S.net.conns) if (o !== c && o.cid === c.cid) { o.cid = null; o.joined = false; } // 古い接続は捨てる
    L.seats[k].away = false; c.joined = true;
    if (S.running) {
      S.session.setAway(k, false); const l = S.session.last;
      if (l) S.net.to(c, { t: "sync", s: l.s, you: k, ask: S.session.pending ? l : null });
    } else { sfx("join"); changed(); }
    return;
  }
  const k = seatOf(c); if (!c.joined || k < 1) return;
  if (m.t === "ans" && S.running) S.session.answer(k, m.id, m.v);
  if (m.t === "leave") {
    if (S.running) { S.session.setAway(k, true); toast(`${L.seats[k].name}が退出しました。CPUが代わります`); }
    else { L.seats[k] = empty(); changed(); }
    c.joined = false;
  }
}
function gone(c) {
  if (!c.joined || S.mode !== "host") return; const k = seatOf(c); if (k < 1) return;
  S.lobby.seats[k].away = true;
  if (S.running) { S.session.setAway(k, true); toast(`${S.lobby.seats[k].name}の通信が切れました。戻るまでCPUが代わります`, 3000); } else changed();
}
function join(word) {
  S.mode = "guest"; S.word = word; S.lobby = null; netState = "wait"; tab.set("live", { mode: "guest", word });
  screen(h("section", { class: "panel" }, h("div", { class: "head" }, h("h2", {}, "部屋に入っています"), btn("やめる", quit, "quiet")), h("div", { class: "word" }, "合言葉", h("b", {}, word)), h("p", { id: "net" }, netText())));
  S.net = new Guest(word, { cid, name: cleanName(myName, "") }, { state: onNet, fail: failed, message: fromHost });
}
function fromHost(m) {
  if (m.t === "lobby") { queue.length = 0; const was = S.running; S.running = false; S.you = m.you; S.lobby = m; S.ask = null; if (was) { closeModal(); demoBoard(); } drawLobby(); }
  else if (m.t === "no") failed(m.why);
  else if (m.t === "bye") failed("部屋を作った人が退室しました");
  else if (m.t === "sync") { queue.length = 0; S.you = m.you; enterGame(); apply(revive(m.s), true); if (m.ask) play(m.ask); }
  else if (["ev", "ask", "asked"].includes(m.t)) { if (!S.running) enterGame(); play(m); }
}

// ---- ゲームの開始と終了 ----
function start() {
  const L = S.lobby; let c = 0;
  L.seats = L.seats.filter((s) => s.type !== "none");
  L.seats.forEach((s, k) => { s.name = s.type === "cpu" ? `CPU${++c}` : cleanName(s.name, `プレイヤー${k + 1}`); });
  if (S.mode === "local") S.persist = (snap) => disk.set("save", snap ? { mode: "local", lobby: L, snap } : null);
  begin(null);
}
async function begin(snapshot) {
  const L = S.lobby, net = S.mode === "host" ? S.net : null;
  enterGame();
  const s = S.session = new Session({
    players: L.seats.map((p) => ({ name: p.name, cpu: p.type === "cpu", away: !!p.away })), rounds: L.rounds, snapshot, limit: net ? 45 : 0,
    show: play, send: (m) => net?.all(m), remote: (p) => !!net && p.i > 0, save: (sn) => { if (S.session === s || !S.session) S.persist(sn); if (!sn) disk.set("save", null); },
  });
  if (snapshot) { s.game.players.forEach((p, k) => { p.away = !!L.seats[k].away; }); s.last = { s: snapshot }; apply(revive(snapshot), true); }
  try { await s.run(); } catch (e) { console.error(e); toast("エラーでゲームが止まりました"); }
}
function enterGame() { S.running = true; S.log = []; S.map = false; queue.length = 0; $("#toast").replaceChildren(); closeModal(); screen(h("div", { class: "hud" })); }
function resume(save) {
  if (save.mode === "host") {
    if (!ONLINE) return title();
    save.lobby.seats.forEach((s, k) => { if (k && s.type === "human") s.away = true; });
    S.running = !!save.snap; host(save.word, save); if (save.snap) begin(save.snap);
  } else { S.mode = "local"; S.lobby = save.lobby; S.persist = (snap) => disk.set("save", snap ? { ...save, snap } : null); begin(save.snap); }
}
function quit() {
  const n = S.net; if (S.mode === "guest") n?.send({ t: "leave" }); if (S.mode === "host") { n?.all({ t: "bye" }); disk.set("save", null); }
  S.mode = null; S.running = false; S.net = null; S.session?.stop(); S.session = null; S.lobby = null; S.ask = null; S.snap = null; queue.length = 0;
  setTimeout(() => n?.close(), 250); tab.set("live", null); if (location.hash) clearHash(); $("#banner").replaceChildren(); closeModal(); title();
}
function backToLobby() {
  S.session?.stop(); S.session = null; S.running = false; S.snap = null; queue.length = 0; closeModal(); demoBoard();
  while (S.lobby.seats.length < 4) S.lobby.seats.push(empty()); changed();
}

// ---- 再生。届いた順に1つずつ ----
const queue = []; let playing = false;
function play(m) {
  return new Promise((res) => { queue.push([m, res]); if (!playing) pump(); });
}
async function pump() {
  playing = true;
  while (queue.length) {
    const [m, res] = queue.shift(); view.speed = pace();
    try { if (S.running) await handle(m); } catch (e) { console.error(e); } res();
  }
  playing = false;
}
const mine = (i) => (S.mode === "local" ? !S.g.players[i].cpu : i === S.you);
function apply(g, all) { S.g = g; view.setState(g, all); hud(); if (all) { view.turn = g.order[g.turnAt]; view.follow(g.players[view.turn].pos); } }
const look = (i) => { if (!S.map) view.follow(i); };
const note = (t) => { S.log.push(strip(t)); if (S.log.length > 60) S.log.shift(); };
const say = (t, ms) => { note(t); toast(strip(t), ms); };

async function handle(m) {
  if (m.t === "asked") { if (S.ask?.id === m.id) closeSheet(); $(".wait")?.remove(); return; }
  const g = revive(m.s); apply(g);
  if (m.t === "ask") { if (mine(m.p)) openSheet(m); else { $(".wait")?.remove(); ui.append(h("div", { class: "wait", css: css(m.p) }, `${g.players[m.p].name} が考えています`)); } return; }
  const e = m.e, p = g.players[e.p], n = p?.name;
  switch (e.type) {
    case "start": apply(g, true); view.turn = null; view.overview(); sfx("fanfare"); banner("ゲームスタート!", `順番: ${e.order.map((i) => g.players[i].name).join(" → ")}`, 2300); note(`祭り(通行料2倍): ${g.tiles.map((t, i) => (t.festival ? TILES[i].name : "")).filter(Boolean).join("、")}`); await wait(2400); break;
    case "round": g.tiles.forEach((t, i) => { if (t.off === g.round - 1 || t.half === g.round - 1) view.drawTile(i); }); if (g.round === g.maxRounds) { banner("最終ターン!"); sfx("alert"); await wait(1300); } break;
    case "turn": view.turn = p.i; hud(); look(p.pos); if (mine(p.i)) { sfx("turn"); banner(`${n} の番`, "", 900); await wait(900); } else await wait(450); break;
    case "dice": sfx("dice"); await view.roll(e.d); toast(`${e.d[0]} + ${e.d[1]} = ${e.d[0] + e.d[1]}${e.d[0] === e.d[1] ? " ダブル!" : ""}`, 1200); break;
    case "move": for (const i of e.path) { look(i); await view.hop(p.i, i, e.path.length > 12 ? 110 : 190); sfx("step"); } await wait(220); break;
    case "warp": sfx("warp"); await view.warp(p.i, p.pos); look(p.pos); await wait(500); break;
    case "land": break;
    case "salary": sfx("coin"); say(`${n} に給料 +${yen(e.amount)}`); view.burstAt(p.pos, ["gold", "lamp"], 10); await wait(450); break;
    case "build": { const lm = e.ks.includes(4); note(`${n} が${TILES[e.i].name}に${e.ks.map((k) => B_NAMES[k]).join("+")} (${yen(e.cost)})`); sfx(lm ? "fanfare" : "build"); if (lm) { banner("ランドマーク完成!", TILES[e.i].name, 1500); view.burstAt(e.i, ["gold", "white", P_HEX[p.i]], 24); } break; }
    case "tile": view.drawTile(e.i, !e.quiet); if (!e.quiet) await wait(260); break;
    case "buyout": sfx("buy"); banner("買収!", `${n} が ${TILES[e.i].name} を獲得`, 1300); note(`${n} が${g.players[e.o].name}から${TILES[e.i].name}を${yen(e.cost)}で買収`); view.coins(p.i, e.o); await wait(1300); break;
    case "pay": sfx("pay"); note(`${n} が${e.to == null ? "銀行" : g.players[e.to].name}へ ${e.why} ${yen(e.amount)}`); if (e.amount >= 500000) banner(`-${yen(e.amount)}`, `${n} が ${e.why}を支払い`, 1200); else toast(`${n} が ${e.why} ${yen(e.amount)}`); await view.coins(p.i, e.to); await wait(300); break;
    case "bonus": sfx(e.win ? "coin" : "miss"); banner(e.win ? "当たり!" : "はずれ", e.win ? yen(e.amount) : "賭け金を失いました", 1000); if (e.win) view.burstAt(p.pos, ["gold"], 14); await wait(1000); break;
    case "card": sfx("card"); note(`${n}: ${e.title} ${e.text}`); banner(e.title, e.text, 1900); await wait(1900); break;
    case "reach": sfx("alert"); note(`${n} はあと${TILES[e.i].name}で${e.name}`); banner(`${e.name}リーチ!`, `${n} はあと ${TILES[e.i].name}`, 1500); await wait(1500); break;
    case "bankrupt": sfx("miss"); say(`${n} が破産しました`); banner("破産", n, 1300); await view.hide(p.i); await wait(700); break;
    case "say": say(e.text); await wait(650); break;
    case "end": await ending(g, e); break;
  }
}
async function ending(g, e) {
  const w = g.players[e.winner]; view.turn = w.i; view.overview(); sfx("fanfare"); banner(`${w.name} の勝ち!`, e.reason, 3000); tab.set("live", S.mode === "guest" ? { mode: "guest", word: S.word } : null);
  view.party(); await wait(3000);
  const order = [e.winner, ...e.ranking.filter((i) => i !== e.winner)];
  modal(h("h2", {}, `${w.name} の勝ち!`), h("p", {}, e.reason), h("div", { class: "rank" }, order.map((i, k) => { const p = g.players[i]; return h("div", { css: css(i) }, h("b", {}, `${k + 1}位`), h("b", {}, p.name), h("span", {}, p.out ? "破産" : yen(g.assets(p)))); })),
    S.mode === "guest" ? h("p", {}, "部屋を作った人が次のゲームを準備するのを待っています") : btn("もう一度遊ぶ", backToLobby, "go big"), btn(S.mode === "local" ? "タイトルへ" : "部屋を出る", quit, "quiet"));
  $("#modal").dataset.lock = 1;
}

// ---- 上の情報欄 ----
function hud() {
  const g = S.g, e = $(".hud"); if (!e || !g) return;
  const rk = g.ranking();
  e.replaceChildren(h("div", { class: "bar" }, btn("メニュー", menu), h("p", {}, `ターン ${g.round} / ${g.maxRounds}`), btn(S.map ? "近くを見る" : "全体を見る", toggleMap)),
    h("div", { class: "cards" }, g.players.map((p) => h("div", { class: `card${view.turn === p.i ? " on" : ""}${p.out ? " out" : ""}`, css: css(p.i) }, h("span", { class: "rk" }, p.out ? "×" : `${rk.indexOf(p) + 1}位`), h("span", { class: "nm" }, p.name + (p.away ? " (通信待ち)" : p.jail ? ` (牢屋${p.jail})` : "")), h("span", { class: "mo" }, h("b", {}, p.out ? "破産" : short(g.assets(p))), p.out ? "" : ` 現金${short(p.cash)}`)))));
  insets();
}
function toggleMap() { S.map = !S.map; if (S.map) view.overview(); else view.follow(S.g.players[view.turn ?? 0].pos); hud(); }
function menu() {
  const g = S.g, L = S.log.slice(-8).reverse();
  modal(h("h2", {}, "メニュー"),
    h("div", { class: "row" }, btn("みんなの都市", assets), btn("遊び方", help)),
    h("div", { class: "row" }, btn(`音: ${sound.on ? "あり" : "なし"}`, () => { sound.on = !sound.on; disk.set("sound", sound.on); menu(); }), S.mode !== "guest" && btn(`速さ: ${fast ? "はやい" : "ふつう"}`, () => { fast = !fast; disk.set("fast", fast); menu(); })),
    L.length && h("div", { class: "log" }, h("h3", {}, "最近のできごと"), L.map((t) => h("span", {}, t))),
    btn("ゲームにもどる", closeModal, "go"),
    btn("ゲームをやめる", () => confirmBox("ゲームをやめますか?", S.mode === "local" ? "いまの手番の頭から、タイトルの「つづきから」で再開できます。" : S.mode === "host" ? "部屋がなくなり、全員のゲームが終わります。" : "残りはCPUが代わりに遊びます。", "やめる", quit), "quiet"));
}
function assets() {
  const g = S.g;
  modal(h("h2", {}, "みんなの都市"), g.ranking().map((p) => h("div", {}, h("h3", { css: `${css(p.i)};border-left:10px solid var(--c);padding-left:8px` }, `${p.name} 総資産 ${yen(g.assets(p))}`), h("table", { class: "tbl" }, g.owned(p).map((i) => h("tr", {}, h("td", {}, (g.tiles[i].b[4] ? "★" : "") + TILES[i].name), h("td", {}, `通行料 ${yen(g.toll(i))}`)))))), btn("とじる", closeModal, "go"));
}
function tapTile(i) {
  if (!S.g || !S.running) return;
  if (S.ask?.pick) { if (S.ask.list.includes(i)) { sfx("tap"); S.ask.pick(i); } return; }
  const t = TILES[i], st = S.g.tiles[i], o = S.g.players[st.owner];
  const what = { start: "通ると給料30万。ぴったり止まると、好きな自分の都市に建設できます。", jail: "3ターン休み。ダブルか20万で脱出できます。", expo: "5万で、自分の1か所の通行料を最大5倍にできます。", train: "次のターンに5万で好きなマスへ行けます。", chance: "何が起こるかはお楽しみ。", bonus: "左右を当てると賭け金が2倍。3回まで挑戦できます。", roulette: "だれかに、いいことか悪いことが起こります。" }[t.type];
  modal(h("h2", {}, t.name), what && h("p", {}, what), t.cost && h("p", {}, o ? `${o.name} の${t.color ? "都市" : "観光地"}。いまの通行料は ${yen(S.g.toll(i))}` : "空き地です", t.color ? ` (${COLOR_NAMES[t.color]}グループ)` : ""),
    t.toll && h("table", { class: "tbl" }, h("tr", {}, h("th", {}, "建物"), h("th", {}, "建設費"), h("th", {}, "通行料")), B_NAMES.map((n, k) => h("tr", { class: st.b[k] ? "has" : "" }, h("td", {}, n), h("td", {}, yen(t.cost[k])), h("td", {}, `+${yen(t.toll[k])}`)))),
    t.type === "resort" && h("p", {}, `10万で買えます。${t.kind === "own" ? "同じ種類の観光地を多く持つほど" : "だれかが止まるたびに"}通行料が上がります(8万、16万、32万)。買収されません。`),
    btn("とじる", closeModal, "go"));
}

// ---- 選択画面 ----
let gaugeRaf;
function closeSheet() { cancelAnimationFrame(gaugeRaf); const picked = S.ask?.pick; S.ask = null; $(".sheet")?.remove(); body.classList.remove("sheeted"); view.mark(); if (picked && S.g && !S.map) view.follow(S.g.players[view.turn ?? 0].pos); insets(); }
function openSheet(m) {
  closeSheet(); closeModal(); $(".wait")?.remove(); const g = S.g, p = g.players[m.p], r = m.r;
  S.ask = { id: m.id, p: m.p };
  const reply = (v) => { if (S.ask?.id !== m.id) return; closeSheet(); if (S.mode === "guest") S.net.send({ t: "ans", id: m.id, v }); else S.session.answer(m.p, m.id, v); };
  const label = (id) => r.options.find((o) => o.id === id)?.label ?? "";
  let parts;
  if (r.kind === "roll") {
    const bar = h("i"), t0 = performance.now(); let at = 0;
    const run = (t) => { at = (1 - Math.cos((t - t0) / 420)) / 2; bar.style.left = `calc(${at * 100}% - ${at * 8}px)`; gaugeRaf = requestAnimationFrame(run); }; gaugeRaf = requestAnimationFrame(run);
    parts = [h("p", {}, `いま ${TILES[p.pos].name}。針を止めた場所で、出やすい目が変わります`), h("div", { class: "gauge" }, h("span", {}, "小さい目"), h("span", {}, "ふつう"), h("span", {}, "大きい目"), bar), btn("サイコロを振る", () => reply(at < 1 / 3 ? "low" : at > 2 / 3 ? "high" : "mid"), "go big", { id: "roll" })];
  } else if (r.kind === "build" && TILES[r.i].type === "city" && !r.bundles.some((b) => b.ks[0] === 4)) {
    const st = g.tiles[r.i], T = TILES[r.i], start = r.bundles.find((b) => p.cash - b.cost >= 300000) ?? r.bundles.at(-1), on = new Set(start.ks), can = new Set(r.bundles.flatMap((b) => b.ks));
    const chips = h("div", { class: "chips" }), sum = h("div", { class: "sum" }), ok = btn("これで決定", () => reply(cur().id), "go big");
    const cur = () => r.bundles.find((b) => b.ks.length === on.size && b.ks.every((k) => on.has(k)));
    const draw = () => {
      chips.replaceChildren(...[0, 1, 2, 3].map((k) => { const has = st.b[k]; return btn([B_NAMES[k], h("small", {}, has ? "建設ずみ" : k === 3 && p.laps < 1 ? "2周目から" : yen(T.cost[k]))], () => { on.has(k) ? on.delete(k) : on.add(k); draw(); }, "", { disabled: has || !can.has(k) || k === 0, "aria-pressed": String(on.has(k)) }); }));
      const b = cur(), cost = [...on].reduce((s, k) => s + T.cost[k], 0);
      sum.replaceChildren(h("span", {}, "費用 ", h("b", {}, yen(cost))), h("span", {}, "通行料 ", h("b", {}, yen(g.toll(r.i, st.b.map((x, k) => x || on.has(k)), p.i)))), h("span", {}, `残り ${cost > p.cash ? "足りません" : yen(p.cash - cost)}`)); ok.disabled = !b;
    };
    draw(); parts = [chips, sum, h("div", { class: "row" }, btn("何もしない", () => reply("no"), "quiet big"), ok)];
  } else if (["pickOwn", "expo", "sell", "travel", "give", "take"].includes(r.kind)) {
    const list = r.options.filter((o) => /^\d+$/.test(o.id)).map((o) => Number(o.id)), no = r.options.find((o) => o.id === "no");
    const box = h("div", { class: "list" }), ok = btn("ここにする", () => reply(String(S.ask.sel)), "go big", { disabled: true });
    const pick = (i) => { S.ask.sel = i; view.mark(list, i); ok.disabled = false; for (const b of box.children) { const y = b.dataset.i === String(i); b.setAttribute("aria-pressed", String(y)); if (y) b.scrollIntoView({ block: "nearest" }); } };
    box.append(...list.map((i) => btn(label(String(i)), () => pick(i), "", { "data-i": i })));
    Object.assign(S.ask, { pick, list }); view.overview(); view.mark(list);
    parts = [h("p", {}, r.body), box, h("div", { class: "row" }, no && btn(no.label, () => reply("no"), "quiet big"), ok)];
  } else {
    const os = r.options; parts = [h("p", {}, r.body), h("div", { class: os.length > 3 ? "list" : "row" }, [...os].sort((a, b) => (b.id === "no") - (a.id === "no")).map((o) => btn(o.label, () => reply(o.id), o.id === "no" ? "quiet" : "gold")))];
  }
  const many = g.players.filter((q) => mine(q.i)).length > 1, bar = m.limit ? h("i") : null;
  const sh = h("section", { class: "sheet", css: css(m.p) }, bar && h("div", { class: "time" }, bar), h("div", {}, many && h("p", { class: "who" }, `${p.name} の番`), h("h2", {}, r.title)), parts);
  ui.append(sh); body.classList.add("sheeted"); insets();
  bar?.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: m.limit * 1000, fill: "forwards" });
}

// ---- はじまり ----
function boot() {
  const live = tab.get("live"); let word = ""; try { word = decodeURIComponent(location.hash.slice(1)); } catch { /* 壊れたURL */ }
  title();
  if (!ONLINE) return;
  if (live?.mode === "host") resume(live); else if (live?.mode === "guest" && (!word || word === live.word)) join(live.word); else if (word && word.length <= 40) joinScreen(word);
}
addEventListener("hashchange", () => { if (S.mode === null) boot(); });
boot();
