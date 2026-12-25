// BGM。曲は bgm/ のファイルを場面ごとに繰り返し再生し、場面が変わるとなめらかに切り替える
import { audio, onWake } from "./sound.js?v=8";
/** 場面 → 曲。start と end は繰り返す範囲(秒)。ない場面は next の曲を使う */
export const TRACKS = {
  title: { file: "bgm/lobby.mp3", start: 0.5, end: 83.97825 }, play: { file: "bgm/game.mp3", start: 0.5, end: 93.40322 },
  climax: { file: "bgm/tense.mp3", start: 0.5, end: 51.7 }, result: { file: "bgm/win.mp3", loop: false },
};
const NEXT = { climax: "play", result: "title", play: "title", title: "play" };
export const bgm = { on: true, vol: 0.3, scene: null, now: null };
const bufs = {}; let cur = null, bus = null, over = null; // over: 1回だけの曲を鳴らし終えた場面
const find = (s) => { for (let k = 0; s && k < 4; k++, s = NEXT[s]) if (TRACKS[s]) return TRACKS[s]; return null; };
function load(t) {
  return (bufs[t.file] ??= fetch(t.file).then((r) => { if (!r.ok) throw new Error(`${t.file} ${r.status}`); return r.arrayBuffer(); })
    .then((b) => new Promise((ok, ng) => audio().decodeAudioData(b, ok, ng))).catch((e) => { delete bufs[t.file]; throw e; }));
}
function fade(c, sec) {
  if (!c.started) return; const t = audio().currentTime, g = c.gain.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + sec); c.src.stop(t + sec + 0.05);
}
async function update() {
  const ctx = audio(); if (!ctx || ctx.state !== "running") return;
  const want = bgm.on && !document.hidden && over !== bgm.scene ? find(bgm.scene) : null;
  if (want === (cur?.track ?? null)) return;
  if (cur) { fade(cur, want ? 0.8 : 0.25); cur = null; bgm.now = null; }
  if (!want) return;
  const me = (cur = { track: want, gain: ctx.createGain(), src: ctx.createBufferSource() });
  me.gain.gain.value = 0;
  let buf; try { buf = await load(want); } catch (e) { console.warn("BGM", e); if (cur === me) cur = null; return; }
  if (cur !== me) return; // 読み込み中に場面が変わった
  if (!bus) { bus = ctx.createGain(); bus.gain.value = 1; bus.connect(ctx.destination); }
  const t = ctx.currentTime, start = want.start ?? 0;
  me.src.buffer = buf; me.src.loop = want.loop !== false; me.src.loopStart = start; me.src.loopEnd = want.end ?? buf.duration;
  me.gain.gain.setValueAtTime(0, t); me.gain.gain.linearRampToValueAtTime(bgm.vol * (want.vol ?? 1), t + 0.5);
  me.src.connect(me.gain).connect(bus); me.src.start(t, start); me.started = true; if (want.loop === false) { const s = bgm.scene; me.src.onended = () => { if (bgm.scene === s) over = s; if (cur === me) { cur = null; bgm.now = null; } }; } bgm.now = want.file;
}
export function scene(s) { if (s !== bgm.scene) over = null; bgm.scene = s; update(); }
export function setBgm(on) { bgm.on = on; update(); }
/** 大事な音のあいだだけBGMを下げる */
export function duck(sec) {
  if (!bus) return; const t = audio().currentTime, g = bus.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0.35, t + 0.1); g.setValueAtTime(0.35, t + sec); g.linearRampToValueAtTime(1, t + sec + 0.6);
}
onWake(update); document.addEventListener("visibilitychange", update);
