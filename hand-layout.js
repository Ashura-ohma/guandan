import { sortHand, classifyAll, canBeat } from './engine.js';

/** Pure layout: each row fits its available width, and every rank/suit corner stays exposed. */
export function computeHandLayout(count, width, height, large = false) {
  const landscape = width > height;
  const cardWidth = large ? 56 : 50;
  const minExposure = large ? 27 : 23;
  const available = Math.max(240, width - 24);
  const capacity = Math.max(1, 1 + Math.floor((available - cardWidth) / minExposure));
  // In Android multi-window, a square/short portrait also needs one scrollable row.
  const rows = Math.max(1, Math.min(landscape || height <= 420 ? 1 : 2, Math.ceil(count / capacity)));
  const perRow = Math.max(1, Math.ceil(count / rows));
  const step = perRow === 1 ? cardWidth : Math.max(minExposure, Math.min(cardWidth + 4, (available - cardWidth) / (perRow - 1)));
  const rowWidth = count ? cardWidth + (Math.min(perRow,count)-1)*step : available;
  return { cardWidth, step, perRow, rows, landscape, available, rowWidth, scrollable: rowWidth > available + .5 };
}
export function arrangeHand(cards, level, order = 'rank') {
  const result = sortHand(cards, level);
  if (order === 'suit') {
    const suits = ['J', 'S', 'H', 'C', 'D'];
    result.sort((a,b) => suits.indexOf(a.suit)-suits.indexOf(b.suit) || b.rank-a.rank);
  }
  return result;
}
// Identity of a legal declaration, not of the wildcard assignment ordering.
// The engine reclassifies the exact physical selection when play is submitted.
export function sameDeclaration(a,b) {
  return !!a&&!!b&&a.type===b.type&&a.key===b.key&&a.size===b.size&&a.rank===b.rank&&a.pairRank===b.pairRank&&a.suit===b.suit;
}
export function assessSelection(cards, level, target = null, declaration = null) {
  if (!cards.length) return { valid:false, combo:null, reason:'empty', choices:[] };
  const all=classifyAll(cards,level), natural=all[0]||null;
  const choices=all.filter(combo=>canBeat(combo,target));
  const explicit=choices.find(combo=>sameDeclaration(combo,declaration));
  // classifyAll already orders strongest first; follow needs the weakest
  // comparison group, preserving the first (least wildcard use) of any tie.
  const weakest=choices.at(-1);
  const follow=weakest&&choices.find(c=>c.bombTier===weakest.bombTier&&c.key===weakest.key&&c.size===weakest.size&&c.type===weakest.type);
  const legal=explicit||(!target?choices[0]:follow);
  if (legal) return { valid:true, combo:legal, reason:'ready', choices };
  let reason=natural?'too-small':'invalid';
  if(natural&&target){
    if(target.bomb&&!all.some(c=>c.bomb))reason='need-power';
    else if(!target.bomb&&!all.some(c=>c.type===target.type&&c.size===target.size))reason='wrong-pattern';
  }
  return { valid:false, combo:natural, reason, choices };
}
