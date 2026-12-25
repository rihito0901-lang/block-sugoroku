import { View, P_HEX } from "./view.js?v=9";
import { Session, revive, snap, TEAM } from "./session.js?v=9";
import { Host, Guest, randomKey } from "./net.js?v=9";
import { TILES, LINES, LINE_NAMES, B_NAMES, COLOR_NAMES, yen } from "./board.js?v=9";
import { sfx, sound } from "./sound.js?v=9";
import { bgm, scene, setBgm, duck } from "./bgm.js?v=9";
import { KINDS, MAX_ITEMS, CARDS, gearInfo, cleanGear, randomGear, icon } from "./gear.js?v=9";
import { STAMPS, STAMP_COLORS, STAMP_WAIT, cpuStamp } from "./stamps.js?v=9";
import { TITLES, titleById, addGame, summary, load as loadRec } from "./records.js?v=9";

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
let myGear = cleanGear(disk.get("gear"));
const TEAM_HELP = ["4人で遊びます。準備画面で組み合わせを決めます", "味方の土地は通行料なし。味方の都市に、自分のお金で建て増しもできます", "独占は2人の土地を合わせて数えます", "相手の2人とも破産か、最後に総資産1位の人がいるチームの勝ち。合計の多さではありません"];
const record = () => loadRec(disk.get("record")), titleOf = (id) => titleById(id)?.name;
let myTitle = record().show;
const badge = (t) => h("i", { class: `team t${t}`, "aria-label": TEAM[t][1] }, TEAM[t][0]);
let myName = disk.get("name") ?? "", fast = disk.get("fast") ?? false; sound.on = disk.get("sound") ?? true; bgm.on = disk.get("bgm") ?? true;

const view = new View($("#view"), tapTile);
const S = { mode: null, lobby: null, session: null, net: null, you: -1, g: null, map: false, ask: null, log: [], running: false };
Object.assign(window, { __S: S, __view: view, __apply: () => apply(revive(snap(S.session.game)), true) }); // 動作確認用

/** 終盤か独占の警告中か。条件が消えても15秒は続けて、曲が何度も入れ替わらないようにする */
let hotUntil = 0; const heat = (g) => { if (g.tension()) hotUntil = Date.now() + 15000; return Date.now() < hotUntil; };
const bgmButton = (f, c) => btn(`BGM: ${bgm.on ? "あり" : "なし"}`, () => { setBgm(!bgm.on); disk.set("bgm", bgm.on); f(); }, c);
// ---- 画面の土台 ----
function screen(...els) { if (!S.running) scene("title"); ui.replaceChildren(...els); body.classList.remove("sheeted"); }
function modal(...els) { const m = $("#modal"); m.hidden = false; m.replaceChildren(h("div", { role: "dialog", "aria-modal": "true" }, ...els)); m.onclick = (e) => { if (e.target === m && !m.dataset.lock) closeModal(); }; delete m.dataset.lock; }
function closeModal() { $("#modal").hidden = true; }
const confirmBox = (t, b, yes, f) => modal(h("h2", {}, t), h("p", {}, b), h("div", { class: "row" }, btn("やめる", closeModal, "quiet"), btn(yes, () => { closeModal(); f(); }, "gold")));
let toastT; function toast(t, ms = 1900) { clearTimeout(toastT); $("#toast").replaceChildren(h("div", {}, t)); toastT = setTimeout(() => $("#toast").replaceChildren(), ms); }
let banT; function banner(a, b = "", ms = 1100) { clearTimeout(banT); $("#banner").replaceChildren(h("div", {}, h("b", {}, a), b)); banT = setTimeout(() => $("#banner").replaceChildren(), ms / pace()); }
let hostFast = false;
/** 再生の速さ。参加者は部屋主に合わせ、遅れているときと裏に回っているときは早送りする */
const pace = () => (document.hidden ? 40 : queue.length > 3 ? 6 : (S.mode === "guest" ? hostFast : fast) ? 2 : 1);
const wait = (ms) => new Promise((r) => setTimeout(r, ms / pace()));
/** スマホの横持ち。style.css の横向きの条件と同じにする */
const LAND = matchMedia("(max-height: 520px) and (min-width: 560px)");
/** 出ている画面に合わせて、盤面を見せる場所を決める。向きが変わったときも呼ぶ */
const hudSoon = () => setTimeout(() => S.running && hud(), 0);
function insets() {
  const hud = $(".hud"), sh = $(".sheet"), panel = $(".panel"), sb = $("#stampbtn"), W = innerWidth, H = innerHeight, land = LAND.matches;
  let top = 0, bottom = 0, left = 0, right = 0;
  if (hud) {
    const y = land ? "" : `${hud.offsetHeight + 8}px`; if (sb) sb.style.top = y; const st = $("#stamps"); if (st) st.style.top = y;
    if (!land) { top = hud.offsetHeight; bottom = sh ? Math.min(sh.offsetHeight, H * 0.6) : 46; }
    else if (S.near && sh) right = W - sh.offsetLeft;
  } else if (panel) bottom = Math.min(panel.offsetHeight, H * 0.6);
  else if ($(".title")) { if (land) { right = W - $(".stack").offsetLeft; top = H * 0.24; } else { top = H * 0.2; bottom = H * 0.36; } }
  // 盤面の見せ方。縦持ち、横持ちの全体、横持ちの近く。切り替わったら視点を合わせ直す
  const look = !hud ? "" : !land ? "tall" : S.near ? "near" : "wide"; body.classList.toggle("near", look === "near");
  if (S.look !== look) { S.look = look; view.release(); view.setFixed(look === "wide"); if (hud && S.g) { S.map = false; hudSoon(); if (view.fixed) view.overview(); else if (S.ask?.pick) view.overview(true); else view.follow(S.g.players[view.turn ?? 0].pos); } }
  body.style.setProperty("--l", `${left}px`); body.style.setProperty("--r", `${right}px`); view.setInset(top, bottom, left, right);
}
addEventListener("resize", insets);

// ---- タイトル ----
function demoBoard() {
  const s = { players: P_HEX.map((_, i) => ({ name: "", i, cash: 0, pos: [0, 5, 13, 27][i], laps: 0, jail: 0 })), tiles: TILES.map(() => ({ owner: -1, b: [false, false, false, false, false], visits: 0, festival: false, off: 0, half: 0 })), expo: { tile: 15, count: 1 }, round: 1, maxRounds: 30, order: [0, 1, 2, 3], reach: [] };
  s.players[1].char = "witch"; s.players[2].char = "archer"; s.players[3].char = "guard";
  const own = (o, l) => { for (const [i, b] of l) { s.tiles[i].owner = o; s.tiles[i].b = [..."01234"].map((k) => b.includes(k)); } };
  own(0, [[1, "0123"], [3, "01"], [31, "01234"]]); own(1, [[10, "012"], [15, "0123"], [14, "0"]]); own(2, [[6, "01234"], [5, "01"], [22, "03"]]); own(3, [[17, "012"], [19, "01"], [26, "0123"]]);
  view.turn = null; view.setState(revive(s), true); view.mark(); view.release(); view.overview();
}
function title() {
  view.clearStash();   S.mode = null; S.g = null; demoBoard();
  const save = disk.get("save2");
  screen(h("div", { class: "title" },
    h("h1", { class: "logo" }, h("span", {}, "ゲットリッチ風"), "すごろく"),
    h("div", { class: "stack" },
      save?.snap && btn(`つづきから (ターン${save.snap.round})`, () => resume(save), "gold big"),
      btn("CPUと対戦", () => localLobby(1), "go big"),
      ONLINE && btn("友だちとオンライン対戦", onlineMenu, "gold big"),
      btn("1台をみんなで回して遊ぶ", () => localLobby(2), ONLINE ? "" : "big"),
      h("div", { class: "row" }, btn("戦績", recordScreen, "quiet"), btn("遊び方", help, "quiet"), bgmButton(title, "quiet")),
      !ONLINE && h("p", { class: "note" }, "離れた友だちとのオンライン対戦は、このページではできません"))));
  insets();
}
function help() {
  const ul = (...l) => h("ul", {}, l.map((x) => h("li", {}, x)));
  modal(h("h2", {}, "遊び方"),
    h("p", {}, "サイコロ2個で盤面を回り、止まった都市を買って、ほかの人から通行料を集めます。持ち金は200万から始まります。"),
    h("h3", {}, "勝ち方"), ul("自分以外が全員破産", "同じ色をそろえる「カラー独占」を3色", "1つの辺の都市と観光地を全部", "観光地5つを全部", "ターンが終わったときに総資産1位"),
    h("h3", {}, "都市"), ul("マンション、ビル、ホテルを建てられます。ホテルは2周目から", "3つ全部あるところにもう一度止まるとランドマーク。買収されません", "ほかの人の都市は、通行料を払ったあと建設費の2倍で買収できます", "同じ色をそろえると通行料が2倍"),
    h("h3", {}, "マス"), ul("スタート: 通ると給料30万。ぴったり止まると、好きな自分の都市に建設", "襲撃者の牢屋: 3ターン休み。ダブルか20万で脱出", "花火大会: 5万で、自分の1か所の通行料を最大5倍に", "トロッコ旅行: 次のターンに5万で好きなマスへ", "ダブルでもう一度。3回連続で牢屋へ"),
    h("h3", {}, "装備とカード"), ul("始める前に、キャラ、アイテム4個、サイコロ、オプションを選べます。最初から全部使えます", "能力なしで遊ぶときは、準備画面で「能力」を「なし」にします", "チャンスで引いた天使、割引クーポン、シールド、脱出は1枚だけ持っておけます"),
    h("h3", {}, "2対2チーム戦"), ul(...TEAM_HELP),
    h("h3", {}, "画面"), ul("「スタンプ」を押すと、みんなの画面に気持ちを出せます", "1本指でなぞると回転、2本指でなぞると移動、広げると拡大。動かした視点は、「戻す」(縦持ちでは「視点を戻す」)を押すまでそのままです", "横持ちの「近く」「全体」で、コマを追いかける視点と盤面全体の視点を切り替えられます", "マスをタップすると値段がわかります", "プレイヤーの名前のところをタップすると、その人のアイテム、カード、持っている都市が見られます", "スマホを横にすると、横持ち用の配置に変わります"),
    btn("とじる", closeModal, "go"));
}

// ---- 準備画面 ----
const empty = () => ({ type: "none", name: "" });
const lobbyBase = (rounds, limit) => ({ rounds, limit, items: disk.get("items") ?? true, teams: false });
const nameField = (v, set, label = "あなたの名前") => h("label", { class: "field" }, label, h("input", { id: "name", value: v, maxlength: 8, placeholder: "8文字まで", autocomplete: "off", oninput: (e) => set(e.target.value) }));
const saveName = (v) => { myName = v; disk.set("name", v); };
function localLobby(humans) {
  S.mode = "local"; const n = cleanName(myName, "プレイヤー1");
  S.lobby = { ...lobbyBase(30, 0), seats: [{ type: "human", name: n, gear: myGear, title: myTitle }, humans > 1 ? { type: "human", name: "プレイヤー2", gear: randomGear([myGear.char]) } : { type: "cpu" }, { type: humans > 1 ? "none" : "cpu" }, { type: "none" }] };
  drawLobby();
}
const seg = (label, opts, cur, set) => h("div", { class: "field" }, label, h("div", { class: "seg" }, opts.map(([v, t]) => btn(t, () => { set(v); drawLobby(); }, "", { "aria-pressed": String(v === cur) }))));
function drawLobby() {
  S.gearFor = null;
  const L = S.lobby, host = S.mode === "host" || S.mode === "local", online = S.mode !== "local"; if (!L || !S.mode) return;
  const cpuNo = (k) => L.seats.slice(0, k + 1).filter((s) => s.type === "cpu").length;
  if (L.teams && host) keepTeams();
  const seats = L.seats.map((s, k) => {
    let main;
    if (s.type === "human" && !online) main = h("input", { value: s.name, maxlength: 8, "aria-label": `${k + 1}人目の名前`, onfocus: (e) => e.target.select(), oninput: (e) => { s.name = e.target.value; if (k === 0) saveName(e.target.value); } });
    else main = h("b", {}, s.type === "human" ? s.name + (k === S.you ? " (あなた)" : "") : s.type === "cpu" ? `CPU${cpuNo(k)}` : online ? "友だちを待っています" : "なし", s.away ? h("small", {}, "接続が切れています。戻るのを待っています") : online && k === 0 ? h("small", {}, "部屋主") : null);
    const sides = [];
    if (L.teams) sides.push(host ? btn(badge(s.team), () => { const o = L.seats.findIndex((q, j) => j !== k && q.team !== s.team && j > 0); if (o >= 0) { L.seats[o].team = s.team; s.team = 1 - s.team; } changed(); }, "tm", { "aria-label": `${TEAM[s.team][1]}。押すとチームを入れ替え` }) : badge(s.team));
    if (s.type === "human" && (online ? k === S.you : true)) sides.push(btn("装備", () => { busy(k, true); gearScreen(k); }, "gold"));
    if (host && k > 0) {
      const next = online ? { none: "cpu", cpu: "none", human: "none" }[s.type] : { none: "cpu", cpu: "human", human: "none" }[s.type];
      const lab = online ? { none: "CPUにする", cpu: "空ける", human: s.away ? "外す" : null }[s.type] : "きりかえ";
      if (lab) sides.push(btn(lab, () => { L.seats[k] = next === "human" ? { type: "human", name: `プレイヤー${k + 1}`, gear: randomGear(L.seats.map((q) => q.gear?.char)) } : { type: next }; changed(); }));
    }
    const g = s.gear, face = g ? icon(g.char, 40) : h("span");
    return h("div", { class: "seat" + (s.type === "none" ? " none" : ""), css: css(k) }, h("i"), face, h("div", {}, main, titleOf(s.title) && h("small", { class: "ttl" }, titleOf(s.title)), g && h("div", { class: "mini" }, [...(L.items ? g.items : []), g.dice, L.items && g.option].filter(Boolean).map((x) => icon(x, 20)), s.busy && k !== S.you && h("small", {}, "選んでいます")), s.type === "cpu" && L.items && h("small", {}, "装備はおまかせ")), h("div", { class: "sides" }, sides));
  });
  const ok = L.seats.filter((s) => s.type !== "none").length >= (L.teams ? 4 : 2);
  screen(h("section", { class: "panel lobby" },
    h("div", { class: "head" }, h("h2", {}, online ? "オンライン対戦の部屋" : "対戦の準備"), btn(online ? "退室" : "もどる", () => (online ? confirmBox("部屋を出ますか?", host ? "部屋がなくなり、友だちも出ることになります。" : "もう一度入るときは、同じ合言葉を使います。", "出る", quit) : title()), "quiet")),
    online && h("div", { class: "inv" }, h("div", { class: "word" }, "合言葉", h("b", {}, S.word)), host && btn("友だちにURLを送る", share, "gold"), h("p", { id: "net" }, netText())),
    h("div", { class: "seats" }, seats),
    h("div", { class: "opts" }, host && seg("ターン数", [[10, "10 (短め)"], [20, "20"], [30, "30 (通常)"]], L.rounds, (v) => { L.rounds = v; changed(); }),
    host && seg("対戦のしかた", [[false, "ひとりずつ"], [true, "2対2チーム戦"]], L.teams, (v) => { L.teams = v; if (v && !online) L.seats.forEach((q, k) => { if (q.type === "none") L.seats[k] = { type: "cpu" }; }); changed(); }),
    host && L.teams && h("p", { class: "note" }, "陽と月のボタンを押すと、味方が入れ替わります"),
    host && seg("能力(アイテム、サイコロなど)", [[true, "あり"], [false, "なし"]], L.items, (v) => { L.items = v; disk.set("items", v); changed(); }),
    !host && h("p", {}, `${L.teams ? "2対2チーム戦、" : ""}${L.rounds}ターン、能力${L.items ? "あり" : "なし"}`), !host && h("p", { class: "note" }, `スタートできるのは部屋主の${L.seats[0].name}だけです。${L.seats[0].busy ? "いま装備を選んでいます" : "始まるまで待っていてください"}`)),
    host && btn(ok ? "ゲームスタート" : L.teams ? "4人そろうとスタートできます(CPUでもOK)" : "2人以上でスタートできます", () => { const w = L.seats.find((q, k) => k > 0 && q.busy && !q.away); if (w) confirmBox("始めますか?", `${w.name}が装備を選んでいます。いま選ばれている装備で始まります。`, "始める", start); else start(); }, "go big", { disabled: !ok })));
  insets();
}
// ---- 装備の選択。変えるたびに保存し、オンラインではそのまま部屋主に送る ----
/** 装備を選んでいる間は、ほかの人の画面に「選んでいます」と出す */
function busy(k, on) {
  const s = S.lobby.seats[k]; s.busy = on;
  if (S.mode === "guest") S.net.send({ t: "gear", gear: cleanGear(s.gear), busy: on }); else if (S.mode === "host") castLobby();
}
function gearScreen(k, tabName = "char") {
  const L = S.lobby; if (!L?.seats[k]) return; S.gearFor = k;
  const seat = L.seats[k], mineSeat = k === (S.mode === "guest" ? S.you : 0), g = cleanGear(seat.gear);
  const set = (n) => {
    S.lobby.seats[k].gear = n; if (mineSeat) { myGear = n; disk.set("gear", n); }
    if (S.mode === "guest") S.net.send({ t: "gear", gear: n, busy: true }); else if (S.mode === "host") { S.persist(); castLobby(); }
    gearScreen(k, tabName);
  };
  const done = () => { S.gearFor = null; busy(k, false); drawLobby(); };
  const [, label, list] = KINDS.find((x) => x[0] === tabName), has = (id) => (tabName === "items" ? g.items.includes(id) : g[tabName] === id);
  const tap = (id) => {
    if (tabName !== "items") return set({ ...g, [tabName]: tabName === "option" && has(id) ? null : id });
    if (has(id)) return set({ ...g, items: g.items.filter((x) => x !== id) });
    if (g.items.length >= MAX_ITEMS) return toast(`アイテムは${MAX_ITEMS}個まで。先に1つ外してください`);
    set({ ...g, items: [...g.items, id] });
  };
  const top = $(".gears")?.scrollTop ?? 0, same = $(".gears")?.dataset.tab === tabName;
  screen(h("section", { class: "panel gearbox" },
    h("div", { class: "head" }, h("h2", {}, S.mode === "local" && k > 0 ? `${seat.name}の装備` : "装備を選ぶ"), h("div", { class: "sides" }, btn("おまかせ", () => set(randomGear()), "quiet"), btn("決定", done, "go"))),
    h("div", { class: "seg" }, KINDS.map(([id, t]) => btn(id === "items" ? `${t} ${g.items.length}/${MAX_ITEMS}` : t, () => gearScreen(k, id), "", { "aria-pressed": String(id === tabName) }))),
    !L.items && h("p", { class: "note" }, tabName === "char" || tabName === "dice" ? "能力なしの設定なので、見た目だけ変わります" : "能力なしの設定なので、この試合では使われません"),
    h("div", { class: "gears", "data-tab": tabName }, list.map((x) => btn([icon(x.id, 44), h("span", {}, h("b", {}, x.name), h("small", {}, x.desc)), h("em", {}, has(x.id) ? "✓" : "")], () => tap(x.id), "", { "aria-pressed": String(has(x.id)) })))));
  if (same) $(".gears").scrollTop = top; insets();
}
/** 席の中身が入れ替わってもチームは席に残す */
let teamPlan = [0, 1, 0, 1];
function keepTeams() { const q = S.lobby.seats; q.forEach((x, k) => { x.team ??= teamPlan[k]; }); fixTeams(S.lobby); teamPlan = q.map((x) => x.team); }
/** 席ごとのチームが2人ずつになるようにする */
function fixTeams(L) { if (L.seats.length === 4 && L.seats.filter((q) => q.team === 0).length === 2 && L.seats.filter((q) => q.team === 1).length === 2) return; L.seats.forEach((q, k) => { q.team = k % 2; }); }
function changed() { if (S.lobby.teams && S.mode !== "guest") keepTeams(); if (S.mode === "host") { S.persist(); castLobby(); } if (S.gearFor != null && S.lobby.seats[S.gearFor]?.type === "human") return; drawLobby(); }

// ---- オンライン ----
let netState = "wait";
const netText = () => S.mode === "host"
  ? { open: "合言葉かURLで友だちが入れます。この画面を開いたまま待ってください", wait: "部屋を準備しています…", lost: "通信が切れました。つなぎ直しています…" }[netState]
  : { open: "部屋につながりました", wait: "部屋をさがしています…", lost: "つなぎ直しています…", missing: "部屋が見つかりません。合言葉が合っているか、部屋を作った人が画面を開いているか確認してください。自動でさがし続けます" }[netState];
function onNet(s) { netState = s; const e = $("#net"); if (e) e.textContent = netText(); if (S.running) { if (s !== "open") toast(netText(), 6000); else toast("つながりました", 1000); } }
function onlineMenu() {
  let word = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  const err = h("p", { class: "err", role: "alert" });
  const make = h("section", { class: "panel two" },
    h("div", { class: "head" }, h("h2", {}, "友だちとオンライン対戦"), btn("もどる", title, "quiet")),
    nameField(myName, saveName),
    h("label", { class: "field" }, "合言葉", h("input", { id: "word", value: word, maxlength: 16, autocomplete: "off", oninput: (e) => { word = e.target.value; } }), h("small", {}, "作る人は好きな言葉に変えられます。入る人は教わった合言葉を入れてください")),
    err,
    h("div", { class: "row" }, btn("部屋を作る", () => go(host), "gold big"), btn("部屋に入る", () => go(join), "go big")));
  const go = (f) => { word = word.normalize("NFKC").trim(); if (word.length < 4) { err.textContent = "合言葉は4文字以上にしてください"; return; } f(word); };
  screen(make); insets();
}
function joinScreen(word) {
  S.mode = null;
  screen(h("section", { class: "panel two" }, h("h2", {}, "オンライン対戦に招待されています"), h("div", { class: "word" }, "合言葉", h("b", {}, word)), nameField(myName, saveName),
    h("div", { class: "row" }, btn("やめる", () => { clearHash(); title(); }, "quiet big"), btn("部屋に入る", () => join(word), "go big"))));
  insets();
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
  S.lobby = saved?.lobby ?? { ...lobbyBase(30, 45), seats: [{ type: "human", name: cleanName(myName, "部屋主"), gear: myGear, title: myTitle }, empty(), empty(), empty()] };
  S.lobby.seats[0].busy = false;
  S.persist = (snap = S.snap) => { S.snap = snap; const v = { mode: "host", word, token: S.token, lobby: S.lobby, snap, at: Date.now() }; tab.set("live2", v); if (snap) disk.set("save2", v); };
  S.persist(saved?.snap ?? null);
  const net = S.net = new Host(word, S.token, { state: (s) => S.net === net && onNet(s), fail: (t) => S.net === net && failed(t), message: (c, m) => S.net === net && fromGuest(c, m), gone: (c) => S.net === net && gone(c) });
  S.net.reclaim = !!saved;
  if (!saved?.snap) drawLobby();
}
const seatOf = (c) => S.lobby.seats.findIndex((s) => s.type === "human" && s.cid && s.cid === c.cid);
function castLobby() { for (const c of S.net.conns) if (c.joined) S.net.to(c, { t: "lobby", you: seatOf(c), rounds: S.lobby.rounds, items: S.lobby.items, teams: S.lobby.teams, seats: S.lobby.seats.map(({ type, name, away, gear, busy, title, team }) => ({ type, name, away, gear, busy, title, team })) }); }
function fromGuest(c, m) {
  const L = S.lobby; if (S.mode !== "host" || !L) return;
  if (m.t === "hello") {
    if (typeof m.cid !== "string" || !m.cid || m.cid.length > 60) return;
    c.cid = m.cid; let k = seatOf(c);
    if (k < 0) {
      k = S.running ? -1 : L.seats.findIndex((s) => s.type === "none");
      if (k < 0) { S.net.to(c, { t: "no", why: S.running ? "この部屋はもうゲームが始まっています" : "この部屋は満員です" }); return; }
      let n = cleanName(m.name, `プレイヤー${k + 1}`); if (L.seats.some((s) => s.name === n)) n = n.slice(0, 7) + (k + 1);
      L.seats[k] = { type: "human", name: n, cid: c.cid, gear: cleanGear(m.gear), title: titleOf(m.title) && m.title };
    }
    for (const o of S.net.conns) if (o !== c && o.cid === c.cid) { o.cid = null; o.joined = false; } // 古い接続は捨てる
    L.seats[k].away = false; L.seats[k].busy = false; c.joined = true;
    if (S.running) {
      S.session.setAway(k, false); const l = S.session.last;
      if (l) S.net.to(c, { t: "sync", s: l.s, you: k, ask: S.session.pending || l.e?.type === "end" ? l : null });
    } else { sfx("join"); changed(); }
    return;
  }
  const k = seatOf(c); if (!c.joined || k < 1) return;
  if (m.t === "done" && Number.isInteger(m.n)) { c.ack = Math.max(c.ack ?? 0, m.n); if (c.ack >= S.session?.n) c.skip = 0; S.net.onAck?.(); return; }
  if (m.t === "ans" && S.running) S.session.answer(k, m.id, m.v);
  if (m.t === "gear" && !S.running) { L.seats[k].gear = cleanGear(m.gear); L.seats[k].busy = !!m.busy; if ("title" in m) L.seats[k].title = titleOf(m.title) && m.title; changed(); }
  if (m.t === "stamp" && S.running) sendStamp(k, m.id);
  if (m.t === "leave") {
    if (S.running) { S.session.setAway(k, true); toast(`${L.seats[k].name}が退出しました。CPUが代わります`); }
    else { L.seats[k] = empty(); changed(); }
    c.joined = false;
  }
}
/** 参加者の再生が終わるのを待つ。遅い端末で止まらないよう、待つのは最長1.5秒 */
async function syncAll(n) {
  const end = Date.now() + 1500, net = S.net, late = () => [...(net?.conns ?? [])].filter((c) => c.joined && !(c.ack >= n) && !(c.skip >= 3));
  while (late().length && Date.now() < end) await new Promise((r) => { net.onAck = r; setTimeout(r, 60); });
  for (const c of late()) c.skip = (c.skip ?? 0) + 1;
}
function gone(c) {
  if (!c.joined || S.mode !== "host") return; const k = seatOf(c); if (k < 1) return;
  S.lobby.seats[k].away = true;
  if (S.running) { S.session.setAway(k, true); toast(`${S.lobby.seats[k].name}の通信が切れました。戻るまでCPUが代わります`, 3000); } else changed();
}
function join(word) {
  S.mode = "guest"; S.word = word; S.lobby = null; netState = "wait"; tab.set("live2", { mode: "guest", word });
  screen(h("section", { class: "panel" }, h("div", { class: "head" }, h("h2", {}, "部屋に入っています"), btn("やめる", quit, "quiet")), h("div", { class: "word" }, "合言葉", h("b", {}, word)), h("p", { id: "net" }, netText())));
  const net = S.net = new Guest(word, { cid, name: cleanName(myName, ""), gear: myGear, title: myTitle }, { state: (s) => S.net === net && onNet(s), fail: (t) => S.net === net && failed(t), message: (m) => S.net === net && fromHost(m) });
}
function fromHost(m) {
  if (m.t === "lobby") { queue.length = 0; const was = S.running; S.running = false; S.you = m.you; S.lobby = m; S.ask = null; if (was) { closeModal(); demoBoard(); S.net.send({ t: "gear", gear: myGear, busy: false, title: myTitle }); } if (!was && S.gearFor === S.you) { S.lobby.seats[S.you].gear = myGear; return; } drawLobby(); }
  else if (m.t === "no") failed(m.why);
  else if (m.t === "stamp") { if (S.running) showStamp(m.i, m.id); }
  else if (m.t === "bye") failed("部屋を作った人が退室しました");
  else if (m.t === "sync") { queue.length = 0; S.you = m.you; enterGame(); apply(revive(m.s), true); if (m.ask) play(m.ask); }
  else if (["ev", "ask", "asked"].includes(m.t)) { if (!S.running) enterGame(); hostFast = !!m.f; play(m).then(() => { if (m.n) S.net?.send({ t: "done", n: m.n }); }); }
}

// ---- ゲームの開始と終了 ----
function start() {
  // 始められるのは部屋主(または1台で遊ぶとき)だけ。画面の状態がずれていても、ここで必ず止める
  if (S.running || !S.lobby || (S.mode !== "host" && S.mode !== "local")) return;
  const L = S.lobby; let c = 0;
  L.seats = L.seats.filter((s) => s.type !== "none");
  L.seats.forEach((s, k) => { if (s.type === "cpu") s.gear = randomGear(L.seats.map((q) => q.gear?.char)); s.busy = false; s.name = s.type === "cpu" ? `CPU${++c}` : cleanName(s.name, `プレイヤー${k + 1}`); });
  if (S.mode === "local") S.persist = (snap) => disk.set("save2", snap ? { mode: "local", lobby: L, snap } : null);
  else castLobby(); // 空席を詰めて席の番号が変わることがあるので、始める前に知らせる
  begin(null);
}
async function begin(snapshot) {
  const L = S.lobby, net = S.mode === "host" ? S.net : null;
  enterGame();
  const s = S.session = new Session({
    players: L.seats.map((p) => ({ name: p.name, cpu: p.type === "cpu", away: !!p.away, team: L.teams ? p.team : undefined, ...cleanGear(p.gear) })), rounds: L.rounds, items: L.items, teams: !!L.teams, snapshot, limit: net ? 45 : 0,
    show: play, send: (m) => { m.f = fast; net?.all(m); }, sync: net && syncAll, remote: (p) => !!net && p.i > 0, save: (sn) => { if (S.session === s || !S.session) S.persist(sn); if (!sn) disk.set("save2", null); },
  });
  if (snapshot) { s.game.players.forEach((p, k) => { p.away = !!L.seats[k].away; }); s.last = { s: snapshot }; apply(revive(snapshot), true); }
  try { await s.run(); } catch (e) { console.error(e); toast("エラーでゲームが止まりました"); }
}
function enterGame() { S.running = true; S.ended = false; got.length = 0; view.clearStash(); hotUntil = 0; scene("play"); S.gearFor = null; S.log = []; S.map = false; view.release(); queue.length = 0; $("#toast").replaceChildren(); closeModal(); screen(h("div", { class: "hud" })); }
function resume(save) {
  if (save.mode === "host") {
    if (!ONLINE) return title();
    save.lobby.seats.forEach((s, k) => { if (k && s.type === "human") s.away = true; });
    S.running = !!save.snap; host(save.word, save); if (save.snap) begin(save.snap);
  } else { S.mode = "local"; S.lobby = save.lobby; S.persist = (snap) => disk.set("save2", snap ? { ...save, snap } : null); begin(save.snap); }
}
function quit() {
  const n = S.net; if (S.mode === "guest") n?.send({ t: "leave" }); if (S.mode === "host") { n?.all({ t: "bye" }); disk.set("save2", null); }
  S.mode = null; S.running = false; S.net = null; S.session?.stop(); S.session = null; S.lobby = null; S.ask = null; S.snap = null; queue.length = 0;
  setTimeout(() => n?.close(), 250); tab.set("live2", null); if (location.hash) clearHash(); $("#banner").replaceChildren(); $("#ball")?.remove(); $("#cardfx")?.remove(); $("#power")?.remove(); document.querySelectorAll(".stamp").forEach((q) => q.remove()); closeModal(); title();
}
function backToLobby() {
  S.session?.stop(); S.session = null; S.running = false; S.snap = null; queue.length = 0; closeModal(); demoBoard();
  for (const q of S.lobby.seats) if (q.type === "cpu") delete q.gear; S.lobby.seats[0].title = myTitle;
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
function apply(g, all) { S.g = g; view.setState(g, all); if (all) { shown.length = 0; hold.clear(); } hud(); if (all) { view.turn = g.order[g.turnAt]; view.follow(g.players[view.turn].pos); } }
const look = (i) => { if (!S.map) view.follow(i); };
const note = (t) => { S.log.push(strip(t)); if (S.log.length > 60) S.log.shift(); };
const say = (t, ms) => { note(t); toast(strip(t), ms); };

async function handle(m) {
  if (m.t === "asked") { if (S.ask?.id === m.id) closeSheet(); $(".wait")?.remove(); return; }
  const g = revive(m.s); apply(g);
  if (m.t === "ask") { if (mine(m.p)) openSheet(m); else { $(".wait")?.remove(); ui.append(h("div", { class: "wait", css: css(m.p) }, `${g.players[m.p].name} が考えています`)); } return; }
  const e = m.e, p = g.players[e.p], n = p?.name; cpuReact(g, e);
  switch (e.type) {
    case "start": {
      tolls.length = 0; apply(g, true); view.turn = null; view.overview(); shown.forEach((q) => { q.cash = q.assets = 0; }); g.players.forEach((q) => hold.add(q.i)); hud();
      sfx("fanfare"); banner("ゲームスタート!", `順番: ${e.order.map((i) => g.players[i].name).join(" → ")}`, 1700); await wait(1700);
      sfx("bill"); const pl = await view.pile([null], 18); total("開始資金", g.players.reduce((a, q) => a + q.cash, 0), 1500); await wait(700); release(...hold); sfx("get"); await pl.go(e.order[0]); await wait(500);
      for (const i of g.tiles.flatMap((x, k) => (x.festival ? [k] : []))) { sfx("up"); up(i, "祭り 通行料×2", "pink"); view.press(i, 1.5); view.burstAt(i, ["magenta", "glow"], 10); await wait(420); }
      note(`祭り(通行料2倍): ${g.tiles.map((x, i) => (x.festival ? TILES[i].name : "")).filter(Boolean).join("、")}`); await wait(700); break;
    }
    case "round": g.tiles.forEach((t, i) => { if (t.off === g.round - 1 || t.half === g.round - 1) view.drawTile(i); }); if (g.round === g.maxRounds) { banner("最終ターン!", "このターンで決着です", 1600); alarm(); sfx("alert"); await wait(1700); } break;
    case "turn": view.turn = p.i; view.near = false; hud(); look(p.pos); if (mine(p.i)) { sfx("turn"); banner(`${n} の番`, "", 900); await wait(900); } else await wait(600); break;
    case "dice": {
      if (!S.map) view.arena(p.pos); await wait(260); sfx("dice"); await view.roll(e.d, p.pos, p.dice); sfx("drop"); await wait(280);
      ball(e.d[0] + e.d[1], e.d[0] === e.d[1], p.i); sfx("ball"); await wait(750); break;
    }
    case "move": if (e.salary) { hold.add(p.i); hud(); } view.near = mine(p.i); try { await moving(g, e, p); } finally { view.near = false; } if (view.fixed) view.overview(); break;
    case "warp": sfx("warp"); await view.jailDrop(p.i, p.pos, () => look(p.pos)); sfx("boom"); await wait(500); break;
    case "land": break;
    case "salary": note(`${n} に給料 +${yen(e.amount)}`); break; // 見た目は move の中で、スタートを通った瞬間に出す
    case "build": {
      const lm = e.ks.includes(4); note(`${n} が${TILES[e.i].name}に${e.ks.map((k) => B_NAMES[k]).join("+")} (${yen(e.cost)})`);
      if (!S.map) view.close(e.i, lm ? 2.6 : 2.1); await wait(300);
      if (lm) { duck(2.2); sfx("rise"); await view.landmark(e.i, P_HEX[p.i]); sfx("fanfare"); banner("ランドマーク完成!", TILES[e.i].name, 1500); await wait(700); } else { view.onDrop = () => sfx("drop"); await view.construct(e.i, e.ks); }
      sfx("up"); up(e.i, `通行料 ${yen(g.toll(e.i))}`); tolls[e.i] = g.toll(e.i); await wait(800); break;
    }
    case "tile": await tile(g, e); break;
    case "buyout": {
      sfx("buy"); banner("買収!", `${n} が ${TILES[e.i].name} を獲得`, 1300); note(`${n} が${g.players[e.o].name}から${TILES[e.i].name}を${yen(e.cost)}で買収`); hold.add(e.o); hud(); await wait(1000);
      await transfer(p.i, e.o, e.cost, "買収"); if (!S.map) view.close(e.i); await wait(350); view.shake(1); sfx("boom"); view.drawTile(e.i, true); view.burstAt(e.i, [P_HEX[p.i], "white"], 20); tolls[e.i] = g.toll(e.i); await wait(700); break;
    }
    case "pay": note(`${n} が${e.to == null ? "銀行" : g.players[e.to].name}へ ${e.why} ${yen(e.amount)}`); if (e.to != null) hold.add(e.to); hud(); if (e.amount >= 1000000) { view.shake(0.8); alarm(1); } await transfer(p.i, e.to, e.amount, `${e.why}\n${n} → ${e.to == null ? "銀行" : g.players[e.to].name}`); break;
    case "money": if (e.from != null) { sfx("bill"); look(p.pos); await view.coins(e.from, p.i); } break;
    case "item": note(`${n}: ${e.name} ${e.text}`); await power(p.i, e.item ? icon(e.item, 84) : null, e.name, e.text); break;
    case "hold": note(`${n} が${strip(e.text)}`); sfx("get"); up(p.pos, `${CARDS[e.card].name}カード`); toast(`${n} が${e.text}`); await wait(700); break;
    case "guard": note(`${n}: ${e.name}カード ${e.text}`); view.burstAt(p.pos, ["gold", "white", "light_blue"], 22); await power(p.i, dots(e.card), `${e.name}カード!`, e.text); break;
    case "expo": note(`${TILES[e.i].name}で花火大会。通行料${e.mult}倍`); banner("花火大会!", `${TILES[e.i].name} の通行料が ${e.mult}倍`, 1100); await wait(500); break;
    case "bonus": sfx(e.win ? "coin" : "miss"); banner(e.win ? "当たり!" : "はずれ", e.win ? yen(e.amount) : "賭け金を失いました", 1000); if (e.win) view.fountain(p.pos); else view.puff(p.pos, p.i, "cobble"); await wait(1100); break;
    case "card": sfx("card"); note(`${n}: ${e.title} ${e.text}`); await showCard(e.title, e.text, e.tone); break;
    case "reach": duck(1.4); hud(); sfx("alert"); note(`${n} はあと${TILES[e.i].name}で${e.name}`); alarm(); if (!S.map) view.close(e.i, 3); view.press(e.i, 2); banner(`${e.name}リーチ!`, `${n} はあと ${TILES[e.i].name}`, 1700); await wait(1800); break;
    case "bankrupt": sfx("miss"); note(`${n} が破産しました`); look(p.pos); await wait(300); banner("破産", n, 1600); view.boom(p.pos); sfx("boom"); await view.hide(p.i); await wait(1000); break;
    case "say": say(e.text); await wait(750); break;
    case "end": await ending(g, e, m); break;
  }
}
// ---- 演出の部品 ----
/** 能力やカードの発動。持ち主の色の帯に、絵と効果を出す */
async function power(seat, pic, name, text) {
  $("#power")?.remove(); sfx("ball"); const e = h("div", { id: "power", css: css(seat), role: "status" }, h("div", {}, pic && h("span", { class: "pic" }, pic), h("div", {}, h("small", {}, S.g.players[seat].name), name && h("b", {}, name), h("p", {}, text)))); body.append(e);
  view.press(S.g.players[seat].pos, 1.4); await wait(1450); e.remove();
}
const tolls = [];
const up = (i, t, cls = "") => view.label(i, h("div", { class: `up ${cls}` }, h("span", {}, t)), 1300, 46);
function alarm(times) { body.classList.remove("alarm"); void body.offsetWidth; body.classList.add("alarm"); setTimeout(() => body.classList.remove("alarm"), times ? 700 : 2000); }
/** 広場の真ん中で金額が数え上がる */
function total(small, amount, ms) {
  const b = h("span", {}, "0"), l = view.label(view.center, h("div", { class: "total" }, b, h("small", {}, small)), ms), t0 = performance.now(), d = 420 / pace();
  const f = (t) => { const k = Math.min(1, (t - t0) / d); b.textContent = yen(k < 1 ? Math.round(amount * k / 1000) * 1000 : amount); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); return l;
}
/** お札が広場に積まれ、金額が出て、受け取る人へ飛ぶ */
async function transfer(from, to, amount, text) {
  if (!S.map) view.arena(S.g.players[from].pos, to == null ? 4.6 : 6); await wait(220); sfx("bill");
  const p = await view.pile([from], Math.max(5, Math.min(20, Math.round(amount / 60000)))); total(text, amount, 1500); sfx("pay"); await wait(850);
  const go = p.go(to); await wait(380); if (to != null) { release(to); sfx("get"); } await go; await wait(250);
}
let ballT;
function ball(n, dbl, seat) { clearTimeout(ballT); $("#ball")?.remove(); const e = h("div", { id: "ball", class: dbl ? "dbl" : "", css: css(seat) }, h("b", {}, n), dbl && h("em", {}, "ダブル!")); body.append(e); ballT = setTimeout(() => { e.classList.add("bye"); ballT = setTimeout(() => e.remove(), 220); }, 1150 / pace()); }
async function moving(g, e, p) {
  const path = e.path, last = path.length - 1, fwd = last < 1 || (path[1] - path[0] + 32) % 32 === 1, base = last > 12 ? 95 : 150;
  look(path[0]); view.marker(path[last], P_HEX[p.i]); sfx("mark"); await wait(330);
  for (let k = 0; k <= last; k++) {
    const i = path[k], gate = fwd && i === 0, near = fwd && i === 31 && k < last;
    if (gate) { if (!S.map) view.close(0, 2.7); } else look(i);
    // スタートの手前と到着でゆっくりになる。最後の2歩も少しためる
    await view.hop(p.i, i, gate ? 430 : near ? 260 : k === last ? base + 110 : k === last - 1 ? base + 50 : base, gate ? 1.05 : 0.55);
    view.press(i, gate ? 1.8 : 1);
    if (gate) {
      if (e.salary) { sfx("salary"); view.fountain(0); view.label(0, h("div", { class: "pay-bubble" }, h("span", {}, h("small", {}, "給料"), `+${yen(e.salary)}`)), 1900, 30); release(p.i); } view.puff(0, p.i, "gold"); await wait(k === last ? 900 : 480);
    } else sfx("step");
  }
  release(p.i); view.unmark(); view.puff(path[last], p.i); await wait(280);
}
async function tile(g, e) {
  const i = e.i, t = g.tiles[i], old = view.count(i), now = t.b.filter(Boolean).length, was = tolls[i] ?? 0, toll = t.owner < 0 ? 0 : g.toll(i); tolls[i] = toll;
  if (old.owner === t.owner && old.n > now && t.owner >= 0) { if (!S.map) view.close(i, 2.6); await wait(450); view.boom(i); sfx("boom"); view.drawTile(i); up(i, "建物が壊れた", "bad"); await wait(900); return; }
  const same = old.sig === view.sigOf(i); view.drawTile(i, !e.quiet && !same);
  if (g.expo.tile === i && !old.expo) { if (!S.map) view.close(i, 3); sfx("rise"); view.firework(i); await wait(450); sfx("coin"); up(i, `花火大会 通行料×${g.expoMult()}`, "pink"); await wait(900); return; }
  if (t.owner >= 0 && was > 0 && toll > was) { up(i, "通行料アップ!"); sfx("up"); view.press(i); await wait(e.quiet ? 260 : 420); }
  else if (t.owner >= 0 && was > 0 && toll < was && !e.quiet) { up(i, toll ? "通行料ダウン" : "停電 通行料0", "bad"); sfx("miss"); await wait(700); }
  else if (!e.quiet && !same) await wait(300);
}
/** 8×8のドット絵。カードの種類ごと */
const DOT = { angel: ["..3333..", "........", "99.aa.99", "999aa999", "99988999", ".998899.", "..8888..", "..8888.."], coupon: ["........", "33333333", "3.3333.3", "33.33333", "333.3333", "3.33.3.3", "33333333", "........"], shield: ["11111111", "18866881", "18866881", "16666661", "18866881", ".186681.", "..1881..", "...11..."], escape: ["..3333..", ".33..33.", ".33..33.", "..3333..", "...33...", "...33...", "...3333.", "...33..."], train: ["........", ".333333.", "33333333", "11111111", "11111111", ".111111.", ".22..22.", "44444444"], bad: ["...55...", "..5555..", ".552255.", ".552255.", ".552255.", ".555555.", "..5225..", "..5555.."], city: ["...66...", "..6666..", ".666666.", "..1111..", "..1331..", "..1111..", "..1221..", "77777777"], fire: ["3..6..3.", ".3.6.3..", "..366...", "666.6663", "..663...", ".3.6.3..", "3..6..3.", "...2...."], coin: ["..3333..", ".333333.", "33388333", "33383333", "33383333", "33388333", ".333333.", "..3333.."], bolt: ["....33..", "...33...", "..33....", ".33333..", "...33...", "..33....", ".33.....", ".3......"], star: ["...33...", "...33...", "33333333", ".333333.", "..3333..", ".333333.", ".33..33.", "33....33"] };
const PAL = { 1: "#9a9aa2", 2: "#2b2a33", 3: "#ffc62e", 4: "#8a6038", 5: "#8a45cf", 6: "#e23d3d", 7: "#5fa83a", 8: "#ffe9a0", 9: "#8cc6f2", a: "#eebe96" };
const iconOf = (t) => (/^天使/.test(t) ? "angel" : /^割引/.test(t) ? "coupon" : /^シールド/.test(t) ? "shield" : /^脱出/.test(t) ? "escape" : /トロッコ/.test(t) ? "train" : /ウィザー|牢屋|ぼったくり/.test(t) ? "bad" : /花火/.test(t) ? "fire" : /停電|砂嵐|地震/.test(t) ? "bolt" : /交換|寄付|売却|収用/.test(t) ? "city" : /募金|スタート/.test(t) ? "coin" : "star");
function dots(kind) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"); svg.setAttribute("viewBox", "0 0 8 8");
  DOT[kind].forEach((r, y) => [...r].forEach((c, x) => { if (c === ".") return; const q = document.createElementNS(ns, "rect"); for (const [k, v] of Object.entries({ x, y, width: 1.02, height: 1.02, fill: PAL[c] })) q.setAttribute(k, v); svg.append(q); })); return svg;
}
async function showCard(t, text, tone = 1) {
  $("#cardfx")?.remove(); const svg = dots(iconOf(t));
  const e = h("div", { id: "cardfx", role: "status" }, h("div", {}, h("div", { class: "bk" }, "?"), h("div", { class: `fr t${tone}` }, h("b", {}, t), svg, h("p", {}, text)))); body.append(e);
  await wait(750); sfx("ball"); await wait(1500); e.classList.add("bye"); setTimeout(() => e.remove(), 200); await wait(200);
}
async function ending(g, e, m) {
  const w = g.players[e.winner], wins = e.winners ?? [e.winner], who = g.teams ? TEAM[w.team][1] : w.name; S.ended = true; $("#stamps")?.remove();
  const fresh = saveRecord(g, m);
  scene("result"); view.turn = w.i; view.overview(); duck(1.4); sfx("fanfare"); banner(`${who} の勝ち!`, e.reason, 3000); tab.set("live2", S.mode === "guest" ? { mode: "guest", word: S.word } : null);
  view.party(); wins.forEach((i) => view.joy(i)); await wait(3200);
  const order = [...wins, ...e.ranking.filter((i) => !wins.includes(i))], row = (i, k) => { const p = g.players[i], t = titleOf(S.lobby?.seats[i]?.title); return h("div", { css: css(i) }, h("b", {}, `${k + 1}位`), h("b", {}, p.name, t && h("small", { class: "ttl" }, t)), h("span", {}, p.out ? "破産" : yen(g.assets(p)))); };
  modal(h("h2", {}, `${who} の勝ち!`), h("p", {}, e.reason),
    g.teams ? [w.team, 1 - w.team].map((t, k) => h("div", { class: "rank" }, h("h3", {}, `${TEAM[t][1]} (${k ? "負け" : "勝ち"})`), order.filter((i) => g.players[i].team === t).map((i) => row(i, e.ranking.indexOf(i))))) : h("div", { class: "rank solo" }, order.map(row)),
    fresh?.length && h("div", { class: "newt" }, h("b", {}, "新しい称号をもらいました!"), fresh.map((t) => h("span", {}, h("b", {}, t.name), h("small", {}, t.desc)))),
    h("div", { class: "acts" }, S.mode === "guest" ? h("p", {}, "部屋を作った人が次のゲームを準備するのを待っています") : btn("もう一度遊ぶ", backToLobby, "go big"), btn(S.mode === "local" ? "タイトルへ" : "部屋を出る", quit, "quiet")));
  $("#modal").dataset.lock = 1;
}

// ---- スタンプ。ゲームの進行とは別に、届いたらすぐ出す ----
let stampAt = 0; const stampLast = [];
function stampPicker() {
  if ($("#stamps")) return $("#stamps").remove();
  const e = h("div", { id: "stamps" }, STAMPS.map((x) => btn([stampArt(x), h("small", {}, x.text)], () => { e.remove(); if (Date.now() - stampAt < STAMP_WAIT * 1000) return; stampAt = Date.now(); const i = S.mode === "local" ? (S.g.players[view.turn]?.cpu === false ? view.turn : S.g.players.findIndex((p) => !p.cpu)) : S.you; if (S.mode === "guest") S.net.send({ t: "stamp", id: x.id }); else sendStamp(i, x.id); })));
  ui.append(e); insets();
}
/** 進行役がスタンプを受け付けて全員に配る。連打は受け付けない */
function sendStamp(i, id) {
  if (!S.g?.players[i] || !STAMPS.some((x) => x.id === id) || Date.now() - (stampLast[i] ?? 0) < STAMP_WAIT * 1000 - 300) return;
  stampLast[i] = Date.now(); if (S.mode === "host") S.net.all({ t: "stamp", i, id }); showStamp(i, id);
}
function showStamp(i, id) {
  const x = STAMPS.find((q) => q.id === id), card = document.querySelectorAll(".card")[i]; if (!x || !card || document.hidden) return;
  $(`.stamp[data-i="${i}"]`)?.remove(); const r = card.getBoundingClientRect(), e = h("div", { class: "stamp", "data-i": i, css: css(i), role: "status", "aria-label": `${S.g.players[i].name}: ${x.text}` }, stampArt(x), h("b", {}, x.text));
  if (LAND.matches) { const c = (card.querySelector(".face") ?? card).getBoundingClientRect(), low = r.top > innerHeight / 2, far = r.left > innerWidth / 2; if (low) e.classList.add("up"); if (far) e.classList.add("far"); e.style.left = `${far ? c.right - 130 : c.left + 2}px`; e.style.top = low ? `${r.top - 112}px` : `${r.bottom + 12}px`; }
  else { e.style.left = `${Math.min(innerWidth - 158, r.left + 6)}px`; e.style.top = `${r.bottom + 4}px`; }
  body.append(e); sfx("stamp"); setTimeout(() => e.classList.add("bye"), 2300); setTimeout(() => e.remove(), 2550);
}
/** CPUもときどきスタンプで反応する。進行役の端末だけで決める */
function cpuReact(g, e) {
  if (S.mode === "guest") return; const q = cpuStamp(g, { ...e, p: g.players[e.p], o: g.players[e.o], to: g.players[e.to] });
  if (q) setTimeout(() => S.running && sendStamp(q.p.i, q.id), (e.type === "end" ? 3600 : 700) / pace());
}
function stampArt(x) {
  const c = document.createElement("canvas"); c.width = c.height = 16; c.className = "sa"; const q = c.getContext("2d");
  x.art.forEach((r, y) => [...r].forEach((k, i) => { if (k !== ".") { q.fillStyle = STAMP_COLORS[k]; q.fillRect(i, y, 1, 1); } })); return c;
}

// ---- 戦績と称号。この端末に残す ----
/** 終わった試合を1回だけ記録し、新しく取った称号を返す。1台を回して遊んだ試合は、だれの記録か決められないので数えない */
function saveRecord(g, m) {
  const hum = g.players.filter((p) => !p.cpu), me = S.mode === "local" ? (hum.length === 1 ? hum[0].i : -1) : S.you; if (me < 0 || !m.stats?.[me]) return null;
  const seen = disk.get("gids") ?? []; if (seen.includes(m.gid)) return null; disk.set("gids", [...seen, m.gid].slice(-20));
  const { rec, newTitles } = addGame(record(), { g, me, end: m.e, stats: m.stats }); disk.set("record", rec); myTitle = rec.show; return newTitles;
}
const prog = ([a, b]) => (b >= 10000 ? `${short(a)} / ${short(b)}` : `${a} / ${b}`);
function recordScreen() {
  const r = record(), got = new Set(r.titles);
  modal(h("h2", {}, "戦績と称号"), h("table", { class: "tbl" }, summary(r).map(([t, v]) => h("tr", {}, h("td", {}, t), h("td", {}, v)))),
    h("h3", {}, `称号 ${got.size}/${TITLES.length}`), got.size ? h("p", {}, "取った称号を選ぶと、対戦の部屋と結果で名前にそえて出ます") : h("p", {}, "条件をみたすともらえます"),
    h("div", { class: "titles" }, TITLES.map((t) => btn([h("b", {}, t.name), h("small", {}, t.desc), !got.has(t.id) && h("small", { class: "pg" }, prog(t.now(r)))].filter(Boolean), () => { r.show = r.show === t.id ? null : t.id; myTitle = r.show; disk.set("record", r); const y = $("#modal>div").scrollTop; recordScreen(); $("#modal>div").scrollTop = y; }, "", { disabled: !got.has(t.id), "aria-pressed": String(myTitle === t.id) }))),
    h("small", {}, "戦績はこの端末のブラウザに残ります"), btn("とじる", closeModal, "go"));
}

// ---- 上の情報欄。金額は数字が回って変わる ----
/** 受け取った額を大きく出している人(横持ちのとき) */
const got = [];
/** 金額の表示。縦持ちでは短く、横持ちでは総資産と現金を全部出す */
const moneyEls = (q) => [h("span", { class: "as" }, h("small", {}, "総資産"), h("b", { "data-f": yen(Math.floor(q.assets / 10) * 10) }, short(q.assets))), h("span", { class: "ca" }, h("small", {}, "現金"), h("b", { "data-f": yen(Math.floor(q.cash / 10) * 10) }, short(q.cash)))];
/** 四隅のどこに出すか。0左下(自分) 1左上 2右上 3右下 */
function slotOf(i) { const n = S.g.players.length, me = S.mode === "guest" ? S.you : 0, k = (i - me + n) % n; return n === 2 ? k * 2 : k; }
const shown = [], hold = new Set(); let moneyRaf = 0, moneyT = 0;
/** hold で止めておいた人の数字を動かす */
const release = (...is) => { for (const i of is) if (hold.delete(i) && shown[i]) shown[i].goal = NaN; hud(); };
const goalOf = (p) => ({ cash: p.cash, assets: S.g.assets(p) });
function money(now) {
  moneyRaf = 0; const g = S.g, cards = document.querySelectorAll(".card"); if (!g || !cards.length) return;
  const k = Math.min(1, (now - moneyT) / (650 / pace())); let more = false;
  g.players.forEach((p, i) => {
    const q = shown[i], to = goalOf(p), c = cards[i]; if (!q || !c || hold.has(i)) return; if (q.goal !== to.cash || q.goalA !== to.assets) return;
    const e = 1 - (1 - k) ** 2; q.cash = k < 1 ? q.c0 + (to.cash - q.c0) * e : to.cash; q.assets = k < 1 ? q.a0 + (to.assets - q.a0) * e : to.assets; if (k < 1) more = true;
    c.classList.toggle("gain", k < 1 && to.cash > q.c0); c.classList.toggle("loss", k < 1 && to.cash < q.c0); if (!p.out) c.querySelector(".mo").replaceChildren(...moneyEls(q)); if (k < 1 && to.cash > q.c0) { const r = got[i]; if (r) { r.v = Math.round((to.cash - q.c0) * e); const b = c.querySelector(".recv b"); if (b) b.textContent = yen(Math.floor(r.v / 10) * 10); } }
  });
  if (more) moneyRaf = requestAnimationFrame(money);
}
function rollMoney() {
  let go = false;
  S.g.players.forEach((p, i) => { const to = goalOf(p), q = (shown[i] ??= { ...to, goal: to.cash, goalA: to.assets }); if (hold.has(i)) return; if (q.goal !== to.cash || q.goalA !== to.assets || (!moneyRaf && q.cash !== to.cash)) { go = true; q.goal = to.cash; q.goalA = to.assets; } });
  if (go) { shown.forEach((q, i) => { q.c0 = q.cash; q.a0 = q.assets; if (q.goal > q.c0 && !hold.has(i) && !got[i]) { const r = got[i] = { v: 0 }; setTimeout(() => { if (got[i] === r) { got[i] = null; if (S.running) hud(); } }, 1500 / pace()); } }); moneyT = performance.now(); if (!moneyRaf) moneyRaf = requestAnimationFrame(money); }
}
function hud() {
  const g = S.g, e = $(".hud"); if (!e || !g) return;
  const rk = g.ranking(); rollMoney(); scene(S.ended ? "result" : heat(g) ? "climax" : "play");
  e.replaceChildren(h("div", { class: "bar" }, btn("メニュー", menu), h("p", { class: g.round === g.maxRounds ? "last" : "" }, `ターン ${g.round} / ${g.maxRounds}`), btn(view.keep ? (LAND.matches ? "戻す" : "視点を戻す") : LAND.matches ? (S.near ? "全体" : "近く") : S.map ? "近くを見る" : "全体を見る", toggleMap, "map")),
    h("div", { class: `cards${g.teams ? " teams" : ""}` }, g.players.map((p) => h("div", { role: "button", tabindex: "0", "data-p": p.i, "aria-label": `${p.name}の装備と都市を見る`, class: `card s${slotOf(p.i)}${view.turn === p.i ? " on" : ""}${p.out ? " out" : ""}${g.teams ? ` t${p.team}` : ""}`, css: css(p.i) }, h("span", { class: "face" }, icon(p.char ?? "builder", 44), g.teams && badge(p.team)), h("span", { class: "rk" }, h("b", {}, p.out ? "×" : rk.indexOf(p) + 1), p.out ? "" : "位"), h("span", { class: "nm" }, p.name + (p.away ? " (通信待ち)" : p.jail ? ` (牢屋${p.jail})` : ""), p.card && !p.out && h("em", {}, CARDS[p.card].name)), h("span", { class: "mo" }, p.out ? h("b", {}, "破産") : moneyEls(shown[p.i])), got[p.i] && !p.out && h("span", { class: "recv" }, h("b", {}, yen(Math.floor(got[p.i].v / 10) * 10)), h("i", {}))))));
  if (g.teams) $(".cards").prepend(...[0, 1].map((t) => h("div", { class: `tsum t${t}` }, badge(t), h("span", {}, TEAM[t][1].replace("チーム", "")), rk[0].team === t && h("em", {}, "リード"), h("b", {}, `計${short(g.teamAssets(t))}`))));
  g.players.forEach((p) => view.setStash(p.i, slotOf(p.i), p.out ? 0 : shown[p.i].cash));
  $("#stampbtn") ?? ui.append(btn([stampArt(STAMPS[0]), h("span", {}, "スタンプ")], stampPicker, "", { id: "stampbtn", "aria-label": "スタンプ" }));
  insets();
}
/** 視点のボタン。自分で動かしたあとは元の視点に戻し、そうでなければ全体と近くを切り替える */
view.onKeep = hudSoon;
function toggleMap() {
  if (view.keep) view.release(); else if (LAND.matches) { S.near = !S.near; return insets(); } else S.map = !S.map;
  if (view.fixed) view.overview(); else if (S.ask?.pick) view.overview(true); else if (S.map) view.overview(); else view.follow(S.g.players[view.turn ?? 0].pos); hud(); }
function menu() {
  const g = S.g, L = S.log.slice(-8).reverse();
  modal(h("h2", {}, "メニュー"),
    h("div", { class: "row" }, btn("みんなの都市と装備", assets), btn("遊び方", help)),
    h("div", { class: "row" }, btn(`効果音: ${sound.on ? "あり" : "なし"}`, () => { sound.on = !sound.on; disk.set("sound", sound.on); menu(); }), bgmButton(menu)), S.mode !== "guest" && btn(`速さ: ${fast ? "はやい" : "ふつう"}`, () => { fast = !fast; disk.set("fast", fast); menu(); }),
    L.length && h("div", { class: "log" }, h("h3", {}, "最近のできごと"), L.map((t) => h("span", {}, t))),
    btn("ゲームにもどる", closeModal, "go"),
    btn("ゲームをやめる", () => confirmBox("ゲームをやめますか?", S.mode === "local" ? "いまの手番の頭から、タイトルの「つづきから」で再開できます。" : S.mode === "host" ? "部屋がなくなり、全員のゲームが終わります。" : "残りはCPUが代わりに遊びます。", "やめる", quit), "quiet"));
}
/** 1人分の装備、カード、都市の一覧 */
const playerInfo = (g, p) => h("div", {}, h("h3", { css: `${css(p.i)};border-left:10px solid var(--c);padding-left:8px` }, `${p.name} 総資産 ${yen(g.assets(p))}`), g.items && h("div", { class: "worn" }, [p.char, ...(p.items ?? []), p.dice, p.option].filter(Boolean).map((x) => h("span", {}, icon(x, 24), h("small", {}, `${gearInfo(x).name}: ${gearInfo(x).desc}`))), p.card && h("span", {}, h("small", {}, `持っているカード: ${CARDS[p.card].name}(${CARDS[p.card].desc})`))), h("table", { class: "tbl" }, g.owned(p).map((i) => h("tr", {}, h("td", {}, (g.tiles[i].b[4] ? "★" : "") + TILES[i].name), h("td", {}, `通行料 ${yen(g.toll(i))}`)))));
/** 四隅(縦持ちでは上)の情報を押したときに出す */
function showPlayer(i) {
  const g = S.g, p = g?.players[i]; if (!p) return; sfx("tap");
  modal(playerInfo(g, p), h("p", {}, p.out ? "破産しました" : `${g.ranking().indexOf(p) + 1}位、現金 ${yen(p.cash)}、都市と観光地 ${g.owned(p).length}か所${g.items && !p.card ? "。カードは持っていません" : ""}`), btn("とじる", closeModal, "go"));
}
// 情報欄は何度も作り直すので、押したかどうかは外側で見る
const cardOf = (e) => e.target.closest?.(".hud .card"); let cardDown = null;
ui.addEventListener("pointerdown", (e) => { cardDown = cardOf(e)?.dataset.p ?? null; });
ui.addEventListener("pointerup", (e) => { const c = cardOf(e); if (c && c.dataset.p === cardDown) showPlayer(Number(c.dataset.p)); cardDown = null; });
ui.addEventListener("keydown", (e) => { const c = cardOf(e); if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showPlayer(Number(c.dataset.p)); } });
function assets() {
  const g = S.g;
  modal(h("h2", {}, "みんなの都市と装備"), h("table", { class: "tbl" }, LINES.map((l, k) => h("tr", {}, h("td", {}, LINE_NAMES[k]), h("td", {}, (g.teams ? [0, 1].map((t) => [TEAM[t][1], l.filter((i) => g.players[g.tiles[i].owner]?.team === t).length]) : g.players.map((p) => [p.name, l.filter((i) => g.tiles[i].owner === p.i).length])).filter((c) => c[1]).map(([n, c]) => `${n} ${c}/${l.length}`).join("  ") || "まだいません")))), g.ranking().map((p) => playerInfo(g, p)), btn("とじる", closeModal, "go"));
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
  closeSheet(); closeModal(); $(".wait")?.remove(); if (view.fixed) view.overview(); const g = S.g, p = g.players[m.p], r = m.r;
  S.ask = { id: m.id, p: m.p };
  const reply = (v) => { if (S.ask?.id !== m.id) return; closeSheet(); if (S.mode === "guest") S.net.send({ t: "ans", id: m.id, v }); else S.session.answer(m.p, m.id, v); };
  const label = (id) => r.options.find((o) => o.id === id)?.label ?? "";
  let parts;
  if (r.kind === "roll") {
    const aimed = r.body.match(/(奇数|偶数)を狙って/)?.[1], bar = h("i"), t0 = performance.now(); let at = 0;
    const run = (t) => { at = (1 - Math.cos((t - t0) / 420)) / 2; bar.style.left = `calc(${at * 100}% - ${at * 8}px)`; gaugeRaf = requestAnimationFrame(run); }; gaugeRaf = requestAnimationFrame(run);
    parts = [h("p", {}, `いま ${TILES[p.pos].name}。針を止めた場所で、出やすい目が変わります${aimed ? `。${aimed}を狙っています` : ""}`), r.options.some((o) => o.id === "odd") && h("div", { class: "row" }, ["odd", "even"].map((id) => btn(label(id).replace(/を狙う \((.*)\)/, " ($1)"), () => reply(id)))), h("div", { class: "gauge" }, h("span", {}, "小さい目"), h("span", {}, "ふつう"), h("span", {}, "大きい目"), bar), btn("サイコロを振る", () => reply(at < 1 / 3 ? "low" : at > 2 / 3 ? "high" : "mid"), "go big", { id: "roll" })];
  } else if (r.kind === "build" && TILES[r.i].type === "city" && !r.bundles.some((b) => b.ks[0] === 4)) {
    const st = g.tiles[r.i], start = r.bundles.find((b) => p.cash - b.cost >= 300000) ?? r.bundles.at(-1), on = new Set(start.ks), can = new Set(r.bundles.flatMap((b) => b.ks));
    const chips = h("div", { class: "chips" }), sum = h("div", { class: "sum" }), ok = btn("これで決定", () => reply(cur().id), "go big");
    const cur = () => r.bundles.find((b) => b.ks.length === on.size && b.ks.every((k) => on.has(k)));
    const draw = () => {
      chips.replaceChildren(...[0, 1, 2, 3].map((k) => { const has = st.b[k]; return btn([B_NAMES[k], h("small", {}, has ? "建設ずみ" : k === 3 && p.laps < 1 ? "2周目から" : yen(g.price(p, r.i, [k])))], () => { on.has(k) ? on.delete(k) : on.add(k); draw(); }, "", { disabled: has || !can.has(k) || k === 0, "aria-pressed": String(on.has(k)) }); }));
      const b = cur(), cost = g.price(p, r.i, [...on]);
      sum.replaceChildren(h("span", {}, "費用 ", h("b", {}, yen(cost))), h("span", {}, "通行料 ", h("b", {}, yen(g.toll(r.i, st.b.map((x, k) => x || on.has(k)), st.owner >= 0 ? st.owner : p.i)))), h("span", {}, `残り ${cost > p.cash ? "足りません" : yen(p.cash - cost)}`)); ok.disabled = !b;
    };
    draw(); parts = [chips, sum, h("div", { class: "row" }, btn("何もしない", () => reply("no"), "quiet big"), ok)];
  } else if (["pickOwn", "expo", "sell", "travel", "give", "take"].includes(r.kind)) {
    const list = r.options.filter((o) => /^\d+$/.test(o.id)).map((o) => Number(o.id)), no = r.options.find((o) => o.id === "no");
    const box = h("div", { class: "list" }), ok = btn("ここにする", () => reply(String(S.ask.sel)), "go big", { disabled: true });
    const pick = (i) => { S.ask.sel = i; view.mark(list, i); ok.disabled = false; for (const b of box.children) { const y = b.dataset.i === String(i); b.setAttribute("aria-pressed", String(y)); if (y) b.scrollIntoView({ block: "nearest" }); } };
    box.append(...list.map((i) => btn(label(String(i)), () => pick(i), "", { "data-i": i })));
    Object.assign(S.ask, { pick, list }); view.overview(!view.fixed && !S.map); view.mark(list);
    parts = [h("p", {}, r.body), box, h("div", { class: "row" }, no && btn(no.label, () => reply("no"), "quiet big"), ok)];
  } else {
    const os = r.options, held = ["useCard", "guardCard"].includes(r.kind); if (r.kind === "guardCard") { sfx("alert"); alarm(1); }
    parts = [h("div", { class: held ? "held" : "" }, held && dots(p.card), h("p", {}, r.body)), h("div", { class: os.length > 2 ? "list" : "row" }, [...os].sort((a, b) => (b.id === "no") - (a.id === "no")).map((o) => btn(o.label, () => reply(o.id), o.id === "no" ? "quiet" : "gold")))];
  }
  const many = g.players.filter((q) => mine(q.i)).length > 1, bar = m.limit ? h("i") : null;
  const sh = h("section", { class: r.kind === "roll" ? "sheet" : "sheet deal", css: css(m.p) }, bar && h("div", { class: "time" }, bar), h("div", {}, many && h("p", { class: "who" }, `${p.name} の番`), h("h2", {}, r.title), h("small", { class: "tn" }, `ターン ${g.round} / ${g.maxRounds}`)), parts);
  ui.append(sh); body.classList.add("sheeted"); insets();
  bar?.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: m.limit * 1000, fill: "forwards" });
}

// ---- はじまり ----
function boot() {
  const live = tab.get("live2"); let word = ""; try { word = decodeURIComponent(location.hash.slice(1)); } catch { /* 壊れたURL */ }
  title();
  if (!ONLINE) return;
  if (live?.mode === "host" && (!word || word === live.word)) resume(live); else if (live?.mode === "guest" && (!word || word === live.word)) join(live.word); else if (word && word.length <= 40) joinScreen(word);
}
addEventListener("hashchange", () => { if (S.mode === null) boot(); });
boot();
