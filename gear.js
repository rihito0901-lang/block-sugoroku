// 装備(キャラ、アイテム、サイコロ、オプション)のデータと絵
import { ITEMS, DICE, CHARS, OPTIONS, CARDS, MAX_ITEMS, itemById, diceById, charById, optionById } from "./items.js?v=4";

export const KINDS = [["char", "キャラ", CHARS], ["items", "アイテム", ITEMS], ["dice", "サイコロ", DICE], ["option", "オプション", OPTIONS]];
const ORDER = [...ITEMS, ...DICE, ...CHARS, ...OPTIONS];
export { MAX_ITEMS, CARDS };
export const gearInfo = (id) => ORDER.find((x) => x.id === id) ?? null;
export const DEFAULT_GEAR = { char: "builder", items: ["apple", "bell", "hopper", "compass"], dice: "quartz", option: "parity" };
/** 保存や通信で受け取った装備を、知っているidだけに整える */
export function cleanGear(g, base = DEFAULT_GEAR) {
  const o = g && typeof g === "object" ? g : base, ids = Array.isArray(o.items) ? o.items : base.items;
  return { char: charById(o.char) ? o.char : base.char, dice: diceById(o.dice) ? o.dice : base.dice, option: o.option === null || optionById(o.option) ? o.option : base.option, items: [...new Set(ids)].filter((x) => typeof x === "string" && itemById(x)).slice(0, MAX_ITEMS) };
}
const pick = (l) => l[Math.floor(Math.random() * l.length)].id;
export function randomGear(notChar = []) {
  const items = new Set(); while (items.size < MAX_ITEMS) items.add(pick(ITEMS));
  const cs = CHARS.filter((c) => !notChar.includes(c.id)); return { char: pick(cs.length ? cs : CHARS), items: [...items], dice: pick(DICE), option: pick(OPTIONS) };
}
/** 絵。1枚の画像から切り出す */
export function icon(id, size = 32) {
  const e = document.createElement("i"), k = ORDER.findIndex((x) => x.id === id); e.className = "ic";
  e.style.cssText = `width:${size}px;height:${size}px;background-size:${size * 9}px ${size * 3}px;background-position:${-(k % 9) * size}px ${-Math.floor(k / 9) * size}px`; e.setAttribute("aria-hidden", "true"); return e;
}
