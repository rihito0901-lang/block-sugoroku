// ゲームの進行役。端末1台の対戦でも、オンラインの部屋主でも同じものを使う。
// 画面へは「出来事 + その時点の盤面」のJSONだけを渡すので、参加者の端末でも同じ画面処理が動く。
// sync(n): n番目の出来事を、ほかの端末も再生し終わるまで待つ
import { Game } from "./engine.js?v=8";
import { decide } from "./ai.js?v=8";
import { newStats, track } from "./records.js?v=8";

const P_KEYS = ["name", "i", "cash", "pos", "laps", "jail", "travel", "doubles", "out", "doubleToll", "diceX2", "reverse", "cpu", "away", "items", "dice", "char", "option", "card", "parity", "seen", "team"];
export const snap = (g) => ({
  players: g.players.map((p) => Object.fromEntries(P_KEYS.map((k) => [k, p[k]]))),
  items: g.items, tiles: g.tiles, expo: g.expo, round: g.round, maxRounds: g.maxRounds, order: g.order, reach: [...g.reach], turnAt: g.turnAt ?? 0, teams: !!g.teams,
});
/** スナップショットから、金額計算などに使えるGameを作る */
export function revive(s, io = null) {
  const g = new Game({ players: s.players, io, maxRounds: s.maxRounds, items: s.items, teams: s.teams });
  s = structuredClone(s);
  g.players.forEach((p, k) => Object.assign(p, s.players[k]));
  Object.assign(g, { tiles: s.tiles, expo: s.expo, round: s.round, order: s.order, turnAt: s.turnAt, reach: new Set(s.reach) });
  return g;
}

/** チームの呼び名。ウェブ版は席の色と関係なく組めるので、色の名前は使わない。[印, 名前] */
export const TEAM = [["陽", "太陽チーム"], ["月", "月チーム"]];
/** 手番の頭から再開できるGame */
class ResumableGame extends Game {
  sideName(p) { return this.teams ? TEAM[p.team][1] : p.name; }
  async run() {
    if (!this.resuming) return super.run();
    let first = this.turnAt;
    const run = async () => {
      for (; this.round <= this.maxRounds; this.round++) {
        if (first === 0) await this.ev("round");
        for (let k = first; k < this.order.length; k++) if (!this.players[this.order[k]].out) await this.turn(this.players[this.order[k]]);
        first = 0;
      }
      this.round = this.maxRounds;
      this.finish(this.ranking()[0], `${this.maxRounds}ターン終了。総資産1位${this.teams ? "のいるチーム" : ""}`);
    };
    // 終了・中止は例外で抜けてくる(engine.js の GameOver)
    try { await run(); } catch (e) { if (!this.result && !this.aborted) throw e; }
    if (this.result && !this.aborted) await this.io.event(this, { type: "end", ...this.result });
    return this.result;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Session {
  /**
   * show(msg): この端末で再生し、終わったら解決する / send(msg): 他の端末へ送る / save(snapshot|null)
   * remote(p): その席が他の端末の人なら true / limit: 選択の制限時間(秒)。0は無制限
   */
  constructor({ players, rounds, items = true, teams = false, snapshot, show, send = () => {}, save = () => {}, remote = () => false, limit = 0, sync = null }) {
    Object.assign(this, { show, send, save, remote, limit, sync, n: 0, pending: null, seq: 0, last: null });
    const io = { event: (g, e) => this.event(g, e), choose: (g, p, r) => this.choose(g, p, r) };
    if (snapshot) {
      this.game = new ResumableGame({ players: snapshot.players, io, maxRounds: snapshot.maxRounds, items: snapshot.items, teams: snapshot.teams });
      const s = revive(snapshot);
      for (const k of ["players", "tiles", "expo", "round", "order", "turnAt", "reach"]) this.game[k] = s[k];
      this.game.resuming = true;
    } else this.game = new ResumableGame({ players, io, maxRounds: rounds, items, teams });
    // 戦績用の集計は進行役がまとめて数える。gid は同じ試合を二重に記録しないための印
    this.stats = snapshot?.stats ?? newStats(this.game); this.gid = snapshot?.gid ?? Math.random().toString(36).slice(2);
  }
  run() { return this.game.run(); }
  stop() { this.game.abort(); this.pending?.done(null); }
  async event(g, e) {
    if (e.type === "turn") { g.turnAt = g.order.indexOf(e.p.i); this.save({ ...snap(g), stats: structuredClone(this.stats), gid: this.gid }); }
    track(this.stats, e, g);
    if (e.type === "end") this.save(null);
    const msg = { t: "ev", s: snap(g), e: { ...e, p: e.p?.i, o: e.o?.i, to: e.to ? e.to.i : null, from: e.from?.i } };
    if (e.type === "end") { msg.stats = this.stats; msg.gid = this.gid; }
    msg.n = ++this.n; this.last = msg; this.send(msg);
    await this.show(msg); await this.sync?.(msg.n); // 全員の再生がそろってから次へ
  }
  async choose(g, p, r) {
    const auto = () => decide(g, p, r);
    if (p.cpu || p.away) { await sleep(r.kind === "roll" ? 350 : 550); return auto(); }
    const id = ++this.seq;
    const msg = { t: "ask", s: snap(g), id, p: p.i, limit: this.limit, r };
    this.last = msg; this.send(msg);
    return new Promise((res) => {
      let timer;
      const done = (v) => {
        if (this.pending?.id !== id) return;
        clearTimeout(timer); this.pending = null;
        const ok = r.options.some((o) => o.id === v);
        const end = { t: "asked", id, p: p.i }; this.send(end); this.show(end);
        res(ok ? v : auto());
      };
      this.pending = { id, p: p.i, done };
      if (this.limit) timer = setTimeout(() => done(null), (this.limit + (this.remote(p) ? 6 : 1)) * 1000);
      this.show(msg);
    });
  }
  answer(seat, id, v) { if (this.pending && this.pending.id === id && this.pending.p === seat) this.pending.done(v); }
  /** 席の人がいなくなった/戻ってきた。いない間はCPUが代わりに動かす */
  setAway(seat, away) {
    const p = this.game.players[seat]; if (!p || p.cpu) return;
    p.away = away; if (away && this.pending?.p === seat) this.pending.done(null);
  }
}
