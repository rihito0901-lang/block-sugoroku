// CPUの判断。時間切れや退出時の代打にも使う。
import { TILES, colorTiles } from "./board.js?v=2";

export function decide(g, p, r) {
  const ids = r.options.map((o) => o.id), nums = ids.filter((x) => /^\d+$/.test(x)).map(Number);
  const best = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a));
  const mates = (i) => (TILES[i].color ? colorTiles(TILES[i].color).filter((x) => x !== i && g.tiles[x].owner === p.i).length : 0);
  switch (r.kind) {
    case "roll": return g.pick(ids);
    case "jail": return g.round < g.maxRounds * 0.6 && p.cash > 900000 ? "pay" : "roll";
    case "build": {
      const keep = g.round <= 3 ? 250000 : 400000;
      const ok = r.bundles.filter((b) => p.cash - b.cost >= keep);
      return ok.length ? ok[0].id : r.bundles.length && p.cash - r.bundles[r.bundles.length - 1].cost > 150000 ? r.bundles[r.bundles.length - 1].id : "no";
    }
    case "buyout": return p.cash - r.cost > (mates(r.i) ? 250000 : 600000) && (mates(r.i) || g.rng() < 0.6) ? "yes" : "no";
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
        if (!T.cost) return T.type === "start" ? 300000 : -1e6;
        if (t.owner >= 0 && t.owner !== p.i) return -g.toll(i);
        if (t.owner === p.i) return T.type === "city" && t.b[3] && !t.b[4] && p.cash > T.cost[4] ? 1.5e6 : 0;
        return (p.cash > T.cost[0] * 2 ? 400000 + T.cost[0] : 0) + mates(i) * 800000;
      };
      const b = best(nums, f); return f(b) > 0 ? String(b) : "no";
    }
  }
  return r.fallback ?? ids[ids.length - 1];
}
