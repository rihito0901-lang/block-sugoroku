// 盤面データ。価格と通行料は当時の攻略記事(日本マップ・200万スタート)の値で、並びも日本マップと同じ。名前だけマイクラ風。単位は円ではなくゲーム内マネー。
const M = 10000;
const city = (name, color, deed, a, b, h, l) => ({ type: "city", name, color, cost: [deed[0] * M, a[0] * M, b[0] * M, h[0] * M, l[0] * M], toll: [deed[1] * M, a[1] * M, b[1] * M, h[1] * M, l[1] * M] });
const resort = (name, kind) => ({ type: "resort", name, kind, cost: [10 * M] });
const sp = (type, name) => ({ type, name });

export const TILES = [
  sp("start", "スタート"),
  city("草原の村", "lime", [2, 0.2], [1, 0.6], [3, 2], [5, 5], [5, 25.6]),
  sp("bonus", "的当て小屋"),
  city("ヒマワリ平原", "lime", [2.6, 0.2], [1, 0.8], [3, 2.2], [5, 6], [5, 25]),
  resort("繁茂した洞窟", "own"),
  city("森の村", "green", [4.8, 0.6], [2, 1.8], [6, 4.6], [10, 12], [10, 45]),
  city("シラカバの森", "green", [4.8, 0.6], [2, 1.8], [6, 4.6], [10, 12], [10, 45]),
  city("ジャングル", "green", [5.4, 0.8], [2, 2], [6, 4.8], [10, 12.4], [10, 45]),
  sp("jail", "襲撃者の牢屋"),
  resort("砂漠の寺院", "visit"),
  city("雪原の村", "light_blue", [7.2, 1.4], [3, 3.2], [9, 8.4], [15, 22], [15, 60]),
  city("氷樹の林", "light_blue", [7.2, 1.4], [3, 3.2], [9, 8.4], [15, 22], [15, 60]),
  sp("chance", "チャンス"),
  city("サンゴの海", "blue", [9.4, 2], [4, 4.6], [12, 11.4], [20, 27], [20, 70]),
  resort("鍾乳洞", "own"),
  city("海底神殿", "blue", [10, 2.4], [4, 4.8], [12, 11.8], [20, 28], [20, 70]),
  sp("expo", "花火大会"),
  city("サクラの林", "magenta", [11.8, 3.2], [5, 7], [15, 16.8], [25, 38], [25, 75]),
  resort("アメジストの洞窟", "own"),
  city("キノコ島", "magenta", [12.4, 3.4], [5, 7.4], [15, 17.2], [25, 39], [25, 75]),
  sp("chance", "チャンス"),
  city("真紅の森", "red", [14, 4.4], [6, 8.6], [18, 20], [30, 46], [30, 75]),
  city("歪んだ森", "red", [14.6, 4.8], [6, 9.2], [18, 22], [30, 47], [30, 75]),
  city("ネザー要塞", "red", [14.6, 4.8], [6, 9.2], [18, 22], [30, 47], [30, 75]),
  sp("train", "トロッコ旅行"),
  resort("ジャングルの寺院", "visit"),
  city("砂漠の村", "orange", [16.4, 5.6], [7, 12.4], [21, 28], [35, 60], [35, 70]),
  city("荒野(メサ)", "orange", [17, 6], [7, 13], [21, 29], [35, 62], [35, 70]),
  sp("chance", "チャンス"),
  city("コーラスの森", "purple", [19.2, 7.2], [8, 14.8], [24, 32], [40, 68], [40, 60]),
  sp("roulette", "運命のルーレット"),
  city("エンドシティ", "purple", [20, 8], [8, 16], [24, 34], [40, 70], [40, 60]),
];
// 小数計算の誤差を消す
for (const t of TILES) { if (t.cost) t.cost = t.cost.map(Math.round); if (t.toll) t.toll = t.toll.map(Math.round); }

export const N = TILES.length;
export const JAIL = TILES.findIndex((t) => t.type === "jail");
export const TRAIN = TILES.findIndex((t) => t.type === "train");
export const BONUS = TILES.findIndex((t) => t.type === "bonus");
export const ROULETTE = TILES.findIndex((t) => t.type === "roulette");
export const PROPS = TILES.map((t, i) => (t.cost ? i : -1)).filter((i) => i >= 0);
export const COLORS = [...new Set(TILES.filter((t) => t.color).map((t) => t.color))];
export const RESORTS = PROPS.filter((i) => TILES[i].type === "resort");
export const LINES = [0, 1, 2, 3].map((s) => PROPS.filter((i) => Math.floor(i / 8) === s));
/** ライン独占の1列ごとの呼び名 (LINESと同じ順) */
export const LINE_NAMES = ["森ライン", "海ライン", "ネザーライン", "エンドライン"];
export const colorTiles = (c) => PROPS.filter((i) => TILES[i].color === c);
export const COLOR_NAMES = { lime: "黄緑", green: "緑", light_blue: "水色", blue: "青", magenta: "桃", purple: "紫", orange: "橙", red: "赤" };
export const B_NAMES = ["土地", "マンション", "ビル", "ホテル", "ランドマーク"];

export function yen(n) {
  const s = n < 0 ? "-" : ""; n = Math.abs(Math.round(n));
  const m = Math.floor(n / M), r = n % M;
  return s + (m ? `${m}万${r || ""}` : `${r}`);
}
