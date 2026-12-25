// ルール本体。Minecraft APIに依存しないので、Node上でもそのまま動く。
// 【推測】と書いた箇所は、当時の資料で確認できず補った部分。
import { TILES, N, JAIL, TRAIN, BONUS, ROULETTE, PROPS, COLORS, RESORTS, LINES, colorTiles, COLOR_NAMES, B_NAMES, yen } from "./board.js?v=9";
import { CARDS, gearList } from "./items.js?v=9";

export const START_MONEY = 2000000, SALARY = 300000, JAIL_FEE = 200000, EXPO_FEE = 50000, TRAIN_FEE = 50000;
const RESORT_TOLL = [80000, 160000, 320000];
/**
 * 2対2のチーム戦。team は 0 か 1。players[].team を省くと、席の順に 0,1,0,1 (赤と黄、青と緑)。
 * 資料で確かめたこと:
 *   A = https://namu.wiki/w/모두의마블%20온라인/규칙 (元になったPC版のルール)
 *   B = https://namu.wiki/w/모두의마블%20for%20kakao (韓国のスマホ版、2016年6月の版)
 *   - 相手チームの2人とも破産したら勝ち (B)
 *   - ターン終了時は、総資産が一番多い人のいるチームの勝ち。チームの合計ではない (B)
 *   - 独占は2人の土地を合わせて早くそろう (Aに、2人で同じかたまりを買うので独占勝利が出やすいとある)
 *   - 花火大会(元はオリンピック)は味方の土地でも開ける (A)
 *   - 訪問で通行料が上がる観光地は、味方の訪問も数える (A)
 *   - シールドで味方の土地は守れない (A)
 * 日本版のチーム戦のくわしいルールは見つからなかったので、ほかは【推測】と書いて補った。
 */
export const TEAM_NAMES = ["赤黄チーム", "青緑チーム"];

class GameOver extends Error {}

export class Game {
  /** io.choose(game, player, request) => option id / io.event(game, event) */
  /** players[] の items(4個までの配列) / dice / char / option は items.js の id。items=false なら能力系(持っておけるカードも)はすべて無効 */
  constructor({ players, io, rng = Math.random, maxRounds = 30, items = true, teams = false }) {
    this.items = items; this.teams = teams;
    this.io = io; this.rng = rng; this.maxRounds = maxRounds; this.round = 1;
    this.players = players.map((p, i) => ({ ...p, i, cash: START_MONEY, pos: 0, laps: 0, jail: 0, travel: false, doubles: 0, out: false, doubleToll: false, diceX2: false, reverse: false, seen: {}, card: null, parity: 0 }));
    if (teams) {
      this.players.forEach((p) => { p.team = p.team === undefined ? p.i % 2 : p.team; });
      if ([0, 1].some((t) => this.players.filter((p) => p.team === t).length !== 2) || players.length !== 4) throw new Error("チーム戦は2人ずつの4人で始めてください");
    }
    for (const p of this.players) {
      p.parity = this.sum(p, "parity");
      p.cash = Math.round(START_MONEY * this.mul(p, "startMoney"));
      if (this.sum(p, "startCard")) {
        const all = Object.values(CARDS); let w = this.rng() * all.reduce((a, c) => a + c.weight, 0);
        p.card = (all.find((c) => (w -= c.weight) < 0) ?? all[0]).id;
      }
    }
    this.tiles = TILES.map(() => ({ owner: -1, b: [false, false, false, false, false], visits: 0, festival: false, off: 0, half: 0 }));
    this.expo = { tile: -1, count: 0 };
    this.result = null; this.aborted = false; this.reach = new Set();
  }
  // ---- チーム ----
  /** 同じ側か。引数は players の番号。個人戦では本人だけ */
  same(a, b) { return a === b || (this.teams && a >= 0 && b >= 0 && this.players[a].team === this.players[b].team); }
  /** 味方か(本人は含まない)。引数はプレイヤー */
  ally(a, b) { return a !== b && this.same(a.i, b.i); }
  /** 同じ側の番号の一覧。個人戦では本人だけ */
  side(o) { return this.players.filter((p) => this.same(p.i, o)).map((p) => p.i); }
  /** 独占の表示に使う名前 */
  sideName(p) { return this.teams ? TEAM_NAMES[p.team] : p.name; }
  /** チームの総資産の合計。表示用で、勝敗には使わない */
  teamAssets(t) { return this.players.filter((p) => p.team === t && !p.out).reduce((s, p) => s + this.assets(p), 0); }
  /** 自分の土地。チーム戦では、そのあとに味方の土地も並ぶ */
  usable(p) { return this.side(p.i).sort((a, b) => Number(b === p.i) - Number(a === p.i)).flatMap((o) => this.owned(this.players[o])); }
  // ---- 装備の効果 ----
  /** @returns {any[]} */
  fx(p) { return this.items ? gearList(p).map((x) => x.fx) : []; }
  /** @returns {number} */
  mul(p, key) { return this.fx(p).reduce((v, f) => v * (f[key] ?? 1), 1); }
  /** @returns {number} */
  sum(p, key) { return this.fx(p).reduce((v, f) => v + (f[key] ?? 0), 0); }
  chance01(p, key) { const c = this.sum(p, key); return c > 0 && this.rng() < c; }
  /** 1試合に1回だけ true。効果のない人の乱数は消費しない */
  first(p, key) { return !p.seen[key] && (p.seen[key] = true); }
  /** 効果の発動を知らせる。key はその効果の fx の項目名 */
  used(p, key, text) {
    const x = gearList(p).find((g) => g.fx[key] !== undefined);
    return this.ev("item", { p, item: x === undefined ? null : x.id, name: x?.name ?? "", text });
  }
  // ---- 持っておけるカード ----
  /** 1人1枚。弱いカードを引いたときは、いまのカードを残す */
  async giveCard(p, id) {
    if (!p.card || CARDS[id].rank > CARDS[p.card].rank) p.card = id;
    await this.ev("hold", { p, card: p.card, text: `「${CARDS[p.card].name}」を持っています` });
  }
  async useCard(p, text) {
    const card = p.card; p.card = null;
    await this.ev("guard", { p, card, name: CARDS[card].name, text });
  }
  /** 相手の攻撃カードを防ぐか */
  async guarded(o, title) {
    if (this.chance01(o, "block")) { await this.used(o, "block", `「${title}」を防いだ!`); return true; }
    if (o.card !== "angel" && o.card !== "shield") return false;
    if (o.card === "angel" && await this.ask(o, "guardCard", "天使カード", `「${title}」で攻撃されています。天使で防ぎますか?`, [{ id: "yes", label: "天使で防ぐ" }, { id: "no", label: "使わない" }], { fallback: "yes" }) !== "yes") return false;
    await this.useCard(o, `「${title}」を防いだ!`);
    return true;
  }
  jailFee(p) { return Math.round(JAIL_FEE * this.mul(p, "fee")); }
  expoFee(p) { return Math.round(EXPO_FEE * this.mul(p, "fee")); }
  trainFee(p) { return Math.round(TRAIN_FEE * this.mul(p, "fee")); }
  buyoutCost(p, i) { return Math.round(this.tileValue(i) * 2 * this.mul(p, "buyout")); }
  price(p, i, ks) { return Math.round(ks.reduce((s, k) => s + TILES[i].cost[k], 0) * this.mul(p, "build")); }
  rand(n) { return Math.floor(this.rng() * n); }
  pick(a) { return a[this.rand(a.length)]; }
  shuffle(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = this.rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  alive() { return this.players.filter((p) => !p.out); }
  owned(p) { return PROPS.filter((i) => this.tiles[i].owner === p.i); }
  tileValue(i) { const t = this.tiles[i]; return t.owner < 0 ? 0 : TILES[i].cost.reduce((s, c, k) => s + (t.b[k] ? c : 0), 0); }
  assets(p) { return p.cash + this.owned(p).reduce((s, i) => s + this.tileValue(i), 0); }
  ranking() { return [...this.players].sort((a, b) => a.out - b.out || this.assets(b) - this.assets(a) || b.cash - a.cash || a.i - b.i); }
  hasColor(o, c) { return o >= 0 && colorTiles(c).every((i) => this.same(this.tiles[i].owner, o)); }
  expoMult() { return Math.min(5, 1 + this.expo.count); }
  isLandmark(i) { return this.tiles[i].b[4]; }

  /** 通行料。b を渡すと「その建物構成だったら」の金額になる */
  toll(i, b = null, owner = null) {
    const T = TILES[i], t = this.tiles[i], o = owner ?? t.owner;
    if (o < 0) return 0;
    let v;
    if (T.type === "resort") {
      const n = T.kind === "own" ? RESORTS.filter((r) => TILES[r].kind === "own" && (this.same(this.tiles[r].owner, o) || r === i)).length : Math.max(1, t.visits);
      v = RESORT_TOLL[Math.min(3, n) - 1];
    } else {
      v = T.toll.reduce((s, c, k) => s + ((b ?? t.b)[k] ? c : 0), 0);
      if (this.hasColor(o, T.color)) v *= 2;
    }
    if (t.festival) v *= 2;
    if (this.expo.tile === i) v *= this.expoMult();
    if (t.off >= this.round) return 0;
    if (t.half >= this.round) v /= 2;
    return Math.round(v * this.mul(this.players[o], "tollGet"));
  }

  async ev(type, data = {}) { this.check(); await this.io.event(this, { type, ...data }); this.check(); }
  say(text) { return this.ev("say", { text }); }
  check() { if (this.aborted || this.result) throw new GameOver(); }
  /** 選択。必ず選択肢の中の id を返す */
  async ask(p, kind, title, body, options, extra = {}) {
    this.check();
    const id = await this.io.choose(this, p, { kind, title, body, options, ...extra });
    this.check();
    return options.some((o) => o.id === id) ? id : options[options.length - 1].id;
  }
  finish(p, reason, bonus = 1) { this.result = { winner: p.i, winners: this.side(p.i), team: this.teams ? p.team : null, reason, bonus, ranking: this.ranking().map((x) => x.i) }; throw new GameOver(); }
  abort() { this.aborted = true; }

  async run() {
    try {
      this.order = this.shuffle(this.players.map((p) => p.i));
      if (this.teams) { // 【推測】順番は2つのチームが交互
        const a = this.order.filter((i) => this.same(i, this.order[0])), b = this.order.filter((i) => !a.includes(i));
        this.order = [a[0], b[0], a[1], b[1]];
      }
      for (const i of this.shuffle(PROPS).slice(0, 3)) this.tiles[i].festival = true;
      await this.ev("start", { order: this.order });
      for (this.round = 1; this.round <= this.maxRounds; this.round++) {
        await this.ev("round");
        for (const i of this.order) if (!this.players[i].out) await this.turn(this.players[i]);
      }
      this.round = this.maxRounds;
      const w = this.ranking()[0];
      this.finish(w, `${this.maxRounds}ターン終了。総資産1位${this.teams ? "のいるチーム" : ""}`);
    } catch (e) { if (!(e instanceof GameOver)) throw e; }
    if (this.result && !this.aborted) await this.io.event(this, { type: "end", ...this.result });
    return this.result;
  }

  // ---- 手番 ----
  async turn(p) {
    await this.ev("turn", { p });
    await this.play(p);
  }
  async play(p) {
    p.doubles = 0;
    if (p.jail > 0) { await this.jailTurn(p); return; }
    if (p.travel) {
      p.travel = false;
      if (p.cash >= this.trainFee(p) && await this.travel(p)) return; // 【推測】旅行した手番はサイコロを振らない
    }
    for (;;) {
      const d = await this.roll(p, "サイコロを振る");
      const dbl = d[0] === d[1];
      if (dbl && ++p.doubles >= 3) { await this.say(`§e${p.name}§r は3回連続ダブルで牢屋へ`); await this.goJail(p); return; }
      let n = d[0] + d[1];
      if (p.diceX2) { p.diceX2 = false; n *= 2; await this.say(`出目2倍で ${n}マス 進みます`); }
      if (p.reverse) { p.reverse = false; await this.back(p, n); } else await this.forward(p, n);
      await this.land(p);
      if (!dbl || p.out || p.jail > 0 || p.travel) return; // 【推測】牢屋・トロッコ旅行に止まったらダブルでも終了
      await this.say(`ダブル! §e${p.name}§r はもう一度振れます`);
    }
  }
  async roll(p, title) {
    // 当時のゲージの代わりに、振る強さを3段階で選ぶ。弱いほど小さい目、強いほど大きい目が出やすい。
    let odd = -1, g; // odd: -1=指定なし 0=偶数 1=奇数
    for (;;) {
      const more = p.parity > 0 && odd < 0 ? [{ id: "odd", label: `奇数を狙う (残り${p.parity}回)` }, { id: "even", label: `偶数を狙う (残り${p.parity}回)` }] : [];
      g = await this.ask(p, "roll", title, this.statusText(p) + (odd < 0 ? "" : `\n${odd ? "奇数" : "偶数"}を狙っています`), [
        { id: "low", label: "弱く振る\n(小さい目が出やすい)" }, { id: "mid", label: "ふつうに振る" }, { id: "high", label: "強く振る\n(大きい目が出やすい)" }, ...more], { fallback: "mid" });
      if (g !== "odd" && g !== "even") break;
      odd = g === "odd" ? 1 : 0; p.parity--;
    }
    const die = () => 1 + this.rand(6);
    const two = () => { let e; do e = [die(), die()]; while (odd >= 0 && (e[0] + e[1]) % 2 !== odd); return e; };
    let d = two();
    if (g !== "mid") { // 【推測】2回振って、合計が狙いに近い方を採用
      for (let k = this.chance01(p, "aim") ? 3 : 0; k >= 0; k--) { // 【推測】狙いが強く効くと、さらに3回分から選ぶ
        const e = two(), a = d[0] + d[1], b = e[0] + e[1];
        if (g === "low" ? b < a : b > a) d = e;
      }
    }
    const opening = this.first(p, "roll"), c = opening ? this.sum(p, "firstDouble") : 0;
    const lucky = c > 0 && odd !== 1 && d[0] !== d[1] && this.rng() < c;
    if (lucky) d = [d[0], d[0]];
    await this.ev("dice", { p, d });
    if (lucky) await this.used(p, "firstDouble", "ダブルに変わった!");
    if (opening && this.sum(p, "firstMoney")) {
      const v = Math.round((d[0] + d[1]) * SALARY * this.sum(p, "firstMoney"));
      p.cash += v; await this.used(p, "firstMoney", `${yen(v)} をもらった!`); await this.ev("money", { p });
    }
    if (opening && this.chance01(p, "firstTwice")) { p.diceX2 = true; await this.used(p, "firstTwice", "出目の2倍進む!"); }
    return d;
  }
  statusText(p) {
    return `ターン ${this.round}/${this.maxRounds}  現在地: ${TILES[p.pos].name}\n所持金: ${yen(p.cash)}\n総資産: ${yen(this.assets(p))} (${this.ranking().indexOf(p) + 1}位)`;
  }
  async jailTurn(p) {
    const fee = this.jailFee(p), opts = [{ id: "roll", label: "サイコロを振る (ダブルで脱出)" }];
    if (p.cash >= fee) opts.unshift({ id: "pay", label: `${yen(fee)}払って脱出` });
    if (p.card === "escape") opts.unshift({ id: "card", label: "脱出カードを使う (無料)" });
    const c = await this.ask(p, "jail", "牢屋", `残り ${p.jail} ターン\n所持金: ${yen(p.cash)}`, opts, { fallback: "roll" });
    if (c === "pay") { p.jail = 0; p.cash -= fee; await this.ev("money", { p }); }
    if (c === "card") { p.jail = 0; await this.useCard(p, "牢屋を無料で脱出!"); }
    const free = c !== "roll";
    const d = await this.roll(p, free ? "脱出! サイコロを振る" : "ダブルを狙う");
    const out = free || d[0] === d[1];
    if (out) {
      p.jail = 0;
      await this.say(`§e${p.name}§r は牢屋を脱出`);
      await this.forward(p, d[0] + d[1]); await this.land(p); // 【推測】脱出時のダブルでは振り直しなし
    } else {
      p.jail--;
      await this.say(p.jail ? `脱出失敗。残り ${p.jail} ターン` : `§e${p.name}§r は次のターンから動けます`);
    }
  }

  // ---- 移動 ----
  async forward(p, n, salary = true) {
    const path = [];
    for (let k = 1; k <= n; k++) path.push((p.pos + k) % N);
    if (!path.length) return;
    const passed = path.includes(0);
    p.pos = path[path.length - 1];
    const more = passed && salary && this.first(p, "salary") ? this.sum(p, "firstSalary") : 0;
    const amount = passed && salary ? Math.round(SALARY * (1 + more)) : 0;
    if (passed) p.laps++;
    p.cash += amount;
    await this.ev("move", { p, path, salary: amount }); // 給料の演出はスタートを踏んだ瞬間に出す
    if (amount) await this.ev("salary", { p, amount });
    if (more) await this.used(p, "firstSalary", `最初の給料が ${yen(amount)} に!`);
  }
  async back(p, n) { // 【推測】逆行でスタートを通っても給料なし
    const path = [];
    for (let k = 1; k <= n; k++) path.push((p.pos - k + N * 2) % N);
    p.pos = path[path.length - 1];
    await this.say("ルーレット効果で逆方向に進みます");
    await this.ev("move", { p, path });
  }
  goto(p, to, salary = true) { return this.forward(p, (to - p.pos + N) % N, salary); }
  async goJail(p) { p.pos = JAIL; p.jail = 3; p.doubles = 0; await this.ev("warp", { p }); }

  // ---- 止まったマス ----
  async land(p) {
    const i = p.pos, T = TILES[i];
    await this.ev("land", { p, i });
    await this.stealFrom(p, i);
    switch (T.type) {
      case "start": return this.buildAnywhere(p);
      case "city": case "resort": return this.property(p, i);
      case "bonus": return this.bonus(p);
      case "jail": p.jail = 3; return this.say(`§e${p.name}§r は牢屋に入りました (3ターン)`);
      case "chance": return this.chance(p);
      case "expo": return this.hostExpo(p, false);
      case "train": p.travel = true; return this.say(`§e${p.name}§r は次のターンにトロッコ旅行ができます`);
      case "roulette": return this.roulette(p);
    }
  }

  /** 同じマスにいる相手から所持金の一部を奪う */
  async stealFrom(p, i) {
    const rate = this.sum(p, "steal");
    if (!rate) return;
    for (const o of this.alive()) {
      const v = !this.same(o.i, p.i) && o.pos === i ? Math.floor(o.cash * rate) : 0;
      if (!v) continue;
      o.cash -= v; p.cash += v;
      await this.used(p, "steal", `${o.name} から ${yen(v)} を吸い込んだ!`); await this.ev("money", { p, from: o });
    }
  }

  async property(p, i) {
    const t = this.tiles[i], T = TILES[i];
    if (t.owner >= 0 && t.owner !== p.i && this.same(t.owner, p.i)) { // 【推測】味方の土地は通行料なし。自分のお金で建て増しでき、持ち主は変わらない
      await this.say(`味方の${T.name}。通行料はかかりません`);
      if (T.kind === "visit") { t.visits = Math.min(3, t.visits + 1); await this.ev("tile", { i }); }
      return T.type === "city" ? this.build(p, i) : undefined;
    }
    if (t.owner >= 0 && t.owner !== p.i) {
      const o = this.players[t.owner];
      let amt = this.toll(i);
      if (p.doubleToll && amt > 0) { p.doubleToll = false; amt *= 2; await this.say("ぼったくり料金! 通行料2倍"); }
      amt = Math.round(amt * this.mul(p, "tollPay"));
      if (amt === 0) await this.say(`${T.name}は停電中で通行料なし`);
      else if ((p.card === "angel" || p.card === "coupon") && await this.ask(p, "useCard", `${CARDS[p.card].name}カード`, `${T.name}の通行料 ${yen(amt)} を${p.card === "angel" ? "無料" : "半額"}にしますか?\n所持金: ${yen(p.cash)}`, [{ id: "yes", label: "カードを使う" }, { id: "no", label: "使わずに払う" }], { amount: amt, fallback: "yes" }) === "yes") {
        amt = p.card === "angel" ? 0 : Math.round(amt / 2); await this.useCard(p, amt ? `通行料が半額の ${yen(amt)} に!` : `${T.name}の通行料が無料!`);
      }
      else if (this.sum(p, "firstFree") && this.first(p, "toll") && this.chance01(p, "firstFree")) { amt = 0; await this.used(p, "firstFree", `${T.name}の通行料が無料!`); }
      const ok = amt > 0 ? await this.pay(p, amt, o, `${T.name}の通行料`) : true;
      if (T.kind === "visit") { t.visits = Math.min(3, t.visits + 1); await this.ev("tile", { i }); }
      if (!ok) return;
      return this.offerBuyout(p, i, o);
    }
    if (T.kind === "visit" && t.owner === p.i) { t.visits = Math.min(3, t.visits + 1); await this.ev("tile", { i }); }
    return this.build(p, i);
  }
  async offerBuyout(p, i, o) {
    const t = this.tiles[i], T = TILES[i];
    // 買収: 建設費の2倍。観光地とランドマークは不可
    if (T.type === "resort" || t.b[4] || t.owner !== o.i) return;
    const cost = this.buyoutCost(p, i);
    if (p.cash < cost) return;
    const c = await this.ask(p, "buyout", `${T.name}を買収`, `${o.name} から ${yen(cost)} で買収できます。\n所持金: ${yen(p.cash)}`,
      [{ id: "yes", label: `買収する (${yen(cost)})` }, { id: "no", label: "やめる" }], { i, cost });
    if (c !== "yes") return;
    p.cash -= cost; o.cash += cost; t.owner = p.i;
    await this.ev("buyout", { p, o, i, cost }); await this.ev("tile", { i });
    await this.monopoly(p);
    await this.build(p, i);
  }

  /** 選べる建設の組み合わせ。1周目はビルまで。 */
  bundles(p, i) {
    const T = TILES[i], t = this.tiles[i], out = [];
    const one = (k) => { const cost = this.price(p, i, [k]); return p.cash >= cost ? [{ id: String(k), ks: [k], cost }] : []; };
    if (T.type === "resort") return t.owner < 0 ? one(0) : [];
    if (t.b[4]) return [];
    if (t.b[1] && t.b[2] && t.b[3]) return one(4);
    const free = [1, 2, 3].filter((k) => !t.b[k] && (k < 3 || p.laps >= 1));
    const base = t.owner < 0 ? [0] : [];
    for (let m = 0; m < 1 << free.length; m++) {
      const ks = [...base, ...free.filter((_, q) => m >> q & 1)];
      const cost = this.price(p, i, ks);
      if (ks.length && cost <= p.cash) out.push({ id: ks.join(""), ks, cost });
    }
    return out.sort((a, b) => b.cost - a.cost);
  }
  async build(p, i) {
    const T = TILES[i], t = this.tiles[i], bs = this.bundles(p, i);
    if (!bs.length) { if (t.owner < 0) await this.say(`§e${p.name}§r は資金不足で買えません`); return false; }
    const fresh = t.owner < 0;
    const options = bs.map((b) => {
      const nb = t.b.map((x, k) => x || b.ks.includes(k));
      return { id: b.id, label: `${b.ks.map((k) => B_NAMES[k]).join("+")}\n${yen(b.cost)} (通行料 ${yen(this.toll(i, nb, fresh ? p.i : t.owner))})` };
    });
    options.push({ id: "no", label: "何もしない" });
    const note = T.type === "city" && p.laps < 1 ? "\n(ホテルは2周目から)" : "";
    const c = await this.ask(p, "build", fresh ? `${T.name}を購入` : `${T.name}に建設`, `所持金: ${yen(p.cash)}${note}`, options, { i, bundles: bs });
    const b = bs.find((x) => x.id === c);
    if (!b) return false;
    p.cash -= b.cost; if (fresh) t.owner = p.i;
    if (fresh && T.kind === "visit") t.visits = 1;
    for (const k of b.ks) t.b[k] = true;
    await this.ev("build", { p, i, ks: b.ks, cost: b.cost }); await this.ev("tile", { i });
    if (T.kind === "own") for (const r of RESORTS) if (r !== i) await this.ev("tile", { i: r, quiet: true });
    await this.monopoly(p);
    return true;
  }
  async buildAnywhere(p) {
    const list = this.usable(p).filter((i) => TILES[i].type === "city" && this.bundles(p, i).length); // 【推測】チーム戦では味方の都市にも建てられる
    if (!list.length) return;
    const c = await this.ask(p, "pickOwn", "スタート到着ボーナス", `${this.teams ? "自分か味方" : "自分"}の都市を1つ選んで建設できます`, [
      ...list.map((i) => ({ id: String(i), label: `${TILES[i].name}\n通行料 ${yen(this.toll(i))}` })), { id: "no", label: "やめる" }]);
    if (c !== "no") await this.build(p, Number(c));
  }

  // ---- 独占 ----
  winsBy(o) {
    const own = (l) => l.every((i) => this.same(this.tiles[i].owner, o)); // チーム戦では2人の土地を合わせて数える
    if (own(RESORTS)) return ["観光地独占", 5];
    if (LINES.some(own)) return ["ライン独占", 3];
    if (COLORS.filter((c) => this.hasColor(o, c)).length >= 3) return ["トリプル独占", 2];
    return null;
  }
  /** 終盤か、誰かが独占まであと1マスか。BGMの切り替えに使う */
  tension() {
    if (this.round > this.maxRounds - 3) return true;
    return [...this.reach].some((k) => {
      const m = /^r(\d+):(\d+)$/.exec(k); if (!m) return false;
      const o = Number(m[1]), i = Number(m[2]), t = this.tiles[i], was = t.owner;
      if (this.side(o).every((k) => this.players[k].out) || this.same(was, o) || (was >= 0 && (this.isLandmark(i) || TILES[i].type === "resort"))) return false;
      t.owner = o; const near = !!this.winsBy(o); t.owner = was;
      return near;
    });
  }
  async monopoly(p) {
    const w = this.winsBy(p.i);
    if (w) this.finish(p, w[0], w[1]);
    const lead = this.side(p.i)[0]; // 警告の記録はチームで1つ
    for (const c of COLORS) {
      const key = `c${c}${lead}`;
      if (this.hasColor(p.i, c)) {
        if (!this.reach.has(key)) { this.reach.add(key); await this.say(`§b${this.sideName(p)} が${COLOR_NAMES[c]}をカラー独占! 通行料2倍`); for (const i of colorTiles(c)) await this.ev("tile", { i, quiet: true, raise: true }); }
      } else this.reach.delete(key);
    }
    // あと1マスで勝ちになるとき警告
    for (const i of PROPS) {
      const s = this.tiles[i].owner;
      if (this.same(s, p.i) || (s >= 0 && this.isLandmark(i)) || (s >= 0 && TILES[i].type === "resort")) continue;
      this.tiles[i].owner = p.i; const x = this.winsBy(p.i); this.tiles[i].owner = s;
      const key = `r${lead}:${i}`;
      if (x && !this.reach.has(key)) { 
        this.reach.add(key); await this.ev("reach", { p, i, name: x[0] });
      }
      else if (!x) this.reach.delete(key);
    }
  }

  // ---- 支払いと破産 ----
  sellValue(i) { return Math.round(this.tileValue(i) / 2); } // 【推測】売却額は建設費の半額
  async release(i) {
    const t = this.tiles[i];
    t.owner = -1; t.b = [false, false, false, false, false]; t.visits = 0; t.off = 0; t.half = 0;
    if (this.expo.tile === i) this.expo.tile = -1;
    await this.ev("tile", { i });
  }
  /** true=支払えた / false=破産した */
  async pay(p, amount, to, why) {
    amount = Math.round(amount);
    const total = p.cash + this.owned(p).reduce((s, i) => s + this.sellValue(i), 0);
    if (total < amount) {
      await this.ev("pay", { p, to, amount, got: total, why });
      if (to) to.cash += total;
      p.cash = 0; await this.bankrupt(p); return false;
    }
    while (p.cash < amount) {
      const list = this.owned(p).sort((a, b) => this.sellValue(a) - this.sellValue(b));
      const c = await this.ask(p, "sell", "お金が足りません", `${why}: ${yen(amount)}\n所持金: ${yen(p.cash)}\nあと ${yen(amount - p.cash)} 必要です。売る場所を選んでください`,
        list.map((i) => ({ id: String(i), label: `${TILES[i].name}を売る\n+${yen(this.sellValue(i))}` })), { need: amount - p.cash });
      const i = Number(c), v = this.sellValue(i);
      p.cash += v; await this.release(i);
      await this.say(`§e${p.name}§r は${TILES[i].name}を ${yen(v)} で売却`);
    }
    p.cash -= amount; if (to) to.cash += amount;
    await this.ev("pay", { p, to, amount, got: amount, why });
    return true;
  }
  async bankrupt(p) {
    p.out = true; p.jail = 0; p.travel = false;
    for (const i of this.owned(p)) await this.release(i); // 【推測】破産者の土地は空き地に戻る
    await this.ev("bankrupt", { p });
    const a = this.alive();
    if (a.every((x) => this.same(x.i, a[0].i))) this.finish(a[0], this.teams ? "相手チームが全員破産" : "他の全員が破産");
  }

  // ---- 特殊マス ----
  async bonus(p) {
    const opts = [100000, 200000, 300000].filter((s) => s <= p.cash).map((s) => ({ id: String(s), label: `${yen(s)} を賭ける` }));
    if (!opts.length) return this.say("賭け金が足りません");
    const c = await this.ask(p, "bonus", "的当て小屋", "的が出るのは右か左か。当たると賭け金が2倍。最大3回まで挑戦できます", [...opts, { id: "no", label: "遊ばない" }]);
    if (c === "no") return;
    p.cash -= Number(c); let pot = Number(c);
    for (let k = 1; k <= 3; k++) {
      const s = await this.ask(p, "side", `的当て小屋 ${k}回目`, `当たれば ${yen(pot * 2)}`, [{ id: "L", label: "左" }, { id: "R", label: "右" }], { fallback: "L" });
      const hit = this.pick(["L", "R"]) === s, lucky = !hit && this.chance01(p, "bonusWin");
      if (lucky) await this.used(p, "bonusWin", "外れが当たりに変わった!");
      if (!hit && !lucky) { await this.ev("bonus", { p, win: false, amount: 0 }); return; }
      pot *= 2; await this.ev("bonus", { p, win: true, amount: pot });
      if (k < 3 && await this.ask(p, "bonusNext", "成功!", `いま受け取れば ${yen(pot)}`, [{ id: "go", label: "続ける" }, { id: "take", label: "受け取る" }]) === "take") break;
    }
    p.cash += pot; await this.ev("money", { p });
  }
  async hostExpo(p, free) {
    const list = this.usable(p);
    if (!list.length) return this.say("都市がないので花火大会は開けません");
    const fee = free ? 0 : this.expoFee(p);
    if (p.cash < fee) return this.say("開催費用が足りません");
    const next = Math.min(5, 2 + this.expo.count);
    const c = await this.ask(p, "expo", "花火大会", `選んだ場所の通行料が ${next}倍 になります${fee ? `\n開催費用: ${yen(fee)}` : ""}`,
      [...list.map((i) => ({ id: String(i), label: `${TILES[i].name}\nいま ${yen(this.toll(i))}` })), { id: "no", label: "開催しない" }]);
    if (c === "no") return;
    p.cash -= fee;
    const old = this.expo.tile; this.expo = { tile: Number(c), count: this.expo.count + 1 };
    if (old >= 0) await this.ev("tile", { i: old, quiet: true });
    await this.ev("expo", { p, i: this.expo.tile, mult: this.expoMult() });
    await this.ev("tile", { i: this.expo.tile });
  }
  async travel(p) {
    const fee = this.trainFee(p);
    const c = await this.ask(p, "travel", "トロッコ旅行", `${yen(fee)}で好きなマスへ行けます\n所持金: ${yen(p.cash)}`,
      [{ id: "no", label: "行かずにサイコロを振る" }, ...TILES.map((T, i) => ({ id: String(i), label: T.name + this.tag(i) })).filter((o) => Number(o.id) !== TRAIN)], { fallback: "no" });
    if (c === "no") return false;
    p.cash -= fee; await this.goto(p, Number(c)); await this.land(p);
    return true;
  }
  tag(i) { const t = this.tiles[i]; return !TILES[i].cost ? "" : t.owner < 0 ? "\n空き地" : `\n${this.players[t.owner].name} / ${yen(this.toll(i))}`; }

  async roulette(p) {
    const effects = [["x2", "次のサイコロの出目が2倍"], ["rev", "次は逆方向に進む"], ["train", "トロッコ旅行マスへ"], ["off", "一番高い都市が停電"], ["start", "スタートへ移動"]];
    const targets = [["all", "全員"], ["others", "止まった人以外"], ["last", "最下位"], ["first", "1位"], ["me", "止まった人"]];
    const e = this.pick(effects), g = this.pick(targets);
    const rank = this.ranking().filter((x) => !x.out);
    const who = { all: this.alive(), others: this.alive().filter((x) => x !== p), last: [rank[rank.length - 1]], first: [rank[0]], me: [p] }[g[0]];
    await this.ev("card", { p, title: "運命のルーレット", text: `${g[1]}: ${e[1]}`, tone: 1 });
    for (const x of who) {
      if (x.out) continue;
      if (e[0] === "off") {
        const l = this.owned(x).sort((a, b) => this.toll(b) - this.toll(a));
        if (l.length) await this.blackout(l[0], "off");
      } else if (x.jail > 0) continue; // 【推測】牢屋にいる人は移動系の対象外
      else if (e[0] === "x2") x.diceX2 = true;
      else if (e[0] === "rev") x.reverse = true;
      else if (e[0] === "train") { await this.goto(x, TRAIN); x.travel = true; }
      else { await this.goto(x, 0); if (x === p) await this.buildAnywhere(x); }
    }
  }
  async blackout(i, kind) {
    this.tiles[i][kind] = this.round + 4; // このターンを含めて5ターン
    await this.say(`${TILES[i].name}の通行料が5ターンの間 ${kind === "off" ? "0" : "半額"}`);
    await this.ev("tile", { i });
  }

  // ---- チャンス(持ち運ぶカードは入れず、その場で効果が出るものだけ) ----
  async chance(p) {
    const mine = () => this.owned(p).filter((i) => TILES[i].type === "city" && !this.tiles[i].b[4]);
    const theirs = () => PROPS.filter((i) => { const t = this.tiles[i]; return t.owner >= 0 && !this.same(t.owner, p.i) && TILES[i].type === "city" && !t.b[4]; });
    const choose = (title, body, list, kind) => this.ask(p, kind, title, body, list.map((i) => ({ id: String(i), label: TILES[i].name + this.tag(i) }))).then((x) => Number(x));
    const cards = [
      ["トロッコ旅行の招待状", "トロッコ旅行マスへ移動。次のターンに旅行できます", true, async () => { await this.goto(p, TRAIN); p.travel = true; }],
      ["都市交換", "自分の都市と相手の都市を交換", mine().length && theirs().length, async () => {
        const a = await choose("都市交換", "渡す都市を選んでください", mine(), "give"), b = await choose("都市交換", "もらう都市を選んでください", theirs(), "take");
        const o = this.players[this.tiles[b].owner];
        if (await this.guarded(o, "都市交換")) return;
        this.tiles[a].owner = o.i; this.tiles[b].owner = p.i;
        await this.say(`${TILES[a].name} と ${TILES[b].name} を交換`); await this.ev("tile", { i: a }); await this.ev("tile", { i: b });
        await this.monopoly(p); await this.monopoly(o);
      }],
      ["強制売却", "相手の都市を1つ売却させる", theirs().length, async () => {
        const i = await choose("強制売却", "売却させる都市を選んでください", theirs(), "take"), o = this.players[this.tiles[i].owner];
        if (await this.guarded(o, "強制売却")) return;
        o.cash += this.sellValue(i); await this.release(i); await this.say(`${o.name}の${TILES[i].name}が売却されました`);
      }],
      ["ウィザー襲来", "相手の都市の一番高い建物を壊す", theirs().some((i) => this.tiles[i].b.slice(1).some(Boolean)), async () => {
        const i = await choose("ウィザー襲来", "攻撃する都市を選んでください", theirs().filter((x) => this.tiles[x].b.slice(1).some(Boolean)), "take");
        if (!await this.guarded(this.players[this.tiles[i].owner], "ウィザー襲来")) await this.destroy(i);
      }],
      ["スタートへ移動", "スタートへ進み、給料と建設ボーナス", true, async () => { await this.goto(p, 0); await this.buildAnywhere(p); }],
      ["的当て小屋へ移動", "的当て小屋で遊べます", true, async () => { await this.goto(p, BONUS); await this.bonus(p); }],
      ["花火大会を開催", `好きな${this.teams ? "自分か味方" : "自分"}の都市で無料開催`, this.usable(p).length, () => this.hostExpo(p, true)],
      ["停電", "相手の都市の通行料が5ターン0", theirs().length, async () => {
        const i = await choose("停電", "対象を選んでください", theirs(), "take");
        if (!await this.guarded(this.players[this.tiles[i].owner], "停電")) await this.blackout(i, "off");
      }],
      ["砂嵐", "相手の都市の通行料が5ターン半額", theirs().length, async () => {
        const i = await choose("砂嵐", "対象を選んでください", theirs(), "take");
        if (!await this.guarded(this.players[this.tiles[i].owner], "砂嵐")) await this.blackout(i, "half");
      }],
      ["地震", "どこかの都市の建物が1つ壊れる", this.quakeList().length, () => this.destroy(this.pick(this.quakeList()))],
      ["都市寄付", "自分の都市を1つ相手に渡す", mine().length && this.alive().some((x) => !this.same(x.i, p.i)), async () => {
        const i = await choose("都市寄付", "寄付する都市を選んでください", mine(), "give");
        const o = this.alive().filter((x) => !this.same(x.i, p.i)).sort((a, b) => this.assets(a) - this.assets(b))[0]; // 【推測】総資産が一番少ない相手へ
        this.tiles[i].owner = o.i; await this.say(`${TILES[i].name}を${o.name}に寄付`); await this.ev("tile", { i }); await this.monopoly(o);
      }],
      ["募金", "全員が最下位の人に10万払う", true, async () => {
        const r = this.ranking().filter((x) => !x.out), last = r[r.length - 1];
        for (const x of this.alive()) if (x !== last && !x.out) await this.pay(x, 100000, last, "募金");
      }],
      ["牢屋行き", "牢屋へ移動", true, () => this.goJail(p)],
      ["強制収用", "持っている都市の価値の10%を払う", this.owned(p).length, () => this.pay(p, this.owned(p).reduce((s, i) => s + this.tileValue(i), 0) * 0.1 * this.mul(p, "fee"), null, "税金")],
      ["花火大会を見物", "開催中の場所へ移動", this.expo.tile >= 0 && this.expo.tile !== p.pos, async () => { await this.goto(p, this.expo.tile); await this.land(p); }],
      ["ぼったくり料金", "次に払う通行料が2倍", true, async () => { p.doubleToll = true; }],
      ["運命のルーレットへ", "運命のルーレットへ移動", true, async () => { await this.goto(p, ROULETTE); await this.roulette(p); }],
      ["天使", "通行料の無料か、攻撃の防御に1回使えます", this.items, () => this.giveCard(p, "angel")],
      ["割引クーポン", "通行料を1回だけ半額にできます", this.items, () => this.giveCard(p, "coupon")],
      ["シールド", "相手のカード攻撃を1回防ぎます", this.items, () => this.giveCard(p, "shield")],
      ["脱出", "牢屋から1回だけ無料で出られます", this.items, () => this.giveCard(p, "escape")],
    ].filter((c) => c[2]);
    // 0=うれしい 1=ふつう 2=罰
    /** @type {any[]} */ const good = ["天使", "割引クーポン", "トロッコ旅行の招待状", "ウィザー襲来", "都市交換"];
    let c = this.pick(cards); // 【推測】出る確率はすべて同じ
    const opening = this.first(p, "chance"), invite = opening && this.chance01(p, "firstTrain"), lucky = !invite && opening && this.chance01(p, "firstGold"), gold = !invite && (lucky || this.chance01(p, "gold"));
    if (invite) { c = cards[0]; await this.used(p, "firstTrain", "招待状を引き当てた!"); }
    if (gold) { c = this.pick(cards.filter((x) => good.includes(x[0]))); await this.used(p, lucky ? "firstGold" : "gold", "良いカードを引き当てた!"); }
    const tone = good.includes(c[0]) ? 0 : ["都市寄付", "募金", "牢屋行き", "強制収用", "花火大会を見物", "ぼったくり料金", "運命のルーレットへ"].includes(c[0]) ? 2 : 1;
    await this.ev("card", { p, title: c[0], text: c[1], tone });
    await c[3]();
  }
  quakeList() { return PROPS.filter((i) => TILES[i].type === "city" && !this.tiles[i].b[4] && this.tiles[i].b.slice(1).some(Boolean)); }
  async destroy(i) {
    const t = this.tiles[i], k = [3, 2, 1].find((x) => t.b[x]);
    t.b[k] = false; await this.say(`${TILES[i].name}の${B_NAMES[k]}が壊れました`); await this.ev("tile", { i });
  }
}
