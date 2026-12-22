// 効果音はすべてその場で合成する
export const sound = { on: true };
let ctx;
const wake = () => { try { ctx ??= new (window.AudioContext ?? window.webkitAudioContext)(); if (ctx.state !== "running") ctx.resume(); } catch { /* 音なしで続ける */ } };
for (const e of ["pointerup", "keydown"]) addEventListener(e, wake, { passive: true });
function note(f, at, len = 0.12, vol = 0.12, type = "square", to = f) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
}
const S = {
  tap: () => note(520, 0, 0.05, 0.05), step: () => note(330, 0, 0.06, 0.06, "triangle", 440), turn: () => { note(660, 0, 0.1, 0.07); note(880, 0.1, 0.14, 0.07); }, join: () => { note(523, 0); note(784, 0.1); },
  dice: () => { for (let k = 0; k < 7; k++) note(180 + Math.random() * 160, k * 0.09, 0.05, 0.1, "triangle"); }, coin: () => { note(988, 0, 0.07, 0.07); note(1319, 0.07, 0.25, 0.07); }, build: () => { note(220, 0, 0.08, 0.12, "triangle"); note(220, 0.13, 0.08, 0.12, "triangle"); note(440, 0.26, 0.14, 0.08); },
  buy: () => [523, 659, 784].forEach((f, k) => note(f, k * 0.08, 0.14, 0.08)), pay: () => [784, 622, 494].forEach((f, k) => note(f, k * 0.09, 0.12, 0.07)), card: () => [440, 554, 659, 880].forEach((f, k) => note(f, k * 0.06, 0.1, 0.06)), alert: () => { for (let k = 0; k < 3; k++) note(740, k * 0.16, 0.1, 0.08); },
  warp: () => note(700, 0, 0.5, 0.1, "sawtooth", 90), miss: () => { note(220, 0, 0.2, 0.1, "sawtooth", 160); note(150, 0.2, 0.4, 0.1, "sawtooth", 70); }, fanfare: () => [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, k) => note(f, k * 0.12, k === 7 ? 0.5 : 0.13, 0.08)),
};
export function sfx(n) { if (sound.on && ctx?.state === "running") try { S[n]?.(); } catch { /* 音なしで続ける */ } }
