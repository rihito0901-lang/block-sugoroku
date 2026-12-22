// 能力系の一覧。マイクラ版とウェブ版で共通。Minecraft APIには依存しない。
// 元にしたのは日本版「LINE ゲットリッチ」の2015年1月ごろの状態で、別の時期の数値は混ぜていない。名前、絵、キャラクターは自作。
//   src  元にした効果と最大強化時の数値 / note 資料で確認できず推測した点、変えた点
// 資料 (同じ攻略サイトの記事):
//   [P] ペンダント 2015-01-06 http://smartphoneapp.hatenablog.com/entry/2014/09/06/001833
//   [C] キャラクターカードの能力値 2015-01-09 http://smartphoneapp.hatenablog.com/entry/2014/08/13/010422
//   [D] サイコロ 2014-08-13投稿 (更新日の記載なし) https://smartphoneapp.hatenablog.com/entry/2014/08/13/003443
//   [R] 試合前アイテム 2014-08-13投稿 (更新日の記載なし) https://smartphoneapp.hatenablog.com/entry/2014/08/13/004430
//   [W] チャンスカード 2014-08-13投稿 http://smartphoneapp.hatenablog.com/entry/2014/08/13/023557 と 2015-02-11更新 https://w.atwiki.jp/0karagetrich/pages/26.html
//   人気の根拠: [a] 2015-01-06 https://www.appbank.net/2015/01/06/iphone-application/952680.php / [b] 2015-03-10 https://10-plate.com/5189/ / [c] 2015-08-30 https://10-plate.com/5801/
// fx の意味 (書いていない項目は「変化なし」)
//   掛け算: startMoney 開始資金 / build 建設費 / tollGet もらう通行料 / tollPay 払う通行料 / buyout 買収費 / fee 特殊費用(脱出、税金、トロッコ、花火大会)
//   足し算(確率や割合): aim ゲージの狙いが強く効く / bonusWin 的当ての外れが当たりになる / gold チャンスで良いカードを引く / parity 奇数か偶数を狙える回数
//           firstSalary 最初の給料の追加割合 / firstDouble 最初のサイコロがダブル / firstTwice 最初のサイコロの目の2倍進む / firstMoney 最初の目×給料のこの割合をもらう
//           firstFree 最初の通行料が無料 / firstTrain 最初のチャンスが旅行の招待状 / firstGold 最初のチャンスが良いカード
//           steal 同じマスの相手から奪う割合 / block 相手の攻撃を防ぐ / startCard 持っておけるカードを1枚持って始める
export const ITEMS = [
  { id: "apple", name: "金のリンゴ", desc: "開始資金が34%増える", fx: { startMoney: 1.34 }, src: "[P] ワシの爪: スタートマーブル34%アップ。[a]でおすすめ", note: "" },
  { id: "ball", name: "ダイヤの水晶玉", desc: "最初のサイコロの目×給料の34%をもらえる", fx: { firstMoney: 0.34 }, src: "[P] 4次元のガラス玉", note: "人気の根拠は未確認" },
  { id: "emerald", name: "エメラルドの袋", desc: "最初の給料に180%上乗せ", fx: { firstSalary: 1.8 }, src: "[P] 王家のペンダント: 1周目のスタートで給料の180%を獲得", note: "上乗せと読んだのは推測。人気の根拠は未確認" },
  { id: "potion", name: "透明化の薬", desc: "最初に払う通行料が80%で無料", fx: { firstFree: 0.8 }, src: "[P] ローザの奇妙な注射器(S)。同じ効果のブラックカード(A+、65%)が[b]でおすすめ", note: "" },
  { id: "hopper", name: "吸い込みホッパー", desc: "相手と同じマスで会うと、所持金の15%を奪う", fx: { steal: 0.15 }, src: "[P] 魅惑の香水。[c]でおすすめ", note: "" },
  { id: "bell", name: "村の鐘", desc: "もらう通行料が11%増える", fx: { tollGet: 1.11 }, src: "[P] ヘナーのギター(A+)", note: "人気の根拠は未確認" },
  { id: "compass", name: "導きのコンパス", desc: "ゲージの狙いの正確さが35%上がる", fx: { aim: 0.35 }, src: "[P] 続いて回る風車。ゲージを上げるペンダントは[c]でおすすめ", note: "正確さの計算方法は推測" },
  { id: "rabbit", name: "ウサギの足", desc: "最初のサイコロが45%でダブル", fx: { firstDouble: 0.45 }, src: "[P] 高そうな時計", note: "人気の根拠は未確認" },
  { id: "map", name: "冒険の地図", desc: "最初のチャンスが64%でトロッコの招待状", fx: { firstTrain: 0.64 }, src: "[P] 旅行者のコンパス", note: "人気の根拠は未確認" },
  { id: "boots", name: "疾走のブーツ", desc: "最初のサイコロの目の2倍を45%で進む", fx: { firstTwice: 0.45 }, src: "[P] スーパースターコニーのルージュ", note: "人気の根拠は未確認" },
  { id: "clover", name: "幸運のクローバー", desc: "最初のチャンスが50%で良いカード", fx: { firstGold: 0.5 }, src: "[P] 四つ葉のクローバー(A+)", note: "人気の根拠は未確認" },
  { id: "shield", name: "鏡の盾", desc: "相手のカード攻撃を25%で防ぐ", fx: { block: 0.25 }, src: "[P] アリアンの手鏡(A+)", note: "人気の根拠は未確認" },
];

// 能力値1ポイントの効果(%)。建設、買収、特殊、ミニゲームは[C]に書かれた値。通行、ゲージ、黄金は書かれていないので推測。
const POINT = { toll: 0.3, bonus: 0.25, fee: 0.7, gold: 0.5, build: 0.5, aim: 0.5, buyout: 0.5 };
const STAT = { build: "建設費-", buyout: "買収費-", toll: "通行料-", fee: "特殊費用-", aim: "ゲージ+", gold: "良いカード+", bonus: "的当て+" };
/** 能力値から説明と効果を作る */
function ability(pt, parity = 0, best = "") {
  const pc = Object.fromEntries(Object.entries(pt).map(([k, v]) => [k, Math.round(v * POINT[k])])), fx = {}, KEY = { toll: "tollPay", bonus: "bonusWin" };
  for (const k in pc) fx[KEY[k] ?? k] = "+" === STAT[k].slice(-1) ? pc[k] / 100 : (100 - pc[k]) / 100;
  if (parity) fx.parity = parity;
  return { desc: best + Object.keys(STAT).filter((k) => pc[k]).map((k) => `${STAT[k]}${pc[k]}%`).join(" ") + (parity ? ` 奇数・偶数を${parity}回選べる` : ""), fx };
}

// サイコロ。同じくらいの強さの上位5種類の能力値をそのまま使う。サイコロのレベルをカードの能力値と同じ数え方と見たのは推測。
export const DICE = [
  { id: "quartz", name: "クォーツのサイコロ", base: [248, 248, 250], edge: [205, 205, 212], pip: [35, 35, 45], one: [210, 40, 40], ...ability({ gold: 25, build: 20, aim: 20, buyout: 20 }, 1), src: "[D] LEDの最大レベル", note: "" },
  { id: "grass", name: "草ブロックのサイコロ", base: [104, 168, 66], edge: [122, 85, 56], pip: [250, 250, 235], one: [255, 225, 90], ...ability({ gold: 20, build: 25, aim: 20 }, 1), src: "[D] タンセイの最大レベル", note: "" },
  { id: "magma", name: "マグマのサイコロ", base: [84, 34, 22], edge: [235, 110, 30], pip: [255, 190, 60], one: [255, 240, 150], ...ability({ bonus: 25, gold: 25, aim: 20, buyout: 20 }, 1), src: "[D] メタルギアの最大レベル", note: "" },
  { id: "ice", name: "氷のサイコロ", base: [160, 206, 252], edge: [225, 242, 255], pip: [30, 70, 150], one: [220, 50, 90], ...ability({ bonus: 25, gold: 25, aim: 25 }, 1), src: "[D] ガイコツの最大レベル", note: "" },
  { id: "ender", name: "エンドのサイコロ", base: [26, 18, 46], edge: [120, 60, 190], pip: [120, 240, 200], one: [235, 120, 255], ...ability({ gold: 20, aim: 20, buyout: 25 }, 1), src: "[D] リュウセイの最大レベル", note: "" },
];

// キャラクター。すべてSクラスで、[C]の表の最大レベルの能力値をそのまま使う。
export const CHARS = [
  { id: "builder", name: "大工のガンテツ", ...ability({ toll: 40, bonus: 33, fee: 50, gold: 43, build: 64, aim: 66, buyout: 60 }, 0, "建設と特殊費用が得意。"), src: "[C] ローザ", note: "" },
  { id: "trader", name: "商人のエメラ", ...ability({ toll: 40, bonus: 60, fee: 49, gold: 43, build: 58, aim: 67, buyout: 67 }, 0, "買収が得意。"), src: "[C] 新年コニー&ブラウン", note: "" },
  { id: "witch", name: "魔女のルルカ", ...ability({ toll: 46, bonus: 42, fee: 37, gold: 65, build: 46, aim: 64, buyout: 55 }, 0, "良いカードを引くのが得意。"), src: "[C] エドワード", note: "" },
  { id: "archer", name: "射手のハヤテ", ...ability({ toll: 44, bonus: 58, fee: 36, gold: 43, build: 61, aim: 69, buyout: 56 }, 0, "ゲージが得意。"), src: "[C] 忍者コックス", note: "" },
  { id: "miner", name: "探検家のトロロ", ...ability({ toll: 42, bonus: 72, fee: 38, gold: 45, build: 62, aim: 57, buyout: 62 }, 0, "的当てが得意。"), src: "[C] ラッパーサンチノ", note: "" },
  { id: "guard", name: "番兵のテツロウ", ...ability({ toll: 51, bonus: 48, fee: 37, gold: 54, build: 48, aim: 68, buyout: 57 }, 0, "通行料の割引が得意。"), src: "[C] ココ", note: "" },
];

// 試合前オプション。1人1つ選ぶ(元は複数買えた)。
export const OPTIONS = [
  { id: "parity", name: "奇数・偶数", desc: "出目を奇数か偶数に決められる(3回まで)", fx: { parity: 3 }, src: "[R] 奇数/偶数アイテム: 1試合に3回まで。[a]でおすすめ", note: "" },
  { id: "salary", name: "給料アップ", desc: "最初の給料が2倍", fx: { firstSalary: 1 }, src: "[R] 給料ボーナス: 最初の給料が2倍", note: "" },
  { id: "double", name: "サイコロダブル", desc: "最初のサイコロが必ずダブル", fx: { firstDouble: 1 }, src: "[R] サイコロダブル: 最初のダブルを出しやすくする", note: "確率の記載がないため、必ず出る形にした" },
  { id: "card", name: "ランダムカード", desc: "持っておけるカードを1枚持って始める", fx: { startCard: 1 }, src: "[R] 開始前にチャンスカードをランダムに1枚装着", note: "出やすさは[R]の記録(天使14、割引18、シールド23、脱出15)に合わせた" },
];

// 持っておけるカード。[W]にある4種類。1人1枚まで(推測)で、強い方(rankが大きい方)を残す。
export const CARDS = {
  angel: { id: "angel", name: "天使", desc: "通行料を1回無料にするか、相手の攻撃を1回防ぐ", rank: 4, weight: 14 },
  coupon: { id: "coupon", name: "割引クーポン", desc: "通行料を1回半額にする", rank: 3, weight: 18 },
  shield: { id: "shield", name: "シールド", desc: "相手のカード攻撃を1回防ぐ", rank: 2, weight: 23 },
  escape: { id: "escape", name: "脱出", desc: "牢屋から1回無料で出られる", rank: 1, weight: 15 },
};
const find = (list) => (id) => list.find((x) => x.id === id) ?? null;
export const itemById = find(ITEMS), diceById = find(DICE), charById = find(CHARS), optionById = find(OPTIONS);
export const diceIndex = (id) => Math.max(0, DICE.findIndex((x) => x.id === id));
/** アイテムは4個まで。同じ物は1個だけ。当時の[P]ではSクラスのカードが4個 */
export const MAX_ITEMS = 4;
export const itemsOf = (p) => [...new Set(p.items ?? [p.item])].map(itemById).filter(Boolean).slice(0, MAX_ITEMS);
/** 装備している能力を { kind, id, name, desc, fx } の配列で返す */
export const gearList = (p) => [...itemsOf(p), diceById(p.dice), charById(p.char), optionById(p.option)].filter(Boolean);
