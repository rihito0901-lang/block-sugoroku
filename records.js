// 戦績と称号。Minecraft APIに依存しない純粋な関数だけ。記録はそのままJSONにできる。
// 使い方: 試合の始めに newStats(g)、イベントごとに track(stats, ev, g)、終わったら addGame(rec, { g, me, end, stats })
import { yen } from "./board.js?v=7";

export const empty = () => ({
  v: 1, games: 0, wins: 0, streak: 0, bestStreak: 0,      // 試合数、勝利数、いまの連勝、最高の連勝
  teamGames: 0, teamWins: 0,                              // そのうちチーム戦
  triple: 0, line: 0, resort: 0, bust: 0,                 // 勝ち方ごとの回数
  bestAssets: 0, bestToll: 0,                             // 試合終了時の最高総資産、1回で受け取った最高の通行料
  buyouts: 0, landmarks: 0, comebacks: 0,                 // 累計の買収、ランドマーク、逆転勝ち
  titles: [], show: null,                                 // 手に入れた称号の id、見せている称号の id
});
/** 保存した文字列や値を読む。足りない項目は初期値で補い、壊れていれば最初から */
export function load(raw) {
  let r = raw; const base = empty();
  if (typeof raw === "string") { try { r = JSON.parse(raw); } catch { r = null; } }
  if (!r || typeof r !== "object") return base;
  for (const k of Object.keys(base)) if (typeof base[k] === "number" && Number.isFinite(r[k])) base[k] = r[k];
  if (Array.isArray(r.titles)) base.titles = TITLES.map((t) => t.id).filter((id) => r.titles.includes(id));
  if (base.titles.includes(r.show)) base.show = r.show;
  return base;
}
export const mono = (r) => r.triple + r.line + r.resort;
export const winRate = (r) => (r.games ? Math.round((100 * r.wins) / r.games) : 0);

const RICH = 15000000, TOLL = 3000000;
/** now(rec) は [いまの値, 目標]。進み具合の表示にも使える */
const T = (id, name, desc, now) => ({ id, name, desc, now, done: (r) => { const [a, b] = now(r); return a >= b; } });
export const TITLES = [
  T("first", "はじめの一歩", "1試合を最後まで遊ぶ", (r) => [r.games, 1]),
  T("win1", "初勝利", "初めて勝つ", (r) => [r.wins, 1]),
  T("streak3", "止まらない勢い", "3連勝する", (r) => [r.bestStreak, 3]),
  T("win10", "すごろく名人", "10回勝つ", (r) => [r.wins, 10]),
  T("win30", "すごろく王", "30回勝つ", (r) => [r.wins, 30]),
  T("triple3", "三色使い", "トリプル独占で3回勝つ", (r) => [r.triple, 3]),
  T("line1", "一列制覇", "ライン独占で勝つ", (r) => [r.line, 1]),
  T("resort1", "観光大使", "観光地独占で勝つ", (r) => [r.resort, 1]),
  T("mono10", "独占王", "どれかの独占で合わせて10回勝つ", (r) => [mono(r), 10]),
  T("bust3", "最後の一人", "相手の全員破産で3回勝つ", (r) => [r.bust, 3]),
  T("rich", "大富豪", `総資産${yen(RICH)}以上で試合を終える`, (r) => [r.bestAssets, RICH]),
  T("toll", "通行料の鬼", `1回で${yen(TOLL)}以上の通行料を受け取る`, (r) => [r.bestToll, TOLL]),
  T("buyout30", "買収屋", "合わせて30回買収する", (r) => [r.buyouts, 30]),
  T("landmark20", "名建築家", "ランドマークを合わせて20個建てる", (r) => [r.landmarks, 20]),
  T("comeback", "大逆転", "試合の折り返しで最下位から勝つ", (r) => [r.comebacks, 1]),
  T("team5", "名コンビ", "チーム戦で5回勝つ", (r) => [r.teamWins, 5]),
  T("games50", "常連さん", "50試合を最後まで遊ぶ", (r) => [r.games, 50]),
];
export const titleById = (id) => TITLES.find((t) => t.id === id);
/** 名前の前に付ける称号。なければ空 */
export const shownTitle = (r) => titleById(r.show)?.name ?? "";

/** 1試合の間だけ数える値。players の番号ごと */
export const newStats = (g) => g.players.map(() => ({ buyouts: 0, landmarks: 0, bestToll: 0, last: false }));
export function track(stats, e, g) {
  if (e.type === "buyout") stats[e.p.i].buyouts++;
  if (e.type === "build" && e.ks.includes(4)) stats[e.p.i].landmarks++;
  if (e.type === "pay" && e.to && e.why.endsWith("通行料")) { const s = stats[e.to.i]; s.bestToll = Math.max(s.bestToll, e.got); }
  // 折り返しのターンの始まりで、一番下の順位か。破産した人は数えない
  if (e.type === "round" && g.round === Math.floor(g.maxRounds / 2) + 1) { const a = g.ranking().filter((p) => !p.out), low = a[a.length - 1]; for (const p of g.players) stats[p.i].last = p === low; }
}
/**
 * 終わった試合を記録に足す。rec は変えずに、新しい記録を返す。
 * me = 自分の番号、end = "end" イベントか g.result。中止した試合では呼ばない
 */
export function addGame(rec, { g, me, end, stats }) {
  const r = load(rec), s = stats[me], win = end.winners.includes(me), p = g.players[me];
  r.games++; if (g.teams) r.teamGames++;
  r.buyouts += s.buyouts; r.landmarks += s.landmarks;
  r.bestToll = Math.max(r.bestToll, s.bestToll);
  if (!p.out) r.bestAssets = Math.max(r.bestAssets, g.assets(p));
  if (win) {
    r.wins++; r.streak++; r.bestStreak = Math.max(r.bestStreak, r.streak);
    if (g.teams) r.teamWins++;
    if (end.reason.startsWith("トリプル")) r.triple++; else if (end.reason.startsWith("ライン")) r.line++; else if (end.reason.startsWith("観光地")) r.resort++; else if (end.reason.includes("全員")) r.bust++;
    if (s.last) r.comebacks++;
  } else r.streak = 0;
  const newTitles = TITLES.filter((t) => !r.titles.includes(t.id) && t.done(r));
  r.titles.push(...newTitles.map((t) => t.id));
  if (!r.show && newTitles.length) r.show = newTitles[newTitles.length - 1].id; // 最初の称号は自動で付ける
  return { rec: r, newTitles };
}
/** 表示用の一覧 [項目, 値] */
export const summary = (r) => [
  ["試合", `${r.games}回`], ["勝ち", `${r.wins}回 (勝率${winRate(r)}%)`], ["連勝", `いま${r.streak} / 最高${r.bestStreak}`],
  ["チーム戦", `${r.teamGames}回中 ${r.teamWins}勝`], ["勝ち方", `トリプル${r.triple} / ライン${r.line} / 観光地${r.resort} / 全員破産${r.bust}`],
  ["最高総資産", yen(r.bestAssets)], ["最高通行料", yen(r.bestToll)], ["買収", `${r.buyouts}回`], ["ランドマーク", `${r.landmarks}個`], ["逆転勝ち", `${r.comebacks}回`],
];
