// 端末どうしを直接つなぐ通信。最初の引き合わせだけ PeerJS の無料サーバーを使う。
// 開発時は window.PEER_OPTIONS で引き合わせサーバーを差し替えられる。
const PREFIX = "blocksugo-v1-";
const opts = () => ({ debug: 0, ...(window.PEER_OPTIONS ?? {}) });

let loading;
function lib() {
  if (window.Peer) return Promise.resolve();
  return loading ??= new Promise((ok, ng) => {
    const s = document.createElement("script"); s.src = "lib/peerjs.min.js";
    s.onload = ok; s.onerror = () => { loading = null; ng(new Error("lib")); }; document.head.append(s);
  });
}
/** 合言葉 → 部屋ID。日本語も使えるよう、文字列からハッシュを作る */
export function roomId(word) {
  const s = word.normalize("NFKC").trim().toLowerCase();
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (const ch of s) { const c = ch.codePointAt(0); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return PREFIX + (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0");
}
export const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(36).padStart(2, "0")).join("");

const BEAT = 3000, DEAD = 12000;

/** 部屋主。on: { state(text), message(conn,msg), gone(conn), fail(text) } */
export class Host {
  constructor(word, token, on) { this.word = word; this.token = token; this.on = on; this.conns = new Set(); this.closed = false; this.start(); }
  async start() {
    try { await lib(); } catch { return this.on.fail("通信の部品を読み込めませんでした。電波を確認して、もう一度開いてください"); }
    if (this.closed) return;
    this.open();
    this.timer = setInterval(() => this.beat(), BEAT);
    this.vis = () => { if (!document.hidden) this.wake(); };
    document.addEventListener("visibilitychange", this.vis); addEventListener("online", this.vis);
  }
  open() {
    clearTimeout(this.again);
    const p = this.peer = new window.Peer(roomId(this.word), { ...opts(), token: this.token });
    p.on("open", () => { this.ready = true; this.on.state("open"); });
    p.on("connection", (c) => this.accept(c));
    p.on("disconnected", () => { if (!this.closed && this.peer === p) { this.on.state("lost"); this.retry(p); } });
    p.on("error", (e) => {
      if (this.closed || this.peer !== p) return;
      if (e.type === "unavailable-id") {
        // 自分の古い接続が残っているだけのこともあるので、一度つながった部屋なら待ってやり直す
        if (this.ready || this.reclaim) { this.on.state("lost"); this.again = setTimeout(() => { p.destroy(); this.open(); }, 5000); }
        else { this.close(); this.on.fail("その合言葉はいま使われています。別の合言葉にしてください"); }
      } else if (e.type === "browser-incompatible") { this.close(); this.on.fail("このブラウザでは通信できません。SafariかChromeで開いてください"); }
      else if (["network", "server-error", "socket-error", "socket-closed"].includes(e.type)) { this.on.state("lost"); this.retry(p); }
    });
  }
  retry(p) {
    clearTimeout(this.again);
    this.again = setTimeout(() => {
      if (this.closed || this.peer !== p) return;
      if (p.destroyed) this.open(); else if (p.disconnected) { try { p.reconnect(); } catch { p.destroy(); this.open(); } }
    }, 2500);
  }
  wake() { if (this.peer && (this.peer.disconnected || this.peer.destroyed)) this.retry(this.peer); }
  accept(c) {
    c.seen = Date.now(); this.conns.add(c);
    c.on("data", (m) => { c.seen = Date.now(); if (m?.t === "ping") { this.to(c, { t: "pong" }); return; } if (m && typeof m === "object") this.on.message(c, m); });
    c.on("close", () => this.drop(c)); c.on("error", () => this.drop(c));
  }
  drop(c) { if (!this.conns.delete(c)) return; try { c.close(); } catch { /* 切断済み */ } this.on.gone(c); }
  beat() {
    const now = Date.now();
    // 自分が裏に回っていた間の無通信は、相手のせいにしない
    if (now - (this.lastBeat ?? now) > BEAT * 3) for (const c of this.conns) c.seen = now;
    this.lastBeat = now;
    for (const c of [...this.conns]) if (now - c.seen > DEAD) this.drop(c);
  }
  to(c, m) { try { if (c.open) c.send(m); } catch { /* 次の生存確認で切る */ } }
  all(m) { for (const c of this.conns) if (c.joined) this.to(c, m); }
  close() {
    this.closed = true; clearInterval(this.timer); clearTimeout(this.again);
    document.removeEventListener("visibilitychange", this.vis); removeEventListener("online", this.vis);
    const p = this.peer; setTimeout(() => p?.destroy(), 200);
  }
}

/** 参加者。切れたら自動でつなぎ直す。on: { state(text), message(msg), fail(text) } */
export class Guest {
  constructor(word, hello, on) { this.word = word; this.hello = hello; this.on = on; this.closed = false; this.tries = 0; this.start(); }
  async start() {
    try { await lib(); } catch { return this.on.fail("通信の部品を読み込めませんでした。電波を確認して、もう一度開いてください"); }
    if (this.closed) return;
    this.connect();
    this.timer = setInterval(() => {
      if (!this.conn?.open) return;
      const now = Date.now();
      if (now - this.lastTick > BEAT * 3) this.seen = now; this.lastTick = now;
      if (now - this.seen > DEAD) return this.lost();
      try { this.conn.send({ t: "ping" }); } catch { this.lost(); }
    }, BEAT);
    this.vis = () => { if (!document.hidden && !this.conn?.open) this.lost(300); };
    document.addEventListener("visibilitychange", this.vis); addEventListener("online", this.vis);
  }
  connect() {
    if (this.closed) return;
    clearTimeout(this.again); clearTimeout(this.giveUp);
    this.peer?.destroy(); this.tries++;
    const p = this.peer = new window.Peer(opts());
    const mine = () => !this.closed && this.peer === p;
    this.giveUp = setTimeout(() => { if (mine() && !this.conn?.open) this.lost(); }, 15000);
    p.on("error", (e) => {
      if (!mine()) return;
      if (e.type === "browser-incompatible") { this.close(); return this.on.fail("このブラウザでは通信できません。SafariかChromeで開いてください"); }
      this.missing = e.type === "peer-unavailable";
      if (!this.conn?.open) this.lost();
    });
    p.on("open", () => {
      if (!mine()) return;
      const c = this.conn = p.connect(roomId(this.word), { reliable: true, serialization: "json" });
      c.on("open", () => { if (!mine()) return; clearTimeout(this.giveUp); this.tries = 0; this.missing = false; this.seen = this.lastTick = Date.now(); c.send({ t: "hello", ...this.hello }); this.on.state("open"); });
      c.on("data", (m) => { if (!mine()) return; this.seen = Date.now(); if (m && m.t !== "pong") this.on.message(m); });
      c.on("close", () => { if (mine()) this.lost(); });
    });
  }
  lost(ms = 2500) {
    if (this.closed) return;
    this.conn = null; clearTimeout(this.giveUp);
    this.on.state(this.missing ? "missing" : "lost", this.tries);
    clearTimeout(this.again); this.again = setTimeout(() => this.connect(), ms);
  }
  send(m) { try { if (this.conn?.open) this.conn.send(m); } catch { this.lost(); } }
  close() {
    this.closed = true; clearInterval(this.timer); clearTimeout(this.again); clearTimeout(this.giveUp);
    document.removeEventListener("visibilitychange", this.vis); removeEventListener("online", this.vis);
    const p = this.peer; setTimeout(() => p?.destroy(), 200);
  }
}
