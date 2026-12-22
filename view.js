// 盤面の3D表示。形も模様もすべてコードで作っている(画像素材なし)。
import * as T from "./lib/three.module.min.js";
import { TILES, N, yen } from "./board.js";
import { MODELS, LANDS, SCENERY, HUES } from "./models.js";

export const P_HEX = ["#e23d3d", "#2f7fe6", "#35b14a", "#f2b01e"];
const P_SOFT = ["#ffd9d4", "#d3e6ff", "#d3f2d2", "#ffecb8"];
const W = 1.3, H = 6.55, FONT = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN","Hiragino Sans","Noto Sans JP",sans-serif';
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
    this.el = el; this.onTile = onTile; this.tweens = new Set(); this.speed = 1; this.g = null; this.inset = { top: 0, bottom: 0, right: 0 };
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
    f.push([0, -0.45, 0, 3.6, 0.5, 3.6, "stone"], [0, -0.45, 0, 3, 0.62, 3, "quartz"], [0, -0.45, 0, 1.7, 0.7, 1.7, "lime"], [0, -0.45, 0, 0.8, 0.8, 0.8, "gold"]);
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
      if (own >= 0) { x.fillStyle = P_HEX[own]; x.fillRect(0, h - 20, w, 20); }
      const nm = t.name, two = nm.length > 6, fs = two ? 34 : Math.min(48, 236 / nm.length); x.fillStyle = "#2b2a33"; x.font = `800 ${fs}px ${FONT}`;
      if (two) { const cut = { "アメジストの洞窟": 6, "運命のルーレット": 3, "ジャングルの寺院": 6, "繁茂した洞窟": 4 }[nm] ?? Math.ceil(nm.length / 2); x.fillText(nm.slice(0, cut), w / 2, 36); x.fillText(nm.slice(cut), w / 2, 72); } else x.fillText(nm, w / 2, t.cost ? 48 : 84);
      if (t.cost) {
        const off = st.off >= g.round, half = st.half >= g.round, s = off ? "停電中" : yen(own >= 0 ? toll : t.cost[0]);
        x.fillStyle = off ? "#777" : own >= 0 ? "#b3141d" : "#4a4852"; x.font = `900 ${Math.min(54, 250 / (s.length * 0.62))}px ${FONT}`; x.fillText(s, w / 2, 122);
        const tag = [st.festival && "祭り×2", g.expo.tile === i && `花火×${g.expoMult()}`, half && "半額"].filter(Boolean).join(" ");
        if (tag) { x.fillStyle = "#d61f7a"; x.fillRect(0, h - 28, w, 28); x.fillStyle = "#fff"; x.font = `800 22px ${FONT}`; x.fillText(tag, w / 2, h - 13); }
      }
    }
    q.tx.needsUpdate = true;
    const sig = [own, st.b.map(Number).join(""), st.festival, g.expo.tile === i].join("|");
    if (sig === q.sig) return; q.sig = sig;
    if (q.body) { q.g.remove(q.body); q.body.traverse((m) => m.geometry?.dispose()); }
    const b = q.body = new T.Group(), hex = P_HEX[own]; q.g.add(b);
    const put = (list, px, py, pz, s = 1) => { const m = this.mesh(list, hex); m.position.set(px, py, pz); m.scale.setScalar(s); m.userData.i = i; b.add(m); return m; };
    if (c) put(MODELS[t.type], -0.22, 0.03, -0.22);
    else if (!t.cost) put(MODELS[t.type], 0, 0.13, -0.42);
    else if (t.type === "resort") { put(MODELS[i], 0, 0.13, -0.5, 0.9); if (own >= 0) put(MODELS.tent, 0.42, 0.13, -0.12); }
    else if (st.b[4]) { put([[0, 0, 0, 1.1, 0.16, 0.94, "P"], [0, 0.16, 0, 0.96, 0.1, 0.8, "gold"]], 0, 0.13, -0.45); put(MODELS[i], 0, 0.39, -0.45, 1.45); put(MODELS.beacon, 0.42, 0.39, -0.12); }
    else {
      if (own < 0) put(MODELS[i], 0, 0.13, -0.45, 0.85);
      else { put(MODELS.flag, -0.5, 0.13, 0); ["", "house", "tower", "hotel"].forEach((n, k) => n && st.b[k] && put(MODELS[n], [0, -0.38, 0.02, 0.42][k], 0.13, -0.5)); if (!st.b[1] && !st.b[2] && !st.b[3]) put(MODELS[i], 0.05, 0.13, -0.5, 0.7); }
    }
    if (st.festival) put(MODELS.lantern, 0, 0.1, -0.93);
    if (g.expo.tile === i) put(MODELS.rockets, -0.5, 0.13, -0.05);
    if (pop) this.tween(420, (k) => { const e = 1 + Math.sin(k * Math.PI) * 0.25; b.scale.set(1, Math.max(0.05, k < 1 ? e * Math.min(1, k * 2) : 1), 1); });
  }
  setState(g, all = false) {
    this.g = g;
    if (all) { for (const q of this.pieces) this.scene.remove(q); this.pieces = g.players.map((p) => { const m = this.mesh(MODELS[`p${p.i}`], P_HEX[p.i]); m.scale.setScalar(0.82); m.position.copy(spot(p.pos, p.i)); m.visible = !p.out; this.face(m, p.pos); this.scene.add(m); return m; }); for (const q of this.tiles) q.sig = ""; TILES.forEach((_, i) => this.drawTile(i)); }
  }
  face(m, i) { m.rotation.y = Math.PI / 4 - i * Math.PI / 16; }
  // ---- 動き ----
  tween(ms, f) {
    ms /= this.speed;
    return new Promise((res) => {
      const t = { t0: performance.now(), ms, f, end: () => { if (!this.tweens.delete(t)) return; clearTimeout(t.to); f(1); res(); } };
      t.to = setTimeout(t.end, ms + 80); this.tweens.add(t); // 画面が裏でも必ず終わる
    });
  }
  async hop(seat, i, ms = 190) {
    const m = this.pieces[seat], a = m.position.clone(), b = spot(i, seat); this.face(m, i);
    await this.tween(ms, (k) => { m.position.lerpVectors(a, b, k); m.position.y = 0.17 + Math.sin(k * Math.PI) * 0.55; const q = 1 - Math.sin(k * Math.PI * 2) * 0.08; m.scale.set(0.82 * (2 - q), 0.82 * q, 0.82 * (2 - q)); });
  }
  async warp(seat, i) { const m = this.pieces[seat], b = spot(i, seat); await this.tween(260, (k) => m.scale.setScalar(0.82 * (1 - k) + 0.001)); m.position.copy(b); this.face(m, i); await this.tween(260, (k) => m.scale.setScalar(0.82 * k + 0.001)); }
  hide(seat) { const m = this.pieces[seat]; return this.tween(600, (k) => { m.scale.setScalar(0.82 * (1 - k) + 0.001); m.rotation.y += 0.3; if (k === 1) m.visible = false; }); }
  dice() {
    const val = [3, 4, 2, 5, 1, 6], P = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
    const mats = val.map((v) => new T.MeshLambertMaterial({ fog: false, map: tex(canvas(64, 64, (g) => { g.fillStyle = "#fffdf6"; g.fillRect(0, 0, 64, 64); g.strokeStyle = "#d8d2c2"; g.lineWidth = 4; g.strokeRect(2, 2, 60, 60); g.fillStyle = v === 1 ? "#d3262e" : "#24232b"; const s = v === 1 ? 20 : 12; for (const [a, b] of P[v]) g.fillRect(32 + a * 17 - s / 2, 32 + b * 17 - s / 2, s, s); }), true) }));
    this.dies = [0, 1].map(() => { const m = new T.Mesh(new T.BoxGeometry(1, 1, 1), mats); m.visible = false; this.cam.add(m); return m; });
  }
  async roll(d) {
    const X = { 2: 1, 5: -1 }, Y = { 6: 2, 3: -1, 4: 1 }, half = Math.PI / 2, tilt = new T.Quaternion().setFromEuler(new T.Euler(-0.62, 0.3, 0, "XYZ"));
    const a = this.cam.aspect, s = Math.min(0.62, a * 0.62), dirs = this.dies.map(() => new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize());
    const ends = d.map((v) => tilt.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler((X[v] ?? 0) * half, (Y[v] ?? 0) * half, 0))));
    this.dies.forEach((m) => { m.visible = true; m.scale.setScalar(s); });
    await this.tween(850, (k) => this.dies.forEach((m, j) => {
      const e = 1 - (1 - k) ** 3, bx = (j ? 1 : -1) * s * 0.72;
      m.position.set(bx + (1 - e) * (j ? 1.4 : -1.4), -1.4 * (1 - e) + Math.abs(Math.sin(k * Math.PI * 2.5)) * 0.5 * (1 - k), -5);
      m.quaternion.setFromAxisAngle(dirs[j], (1 - e) * 16).multiply(ends[j]);
    }));
    await this.tween(650, () => {});
    this.dies.forEach((m) => { m.visible = false; });
  }
  burst(at, hues, n = 14, up = 2.2) {
    const bits = Array.from({ length: n }, (_, k) => { const m = this.mesh([[0, 0, 0, 0.14, 0.14, 0.14, hues[k % hues.length]]]); m.castShadow = false; m.position.copy(at); this.scene.add(m); const a = Math.random() * 7; return { m, v: new T.Vector3(Math.cos(a) * (0.5 + Math.random()), up * (0.6 + Math.random()), Math.sin(a) * (0.5 + Math.random())) }; });
    return this.tween(900, (k) => { for (const { m, v } of bits) { m.position.set(at.x + v.x * k * 1.6, at.y + v.y * k * 1.6 - 4 * k * k, at.z + v.z * k * 1.6); m.rotation.set(k * 6, k * 5, 0); if (k === 1) { this.scene.remove(m); m.geometry.dispose(); } } });
  }
  burstAt(i, hues, n) { return this.burst(tilePos(i).setY(0.6), hues, n); }
  async coins(from, to) {
    const a = this.pieces[from].position.clone(), b = to == null ? new T.Vector3(0, 0.5, 0) : this.pieces[to].position.clone();
    const ms = Array.from({ length: 8 }, () => { const m = this.mesh([[0, 0, 0, 0.2, 0.06, 0.2, "gold"]]); this.scene.add(m); m.visible = false; return m; });
    await this.tween(800, (k) => ms.forEach((m, j) => { const q = Math.max(0, Math.min(1, k * 1.8 - j * 0.1)); m.visible = q > 0 && q < 1; m.position.lerpVectors(a, b, q); m.position.y += 0.6 + Math.sin(q * Math.PI) * 2.4; m.rotation.x = q * 12; }));
    for (const m of ms) { this.scene.remove(m); m.geometry.dispose(); }
  }
  async party() { for (let k = 0; k < 9; k++) { this.burst(new T.Vector3((Math.random() - 0.5) * 9, 3.5, (Math.random() - 0.5) * 9), ["#ff5a5a", "#ffd23e", "#5ad1ff", "#7be36a", "#ff8ad8"], 26, 1.4); await this.tween(320, () => {}); } }
  // ---- 選べるマスを光らせる ----
  mark(list = [], sel = -1) { this.tiles.forEach((q, i) => { q.glow.visible = list.includes(i); q.sel = i === sel; q.glow.material.color.set(i === sel ? "#ff5a2a" : "#fff27a"); }); this.marked = list.length > 0; }
  // ---- カメラ ----
  follow(i) { this.mode = i; const p = tilePos(i).multiplyScalar(0.93); this.aim(Math.PI / 4 - i * Math.PI / 16, 0.84, 2.9, p.x, p.z); }
  overview() { this.mode = -1; this.aim(Math.PI / 4, 0.92, 9.9, 0, 0); }
  aim(th, el, half, x, z) { const c = this.goal.th; th += Math.round((c - th) / (2 * Math.PI)) * 2 * Math.PI; this.goal = { th, el, half, x, z }; this.moving = 1; }
  setInset(top, bottom, right = 0) { if (this.inset.top === top && this.inset.bottom === bottom && this.inset.right === right) return; this.inset = { top, bottom, right }; this.moving = 1; }
  size() { const w = this.w = this.el.clientWidth || 1, h = this.h = this.el.clientHeight || 1; this.r.setSize(w, h); this.cam.aspect = w / h; this.moving = 1; }
  busy() { return this.tweens.size || this.moving || this.drag; }
  frame(now, dt) {
    for (const t of [...this.tweens]) { const k = (now - t.t0) / t.ms; if (k >= 1) t.end(); else t.f(Math.max(0, k)); }
    const c = this.cur, g = this.goal, a = 1 - Math.exp(-dt * 5.5); let d = 0;
    for (const k in g) { d += Math.abs(g[k] - c[k]); c[k] += (g[k] - c[k]) * a; }
    this.ins ??= { ...this.inset }; for (const k in this.inset) { d += Math.abs(this.inset[k] - this.ins[k]) / 50; this.ins[k] += (this.inset[k] - this.ins[k]) * a; }
    this.moving = d > 0.002;
    const tv = Math.tan(Math.PI / 9), free = Math.max(0.3, (this.h - this.ins.top - this.ins.bottom) / this.h);
    const dist = Math.max(c.half / (tv * this.cam.aspect), c.half * 0.76 / (tv * free));
    this.cam.position.set(c.x + Math.sin(c.th) * Math.cos(c.el) * dist, Math.sin(c.el) * dist, c.z + Math.cos(c.th) * Math.cos(c.el) * dist);
    this.cam.lookAt(c.x, 0, c.z); this.scene.fog.near = dist + 14; this.scene.fog.far = dist + 60;
    this.cam.setViewOffset(this.w, this.h, this.ins.right / 2, (this.ins.bottom - this.ins.top) / 2, this.w, this.h);
    this.water.offset.set(now / 26000 % 1, now / 41000 % 1);
    if (this.marked) for (const q of this.tiles) if (q.glow.visible) q.glow.material.opacity = q.sel ? 0.7 : 0.32 + Math.sin(now / 220) * 0.14;
    if (this.turn != null && this.pieces[this.turn]) { this.arrow ??= this.scene.add(this.mesh([[0, 0, 0, 0.1, 0.1, 0.1, "gold"], [0, 0.1, 0, 0.24, 0.1, 0.24, "gold"], [0, 0.2, 0, 0.38, 0.12, 0.38, "gold"]])) && this.scene.children.at(-1); this.arrow.position.copy(this.pieces[this.turn].position).y += 1.15 + Math.sin(now / 200) * 0.07; this.arrow.rotation.y = now / 500; this.arrow.visible = this.pieces[this.turn].visible; } else if (this.arrow) this.arrow.visible = false;
    this.r.render(this.scene, this.cam);
  }
  input() {
    const el = this.r.domElement, pts = new Map(); let moved = 0, gap = 0; el.style.touchAction = "none";
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const zoom = (k) => { this.goal.half = Math.max(2, Math.min(13, this.goal.half * k)); this.moving = 1; };
    el.addEventListener("pointerdown", (e) => { el.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 1) moved = 0; else { moved = 99; gap = dist(); } this.drag = true; });
    el.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      if (pts.size === 1 && moved > 8) { this.goal.th -= dx * 0.008; this.goal.el = Math.max(0.35, Math.min(1.45, this.goal.el + dy * 0.006)); }
      else if (pts.size === 2) { const d = dist(); if (gap) zoom(gap / d); gap = d; }
    });
    const up = (e) => { if (!pts.delete(e.pointerId)) return; this.drag = pts.size > 0; if (e.type === "pointerup" && moved <= 8) this.tap(e.clientX, e.clientY); };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", (e) => { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * 0.08); }, { passive: false });
  }
  tap(x, y) {
    const b = this.r.domElement.getBoundingClientRect(), rc = new T.Raycaster(); rc.setFromCamera(new T.Vector2((x - b.left) / b.width * 2 - 1, 1 - (y - b.top) / b.height * 2), this.cam);
    const h = rc.intersectObjects(this.tiles.map((q) => q.g), true).find((q) => q.object.userData.i !== undefined); if (h) this.onTile(h.object.userData.i);
  }
}
