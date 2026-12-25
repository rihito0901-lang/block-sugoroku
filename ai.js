// CPUの判断。時間切れや退出時の代打にも使う。
import { TILES, colorTiles } from "./board.js?v=8";

export function decide(g, p, r) {
  const ids = r.options.map((o) => o.id), nums = ids.filter((x) => /^\d+$/.test(x)).map(Number);
  const best = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a));
  const mates = (i) => (TILES[i].color ? colorTiles(TILES[i].color).filter((x) => x !== i && g.same(g.tiles[x].owner, p.i)).length : 0);
  // チーム戦だけ: どちらかのチームが、そこを取れば独占勝ちになる場所。攻めにも守りにも最優先で取る
  const key = (i) => g.teams && g.players.some((x) => g.reach.has(`r${x.i}:${i}`));
  const winning = (i) => g.teams && g.reach.has(`r${g.side(p.i)[0]}:${i}`);
  switch (r.kind) {
    case "roll": return rollChoice(g, p, ids);
    case "useCard": return r.amount >= 150000 || r.amount > p.cash * 0.3 ? "yes" : "no";
    case "guardCard": return "yes";
    case "jail": if (ids.includes("card")) return "card"; return g.round < g.maxRounds * 0.6 && p.cash > 900000 ? "pay" : "roll";
    case "build": {
      if (key(r.i) && g.tiles[r.i].owner < 0 && r.bundles.length) return (r.bundles.find((b) => p.cash - b.cost >= 300000) ?? r.bundles[r.bundles.length - 1]).id;
      const keep = g.round <= 3 ? 250000 : 400000;
      const ok = r.bundles.filter((b) => p.cash - b.cost >= keep);
      return ok.length ? ok[0].id : r.bundles.length && p.cash - r.bundles[r.bundles.length - 1].cost > 150000 ? r.bundles[r.bundles.length - 1].id : "no";
    }
    case "buyout": if (winning(r.i)) return "yes"; return p.cash - r.cost > (mates(r.i) ? 250000 : 600000) && (mates(r.i) || g.rng() < 0.6) ? "yes" : "no";
    case "sell": { const enough = nums.filter((i) => g.sellValue(i) >= r.need); return String(enough.length ? enough[0] : nums[nums.length - 1]); }
    case "bonus": return p.cash > 800000 ? ids[0] : "no";
    case "side": return g.pick(ids);
    case "bonusNext": return g.rng() < 0.5 ? "go" : "take";
    case "expo": case "pickOwn": return nums.length ? String(best(nums, (i) => g.toll(i))) : "no";
    case "take": return String(best(nums, (i) => g.toll(i) + mates(i) * 500000));
    case "give": return String(best(nums, (i) => -g.toll(i) - mates(i) * 500000));
    case "travel": {
      const f = (i) => {
        const t = g.tiles[i], T = TILES[i];
        if (T.cost && t.owner < 0 && key(i) && p.cash >= T.cost[0]) return 5e6;
        if (T.cost && winning(i) && t.owner >= 0 && T.type === "city" && !t.b[4] && p.cash >= g.toll(i) + g.buyoutCost(p, i)) return 9e6;
        if (!T.cost) return T.type === "start" ? 300000 : -1e6;
        if (t.owner >= 0 && !g.same(t.owner, p.i)) return -g.toll(i);
        if (t.owner >= 0) return T.type === "city" && t.b[3] && !t.b[4] && p.cash > T.cost[4] ? 1.5e6 : 0;
        return (p.cash > T.cost[0] * 2 ? 400000 + T.cost[0] : 0) + mates(i) * 800000;
      };
      const b = best(nums, f); return f(b) > 0 ? String(b) : "no";
    }
  }
  return r.fallback ?? ids[ids.length - 1];
}

/** 止まりたい場所に合わせてゲージの強さを選ぶ。3回に1回は適当に振る */
function rollChoice(g, p, ids) {
  const base = ["low", "mid", "high"];
  if (g.rng() < 0.33) return g.pick(base);
  const value = (n) => {
    const i = (p.pos + n) % TILES.length, t = g.tiles[i], T = TILES[i], start = p.pos + n >= TILES.length ? 50000 : 0;
    if (!T.cost) return start + ({ start: 150000, train: 150000, jail: -150000 }[T.type] ?? 30000);
    if (t.owner < 0) return start + (p.cash > T.cost[0] * 2 ? 120000 : 0);
    return start + (g.same(t.owner, p.i) ? 80000 : -g.toll(i));
  };
  const score = (which, odd = -1) => {
    let sum = 0, all = 0;
    for (let n = 2; n <= 12; n++) {
      if (odd >= 0 && n % 2 !== odd) continue;
      const w = (6 - Math.abs(7 - n)) * (which === "mid" ? 1 : which === "low" ? 14 - n : n);
      sum += w * value(n); all += w;
    }
    return sum / all;
  };
  const best = base.reduce((a, b) => (score(b) > score(a) ? b : a));
  if (ids.includes("odd")) for (const [id, o] of [["odd", 1], ["even", 0]]) if (score("mid", Number(o)) > score(best) + 90000) return String(id);
  return best;
}
