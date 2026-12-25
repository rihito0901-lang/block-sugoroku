// 盤面の3D表示。形も模様もすべてコードで作っている(画像素材なし)。
import * as T from "./lib/three.module.min.js?v=9";
import { TILES, N, LINES, LINE_NAMES, yen } from "./board.js?v=9";
import { DICE, CHARS, diceById } from "./items.js?v=9";
import { TEAM } from "./session.js?v=9";
import { MODELS, charModel, LANDS, SCENERY, HUES } from "./models.js?v=9";

export const P_HEX = ["#e23d3d", "#2f7fe6", "#35b14a", "#f2b01e"];
const P_DARK = ["#a3141b", "#1450a8", "#12692a", "#8a5a00"];
const P_SOFT = ["#ffd9d4", "#d3e6ff", "#d3f2d2", "#ffecb8"];
const W = 1.3, H = 6.55, FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
/** 7万4800 → 7.4万 */
const man = (n) => (n >= 1000000 ? `${Math.floor(n / 10000)}万` : `${Math.floor(n / 1000) / 10}万`);
const side = (i) => Math.floor(i / 8), OUT = [[0, 1], [-1, 0], [0, -1], [1, 0]], DIR = [[-1, 0], [0, -1], [1, 0], [0, 1]];
export function tilePos(i) {
  const s = side(i), k = i % 8, o = OUT[s], d = DIR[s], a = k ? -(H - 2) + (k - 0.5) * W : -(H - 1);
  return new T.Vector3(o[0] * (H - 1) + d[0] * a, 0, o[1] * (H - 1) + d[1] * a);
}
const local = (i, x, z) => new T.Vector3(x, 0, z).applyAxisAngle(new T.Vector3(0, 1, 0), -Math.PI / 2 * side(i)).add(tilePos(i));
const spot = (i, seat) => { const c = i % 8 === 0; return local(i, (seat % 2 ? 0.3 : -0.3) * (c ? 1.3 : 1), (seat < 2 ? 0.28 : 0.74) + (c ? -0.1 : 0)).setY(0.17); };

// ---- 直方体の集まりを1つの形にまとめる ----
const F = [[[1, 0, 0], [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], 2, 1], [[-1, 0, 0], [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], 2, 1], [[0, 1, 0], [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], 0, 2], [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0, 1], [[0, 0, -1], [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], 0, 1]];
/** list: [中心x, 下端y, 中心z, 幅, 高さ, 奥行, 色]。色 "P" は持ち主の色 */
function vox(list, own = "#ffffff") {
  const pos = [], nor = [], uv = [], col = [], idx = [], c = new T.Color();
  for (const [x, y, z, w, h, d, hue] of list) {
    c.set(hue === "P" ? own : HUES[hue] ?? hue);
    const min = [x - w / 2, y, z - d / 2], sz = [w, h, d];
    for (const [n, vs, u, v] of F) {
      const b = pos.length / 3;
      for (const q of vs) { const p = q.map((t, a) => min[a] + t * sz[a]); pos.push(...p); nor.push(...n); uv.push(p[u] * 2, p[v] * 2); col.push(c.r, c.g, c.b); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setIndex(idx);
  return g;
}
const canvas = (w, h, f) => { const c = document.createElement("canvas"); c.width = w; c.height = h; f(c.getContext("2d"), w, h); return c; };
const tex = (c, near) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; if (near) { t.magFilter = T.NearestFilter; t.wrapS = t.wrapT = T.RepeatWrapping; } return t; };
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const grain = () => tex(canvas(16, 16, (g) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const v = 226 + Math.floor(rnd() * 5) * 7; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1); } }), true);
const patches = (cols, n = 16) => tex(canvas(n, n, (g) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.fillRect(x, y, 1, 1); } }), true);

export class View {
  constructor(el, onTile) {
    this.el = el; this.onTile = onTile; this.tweens = new Set(); this.labels = new Set(); this.shakeN = 0; this.speed = 1; this.g = null; this.inset = { top: 0, bottom: 0, left: 0, right: 0 };
    const r = this.r = new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; el.append(r.domElement);
    const s = this.scene = new T.Scene(); s.background = new T.Color("#8fd0f5"); s.fog = new T.Fog("#8fd0f5", 60, 130);
    this.cam = new T.PerspectiveCamera(40, 1, 0.5, 260); s.add(this.cam);
    s.add(new T.HemisphereLight("#dff2ff", "#8a9a5c", 1.9));
    const sun = new T.DirectionalLight("#fff1d0", 2.3); sun.position.set(-9, 20, 7); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 50 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; s.add(sun);
    this.mat = new T.MeshLambertMaterial({ vertexColors: true, map: grain() });
    this.goal = { th: Math.PI / 4, el: 0.9, half: 9.9, x: 0, z: 0 }; this.cur = { ...this.goal };
    this.world(); this.boardTiles(); this.dice(); this.pieces = []; this.input();
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(el); this.size();
    let f = 0, last = performance.now();
    const loop = (t) => { requestAnimationFrame(loop); const dt = Math.min(0.05, (t - last) / 1000); if (!this.busy() && f++ % 2) return; last = t; this.frame(t, dt); };
    requestAnimationFrame(loop);
    document.fonts?.ready.then(() => this.g && this.tiles.forEach((_, i) => this.drawTile(i)));
  }
  mesh(list, own) { const m = new T.Mesh(vox(list, own), this.mat); m.castShadow = m.receiveShadow = true; return m; }
  world() {
    const gt = patches(["#6fb23f", "#67a83a", "#79bd46", "#73b642", "#6aad3c"], 32); gt.repeat.set(48, 48);
    const ground = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshLambertMaterial({ map: gt })); ground.rotation.x = -Math.PI / 2; ground.position.y = -0.75; ground.receiveShadow = true; this.scene.add(ground);
    const R = H + 0.28, f = [[0, -0.75, 0, R * 2 + 0.5, 0.35, R * 2 + 0.5, "darkoak"]];
    for (const a of [-1, 1]) f.push([0, -0.5, a * R, R * 2 + 0.56, 0.78, 0.5, "spruce"], [a * R, -0.5, 0, 0.5, 0.78, R * 2 + 0.56, "spruce"], [0, -0.4, a * (H - 2.1), (H - 2) * 2, 0.52, 0.2, "oak"], [a * (H - 2.1), -0.4, 0, 0.2, 0.52, (H - 2) * 2, "oak"]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) f.push([a * R, 0.2, b * R, 0.7, 0.4, 0.7, "gold"], [a * R, 0.6, b * R, 0.42, 0.42, 0.42, "lamp"]);
    f.push([0, -0.45, 0, 4.7, 0.48, 4.7, "stone"], [0, -0.45, 0, 4.2, 0.5, 4.2, "quartz"], [0, -0.45, 0, 2.2, 0.51, 2.2, "lime"], [0, -0.45, 0, 1.1, 0.52, 1.1, "gold"]);
    for (const [x, z] of [[-2.8, 1.9], [2.9, 2.4], [-3.2, -2.2], [2.4, -3.1], [-0.6, 3.3], [3.5, -0.4], [-3.6, 0.1], [0.5, -3.4]]) f.push([x, -0.1, z, 0.55, 0.05, 0.55, "lily"], [x + 0.1, -0.05, z, 0.14, 0.12, 0.14, x > 0 ? "pink" : "white"]);
    this.scene.add(this.mesh(f));
    const wt = this.water = patches(["#3186d6", "#2e81d0", "#368cdb", "#3186d6", "#4c9ce4"]); wt.repeat.set(5, 5);
    const w = new T.Mesh(new T.PlaneGeometry((H - 2) * 2, (H - 2) * 2), new T.MeshLambertMaterial({ map: wt })); w.rotation.x = -Math.PI / 2; w.position.y = -0.1; w.receiveShadow = true; this.scene.add(w);
    const out = [];
    for (let k = 0; k < 150; k++) {
      const a = rnd() * 7, q = 11.5 + rnd() * 30, x = Math.cos(a) * q, z = Math.sin(a) * q; if (Math.max(Math.abs(x), Math.abs(z)) < 9) continue;
      const m = SCENERY[Math.floor(rnd() * SCENERY.length)];
      for (const [bx, by, bz, ...rest] of m) out.push([bx + x, by - 0.75, bz + z, ...rest]);
    }
    const sc = this.mesh(out); sc.castShadow = false; this.scene.add(sc);
  }
  boardTiles() {
    this.tiles = TILES.map((t, i) => {
      const g = new T.Group(), c = i % 8 === 0, w = c ? 2 : W; g.position.copy(tilePos(i)); g.rotation.y = -Math.PI / 2 * side(i); this.scene.add(g);
      const land = LANDS[i], base = [[0, -0.4, 0, w - 0.02, 0.42, 1.98, "slate"]];
      if (!c) base.push([0, 0, -0.42, w - 0.1, 0.13, 1.06, t.color ?? land[0]]);
      if (!c && t.color) { base.push([0, 0, -0.42, w - 0.34, 0.15, 0.8, land[0]]); for (let k = 0; k < 7; k++) base.push([(rnd() - 0.5) * 0.7, 0.02, -0.42 + (rnd() - 0.5) * 0.55, 0.16, 0.14, 0.16, land[1]]); }
      const bm = this.mesh(base); bm.userData.i = i; g.add(bm);
      const cv = document.createElement("canvas"); cv.width = c ? 384 : 256; cv.height = c ? 384 : 176;
      const tx = tex(cv); tx.anisotropy = 8;
      const lb = new T.Mesh(new T.PlaneGeometry(c ? 1.9 : W - 0.1, c ? 1.9 : 0.84), new T.MeshLambertMaterial({ map: tx, emissive: "#ffffff", emissiveMap: tx, emissiveIntensity: 0.18 }));
      lb.rotation.x = -Math.PI / 2; lb.position.set(0, c ? 0.04 : 0.06, c ? 0 : 0.55); lb.receiveShadow = true; lb.userData.i = i; g.add(lb);
      const glow = new T.Mesh(new T.PlaneGeometry(w + 0.06, 2.06), new T.MeshBasicMaterial({ color: "#fff27a", transparent: true, opacity: 0, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.y = 0.2; glow.visible = false; g.add(glow);
      return { g, cv, tx, lb, glow, body: null, sig: "" };
    });
  }
  /** 辺の内側の帯。マスの真横に持ち主の色を並べ、だれが何か所取ったかを書く */
  sign(s) {
    this.signs ??= OUT.map((o, k) => {
      const cv = document.createElement("canvas"); cv.width = 1328; cv.height = 160; const tx = tex(cv); tx.anisotropy = 8;
      const m = new T.Mesh(new T.PlaneGeometry(8.3, 1), new T.MeshBasicMaterial({ map: tx, transparent: true, fog: false })), g = new T.Group(); m.rotation.x = -Math.PI / 2; g.add(m); g.position.set(o[0] * (H - 2.72), 0.13, o[1] * (H - 2.72)); g.rotation.y = -Math.PI / 2 * k; this.scene.add(g); return { cv, tx, key: "" };
    });
    const q = this.signs[s], g = this.g, line = LINES[s], own = line.map((i) => g.tiles[i].owner), key = own.join() + g.players.map((p) => p.name + p.team).join("|") + g.teams; if (q.key === key) return; q.key = key;
    const x = q.cv.getContext("2d"), px = 160, mid = 664; x.clearRect(0, 0, 1328, 160);
    for (const [k, i] of line.entries()) { // 手前から見ると進む向きは左。マスと同じ位置に色を置く
      const cx = mid + (4 - i % 8) * W * px, a = Math.max(4, cx - 96), b = Math.min(1324, cx + 96); x.fillStyle = "#2b2a33"; x.fillRect(a, 104, b - a, 52); x.fillStyle = own[k] >= 0 ? P_HEX[own[k]] : "#e9e2cf"; x.fillRect(a + 7, 111, b - a - 14, 38);
    }
    const cnt = (g.teams ? TEAM.map(([, n], t) => [n, own.filter((o) => g.players[o]?.team === t).length, ["#ffe28a", "#33386e"][t], ["#5b3200", "#fff"][t]]) : g.players.map((p) => [p.name.slice(0, 5), own.filter((o) => o === p.i).length, P_HEX[p.i], p.i === 3 ? "#3a2500" : "#fff"])).filter((c) => c[1]); x.font = `900 46px ${FONT}`; x.textBaseline = "middle"; x.textAlign = "left";
    const head = LINE_NAMES[s], parts = cnt.map(([t, n, bg, fg]) => [`${t} ${n}/${line.length}`, bg, fg]), ws = [head, ...parts.map((c) => c[0])].map((t) => x.measureText(t).width + 32), sum = ws.reduce((a, b) => a + b + 10, -10), z = Math.min(1, 1060 / sum);
    x.save(); x.translate(mid, 48); x.scale(z, z); let at = -sum / 2;
    for (const [k, [t, bg, fg]] of [[head, "#57371e", "#fff"], ...parts].entries()) { x.fillStyle = bg; x.fillRect(at, -40, ws[k], 80); x.fillStyle = fg; x.fillText(t, at + 16, 3); at += ws[k] + 10; }
    x.restore(); q.tx.needsUpdate = true;
  }
  /** 持ち主・建物・金額に合わせて1マスを描き直す */
  drawTile(i, pop = false) {
    const t = TILES[i], q = this.tiles[i], g = this.g, st = g.tiles[i], own = st.owner, c = i % 8 === 0;
    const x = q.cv.getContext("2d"), w = q.cv.width, h = q.cv.height; x.clearRect(0, 0, w, h);
    x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    if (c) {
      x.fillStyle = "#f4efe2"; x.fillRect(0, 0, w, h); x.strokeStyle = LANDS[i][0]; x.lineWidth = 22; x.strokeRect(11, 11, w - 22, h - 22);
      x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 4); x.fillStyle = "#2b2a33"; x.font = `900 ${t.name.length > 5 ? 42 : 50}px ${FONT}`; x.fillText(t.name, 0, 118); x.restore();
    } else {
      const toll = own >= 0 ? g.toll(i) : 0, hue = HUES[t.color] ?? "#d9a441";
      x.fillStyle = own >= 0 ? P_SOFT[own] : "#fbf7ec"; x.fillRect(0, 0, w, h); x.fillStyle = hue; x.fillRect(0, 0, w, 12);
      // 取られたマスは、名前の帯、金額、ふちを持ち主の色にする
      if (own >= 0) { x.fillStyle = P_HEX[own]; x.fillRect(0, 0, w, 92); x.fillRect(0, h - 14, w, 14); x.fillRect(0, 0, 9, h); x.fillRect(w - 9, 0, 9, h); }
      if (this.fixed) this.bigText(x, i, w, own, toll);
      const nm = this.fixed ? "" : t.name, two = nm.length > 6, fs = two ? 34 : Math.min(48, 236 / nm.length); x.fillStyle = own < 0 ? "#2b2a33" : own === 3 ? "#3a2500" : "#fff"; x.font = `${own >= 0 ? 900 : 800} ${fs}px ${FONT}`;
      if (two) { const cut = { "アメジストの洞窟": 6, "運命のルーレット": 3, "ジャングルの寺院": 6, "繁茂した洞窟": 4 }[nm] ?? Math.ceil(nm.length / 2); x.fillText(nm.slice(0, cut), w / 2, 36); x.fillText(nm.slice(cut), w / 2, 72); } else x.fillText(nm, w / 2, t.cost ? 48 : 84);
      if (t.cost && !this.fixed) {
        const off = st.off >= g.round, half = st.half >= g.round, s = off ? "停電中" : yen(own >= 0 ? toll : t.cost[0]);
        x.fillStyle = off ? "#777" : own >= 0 ? P_DARK[own] : "#4a4852"; x.font = `900 ${Math.min(54, 250 / (s.length * 0.62))}px ${FONT}`; x.fillText(s, w / 2, own >= 0 ? 126 : 122);
        const tag = [st.festival && "祭り×2", g.expo.tile === i && `花火×${g.expoMult()}`, half && "半額"].filter(Boolean).join(" ");
        if (tag) { x.fillStyle = "#d61f7a"; x.fillRect(0, h - 28, w, 28); x.fillStyle = "#fff"; x.font = `800 22px ${FONT}`; x.fillText(tag, w / 2, h - 13); }
      }
    }
    q.tx.needsUpdate = true;
    this.sign(side(i)); const sig = this.sigOf(i);
    if (sig === q.sig) return; q.sig = sig;
    if (q.body) { q.g.remove(q.body); q.body.traverse((m) => m.geometry?.dispose()); }
    const b = q.body = new T.Group(), hex = P_HEX[own]; q.g.add(b);
    const put = (list, px, py, pz, s = 1) => { const m = this.mesh(list, hex); m.position.set(px, py, pz); m.scale.setScalar(s); m.userData.i = i; b.add(m); return m; };
    if (own >= 0) put([[-W / 2 + 0.04, 0, 0, 0.09, 0.2, 1.98, "P"], [W / 2 - 0.04, 0, 0, 0.09, 0.2, 1.98, "P"], [0, 0, 0.99, W - 0.02, 0.14, 0.07, "P"], [0, 0, -0.98, W - 0.02, 0.2, 0.07, "P"]], 0, 0, 0);
    if (c) put(MODELS[t.type], -0.22, 0.03, -0.22);
    else if (!t.cost) put(MODELS[t.type], 0, 0.13, -0.42);
    else if (t.type === "resort") { put(MODELS[i], 0, 0.13, -0.5, 0.9); if (own >= 0) put(MODELS.tent, 0.42, 0.13, -0.12).userData.k = 0; }
    else if (st.b[4]) { put([[0, 0, 0, 1.1, 0.16, 0.94, "P"], [0, 0.16, 0, 0.96, 0.1, 0.8, "gold"]], 0, 0.13, -0.45); put(MODELS[i], 0, 0.39, -0.45, 1.45); put(MODELS.beacon, 0.42, 0.39, -0.12); }
    else {
      if (own < 0) put(MODELS[i], 0, 0.13, -0.45, 0.85);
      else { put(MODELS.flag, -0.5, 0.13, 0).userData.k = 0; ["", "house", "tower", "hotel"].forEach((n, k) => n && st.b[k] && (put(MODELS[n], [0, -0.38, 0.02, 0.42][k], 0.13, -0.5).userData.k = k)); if (!st.b[1] && !st.b[2] && !st.b[3]) put(MODELS[i], 0.05, 0.13, -0.5, 0.7); }
    }
    if (st.festival) put(MODELS.lantern, 0, 0.1, -0.93);
    if (g.expo.tile === i) put(MODELS.rockets, -0.5, 0.13, -0.05);
    if (pop) this.tween(420, (k) => { const e = 1 + Math.sin(k * Math.PI) * 0.25; b.scale.set(1, Math.max(0.05, k < 1 ? e * Math.min(1, k * 2) : 1), 1); });
  }
  /** 盤面全体を写すとき用の大きな文字。空き地は名前、取られたマスは通行料だけを出す */
  bigText(x, i, w, own, toll) {
    const t = TILES[i], g = this.g, st = g.tiles[i], fit = (s, y, max, wide = w - 22) => { x.font = `900 100px ${FONT}`; x.font = `900 ${Math.min(max, 100 * wide / x.measureText(s).width)}px ${FONT}`; x.fillText(s, w / 2, y); };
    if (own >= 0) { x.fillStyle = P_HEX[own]; x.fillRect(0, 0, w, x.canvas.height); }
    x.fillStyle = own < 0 ? "#2b2a33" : own === 3 ? "#3a2500" : "#fff";
    if (own >= 0) { const off = st.off >= g.round; fit(off ? "停電" : man(toll), 74, 92); const m = (st.festival ? 2 : 1) * (g.expo.tile === i ? g.expoMult() : 1) * (st.half >= g.round ? 0.5 : 1); if (m !== 1) { x.fillStyle = "#d61f7a"; x.fillRect(0, 116, w, 60); x.fillStyle = "#fff"; fit(`×${m}`, 142, 48); } }
    else if (t.cost) { fit(t.name, 38, 44); x.fillStyle = "#4a4852"; fit(man(t.cost[0]), 106, 88); if (st.festival) { x.fillStyle = "#d61f7a"; x.fillRect(0, 142, w, 34); x.fillStyle = "#fff"; fit("祭り×2", 160, 30); } }
    else { const nm = t.name, k = nm === "運命のルーレット" ? 3 : 0; if (k) { fit(nm.slice(0, k), 48, 56); fit(nm.slice(k), 108, 56); } else fit(nm, 78, 66); }
  }
  center = new T.Vector3(0, 0.5, 0);
  sigOf(i) { const st = this.g.tiles[i]; return [st.owner, st.b.map(Number).join(""), st.festival, this.g.expo.tile === i].join("|"); }
  /** いま表示中の持ち主と建物の数 */
  count(i) { const sig = this.tiles[i].sig, [o, b, , x] = sig.split("|"); return { sig, owner: Number(o), n: [...b].filter((c) => c === "1").length, expo: x === "true" }; }
  setState(g, all = false) {
    this.g = g; if (all) { this.unmark(); for (const q of this.tiles) q.g.position.y = 0; for (const m of this.dies) m.visible = false; }
    if (all) { for (const q of this.pieces) this.scene.remove(q); this.pieces = g.players.map((p) => { const m = this.mesh(charModel(p.char ?? CHARS[p.i].id), P_HEX[p.i]); m.scale.setScalar(0.82); m.position.copy(spot(p.pos, p.i)); m.visible = !p.out; this.face(m, p.pos); this.scene.add(m); return m; }); for (const q of this.tiles) q.sig = ""; TILES.forEach((_, i) => this.drawTile(i)); }
  }
  face(m, i) { m.rotation.y = this.fixed ? Math.PI / 4 : Math.PI / 4 - i * Math.PI / 16; }
  // ---- 動き ----
  tween(ms, f) {
    ms /= this.speed;
    return new Promise((res) => {
      const t = { t0: performance.now(), ms, f, end: () => { if (!this.tweens.delete(t)) return; clearTimeout(t.to); f(1); res(); } };
      t.to = setTimeout(t.end, ms + 80); this.tweens.add(t); // 画面が裏でも必ず終わる
    });
  }
  async hop(seat, i, ms = 190, high = 0.55) {
    const m = this.pieces[seat], a = m.position.clone(), b = spot(i, seat); this.face(m, i);
    await this.tween(ms, (k) => { m.position.lerpVectors(a, b, k); m.position.y = 0.17 + Math.sin(k * Math.PI) * high; const q = 1 - Math.sin(k * Math.PI * 2) * 0.08; m.scale.set(0.82 * (2 - q), 0.82 * q, 0.82 * (2 - q)); });
  }
  async warp(seat, i) { const m = this.pieces[seat], b = spot(i, seat); await this.tween(260, (k) => m.scale.setScalar(0.82 * (1 - k) + 0.001)); m.position.copy(b); this.face(m, i); await this.tween(260, (k) => m.scale.setScalar(0.82 * k + 0.001)); }
  hide(seat) { const m = this.pieces[seat]; return this.tween(600, (k) => { m.scale.setScalar(0.82 * (1 - k) + 0.001); m.rotation.y += 0.3; if (k === 1) m.visible = false; }); }
  dice() {
    const val = [3, 4, 2, 5, 1, 6], P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    const rgb = (c) => `rgb(${c.join()})`, sets = {};
    this.diceMats = (id) => {
      const D = diceById(id) ?? DICE[0]; if (sets[D.id]) return sets[D.id];
      return sets[D.id] = val.map((v) => new T.MeshLambertMaterial({ map: tex(canvas(64, 64, (g) => {
        g.fillStyle = rgb(D.base); g.fillRect(0, 0, 64, 64); g.globalAlpha = 0.35; for (let k = 0; k < 26; k++) { g.fillStyle = k % 2 ? rgb(D.edge) : "#fff3"; g.fillRect(Math.floor(Math.random() * 16) * 4, Math.floor(Math.random() * 16) * 4, 4, 4); } g.globalAlpha = 1;
        g.strokeStyle = rgb(D.edge); g.lineWidth = 8; g.strokeRect(4, 4, 56, 56); g.fillStyle = rgb(v === 1 ? D.one : D.pip); const s = v === 1 ? 20 : 12; for (const [a, b] of P[v]) g.fillRect(32 + a * 15 - s / 2, 32 + b * 15 - s / 2, s, s);
      }), true) }));
    };
    const mats = this.diceMats(null);
    this.dies = [0, 1].map(() => { const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), mats); m.visible = false; m.castShadow = true; this.scene.add(m); return m; });
  }
  /** 手番の人のほうから広場へ投げ込む。上の面が出目になる。止まったら解決し、サイコロは少し残る */
  async roll(d, from, skin) {
    for (const m of this.dies) m.material = this.diceMats(skin);
    const E = (x, y, z) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z)), q = Math.PI / 2;
    const up = { 1: E(-q, 0, 0), 2: E(0, 0, 0), 3: E(0, 0, q), 4: E(0, 0, -q), 5: E(2 * q, 0, 0), 6: E(q, 0, 0) };
    const th = this.goal.th, s = 1.15, a = tilePos(from).multiplyScalar(0.95), R = new T.Vector3(Math.cos(th), 0, -Math.sin(th)), run = (this.rollNo = (this.rollNo ?? 0) + 1);
    const set = this.dies.map((m, j) => {
      const end = R.clone().multiplyScalar((j ? 0.95 : -0.95)).add(new T.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4)); end.y = 0.06 + s / 2;
      m.visible = true; m.scale.setScalar(s);
      return { m, end, q: E(0, th + (Math.random() - 0.5) * 0.7, 0).multiply(up[d[j]]), ax: new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize() };
    });
    await this.tween(1050, (k) => set.forEach(({ m, end, q: fin, ax }, j) => {
      const e = 1 - (1 - k) ** 2.4, b = k < 0.42 ? 1.6 + 2.6 * Math.sin(k / 0.42 * Math.PI) * (1 - k) - 1.6 * (k / 0.42) : k < 0.72 ? 1.1 * Math.sin((k - 0.42) / 0.3 * Math.PI) : k < 0.9 ? 0.3 * Math.sin((k - 0.72) / 0.18 * Math.PI) : 0;
      m.position.lerpVectors(a, end, e); m.position.y = end.y + Math.max(0, b) + (j ? 0.1 : 0) * (1 - k);
      m.quaternion.setFromAxisAngle(ax, (1 - Math.min(1, k / 0.9)) ** 1.5 * 17).multiply(fin);
    }));
    setTimeout(() => { if (this.rollNo === run) { this.dies.forEach((m) => { m.visible = false; }); this.moving = 1; } }, 1500 / this.speed);
  }
  // ---- 画面に重ねる文字。盤面の位置について動く ----
  label(at, el, ms, rise = 0) {
    const l = { at: at instanceof T.Vector3 ? at : tilePos(at).setY(1.1), el, t0: performance.now(), ms: ms / this.speed, rise };
    this.el.parentNode.querySelector("#fx").append(el); this.labels.add(l); this.place(l, performance.now());
    setTimeout(() => { this.labels.delete(l); el.remove(); }, l.ms); return l;
  }
  place(l, now) { const v = l.at.clone().project(this.cam), k = Math.min(1, (now - l.t0) / l.ms), w = l.el.offsetWidth / 2 + 6; l.el.style.transform = `translate(${Math.max(w + (this.ins?.left ?? 0), Math.min(this.w - w - (this.ins?.right ?? 0), (v.x + 1) / 2 * this.w))}px,${Math.max(this.ins ? this.ins.top + 26 : 0, (1 - v.y) / 2 * this.h - l.rise * k)}px) translate(-50%,-50%)`; }
  shake(n = 1) { if (!matchMedia("(prefers-reduced-motion:reduce)").matches) this.shakeN = Math.max(this.shakeN, n); this.moving = 1; }
  /** 行き先の目印が落ちてくる */
  async marker(i, hex) {
    this.unmark(); const m = this.pin = this.mesh([[0, 0, 0, 0.12, 0.12, 0.12, "P"], [0, 0.12, 0, 0.3, 0.12, 0.3, "P"], [0, 0.24, 0, 0.5, 0.34, 0.5, "P"], [0, 0.33, 0, 0.52, 0.12, 0.52, "white"]], hex), at = tilePos(i); m.position.copy(at); this.scene.add(m); this.tiles[i].glow.visible = true; this.tiles[i].glow.material.color.set(hex); this.tiles[i].glow.material.opacity = 0.5; m.userData.i = i;
    await this.tween(320, (k) => { m.position.y = 1.15 + 5 * (1 - k) ** 2 + (k > 0.7 ? Math.sin((k - 0.7) / 0.3 * Math.PI) * 0.25 : 0); });
  }
  unmark() { const m = this.pin; if (!m) return; this.pin = null; this.scene.remove(m); m.geometry.dispose(); this.tiles[m.userData.i].glow.visible = false; }
  /** 踏んだマスが沈んで光る */
  press(i, deep = 1) { const q = this.tiles[i], pin = this.pin?.userData.i === i; if (!pin) { q.glow.visible = true; q.glow.material.color.set("#ffffff"); } this.tween(320, (k) => { q.g.position.y = -0.11 * deep * Math.sin(k * Math.PI); if (!pin) { q.glow.material.opacity = 0.55 * (1 - k); if (k === 1) q.glow.visible = false; } }); }
  puff(i, seat, hue = "white") { const at = seat == null ? tilePos(i) : spot(i, seat); at.y = 0.25; return this.burst(at, [hue, "cream"], 10, 0.35); }
  bill() { this.billGeo ??= vox([[0, 0, 0, 0.62, 0.05, 0.34, "#8fdcb0"], [0, 0.005, 0, 0.5, 0.05, 0.22, "#d9f7e4"], [0, 0.01, 0, 0.16, 0.05, 0.16, "gold"]]); const m = new T.Mesh(this.billGeo, this.mat); m.castShadow = true; this.scene.add(m); return m; }
  /** お札が吹き上がる(給料) */
  fountain(i) {
    const at = tilePos(i), bs = Array.from({ length: 16 }, (_, k) => { const m = this.bill(), a = Math.random() * 7, r = 0.5 + Math.random() * 1.1; m.visible = false; return { m, t: k * 0.025, x: Math.cos(a) * r, z: Math.sin(a) * r, h: 2 + Math.random() * 1.6, r: Math.random() * 7 }; });
    return this.tween(1500, (k) => { for (const b of bs) { const q = (k - b.t) / 0.6; b.m.visible = q > 0 && q < 1; b.m.position.set(at.x + b.x * q, 0.3 + b.h * 4 * q * (1 - q) + 0.4 * q, at.z + b.z * q); b.m.rotation.set(q * 5 + b.r, b.r, q * 4); if (k === 1) this.scene.remove(b.m); } });
  }
  /** お札を広場に積む。戻り値の go(to) で受け取る人へ飛ばす */
  async pile(froms, n) {
    const bs = Array.from({ length: n }, (_, k) => ({ m: this.bill(), k, a: froms[k % froms.length] == null ? new T.Vector3((Math.random() - 0.5) * 2, 7, (Math.random() - 0.5) * 2) : this.wallet(froms[k % froms.length]), b: new T.Vector3((k % 3 - 1) * 0.72, 0.08 + Math.floor(k / 6) * 0.06, (k % 2 - 0.5) * 0.44), r: (Math.random() - 0.5) * 0.4 }));
    for (const b of bs) b.m.visible = false;
    await this.tween(620, (t) => { for (const b of bs) { const q = Math.max(0, Math.min(1, t * 1.7 - b.k / n * 0.7)); b.m.visible = q > 0; b.m.position.lerpVectors(b.a, b.b, q); b.m.position.y += Math.sin(q * Math.PI) * 2.2; b.m.rotation.set((1 - q) * 6, this.goal.th + b.r, (1 - q) * 4); } });
    return { go: async (to) => {
      const end = to == null ? new T.Vector3(0, 9, 0) : this.wallet(to).setY(0.8), s = bs.map((b) => b.m.position.clone());
      await this.tween(520, (t) => bs.forEach((b, j) => { const q = Math.max(0, Math.min(1, t * 1.6 - b.k / n * 0.6)); b.m.position.lerpVectors(s[j], end, q * q); b.m.position.y += to == null ? 0 : Math.sin(q * Math.PI) * 1.6; b.m.rotation.x = q * 5; b.m.scale.setScalar(1 - q * 0.6); if (t === 1) this.scene.remove(b.m); }));
    } };
  }
  /** 空へ持ち上げられて牢屋へ落ちる */
  async jailDrop(seat, i, look) {
    const m = this.pieces[seat], y = m.position.y; await this.tween(420, (k) => { m.position.y = y + 7 * k * k; m.rotation.y += 0.35; });
    m.position.copy(spot(i, seat)).y = 8; this.face(m, i); look(); await this.tween(380, () => {}); await this.tween(260, (k) => { m.position.y = 0.17 + 7.8 * (1 - k * k); });
    this.shake(1); this.puff(i, seat, "stone"); this.press(i, 2); await this.tween(160, (k) => m.scale.set(0.82 * (1.3 - 0.3 * k), 0.82 * (0.6 + 0.4 * k), 0.82 * (1.3 - 0.3 * k)));
  }
  /** 建物が1つずつ落ちてくる */
  async construct(i, ks) {
    const q = this.tiles[i]; this.drawTile(i); const parts = q.body.children.filter((m) => m.userData.k !== undefined && ks.includes(m.userData.k)); for (const m of parts) m.visible = false;
    for (const m of parts) {
      const y = m.position.y, sc = m.scale.x; m.visible = true;
      await this.tween(230, (k) => { m.position.y = y + 4.5 * (1 - k * k); }); this.shake(0.35); this.puff(i, null, "cream"); this.press(i, 0.8); this.onDrop?.();
      await this.tween(150, (k) => m.scale.set(sc * (1.25 - 0.25 * k), sc * (0.65 + 0.35 * k), sc * (1.25 - 0.25 * k)));
    }
  }
  /** ランドマーク: 光の柱の中からせり上がる */
  async landmark(i, hex) {
    this.drawTile(i); const q = this.tiles[i], b = q.body, beam = new T.Mesh(new T.CylinderGeometry(0.75, 0.75, 12, 4, 1, true), new T.MeshBasicMaterial({ color: "#fff2a0", transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false })); beam.position.set(0, 6, -0.4); q.g.add(beam);
    b.scale.y = 0.001; const th = this.goal.th;
    await this.tween(1300, (k) => { beam.material.opacity = Math.sin(Math.min(1, k * 1.2) * Math.PI) * 0.55; beam.rotation.y = k * 5; b.scale.y = Math.max(0.001, k < 0.3 ? 0 : 1 - (1 - (k - 0.3) / 0.7) ** 3); this.goal.th = th + Math.sin(k * Math.PI) * 0.35; if (Math.random() < 0.3) this.shake(0.25); });
    this.goal.th = th; q.g.remove(beam); beam.geometry.dispose(); this.burstAt(i, ["gold", "white", hex], 30); this.shake(1);
  }
  boom(i) { this.shake(1.3); this.burstAt(i, ["orange", "red", "cobble", "gold"], 26); }
  firework(i) { const at = tilePos(i); return this.tween(420, (k) => { if (!this.fw) { this.fw = this.mesh([[0, 0, 0, 0.12, 0.34, 0.12, "red"]]); this.scene.add(this.fw); } this.fw.position.set(at.x, 0.5 + k * 3.2, at.z); if (k === 1) { this.scene.remove(this.fw); this.fw = null; } }).then(() => this.burst(at.setY(3.7), ["#ff5a5a", "#ffd23e", "#5ad1ff", "#ff8ad8"], 30, 0.8)); }
  joy(seat) { const m = this.pieces[seat]; return this.tween(2800, (k) => { m.position.y = 0.17 + Math.abs(Math.sin(k * Math.PI * 7)) * 0.8 * (1 - k * 0.3); m.rotation.y += 0.07; }); }
  burst(at, hues, n = 14, up = 2.2) {
    const bits = Array.from({ length: n }, (_, k) => { const m = this.mesh([[0, 0, 0, 0.14, 0.14, 0.14, hues[k % hues.length]]]); m.castShadow = false; m.position.copy(at); this.scene.add(m); const a = Math.random() * 7; return { m, v: new T.Vector3(Math.cos(a) * (0.5 + Math.random()), up * (0.6 + Math.random()), Math.sin(a) * (0.5 + Math.random())) }; });
    return this.tween(900, (k) => { for (const { m, v } of bits) { m.position.set(at.x + v.x * k * 1.6, at.y + v.y * k * 1.6 - 4 * k * k, at.z + v.z * k * 1.6); m.rotation.set(k * 6, k * 5, 0); if (k === 1) { this.scene.remove(m); m.geometry.dispose(); } } });
  }
  burstAt(i, hues, n) { return this.burst(tilePos(i).setY(0.6), hues, n); }
  async coins(from, to) {
    const a = this.wallet(from), b = to == null ? new T.Vector3(0, 0.5, 0) : this.wallet(to);
    const ms = Array.from({ length: 8 }, () => { const m = this.mesh([[0, 0, 0, 0.2, 0.06, 0.2, "gold"]]); this.scene.add(m); m.visible = false; return m; });
    await this.tween(800, (k) => ms.forEach((m, j) => { const q = Math.max(0, Math.min(1, k * 1.8 - j * 0.1)); m.visible = q > 0 && q < 1; m.position.lerpVectors(a, b, q); m.position.y += 0.6 + Math.sin(q * Math.PI) * 2.4; m.rotation.x = q * 12; }));
    for (const m of ms) { this.scene.remove(m); m.geometry.dispose(); }
  }
  async party() { for (let k = 0; k < 9; k++) { this.burst(new T.Vector3((Math.random() - 0.5) * 9, 3.5, (Math.random() - 0.5) * 9), ["#ff5a5a", "#ffd23e", "#5ad1ff", "#7be36a", "#ff8ad8"], 26, 1.4); await this.tween(320, () => {}); } }
  // ---- 選べるマスを光らせる ----
  mark(list = [], sel = -1) { this.tiles.forEach((q, i) => { q.glow.visible = list.includes(i); q.sel = i === sel; q.glow.material.color.set(i === sel ? "#ff5a2a" : "#fff27a"); }); this.marked = list.length > 0; }
  // ---- カメラ ----
/** 横持ちの対戦中は、盤面全体を写す固定のカメラにする。自分のコマが動く間(near)だけ少し寄る */
  setFixed(on) { if (this.fixed === on) return; this.fixed = on; if (this.g) TILES.forEach((_, i) => this.drawTile(i)); this.stacks?.forEach((m) => { m.visible = on; }); this.moving = 1; }
  lean(i, half, k) { const p = tilePos(i).multiplyScalar(k); this.aim(Math.PI / 4, 0.7, half, p.x, p.z); }
  follow(i) { if (this.fixed) return this.near ? this.lean(i, 6.6, 0.42) : this.overview(); this.mode = i; const p = tilePos(i).multiplyScalar(0.93); this.aim(Math.PI / 4 - i * Math.PI / 16, 0.84, 2.9, p.x, p.z); }
  /** 広場(サイコロとお金のやりとり)を写す */
  arena(i, half = 3.7) { if (this.fixed) return this.overview(); this.mode = -2; const p = tilePos(i).multiplyScalar(0.1); this.aim(Math.PI / 4 - i * Math.PI / 16, 0.98, half, p.x, p.z); }
  close(i, half = 2.1) { if (this.fixed) return this.lean(i, 7.4, 0.3); this.mode = i; const p = tilePos(i).multiplyScalar(0.98); this.aim(Math.PI / 4 - i * Math.PI / 16, 0.72, half, p.x, p.z); }
  /** force: 近くを追っている途中に、選ぶマスを見せるため一時的に全体を映す */
  overview(force = false) { this.mode = -1; this.force = force; if (this.fixed) this.aim(Math.PI / 4, 0.54, 9.6, 0.45, 0.45); else this.aim(Math.PI / 4, 0.92, 9.9, 0, 0); }
  /** 札束の置き場所。画面の四隅の情報のそば。slot: 0左下 1左上 2右上 3右下 */
  stashPos(slot) { const o = OUT[slot]; return tilePos([5, 11, 21, 27][slot]).add(new T.Vector3(o[0] * 2.5, 0, o[1] * 2.5)).setY(-0.74); }
  /** 持ち金に合わせて札束の山を作り直す */
  setStash(seat, slot, cash) {
    this.stacks ??= []; this.stashAt ??= []; this.stashAt[seat] = this.stashPos(slot).setY(0.3); const n = Math.min(24, Math.ceil(cash / 400000)), key = `${slot}:${n}`, old = this.stacks[seat]; if (old?.userData.key === key) return;
    if (old) { this.scene.remove(old); old.geometry.dispose(); }
    const f = []; for (let k = 0; k < n; k++) { const c = k % 6, x = (c % 3 - 1) * 0.86, z = (c < 3 ? -0.3 : 0.3), y = Math.floor(k / 6) * 0.3; f.push([x, y, z, 0.8, 0.27, 0.5, "#7fa08e"], [x, y + 0.005, z, 0.2, 0.275, 0.51, "#ffe9a0"], [x, y + 0.27, z, 0.66, 0.012, 0.38, "#b9d6c5"]); }
    const m = this.mesh(f.length ? f : [[0, 0, 0, 0.01, 0.01, 0.01, "white"]]); m.position.copy(this.stashPos(slot)); m.rotation.y = -Math.PI / 2 * slot; m.visible = !!this.fixed; m.userData.key = key; this.scene.add(m); this.stacks[seat] = m; this.moving = 1;
  }
  clearStash() { for (const m of this.stacks ?? []) if (m) { this.scene.remove(m); m.geometry.dispose(); } this.stacks = []; this.stashAt = []; }
  /** お金の出入りする場所。横持ちでは札束の山、縦持ちではコマ */
  wallet(seat) { return (this.fixed && this.stashAt?.[seat] || this.pieces[seat].position).clone(); }
  /** 自分で視点を動かしたら、「戻す」を押すまでその視点を保つ。近くを追うときは、向きと大きさを保ったまま中心だけ動かす */
  touch() { if (this.force) return; const { th, el, half } = this.goal, first = !this.keep; this.keep = { th, el, half }; if (first) this.onKeep?.(); }
  release() { this.keep = null; this.force = false; }
  aim(th, el, half, x, z) {
    const wide = this.fixed || this.mode === -1; if (!wide) this.force = false;
    if (this.keep && !this.force) { if (!wide) { this.goal = { ...this.keep, x, z }; this.moving = 1; } return; }
    const c = this.goal.th; th += Math.round((c - th) / (2 * Math.PI)) * 2 * Math.PI; this.goal = { th, el, half, x, z }; this.moving = 1; }
  /** 画面の端で、情報や操作に使っている幅(px)。残りの中央に盤面を合わせる */
  setInset(top, bottom, left = 0, right = 0) { const q = { top, bottom, left, right }; if (Object.keys(q).every((k) => q[k] === this.inset[k])) return; this.inset = q; this.moving = 1; }
  size() { const w = this.w = this.el.clientWidth || 1, h = this.h = this.el.clientHeight || 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.moving = 1; }
  busy() { return this.tweens.size || this.labels.size || this.moving || this.drag; }
  frame(now, dt) {
    for (const t of [...this.tweens]) { const k = (now - t.t0) / t.ms; if (k >= 1) t.end(); else t.f(Math.max(0, k)); }
    const c = this.cur, g = this.goal, a = 1 - Math.exp(-dt * (this.drag ? 24 : 6 * Math.sqrt(this.speed))); let d = 0;
    for (const k in g) { d += Math.abs(g[k] - c[k]); c[k] += (g[k] - c[k]) * a; }
    this.ins ??= { ...this.inset }; for (const k in this.inset) { d += Math.abs(this.inset[k] - this.ins[k]) / 50; this.ins[k] += (this.inset[k] - this.ins[k]) * a; }
    this.moving = d > 0.002;
    // 横持ちの固定カメラは、遠くから望遠で写して手前と奥の大きさをそろえる
    const fov = this.fixed ? 14 : 40, tv = this.tv = Math.tan(fov * Math.PI / 360), free = Math.max(0.3, (this.h - this.ins.top - this.ins.bottom) / this.h);
    const dist = Math.max(c.half / (tv * Math.max(0.3, (this.w - this.ins.left - this.ins.right) / this.h)), c.half * (this.fixed ? 0.575 : 0.76) / (tv * free));
    this.cam.fov = fov;
    this.dist = dist; this.cam.position.set(c.x + Math.sin(c.th) * Math.cos(c.el) * dist, Math.sin(c.el) * dist, c.z + Math.cos(c.th) * Math.cos(c.el) * dist);
    this.cam.lookAt(c.x, 0, c.z); if (this.shakeN > 0.01) { const z = this.shakeN * dist * 0.012; this.cam.position.x += (Math.random() - 0.5) * z; this.cam.position.y += (Math.random() - 0.5) * z; this.shakeN *= Math.exp(-dt * 7); this.moving = true; } this.scene.fog.near = dist + 14; this.scene.fog.far = dist + 60;
    this.cam.setViewOffset(this.w, this.h, (this.ins.right - this.ins.left) / 2, (this.ins.bottom - this.ins.top) / 2, this.w, this.h);
    this.water.offset.set(now / 26000 % 1, now / 41000 % 1);
    if (this.marked) for (const q of this.tiles) if (q.glow.visible) q.glow.material.opacity = q.sel ? 0.7 : 0.32 + Math.sin(now / 220) * 0.14;
    if (this.turn != null && this.pieces[this.turn]) { this.arrow ??= this.scene.add(this.mesh([[0, 0, 0, 0.1, 0.1, 0.1, "gold"], [0, 0.1, 0, 0.24, 0.1, 0.24, "gold"], [0, 0.2, 0, 0.38, 0.12, 0.38, "gold"]])) && this.scene.children.at(-1); this.arrow.position.copy(this.pieces[this.turn].position).y += 1.15 + Math.sin(now / 200) * 0.07; this.arrow.rotation.y = now / 500; this.arrow.visible = this.pieces[this.turn].visible; } else if (this.arrow) this.arrow.visible = false;
    if (this.pin) { this.pin.rotation.y = now / 400; }
    this.cam.updateMatrixWorld(); for (const l of this.labels) this.place(l, now);
    this.r.render(this.scene, this.cam);
  }
  input() {
    const el = this.r.domElement, pts = new Map(); let moved = 0, gap = 0, mid = null, slide = false;
    const center = () => { const a = [...pts.values()]; return { x: a.reduce((s, p) => s + p.x, 0) / a.length, y: a.reduce((s, p) => s + p.y, 0) / a.length }; };
    /** 指の動いた分だけ、盤面を画面の上でずらす */
    const pan = (dx, dy) => { const g = this.goal, k = 2 * (this.dist ?? 20) * (this.tv ?? 0.364) / this.h, r = -dx * k, f = dy * k / Math.sin(this.cur.el), lim = H + 2; g.x = Math.max(-lim, Math.min(lim, g.x + Math.cos(g.th) * r - Math.sin(g.th) * f)); g.z = Math.max(-lim, Math.min(lim, g.z - Math.sin(g.th) * r - Math.cos(g.th) * f)); this.moving = 1; this.touch(); }; el.style.touchAction = "none";
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const zoom = (k) => { this.goal.half = Math.max(2, Math.min(13, this.goal.half * k)); this.moving = 1; this.touch(); };
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) { moved = 0; slide = e.shiftKey || e.button === 2; } else { moved = 99; gap = dist(); mid = center(); } this.drag = true; });
    el.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1 && slide) pan(dx, dy);
      else if (pts.size === 1 && moved > 8) { this.goal.th -= dx * 0.008; this.goal.el = Math.max(0.35, Math.min(1.45, this.goal.el + dy * 0.006)); this.moving = 1; this.touch(); }
      else if (pts.size === 2) { const d = dist(); const c = center(); if (gap) zoom(gap / d); if (mid) pan(c.x - mid.x, c.y - mid.y); gap = d; mid = c; }
    });
    const up = (e) => { if (!pts.delete(e.pointerId)) return; this.drag = pts.size > 0; if (e.type === "pointerup" && moved <= 8) this.tap(e.clientX, e.clientY); };
    el.addEventListener("contextmenu", (e) => e.preventDefault()); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * 0.08); }, { passive: false });
  }
  tap(x, y) {
    const b = this.r.domElement.getBoundingClientRect(), rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam);
    const h = rc.intersectObjects(this.tiles.map((q) => q.g), true).find((q) => q.object.userData.i !== undefined); if (h) this.onTile(h.object.userData.i);
  }
}
