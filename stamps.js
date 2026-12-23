// 対戦中に送れるスタンプ。絵は自作の16x16のドット絵で、Minecraft APIに依存しない。
/** 1文字 = 1色。"." は透明 */
export const STAMP_COLORS = {
  K: "#2b2230", W: "#ffffff", R: "#e8434a", P: "#ff9ab8", M: "#8c2435", B: "#5cc4ff", E: "#25c46c", S: "#ffd83a",
  y: "#ffd34d", g: "#8fdc6a", p: "#ffc0d4", b: "#9cc8ff", c: "#7fa4e8", r: "#ff7a5c", w: "#e6e2f2", o: "#ffb35c", v: "#c9a4ff", t: "#7fe3d0",
};
const EDGE = "................|..KKKKKKKKKKKK..|.K############K.|.K############K.|" + ".K############K.|".repeat(9) + ".K############K.|.KKKKKKKKKKKKKK.|................";
/** 顔の色の土台に、部品 [x, y, 絵] を重ねる。部品の "." は下が見える */
function face(color, ...parts) {
  const a = EDGE.replaceAll("#", color).split("|").map((r) => [...r]);
  for (const [x, y, s] of parts) s.split("|").forEach((r, j) => [...r].forEach((c, i) => { if (c !== ".") a[y + j][x + i] = c; }));
  return a.map((r) => r.join(""));
}
const HAPPY = ".K.|K.K", TEAR = "B|B|B|B", BLUSH = "PP";
export const STAMPS = [
  { id: "yay", text: "やったー!", art: face("y", [3, 5, HAPPY], [10, 5, HAPPY], [5, 8, "KKKKKK|KMMMMK|KMRRMK|.KKKK."], [2, 8, BLUSH], [12, 8, BLUSH]) },
  { id: "nice", text: "ナイス!", art: face("g", [4, 4, "KK|KK|KK"], [9, 5, "KKK"], [4, 9, "K......K|.K....K.|..KKKK.."]) },
  { id: "thanks", text: "ありがとう!", art: face("p", [3, 5, HAPPY], [10, 5, HAPPY], [6, 9, "K..K|.KK."], [9, 9, "RR.RR|RRRRR|.RRR.|..R.."], [2, 8, "RR"]) },
  { id: "sorry", text: "ごめんね", art: face("b", [3, 5, "K..|.K.|K.."], [10, 5, "..K|.K.|..K"], [5, 10, ".KKKK.|K....K"], [12, 2, ".B|BB|BB"]) },
  { id: "awful", text: "ひどい!", art: face("c", [3, 5, "KKK"], [10, 5, "KKK"], [4, 6, TEAR], [11, 6, TEAR], [6, 9, ".KK.|KMMK|KMMK"]) },
  { id: "angry", text: "ゆるさない!", art: face("r", [3, 4, "KK..|..KK|..KK"], [9, 4, "..KK|KK..|KK.."], [4, 9, "KKKKKKKK|KWKWWKWK|KKKKKKKK"]) },
  { id: "shock", text: "うそでしょ!?", art: face("w", [3, 4, "KKKK|KWWK|KWKK|KKKK"], [9, 4, "KKKK|KWWK|KKWK|KKKK"], [6, 9, ".KK.|KMMK|KMMK|.KK."]) },
  { id: "lucky", text: "ラッキー!", art: face("t", [2, 3, "..S..|.SSS.|SSSSS|.S.S."], [9, 3, "..S..|.SSS.|SSSSS|.S.S."], [5, 9, "KKKKKK|KMRRMK|.KKKK."]) },
  { id: "please", text: "おねがい!", art: face("o", [3, 4, "KKKK|KWWK|KWKK|KKKW"], [9, 4, "KKKK|KWWK|KWKK|KKKW"], [7, 10, "KK"], [2, 9, BLUSH], [12, 9, BLUSH]) },
  { id: "hurry", text: "はやくー!", art: face("v", [3, 7, "KKKK|.KK."], [9, 7, "KKKK|.KK."], [5, 11, "KKKKKK"], [7, 2, "RR|RR|RR|..|RR"]) },
  { id: "rich", text: "お金持ち!", art: face("g", [3, 3, ".EE.|EWEE|EEEE|.EE."], [9, 3, ".EE.|EWEE|EEEE|.EE."], [4, 9, "KKKKKKKK|KWWWWWWK|.KKKKKK."]) },
  { id: "gg", text: "おつかれさま!", art: face("y", [3, 5, "K.K|.K."], [10, 5, "K.K|.K."], [5, 9, "K....K|.KKKK."], [2, 8, BLUSH], [12, 8, BLUSH]) },
];
export const stampById = (id) => STAMPS.find((x) => x.id === id);
/** 続けて送れるまでの秒数 */
export const STAMP_WAIT = 2;

/**
 * CPUがイベントに合わせて送るスタンプ。送らないときは null。
 * ゲームの乱数を使わないので、試合の内容は変わらない。rng には Math.random などを渡す
 */
export function cpuStamp(g, e, rng = Math.random) {
  const say = (p, id, chance) => (p && p.cpu && !p.out && rng() < chance ? { p, id } : null);
  const one = (list) => list[Math.floor(rng() * list.length)];
  switch (e.type) {
    case "pay": {
      if (!e.to || e.amount < 600000) return null;
      return rng() < 0.5 ? say(e.to, one(["yay", "thanks", "rich"]), 0.5) : say(e.p, one(["awful", "shock"]), 0.5);
    }
    case "buyout": return rng() < 0.5 ? say(e.p, one(["sorry", "thanks"]), 0.35) : say(e.o, one(["awful", "angry"]), 0.5);
    case "build": return e.ks.includes(4) ? say(e.p, "yay", 0.5) : null;
    case "guard": return say(e.p, "lucky", 0.4);
    case "reach": return say(one(g.alive().filter((x) => !g.same(x.i, e.p.i))), "shock", 0.5);
    case "end": return say(one(g.players.filter((x) => x.cpu)), "gg", 0.9);
  }
  return null;
}
