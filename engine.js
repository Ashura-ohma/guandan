/**
 * Original, dependency-free Guandan engine, MIT licensed.
 *
 * Cards: { id, rank: 2..16 (A=14, small joker=15, big joker=16),
 *          suit: 'S'|'H'|'C'|'D'|'J', pack: 0|1 }.
 * Seats 0/2 and 1/3 are partners. Turns advance 0→1→2→3.
 * All commands mutate and return the supplied JSON-serializable state.
 * Throws before mutation for invalid commands. Keep state in localStorage if desired.
 *
 * Casual rules: full 108-card rounds, heart-level wildcards, partnership 接风,
 * +3/+2/+1 advancement, A must be played and a top-two/top-three partnership
 * result clears A. No tribute/return-tribute or repeated-A penalty in this edition.
 * getLegalMoves covers every legal combination type/rank and wildcard allocation;
 * equivalent physical-card permutations are represented, not exhaustively expanded.
 * play accepts any legal physical-card selection, not only generated hints.
 */
export const SUITS = ['S', 'H', 'C', 'D'];
export const TYPES = Object.freeze({ SINGLE: 'single', PAIR: 'pair', TRIPLE: 'triple',
  FULL_HOUSE: 'fullHouse', STRAIGHT: 'straight', PAIR_RUN: 'pairRun',
  TRIPLE_RUN: 'tripleRun', BOMB: 'bomb', STRAIGHT_FLUSH: 'straightFlush', JOKER_BOMB: 'jokerBomb' });
const NAMES = { single: '单张', pair: '对子', triple: '三张', fullHouse: '三带二',
  straight: '顺子', pairRun: '三连对', tripleRun: '钢板', bomb: '炸弹',
  straightFlush: '同花顺', jokerBomb: '四王炸' };
const FACE = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '小王', 16: '大王' };
const ICONS = { S: '♠', H: '♥', C: '♣', D: '♦', J: '' };
export function rankLabel(rank) { return FACE[rank] || String(rank); }
export function cardLabel(card) { return `${ICONS[card.suit] || ''}${rankLabel(card.rank)}`; }
export function isWild(card, level) { return card.suit === 'H' && card.rank === level; }
export function rankStrength(rank, level = 2) { return rank > 14 ? rank + 1 : rank === level ? 15 : rank; }
export function comboLabel(combo) { return !combo ? '' : combo.type === 'bomb' ? `${combo.size}张炸弹` : NAMES[combo.type] || ''; }
export function sortHand(cards, level = 2) {
  return [...cards].sort((a, b) => rankStrength(b.rank, level) - rankStrength(a.rank, level)
    || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || String(a.id).localeCompare(String(b.id)));
}
export function createDeck() {
  const deck = [];
  for (let pack = 0; pack < 2; pack++) {
    for (let rank = 2; rank <= 14; rank++) for (const suit of SUITS)
      deck.push({ id: `${pack}-${suit}-${rank}`, rank, suit, pack });
    for (const rank of [15, 16]) deck.push({ id: `${pack}-J-${rank}`, rank, suit: 'J', pack });
  }
  return deck;
}
export function seededRandom(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
export function shuffle(deck, random = Math.random) {
  const out = [...deck];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
function validLevel(level) { return Number.isInteger(level) && level >= 2 && level <= 14; }
function validCards(cards) {
  return Array.isArray(cards) && cards.length > 0 && cards.length <= 10
    && new Set(cards.map(c => c?.id)).size === cards.length
    && cards.every(c => c && c.id !== undefined && Number.isInteger(c.rank) && c.rank >= 2 && c.rank <= 16
      && (c.rank > 14 ? c.suit === 'J' : SUITS.includes(c.suit)));
}
function bombTier(type, size) {
  return type === 'jokerBomb' ? 100 : type === 'straightFlush' ? 3
    : type === 'bomb' ? size <= 5 ? size - 3 : size - 2 : 0;
}
function makeCombo(type, rank, size, level, extra = {}) {
  const sequence = ['straight', 'straightFlush', 'pairRun', 'tripleRun'].includes(type);
  const combo = { type, rank, key: sequence ? rank : rankStrength(rank, level), size,
    bomb: bombTier(type, size) > 0, bombTier: bombTier(type, size), ...extra };
  combo.label = comboLabel(combo);
  return combo;
}
/** Strictly greater; different ordinary patterns never beat one another. */
export function canBeat(combo, target) {
  if (!combo) return false;
  if (!target) return true;
  const a = bombTier(combo.type, combo.size), b = bombTier(target.type, target.size);
  if (a || b) return a !== b ? a > b : a === 100 ? false : combo.key > target.key;
  return combo.type === target.type && combo.size === target.size && combo.key > target.key;
}
function compareCombos(a, b) {
  return a.bombTier - b.bombTier || a.key - b.key || a.size - b.size || a.type.localeCompare(b.type);
}
function sequences(length) {
  const out = [];
  for (let start = 1; start <= 15 - length; start++) {
    const ranks = Array.from({ length }, (_, i) => start + i === 1 ? 14 : start + i);
    out.push({ ranks, high: start + length - 1 });
  }
  return out;
}
const RUNS = { 2: sequences(2), 3: sequences(3), 5: sequences(5) };
function matchPattern(cards, level, demands, suit) {
  const needs = new Map(demands.map(([rank, count]) => [rank, count]));
  const wilds = [];
  for (const card of cards) {
    if (isWild(card, level)) { wilds.push(card); continue; }
    if (suit && card.suit !== suit) return null;
    const n = needs.get(card.rank) || 0;
    if (n <= 0) return null;
    needs.set(card.rank, n - 1);
  }
  const missing = [];
  for (const [rank, count] of needs) {
    if (rank > 14 && count) return null;
    for (let i = 0; i < count; i++) missing.push(rank);
  }
  if (missing.length !== wilds.length) return null;
  return wilds.map((c, i) => ({ id: c.id, rank: missing[i], suit: suit || c.suit }));
}
/** Returns all possible declarations of a selection, strongest first. */
export function classifyAll(cards, level = 2) {
  if (!validLevel(level) || !validCards(cards)) return [];
  const size = cards.length, found = [];
  const naturalCounts=new Map();for(const c of cards)if(!isWild(c,level))naturalCounts.set(c.rank,(naturalCounts.get(c.rank)||0)+1);
  const naturalRanks=[...naturalCounts.keys()];
  const rankCandidates=max=>naturalRanks.length===0?Array.from({length:max-1},(_,i)=>i+2):naturalRanks.length===1&&naturalRanks[0]<=max?naturalRanks:[];
  const add = (type, rank, demands, suit, extra = {}) => {
    const wildAssignments = matchPattern(cards, level, demands, suit);
    if (wildAssignments) found.push(makeCombo(type, rank, size, level, { ...extra, wildAssignments,
      wildUsed: wildAssignments.filter(a => a.rank !== level || a.suit !== 'H').length }));
  };
  if (size === 1) return [makeCombo('single', cards[0].rank, 1, level, { wildAssignments: [], wildUsed: 0 })];
  if (size === 4 && cards.every(c => c.rank > 14) && cards.filter(c => c.rank === 15).length === 2
      && cards.filter(c => c.rank === 16).length === 2)
    return [makeCombo('jokerBomb', 16, 4, level, { wildAssignments: [], wildUsed: 0 })];
  if (size === 2 || size === 3) for (const rank of rankCandidates(size===2?16:14))
    add(size === 2 ? 'pair' : 'triple', rank, [[rank, size]]);
  if (size >= 4) for (const rank of rankCandidates(14)) add('bomb', rank, [[rank, size]]);
  if (size === 5) {
    // Every non-wild natural belongs to exactly one of the two demanded ranks.
    // Reject incompatible structures before allocating pattern matching Maps;
    // keep the original ascending rank/pair traversal and declaration ordering.
    if(naturalRanks.length<=2)for(let rank=2;rank<=14;rank++){
      if((naturalCounts.get(rank)||0)>3)continue;
      const other=naturalRanks.filter(r=>r!==rank);if(other.length>1)continue;
      const pairs=other.length?other:Array.from({length:15},(_,i)=>i+2);
      for(const pair of pairs)if(pair!==rank&&(naturalCounts.get(pair)||0)<=2)
        add('fullHouse',rank,[[rank,3],[pair,2]],null,{pairRank:pair});
    }
    for (const run of RUNS[5]) {
      const demands = run.ranks.map(rank => [rank, 1]);
      add('straight', run.high, demands, null, { sequence: run.ranks });
      for (const suit of SUITS) add('straightFlush', run.high, demands, suit, { suit, sequence: run.ranks });
    }
  }
  if (size === 6) for (const [length, copies, type] of [[3, 2, 'pairRun'], [2, 3, 'tripleRun']])
    for (const run of RUNS[length]) add(type, run.high, run.ranks.map(rank => [rank, copies]), null, { sequence: run.ranks });
  return found.sort((a, b) => compareCombos(b, a) || a.wildUsed - b.wildUsed);
}
/** On a response, chooses the cheapest beating declaration; on lead, the strongest. */
export function classify(cards, level = 2, target = null) {
  const combos = classifyAll(cards, level);
  if (!target) return combos[0] || null;
  return combos.filter(combo => canBeat(combo, target)).sort((a, b) => compareCombos(a, b) || a.wildUsed - b.wildUsed)[0] || null;
}

/** Legal move candidates without the exponential expansion of identical card copies. */
export function getLegalMoves(state, seat = state.turn) {
  if (tributePending(state) || state.result || seat !== state.turn || !state.hands[seat]?.length) return [];
  const hand = state.hands[seat], level = state.level, target = state.trick?.combo || null;
  const wilds = hand.filter(c => isWild(c, level));
  const naturals = hand.filter(c => !isWild(c, level));
  const byRank = new Map();
  for (const c of naturals) { if (!byRank.has(c.rank)) byRank.set(c.rank, []); byRank.get(c.rank).push(c); }
  const moves = [], seen = new Set();
  const add = (cards, combo) => {
    if (!canBeat(combo, target)) return;
    const ids = cards.map(c => c.id), key = `${combo.type}:${combo.key}:${combo.pairRank || 0}:${[...ids].sort().join(',')}`;
    if (seen.has(key)) return;
    seen.add(key); moves.push({ ids, cards, combo });
  };
  const generate = (type, rank, demands, suit = null, extra = {}) => {
    const size = demands.reduce((s, [, count]) => s + count, 0);
    if (size > hand.length) return;
    const base = makeCombo(type, rank, size, level, extra);
    if (!canBeat(base, target)) return;
    // A missing unrelated rank must not branch all suit/copy choices of the
    // earlier ranks. This is a necessary feasibility check, not a heuristic:
    // every physical wildcard may fill at most one non-joker demand.
    let shortfall = 0;
    const pools = [];
    for (const [r, count] of demands) {
      let pool = byRank.get(r) || [];
      if (suit) pool = pool.filter(c => c.suit === suit);
      pools.push(pool);
      const missing = Math.max(0, count - pool.length);
      if ((r > 14 && missing) || (shortfall += missing) > wilds.length) return;
    }
    const walk = (index, usedWilds, chosen, assignments) => {
      if (index === demands.length) {
        add(chosen, { ...base, wildAssignments: assignments,
          wildUsed: assignments.filter(a => a.rank !== level || a.suit !== 'H').length }); return;
      }
      const [r, count] = demands[index], pool = pools[index];
      const maxNatural = Math.min(count, pool.length);
      const minNatural = r > 14 ? count : Math.max(0, count - (wilds.length - usedWilds));
      for (let take = maxNatural; take >= minNatural; take--) {
        const missing = count - take;
        if (missing > wilds.length - usedWilds || (r > 14 && missing)) continue;
        const selectedWilds = wilds.slice(usedWilds, usedWilds + missing);
        const newAssignments = selectedWilds.map(c => ({ id: c.id, rank: r, suit: suit || c.suit }));
        const options = [pool.slice(0, take)];
        if (take && take < pool.length) options.push(pool.slice(-take));
        for (const selected of options) walk(index + 1, usedWilds + missing,
          [...chosen, ...selected, ...selectedWilds], [...assignments, ...newAssignments]);
      }
    };
    walk(0, 0, [], []);
  };
  for (const c of hand) add([c], makeCombo('single', c.rank, 1, level, { wildAssignments: [], wildUsed: 0 }));
  for (let rank = 2; rank <= 16; rank++) {
    generate('pair', rank, [[rank, 2]]);
    if (rank <= 14) {
      generate('triple', rank, [[rank, 3]]);
      const max = Math.min(10, (byRank.get(rank)?.length || 0) + wilds.length);
      for (let count = 4; count <= max; count++) generate('bomb', rank, [[rank, count]]);
    }
  }
  if (!target || target.type === 'fullHouse')
    for (let rank = 2; rank <= 14; rank++) for (let pair = 2; pair <= 16; pair++) if (pair !== rank)
      generate('fullHouse', rank, [[rank, 3], [pair, 2]], null, { pairRank: pair });
  for (const run of RUNS[5]) {
    const demands = run.ranks.map(rank => [rank, 1]);
    if (!target || target.type === 'straight') generate('straight', run.high, demands, null, { sequence: run.ranks });
    for (const suit of SUITS) generate('straightFlush', run.high, demands, suit, { sequence: run.ranks, suit });
  }
  for (const [length, copies, type] of [[3, 2, 'pairRun'], [2, 3, 'tripleRun']])
    if (!target || target.type === type) for (const run of RUNS[length])
      generate(type, run.high, run.ranks.map(rank => [rank, copies]), null, { sequence: run.ranks });
  const jokers = hand.filter(c => c.rank > 14);
  if (jokers.length === 4) add(jokers, makeCombo('jokerBomb', 16, 4, level, { wildAssignments: [], wildUsed: 0 }));
  return moves.sort((a, b) => compareCombos(a.combo, b.combo) || a.combo.wildUsed - b.combo.wildUsed
    || a.ids.join().localeCompare(b.ids.join()));
}

/** Optional per-team A-challenge counter, frozen for each dealt hand. */
/** Remove duplicate *visible* hints caused by the two physical deck copies.
 * Preserve suit/point multiset, distinct declarations and wildcard identities
 * as a multiset of their represented ranks/suits. First legal representative
 * wins; never remove candidates from the rules or AI enumeration. */
export function distinctHints(moves){
  const seen=new Set();return moves.filter(m=>{
    const c=m.combo,key=JSON.stringify([c.type,c.key,c.size,c.pairRank??null,c.suit??null,
      m.cards.map(x=>`${x.suit}:${x.rank}`).sort(),(c.wildAssignments||[]).map(x=>`${x.suit}:${x.rank}`).sort()]);
    if(seen.has(key))return false;seen.add(key);return true;
  });
}

export function validAFailures(counters, levels) {
  return Array.isArray(counters)&&counters.length===2&&Array.isArray(levels)&&levels.length===2
    &&[...levels].every(validLevel)&&[...counters].every((n,i)=>Number.isInteger(n)&&n>=0&&n<=2&&(levels[i]===14||n===0));
}
export function createGame(options = {}) {
  const { level = 2, difficulty = 'normal', dealer = 0, teamLevels = [level, level], seed, aFailures, variedAI = false } = options;
  if (!validLevel(level)) throw new Error('级牌须为 2 到 A');
  if(typeof variedAI!=='boolean')throw new Error('牌友变化设置无效');
  if (!Array.isArray(teamLevels) || teamLevels.length !== 2 || !teamLevels.every(validLevel)) throw new Error('队伍等级无效');
  if (aFailures !== undefined && !validAFailures(aFailures, teamLevels)) throw new Error('过 A 挑战记录无效');
  if (!Number.isInteger(dealer) || dealer < 0 || dealer > 3) throw new Error('先手座位无效');
  const deck = shuffle(createDeck(), seed === undefined ? Math.random : seededRandom(seed));
  const hands = [[], [], [], []];
  deck.forEach((card, index) => hands[index % 4].push(card));
  return { version: 1, level, teamLevels: [...teamLevels], ...(aFailures===undefined?{}:{aFailures:[...aFailures]}), ...(variedAI?{variedAI:true}:{}), difficulty, turn: dealer,
    hands: hands.map(hand => sortHand(hand, level)), trick: null, passes: 0, finished: [], result: null,
    history: [], lastAction: null, lastTrick: null, moveNumber: 0, seed: seed ?? null };
}
/** Optional between-hand exchange. The casual default does not call this.
 * Choices are staged against the unmodified deal. All transfers commit together
 * after every return choice; persisted intermediate states always have 27×4. */
export const tributePending = s => s?.tribute?.phase==='offer'||s?.tribute?.phase==='return';
function maximumOffer(hand, level) {
  const available=hand.filter(c=>!isWild(c,level));
  const max=Math.max(...available.map(c=>rankStrength(c.rank,level)));
  return available.filter(c=>rankStrength(c.rank,level)===max);
}
function permittedReturns(hand, level) {
  const low=hand.filter(c=>rankStrength(c.rank,level)<=10);
  if(low.length)return low;
  const min=Math.min(...hand.map(c=>rankStrength(c.rank,level)));
  return hand.filter(c=>rankStrength(c.rank,level)===min);
}
const seatOk=s=>Number.isInteger(s)&&s>=0&&s<4;
export function beginTribute(s, previous) {
  if(!s||s.tribute||s.moveNumber!==0||s.history?.length||s.result||s.trick||s.finished?.length||!validLevel(s.level)
     ||s.hands?.length!==4||!s.hands.every(h=>h.length===27)||new Set(s.hands.flat().map(c=>c.id)).size!==108)
    throw Error('局间贡还只能在新发的完整牌局开始前进行');
  if(!previous||previous.matchWon)return s;
  const order=previous.order;
  if(!Array.isArray(order)||order.length!==4||new Set(order).size!==4||!order.every(seatOk))throw Error('上局名次无效');
  const head=order[0],double=order[1]%2===head%2, payers=double?[(head+1)%4,(head+3)%4]:[order[3]];
  const resisted=payers.reduce((n,seat)=>n+s.hands[seat].filter(c=>c.rank===16).length,0)===2;
  s.tribute={profile:'club-v1',phase:resisted?'resisted':'offer',head,double,payers,offers:{},returns:{},pairs:[],leader:resisted?head:null};
  s.turn=resisted?head:payers[0];return s;
}
function offerCard(s,t,seat){return s.hands[seat].find(c=>c.id===t.offers[seat]);}
/** Incoming gift identity is publicly selected before the return action. Resolve
 * it from the canonical deck; never scan an opponent's otherwise hidden hand. */
export function receivedTribute(state,seat){
  const t=state?.tribute;if(t?.phase!=='return'||!seatOk(seat)||seat!==state.turn)return null;
  const pair=t.pairs.find(p=>p.to===seat);return pair?createDeck().find(c=>c.id===t.offers[pair.from])||null:null;
}
export function getTributeChoices(s,seat=s?.turn) {
  if(!tributePending(s)||!seatOk(seat)||seat!==s.turn)return [];
  const t=s.tribute;
  if(t.phase==='offer')return maximumOffer(s.hands[seat],s.level);
  const gift=receivedTribute(s,seat);
  return gift?permittedReturns([...s.hands[seat],gift],s.level):[];
}
/** Count distinct legal same-suit run shapes, not disjoint groups. */
function potentialFlushWindows(hand,level){
  const wilds=hand.filter(c=>isWild(c,level)).length,bySuit=Object.fromEntries(SUITS.map(suit=>[suit,new Set()]));
  for(const c of hand)if(!isWild(c,level)&&bySuit[c.suit])bySuit[c.suit].add(c.rank);
  let total=0;for(const suit of SUITS)for(const run of RUNS[5])if(run.ranks.filter(rank=>!bySuit[suit].has(rank)).length<=wilds)total++;
  return total;
}
/** Optional legal return advice. Rank-group preservation is a structural
 * heuristic, not a guarantee of better strategy. Only own + incoming public gift. */
export function tributeRecommendation(state,seat=state?.turn){
  if(!tributePending(state)||seat!==state.turn)return null;
  const choices=getTributeChoices(state,seat);if(!choices.length)return null;
  if(state.tribute.phase==='offer'){
    const hand=state.hands[seat],level=state.level;const windows=c=>potentialFlushWindows(hand.filter(x=>x.id!==c.id),level);
    let card=choices[0],best=windows(card);for(const option of choices.slice(1)){const n=windows(option);if(n>best){best=n;card=option;}}
    return {card,kind:'offer',reason:best>windows(choices[0])?'同样是最大贡牌，这张可保留更多合法同花顺组合机会。':'按必须进最大牌的规则，比较同点实牌，尽量保留同花顺机会。'};
  }
  const gift=receivedTribute(state,seat);if(!gift)return null;
  const hand=[...state.hands[seat],gift],level=state.level;
  const count=c=>hand.filter(x=>x.rank===c.rank&&!isWild(x,level)).length;
  const score=c=>{const n=count(c);return rankStrength(c.rank,level)+(n>=4?40:n===3?18:n===2?8:0)+(isWild(c,level)?30:0);};
  const lowest=sortHand(choices,level).at(-1),card=choices.reduce((best,c)=>score(c)<score(best)?c:best,lowest);
  const reason=count(card)===1?'优先还孤张，尽量保留同点对子、三张或炸弹。': '可还牌中权衡牌点与同点组，尽量保留手牌结构。';
  return {card,reason,kind:'return'};
}
/** Bounded policy for AI/autoplay. Human may choose any legal physical card. */
export function chooseTributeCard(state,seat=state?.turn){
  const choices=getTributeChoices(state,seat);if(!choices.length)return null;
  if(state.tribute.phase==='offer')return choices[0];
  return state.difficulty==='hard'?tributeRecommendation(state,seat)?.card||sortHand(choices,state.level).at(-1):sortHand(choices,state.level).at(-1);
}
export function submitTribute(s,seat,id){
  if(!getTributeChoices(s,seat).some(c=>c.id===id))throw Error('当前不能选择这张贡还牌');
  const old=s.tribute,t={...old,offers:{...old.offers},returns:{...old.returns}};
  let turn;
  if(t.phase==='offer'){
    t.offers[seat]=id;turn=t.payers.find(p=>t.offers[p]===undefined);
    if(turn===undefined){
      // Ties use the head's next seat (game turn order), not the artificial
      // order of unresolved double-down losers and never suit as a tie-break.
      const sorted=t.payers.slice().sort((a,b)=>rankStrength(offerCard(s,t,b).rank,s.level)-rankStrength(offerCard(s,t,a).rank,s.level)
        ||(a===(t.head+1)%4?-1:1));
      t.pairs=sorted.map((from,i)=>({from,to:i===0?t.head:(t.head+2)%4}));
      t.leader=sorted[0];t.phase='return';turn=t.pairs[0].to;
    }
  }else{
    t.returns[seat]=id;turn=t.pairs.map(p=>p.to).find(p=>t.returns[p]===undefined);
    if(turn===undefined){
      // Work on copies so an invalid transition never partially transfers a card.
      const hands=s.hands.map(h=>h.slice());
      const transfer=(from,to,id)=>{const index=hands[from].findIndex(c=>c.id===id);if(index<0)throw Error('贡还记录与手牌不一致');hands[to].push(hands[from].splice(index,1)[0]);};
      for(const p of t.pairs)transfer(p.from,p.to,t.offers[p.from]);
      for(const p of t.pairs)transfer(p.to,p.from,t.returns[p.to]);
      if(hands.some(h=>h.length!==27)||new Set(hands.flat().map(c=>c.id)).size!==108)throw Error('换牌后牌数不正确');
      s.hands=hands.map(h=>sortHand(h,s.level));t.phase='done';turn=t.leader;
    }
  }
  s.tribute=t;s.turn=turn;return s;
}

function tributeOrder(t){return t.double?[t.head,(t.head+2)%4,...t.payers]:[t.head,...[0,1,2,3].filter(n=>n!==t.head&&n!==t.payers[0]).sort((a,b)=>(a%2===t.head%2)-(b%2===t.head%2)),t.payers[0]];}
/** Storage audit only: reconstruct each post-exchange hand with public history,
 * undo the actual exchanges, then replay the legal selections. Unlike the AI,
 * integrity validation of a full checkpoint may inspect the saved deal. */
function validCompletedTribute(s,t){
  if(!Array.isArray(s.hands)||s.hands.length!==4||!s.hands.every(Array.isArray)||!Array.isArray(s.history))return false;
  const canonical=new Map(createDeck().map(c=>[c.id,c])),post=s.hands.map(h=>h.slice());
  for(const a of s.history)if(a?.type==='play'){
    if(!seatOk(a.seat)||!Array.isArray(a.cards)||!a.cards.length)return false;
    post[a.seat].push(...a.cards);
  }
  if(post.some(h=>h.length!==27))return false;
  for(const c of post.flat()){
    const expected=canonical.get(c?.id);if(!expected||expected.rank!==c.rank||expected.suit!==c.suit)return false;
    canonical.delete(c.id);
  }
  if(canonical.size)return false;
  const pre=post.map(h=>h.slice());
  const transfer=(from,to,id)=>{const index=pre[from]?.findIndex(c=>c.id===id);if(index===undefined||index<0)throw Error('invalid tribute ownership');pre[to].push(pre[from].splice(index,1)[0]);};
  if(t.phase==='done'){
    // Invert both batches in reverse order, including a returned gift itself.
    for(const pair of t.pairs.slice().reverse())transfer(pair.from,pair.to,t.returns[pair.to]);
    for(const pair of t.pairs.slice().reverse())transfer(pair.to,pair.from,t.offers[pair.from]);
  }
  const shadow={...s,tribute:undefined,hands:pre,moveNumber:0,history:[],result:null,trick:null,finished:[]};
  beginTribute(shadow,{order:tributeOrder(t)});
  for(let i=0;i<4&&tributePending(shadow);i++){
    const choices=shadow.tribute.phase==='offer'?t.offers:t.returns;
    if(!Object.hasOwn(choices,shadow.turn))return false;
    submitTribute(shadow,shadow.turn,choices[shadow.turn]);
  }
  const a=shadow.tribute;
  return a.phase===t.phase&&a.leader===t.leader&&JSON.stringify(a.pairs)===JSON.stringify(t.pairs)
    &&JSON.stringify(a.offers)===JSON.stringify(t.offers)&&JSON.stringify(a.returns)===JSON.stringify(t.returns)
    &&post.every((h,i)=>h.every(c=>shadow.hands[i].some(other=>other.id===c.id)));
}

/** Validate staged submissions against the original unmodified deal on restore.
 * Completed exchanges are reconstructed and replayed without changing state. */
export function validTributeSnapshot(s){
  if(!s?.tribute)return true;
  try{
    const t=s.tribute;
    if(t.profile!=='club-v1'||!seatOk(t.head)||typeof t.double!=='boolean'||!Array.isArray(t.payers)
      ||t.payers.length!==(t.double?2:1)||!t.payers.every(seatOk)||new Set(t.payers).size!==t.payers.length
      ||t.payers.includes(t.head)||!Array.isArray(t.pairs)||!t.offers||!t.returns)return false;
    if(t.double&&(t.payers[0] !== (t.head+1)%4||t.payers[1] !== (t.head+3)%4))return false;
    if(t.phase==='done'||t.phase==='resisted'){
      if(!seatOk(t.leader))return false;
      if(t.phase==='resisted'&&(t.leader!==t.head||t.pairs.length||Object.keys(t.offers).length||Object.keys(t.returns).length))return false;
      if(t.phase==='done'&&(t.pairs.length!==t.payers.length||t.leader!==t.pairs[0]?.from||!t.pairs.every((p,i)=>t.payers.includes(p.from)&&p.to===(i?(t.head+2)%4:t.head)
        &&typeof t.offers[p.from]==='string'&&typeof t.returns[p.to]==='string')||new Set(t.pairs.map(p=>p.from)).size!==t.payers.length))return false;
      return validCompletedTribute(s,t);
    }
    if(!tributePending(s))return false;
    const order=tributeOrder(t);
    const shadow={...s,tribute:undefined};beginTribute(shadow,{order});
    for(let i=0;i<4&&tributePending(shadow);i++){
      const choices=shadow.tribute.phase==='offer'?t.offers:t.returns,id=choices[shadow.turn];if(id===undefined)break;
      submitTribute(shadow,shadow.turn,id);
    }
    const a=shadow.tribute;
    return shadow.turn===s.turn&&a.phase===t.phase&&a.leader===t.leader
      &&JSON.stringify(a.pairs)===JSON.stringify(t.pairs)&&JSON.stringify(a.offers)===JSON.stringify(t.offers)&&JSON.stringify(a.returns)===JSON.stringify(t.returns);
  }catch{return false;}
}

function assertTurn(state, seat) {
  if(tributePending(state))throw new Error('请先完成局间贡还');
  if (state.result) throw new Error('本局已结束');
  if (seat !== state.turn) throw new Error('还没轮到你');
  if (!state.hands[seat]?.length) throw new Error('你已出完手牌');
}
function nextActive(state, seat) {
  for (let n = 1; n <= 4; n++) { const next = (seat + n) % 4; if (state.hands[next].length) return next; }
  return seat;
}
function record(state, action) {
  state.moveNumber = (state.moveNumber || 0) + 1;
  state.lastAction = { ...action, number: state.moveNumber };
  state.history.push(state.lastAction);
}
function resolveAChallenge(state,matchWon,teamLevels) {
  const challenge=state.aFailures===undefined?{}:{aFailures:[...state.aFailures],demotedTeams:[]};
  if(challenge.aFailures&&state.level===14&&!matchWon)
    for(let team=0;team<2;team++)if(state.teamLevels[team]===14) {
      if(++challenge.aFailures[team]===3){teamLevels[team]=2;challenge.aFailures[team]=0;challenge.demotedTeams.push(team);}
    }
  return challenge;
}
/** Validate optional progression on restore, including recomputation of a completed result. */
export function validAChallengeSnapshot(state) {
  const result=state?.result;
  if(state?.aFailures===undefined)return result?.aFailures===undefined&&result?.demotedTeams===undefined;
  if(!validAFailures(state.aFailures,state.teamLevels))return false;
  if(!result)return true;
  if(![0,1].includes(result.winnerTeam)||!Number.isInteger(result.upgrade)||result.upgrade<1||result.upgrade>3||typeof result.matchWon!=='boolean')return false;
  const levels=[...state.teamLevels],won=levels[result.winnerTeam]===14&&state.level===14&&result.upgrade>=2;
  if(won!==result.matchWon)return false;
  levels[result.winnerTeam]=Math.min(14,levels[result.winnerTeam]+result.upgrade);
  const expected=resolveAChallenge(state,won,levels);
  const same=(a,b)=>Array.isArray(a)&&a.length===b.length&&[...a].every((v,i)=>v===b[i]);
  return same(result.aFailures,expected.aFailures)&&same(result.demotedTeams,expected.demotedTeams)
    &&same(result.teamLevels,levels)&&result.nextLevel===levels[result.winnerTeam];
}
function finishRound(state) {
  const finished = state.finished;
  const doubleDown = finished.length >= 2 && finished[0] % 2 === finished[1] % 2;
  if (!doubleDown && finished.length < 3) return false;
  const order = [...finished, ...[0, 1, 2, 3].filter(seat => !finished.includes(seat))];
  const winnerTeam = order[0] % 2, partnerPlace = order.findIndex(seat => seat === (order[0] + 2) % 4) + 1;
  const upgrade = 5 - partnerPlace;
  const oldLevels = state.teamLevels || [2, 2], teamLevels = [...oldLevels];
  // The winner's own level advances; the next hand uses that team's new level.
  const oldLevel = oldLevels[winnerTeam];
  const matchWon = oldLevel === 14 && state.level === 14 && partnerPlace <= 3;
  teamLevels[winnerTeam] = Math.min(14, oldLevel + upgrade);
  // Optional club challenge: count failed attempts only on A hands by teams
  // already at A. A newly reached A is never an attempt. When both teams
  // are already A, either may clear A; a completed match takes precedence.
  const challenge = resolveAChallenge(state,matchWon,teamLevels);
  state.result = { winnerTeam, order, finished: [...finished], doubleDown, partnerPlace, upgrade, ...challenge,
    previousLevel: oldLevel, nextLevel: teamLevels[winnerTeam], teamLevels, matchWon,
    // In a double-down, the two opponents have no individually resolved finishing order.
    tiedLast: doubleDown ? order.slice(2) : [] };
  state.turn = null;
  return true;
}
/** Validate a declaration against the actual cards, then apply atomically. */
export function play(state, seat, ids, declaration = null) {
  assertTurn(state, seat);
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('请先选牌');
  if (new Set(ids).size !== ids.length) throw new Error('不能重复选择同一张牌');
  const selected = ids.map(id => state.hands[seat].find(card => card.id === id));
  if (selected.some(card => !card)) throw new Error('只能出自己的手牌');
  const target = state.trick?.combo || null;
  let combo;
  if (declaration) combo = classifyAll(selected, state.level).find(c => c.type === declaration.type
    && c.key === declaration.key && c.size === declaration.size
    && (declaration.pairRank === undefined || c.pairRank === declaration.pairRank)
    && (declaration.suit === undefined || c.suit === declaration.suit) && canBeat(c, target));
  else combo = classify(selected, state.level, target);
  if (!combo) {
    if (classify(selected, state.level)) throw new Error('这手牌压不过桌面，请换牌或不出');
    throw new Error('这些牌不能组成有效牌型');
  }
  const set = new Set(ids);
  state.hands[seat] = state.hands[seat].filter(card => !set.has(card.id));
  state.trick = { seat, cards: selected, combo };
  state.passes = 0;
  const finish = state.hands[seat].length === 0;
  if (finish) state.finished.push(seat);
  record(state, { type: 'play', seat, cards: selected, combo, finish, place: finish ? state.finished.length : null });
  if (!finishRound(state)) state.turn = nextActive(state, seat);
  return state;
}
/** Passing does not bar a player from responding to a subsequent overcall. */
export function pass(state, seat) {
  assertTurn(state, seat);
  if (!state.trick) throw new Error('你是先手，必须出牌');
  if (state.trick.seat === seat) throw new Error('你已获得出牌权');
  state.passes++;
  record(state, { type: 'pass', seat, cards: [] });
  const active = state.hands.filter(hand => hand.length).length;
  const passesNeeded = active - (state.hands[state.trick.seat].length ? 1 : 0);
  if (state.passes >= passesNeeded) {
    const winner = state.trick.seat;
    const partner = (winner + 2) % 4;
    state.turn = state.hands[winner].length ? winner : state.hands[partner].length ? partner : nextActive(state, winner);
    state.lastTrick = { ...state.trick, nextSeat: state.turn, partnerLead: state.turn !== winner };
    state.trick = null;
    state.passes = 0;
    state.lastAction.trickClosed = true;
    state.lastAction.nextSeat = state.turn;
    state.lastAction.partnerLead = state.turn !== winner;
  } else state.turn = nextActive(state, seat);
  return state;
}

function emptyTrickDisplay(number) {
  return { number, actions: [], plays: [null, null, null, null],
    lastActions: [null, null, null, null], winnerSeat: null, closed: false };
}
function isHistoryAction(action) {
  return action && (action.type === 'play' || action.type === 'pass')
    && Number.isInteger(action.seat) && action.seat >= 0 && action.seat < 4;
}
/**
 * Reconstruct non-empty tricks from public history, without changing saved state.
 * Each seat retains its most recent successful play even if it later passes;
 * lastActions independently records its latest play/pass. Actions and cards are
 * read-only references to history; all grouping objects and arrays are fresh.
 *
 * Version-1 saves need no migration. Explicit trickClosed markers are respected,
 * and older histories without them are recovered from consecutive passes and
 * the number of active players at that point. An immediate round-ending play
 * stays in the final open trick because no pass-closure happened.
 */
export function getTrickTimeline(state) {
  const history = Array.isArray(state?.history) ? state.history.filter(isHistoryAction) : [];
  const hasHands = Array.isArray(state?.hands) && state.hands.length === 4
    && state.hands.every(Array.isArray);
  // Rewind public card counts so later finishes cannot close an earlier trick.
  const remaining = hasHands ? state.hands.map(hand => hand.length) : null;
  if (remaining) for (const action of history)
    if (action.type === 'play') remaining[action.seat] += action.cards?.length || 0;
  const active = new Set([0, 1, 2, 3].filter(seat => !remaining || remaining[seat] > 0));
  const timeline = [];
  let current = null, passes = 0;
  for (const action of history) {
    if (!current || current.closed) {
      current = emptyTrickDisplay(timeline.length + 1);
      timeline.push(current);
      passes = 0;
    }
    current.actions.push(action);
    current.lastActions[action.seat] = action;
    if (action.type === 'play') {
      current.plays[action.seat] = action;
      current.winnerSeat = action.seat;
      passes = 0;
      if (remaining) remaining[action.seat] -= action.cards?.length || 0;
      if (action.finish || (remaining && remaining[action.seat] === 0)) active.delete(action.seat);
    } else {
      passes++;
      const needed = active.size - (active.has(current.winnerSeat) ? 1 : 0);
      if (action.trickClosed || (current.winnerSeat !== null && needed > 0 && passes >= needed))
        current.closed = true;
    }
  }
  // Some legacy serializers copied lastAction before marking history's closure.
  // The saved free-lead position is authoritative for the final pass group.
  if (current && !state?.result && state?.trick === null && current.actions.at(-1)?.type === 'pass')
    current.closed = true;
  return timeline;
}

/**
 * Four-seat display for the current trick. A pass-closed trick clears immediately;
 * it remains available through getTrickTimeline. The actual current winner comes
 * only from state.trick, so old plays are never highlighted as still winning.
 */
export function getCurrentTrick(state) {
  const timeline = getTrickTimeline(state);
  const latest = timeline.at(-1);
  const current = latest && !latest.closed ? latest : emptyTrickDisplay((latest?.number || 0) + 1);
  const winner = state?.trick;
  current.winnerSeat = Number.isInteger(winner?.seat) && winner.seat >= 0 && winner.seat < 4
    ? winner.seat : null;
  // Tolerate old/minimal snapshots that saved the table but omitted its history.
  if (current.winnerSeat !== null && !current.plays[current.winnerSeat]) {
    const action = { ...winner, type: 'play' };
    current.plays[current.winnerSeat] = action;
    current.lastActions[current.winnerSeat] = action;
  }
  if (!historyContainsLastAction(current.actions, state?.lastAction) && winner
      && isHistoryAction(state?.lastAction)) {
    current.lastActions[state.lastAction.seat] = state.lastAction;
  }
  return current;
}

function historyContainsLastAction(actions, action) {
  return !action || actions.some(item => item === action
    || (action.number !== undefined && item.number === action.number));
}

/**
 * Public card counting, adapted from Guandan-Poker-Platform counting.ts (MIT).
 * Version: 03dfbb684d3403bb045ba470005283b012ff12b4.
 * Counts cards outside the viewer's hand that have not been publicly played.
 * Includes partner and opponents combined; never reveals individual hands.
 */
export function countUnseen(myHand, played, level = 2) {
  const remaining = new Array(17).fill(0);
  for (let code = 2; code <= 14; code++) remaining[code] = 8;
  remaining[15] = 2; remaining[16] = 2;
  let wildRemaining = 2;
  const seen = new Set();
  for (const c of [...myHand, ...played]) {
    if (!c || !Number.isInteger(c.rank) || c.rank < 2 || c.rank > 16 || seen.has(c.id)) continue;
    seen.add(c.id);
    remaining[c.rank] = Math.max(0, remaining[c.rank] - 1);
    if (isWild(c, level)) wildRemaining = Math.max(0, wildRemaining - 1);
  }
  return { remaining, wildRemaining, total: remaining.reduce((a, b) => a + b, 0) };
}
export function publicCardCount(state, seat = 0) {
  const played = (state.history || []).filter(e => e.type === 'play').flatMap(e => e.cards || []);
  return countUnseen(state.hands[seat] || [], played, state.level);
}
function groupCounts(cards, level) {
  const counts = new Map();
  for (const c of cards) if (!isWild(c, level)) counts.set(c.rank, (counts.get(c.rank) || 0) + 1);
  return counts;
}
function handCost(cards, level) {
  const groups = groupCounts(cards, level);
  let score = 0;
  for (const [rank, n] of groups) {
    if (n >= 4) score += 0.6;
    else if (n === 3) score += 0.8;
    else if (n === 2) score += 1;
    else score += 1.7 + (rankStrength(rank, level) < 11 ? 0.25 : -0.25);
  }
  return score + cards.filter(c => isWild(c, level)).length * 0.1;
}
/** Exact minimum count of legal partitions of a small *own* hand. No
 * assumptions about who controls the table. Each physical bit is used once. */
function exactHandPlan(hand,level){
  if(hand.length===0)return {groups:[],remaining:[],estimatedPlays:0,exact:true};
  if(hand.length>10||!validCards(hand)||!validLevel(level))return null;
  const full=(1<<hand.length)-1,classified=new Map(),best=new Map([[0,[]]]);
  function group(mask){if(!classified.has(mask)){
    const cards=hand.filter((_,i)=>mask&(1<<i)),combo=classify(cards,level);
    classified.set(mask,combo?{ids:cards.map(c=>c.id),cards,combo}:null);
  }return classified.get(mask);}
  function solve(mask){
    if(best.has(mask))return best.get(mask);
    if(group(mask)){const one=[mask];best.set(mask,one);return one;}
    let answer=null;const pivot=mask&-mask;
    // Every partition contains exactly one group using the lowest remaining
    // physical bit. Explore every such legal subset, avoiding permutations.
    for(let sub=(mask-1)&mask;sub;sub=(sub-1)&mask)if((sub&pivot)&&group(sub)){
      const tail=solve(mask^sub);if(!answer||tail.length+1<answer.length)answer=[sub,...tail];
      if(answer.length===2)break; // the entire mask already failed as one group
    }
    best.set(mask,answer);return answer;
  }
  const groups=solve(full).map(group);return {groups,remaining:[],estimatedPlays:groups.length,exact:true};
}
/**
 * Greedy hand decomposition adapted from platform ai/power.ts (MIT).
 * Returns a legal partition of the viewer's own hand, not an optimal strategy.
 * Cap candidate generation by actual hand size and reuse the local rules engine.
 */
export function suggestHandPlan(hand, level) {
  const optimal=exactHandPlan(hand,level);if(optimal)return optimal;
  let rest = hand.slice();
  const groups = [];
  while (rest.length) {
    const options = getLegalMoves({hands:[rest],turn:0,level,trick:null,result:null},0);
    let best = null;
    for (const o of options) if (!best || o.cards.length > best.cards.length) best = o;
    if (!best) break;
    const used = new Set(best.ids);
    groups.push(best);
    rest = rest.filter(c => !used.has(c.id));
  }
  return {groups, remaining: rest, estimatedPlays: groups.length + rest.length,exact:false};
}
/** Deterministic easy-response cadence, local to the acting seat's public
 * history. Global move parity is highly correlated with dealer/team parity. */
export function easyResponseCadence(state,seat){return (state.history||[]).reduce((n,a)=>n+Number(a.seat===seat),0)%2===0;}
/** Fair heuristic AI: reads own cards, public played cards and opponents' hand sizes only. */
export function chooseMove(state, seat = state.turn) {
  const moves=getLegalMoves(state,seat);
  const ordinary=chooseFromLegalMoves(state,seat,moves);
  // Challenge-only tactic, with the same public proof as the optional coach.
  // Preserve both immediate finish and teammate control; no hidden-hand search.
  if(state.difficulty==='hard'&&ordinary?.cards.length!==state.hands[seat]?.length&&moves.length) {
    const proof=certifiedExit(state,seat,moves)||certifiedExit(state,seat,moves,true);if(proof)return proof.move;
  }
  return ordinary;
}
function chooseFromLegalMoves(state, seat, moves, allowVariation=true) {
  if (!moves.length) return null;
  const hand = state.hands[seat], partner = (seat + 2) % 4;
  const target = state.trick?.combo || null;
  const finishing = moves.filter(m => m.cards.length === hand.length);
  if (finishing.length) return finishing.sort((a, b) => compareCombos(a.combo, b.combo))[0];
  const teammateWinning = target && state.trick.seat === partner;
  const opponents = [0, 1, 2, 3].filter(s => s % 2 !== seat % 2 && state.hands[s].length);
  const danger = Math.min(...opponents.map(s => state.hands[s].length), 27);
  // Preserve partner control, especially a finished partner's wind/lead transfer.
  if (teammateWinning) return null;
  const normal = moves.filter(m => !m.combo.bomb);
  if (target && !normal.length && danger > 5 && hand.length > 8) return null;
  const hard = state.difficulty === 'hard', easy = state.difficulty === 'easy';
  // Easy alternates its original structure-aware heuristic with an economical,
  // weakest legal ordinary follow. No arbitrary pass, illegal play, or secret
  // hand data. Count only this actor's public actions: global move parity
  // aliases the four-seat rotation and nearly always selects one team.
  if(easy&&target&&normal.length&&easyResponseCadence(state,seat))
    return normal.reduce((best,m)=>m.combo.key*2+m.combo.wildUsed<best.combo.key*2+best.combo.wildUsed?m:best,normal[0]);
  const counts = groupCounts(hand, state.level);
  const score = move => {
    const combo = move.combo;
    const ids = new Set(move.ids), remain = hand.filter(c => !ids.has(c.id));
    let result = handCost(remain, state.level) * (hard ? 12 : easy ? 4 : 9);
    result += combo.key * (target ? 0.45 : 0.3);
    result += move.cards.filter(c => isWild(c, state.level)).length * (easy ? 2 : 8);
    // Challenge reserve: when all active opponents still have >5 cards,
    // current level cards and jokers can control a later trick. A bounded
    // cost prefers comparable ordinary moves without forbidding necessary play.
    if(hard&&danger>5)result+=move.cards.filter(c=>rankStrength(c.rank,state.level)>=15).length*(target?7:4);
    const used = groupCounts(move.cards, state.level);
    for (const [rank, count] of used) {
      const before = counts.get(rank) || 0;
      if (before >= 4 && count < before) result += hard ? 24 : 15;
      else if (before >= 2 && count < before) result += 3;
    }
    if (combo.bomb) result += target ? danger <= 5 ? 5 : 24 : 12;
    if (!target) {
      result -= move.cards.length * 2;
      if (danger === 1 && combo.type === 'single') result += 30;
      if (danger === 2 && combo.type === 'pair') result += 16;
      if (state.hands[partner].length === 1 && combo.type === 'single') result -= 15;
      if (state.hands[partner].length === 2 && combo.type === 'pair') result -= 10;
    } else if (danger <= 2 && !combo.bomb) result -= combo.key * 1.2;
    return result;
  };
  let best = moves[0], bestScore = Infinity,ties=state.variedAI&&allowVariation?[]:null;
  for (const move of moves) { const s = score(move); if (s < bestScore) { best = move; bestScore = s;if(ties)ties=[move]; } else if(ties&&s===bestScore)ties.push(move); }
  if(ties?.length>1){const unique=distinctHints(ties);if(unique.length>1){
    // Only own physical identities, public level and action ordinal. No seat
    // index or hidden cards influence the deterministic equal-score choice.
    const random=seededRandom(String(state.level)+'/'+String(state.moveNumber||0)+'/'+hand.map(c=>c.id).sort().join(','));
    return unique[Math.floor(random()*unique.length)];
  }}
  return best;
}

/** A successful public resistance proves both original big jokers belong
 * to the obligated payer group; exact identities are located only when the
 * remaining public capacities/own observation leave a unique recipient. */
function resistanceKnowledge(state,seat){
  const t=state.tribute,payers=t.payers;
  if(!Array.isArray(payers)||payers.length!==(t.double?2:1)||!payers.every(seatOk)||new Set(payers).size!==payers.length||!Array.isArray(state.history))return null;
  const jokers=createDeck().filter(c=>c.rank===16),remaining=new Map(jokers.map(c=>[c.id,c]));
  for(const a of state.history)if(a?.type==='play')for(const c of a.cards||[])if(c.rank===16){if(!payers.includes(a.seat)||!remaining.delete(c.id))return null;}
  for(const c of state.hands[seat])if(c.rank===16){if(!payers.includes(seat)||!remaining.delete(c.id))return null;}
  const possible=payers.filter(i=>i!==seat&&state.hands[i].length>0),capacity=possible.reduce((n,i)=>n+state.hands[i].length,0);
  if(remaining.size>capacity)return null;
  if(possible.length===1)return [...remaining.values()].map(card=>({seat:possible[0],card}));
  return [];
}
/** Publicly revealed, still-unplayed exchange cards outside the viewer's own
 * hand. A null result means the public record contradicts another observation.
 * This helper is intentionally separate from full private checkpoint auditing. */
export function publicKnownTribute(state,seat){
  const t=state?.tribute;if(t?.phase==='resisted')return seatOk(seat)?resistanceKnowledge(state,seat):null;if(!t||t.phase!=='done')return [];
  if(!seatOk(seat)||t.profile!=='club-v1'||!Array.isArray(t.pairs)||t.pairs.length!==(t.double?2:1)||!t.offers||!t.returns||!Array.isArray(state.history))return null;
  const canonical=new Map(createDeck().map(c=>[c.id,c])),owners=new Map(),returned=new Set();
  for(const pair of t.pairs){
    if(!seatOk(pair?.from)||!seatOk(pair?.to)||pair.from===pair.to)return null;
    const id=t.offers[pair.from];if(!canonical.has(id)||owners.has(id))return null;owners.set(id,pair.to);
  }
  for(const pair of t.pairs){
    const id=t.returns[pair.to];if(!canonical.has(id)||returned.has(id)||(owners.has(id)&&owners.get(id)!==pair.to))return null;
    owners.set(id,pair.from);returned.add(id);
  }
  const own=new Set(state.hands[seat].map(c=>c.id));
  for(const action of state.history)if(action?.type==='play')for(const card of action.cards||[])if(owners.has(card.id)){
    if(owners.get(card.id)!==action.seat)return null;owners.delete(card.id);
  }
  const out=[];for(const [id,owner] of owners){
    if((owner===seat)!==own.has(id))return null;
    if(owner!==seat)out.push({seat:owner,card:canonical.get(id)});
  }
  return out;
}
function publicPoolStats(cards,level){
  const ranks=new Array(17).fill(0),naturals=new Array(17).fill(0),suited=Object.fromEntries(SUITS.map(suit=>[suit,new Array(17).fill(0)]));let wilds=0;
  for(const c of cards){ranks[c.rank]++;if(isWild(c,level)){wilds++;continue;}naturals[c.rank]++;if(suited[c.suit])suited[c.suit][c.rank]++;}
  return {ranks,naturals,suited,wilds};
}
/** Build the entire public unseen pool from physical deck minus known cards.
 * Other hands contribute lengths ONLY. Reject incomplete or inconsistent public
 * histories; an absence proof must never rely on missing/altered observations. */
function publicThreatModel(state,seat,tributeAware=true) {
  if(!state||!Number.isInteger(seat)||seat<0||seat>=4||!validLevel(state.level)||state.hands?.length!==4
    ||!Array.isArray(state.hands[seat])||!Array.isArray(state.history))return null;
  const deck=createDeck(),unseen=new Map(deck.map(c=>[c.id,c])),level=state.level;
  function expose(c){const physical=unseen.get(c?.id);if(!physical||physical.rank!==c.rank||physical.suit!==c.suit)return false;unseen.delete(c.id);return true;}
  for(const c of state.hands[seat])if(!expose(c))return null;
  for(const a of state.history)if(a?.type==='play'){
    if(!Array.isArray(a.cards)||!a.cards.length)return null;
    for(const c of a.cards)if(!expose(c))return null;
  }
  const sizes=state.hands.map((h,i)=>i===seat?0:h?.length);
  if(sizes.some(n=>!Number.isInteger(n)||n<0||n>27)||sizes.reduce((a,b)=>a+b,0)!==unseen.size)return null;
  const largest=Math.max(...sizes),{ranks,naturals,suited,wilds}=publicPoolStats(unseen.values(),level);
  const known=tributeAware?publicKnownTribute(state,seat):[];if(!known)return null;
  const restricted=tributeAware&&state.tribute?.phase==='resisted'?new Set(state.tribute.payers):null;
  let constraints=null;
  if(known.length||restricted){
    const forced=new Set(known.map(x=>x.card.id));if([...forced].some(id=>!unseen.has(id)))return null;
    const unknown=publicPoolStats([...unseen.values()].filter(c=>!forced.has(c.id)),level);
    const seats=sizes.map((capacity,i)=>{const cards=known.filter(x=>x.seat===i).map(x=>x.card);return {capacity,free:capacity-cards.length,...publicPoolStats(cards,level)};});
    if(seats.some(x=>x.free<0))return null;constraints={unknown,seats};
  }
  // A possible candidate must fit at least one seat. Revealed tribute cards
  // reserve slots and may be used only by their public recipient.
  function feasible(demands,suit=null,onlySeat=null){
    if(constraints){const {seats,unknown}=constraints;return seats.some((s,i)=>{
      if(onlySeat!==null&&onlySeat!==i)return false;
      let size=0,deficits=0,nonjoker=0,missing=0;const held=suit?s.suited[suit]:s.naturals,pool=suit?unknown.suited[suit]:unknown.naturals;
      for(const [r,n] of demands){size+=n;const rest=Math.max(0,n-held[r]);deficits+=rest;
        const available=r===16&&restricted&&!restricted.has(i)?0:pool[r];
        const gap=Math.max(0,rest-available);if(r>14&&gap)return false;if(r<=14){nonjoker+=rest;missing+=gap;}}
      return size<=s.capacity&&missing<=s.wilds+unknown.wilds&&deficits-Math.min(s.wilds,nonjoker)<=s.free;
    });}
    let size=0,missing=0;const pool=suit?suited[suit]:naturals;
    for(const [r,n] of demands){size+=n;const deficit=Math.max(0,n-pool[r]);if(r>14&&deficit)return false;missing+=deficit;}
    return size<=(onlySeat===null?largest:sizes[onlySeat])&&missing<=wilds;
  }
  function possibleSingle(rank,onlySeat=null){return constraints?constraints.seats.some((s,i)=>(onlySeat===null||onlySeat===i)&&s.capacity>0&&(s.ranks[rank]>0||(s.free>0&&(!restricted||rank!==16||restricted.has(i))&&constraints.unknown.ranks[rank]>0))):(onlySeat===null||sizes[onlySeat]>0)&&ranks[rank]>0;}
  const strongest=(a,b)=>canBeat(b,a)?b:a;
  let bomb=null;
  if(largest>=4){
    if(ranks[15]===2&&ranks[16]===2&&(!constraints||feasible([[15,2],[16,2]])))bomb=makeCombo('jokerBomb',16,4,level);
    else {
      for(let r=2;r<=14;r++){let size=Math.min(10,largest,naturals[r]+wilds);if(constraints)while(size>=4&&!feasible([[r,size]]))size--;if(size>=4)bomb=strongest(bomb,makeCombo('bomb',r,size,level));}
      if(largest>=5)for(const run of RUNS[5])for(const suit of SUITS)if(feasible(run.ranks.map(r=>[r,1]),suit))
        bomb=strongest(bomb,makeCombo('straightFlush',run.high,5,level));
    }
  }
  const ordinary=new Map();
  function strongestOrdinary(type,size,onlySeat=null){
    const cacheKey=type+':'+onlySeat;if(ordinary.has(cacheKey))return ordinary.get(cacheKey);
    let best=null;
    const candidate=(rank,demands)=>{if(feasible(demands,null,onlySeat))best=strongest(best,makeCombo(type,rank,size,level));};
    if(size<=(onlySeat===null?largest:sizes[onlySeat])){
      if(type==='single')for(let r=2;r<=16;r++){if(possibleSingle(r,onlySeat))best=strongest(best,makeCombo(type,r,1,level));}
      if(type==='pair'||type==='triple')for(let r=2;r<=(type==='pair'?16:14);r++)candidate(r,[[r,size]]);
      if(type==='fullHouse')for(let r=2;r<=14;r++)for(let pair=2;pair<=16;pair++)if(r!==pair)candidate(r,[[r,3],[pair,2]]);
      if(type==='straight')for(const run of RUNS[5])candidate(run.high,run.ranks.map(r=>[r,1]));
      if(type==='pairRun'||type==='tripleRun')for(const run of RUNS[type==='pairRun'?3:2])candidate(run.high,run.ranks.map(r=>[r,type==='pairRun'?2:3]));
    }
    ordinary.set(cacheKey,best);return best;
  }
  function canFinish(other,target){
    const size=sizes[other];if(!size||size>10)return false;
    if(size===4&&feasible([[15,2],[16,2]],null,other)&&canBeat(makeCombo('jokerBomb',16,4,level),target))return true;
    if(size>=4)for(let rank=2;rank<=14;rank++)if(canBeat(makeCombo('bomb',rank,size,level),target)&&feasible([[rank,size]],null,other))return true;
    if(size===5)for(const run of RUNS[5])if(canBeat(makeCombo('straightFlush',run.high,5,level),target))for(const suit of SUITS)if(feasible(run.ranks.map(r=>[r,1]),suit,other))return true;
    return size===target.size&&bombTier(target.type,target.size)===0&&canBeat(strongestOrdinary(target.type,size,other),target);
  }
  return {canOvercall(target){return canBeat(bomb,target)||(bombTier(target.type,target.size)===0&&canBeat(strongestOrdinary(target.type,target.size),target));},canFinish};
}
/** True: some unseen allocation could overcall; false: none can; null: public
 * evidence unavailable. A true result does not claim that anyone has the cards. */
export function publicCanOvercall(state,seat,target){
  if(!target||!Object.values(TYPES).includes(target.type)||!Number.isFinite(target.key)||!Number.isInteger(target.size)||target.size<1||target.size>10)return null;
  return publicThreatModel(state,seat)?.canOvercall(target)??null;
}

/** Opponent seats whose entire *public-size* hand could legally overcall.
 * This is possibility analysis, not a claim about their actual holdings. */
export function publicFinishThreats(state,seat,target){
  if(!target||!seatOk(seat)||!Object.values(TYPES).includes(target.type))return null;
  const model=publicThreatModel(state,seat,true);if(!model)return null;
  return [0,1,2,3].filter(other=>other%2!==seat%2&&model.canFinish(other,target));
}

/** Which active opponents still get a chance on the unchanged trick if the
 * current seat passes? Earlier passers cannot respond before closure. */
export function pendingOpponentFinishThreats(state,seat=state.turn){
  if(!state.trick||state.turn!==seat)return [];
  const active=state.hands.filter(h=>h.length).length,winner=state.trick.seat;
  const needed=active-(state.hands[winner].length?1:0),remaining=Math.max(0,needed-(state.passes||0)-1);
  if(!remaining)return [];
  const candidates=publicFinishThreats(state,seat,state.trick.combo);if(candidates===null)return null;
  const future=[];let actor=seat;for(let i=0;i<remaining;i++){actor=nextActive(state,actor);if(actor===winner)break;future.push(actor);}
  return candidates.filter(i=>future.includes(i));
}

/** Optional free-lead comparison: avoid an opponent's public-possible
 * immediate whole-hand response. Not a guarantee of later control or win. */
function safeLeadAlternative(state,seat,moves,original){
  if(state.trick||!original||original.cards.length===state.hands[seat].length)return null;
  const opponents=[(seat+1)%4,(seat+3)%4].filter(i=>state.hands[i].length);
  if(!opponents.some(i=>state.hands[i].length<=2))return null;
  const model=publicThreatModel(state,seat,true);if(!model)return null;
  const risky=m=>opponents.some(i=>model.canFinish(i,m.combo));if(!risky(original))return null;
  const safe=moves.filter(m=>!risky(m)),ordinary=safe.filter(m=>!m.combo.bomb);if(!safe.length)return null;
  return chooseFromLegalMoves(state,seat,ordinary.length?ordinary:safe,false);
}
/** Conservative, checkable two-play exit certificate for a late hand.
 * Prove NO other active seat (partner included) can overcall the first move.
 * Public hand sizes and the unseen pool are upper bounds, not locations. The
 * original coarse proof is retained first for AI policy continuity; expanded
 * mode covers exact strength/suit feasibility across all combination families. */
function certifiedExit(state, seat, moves, expanded = false, tributeAware = false, allowPartner=false) {
  const hand = state.hands[seat], target = state.trick;
  if (hand.length < 2 || hand.length > 10 || target?.seat === (seat+2)%4&&!allowPartner) return null;
  const largest = Math.max(...state.hands.map((cards,i)=>i===seat?0:cards.length));
  const publicModel=expanded?publicThreatModel(state,seat,tributeAware):null;
  if(expanded&&!publicModel)return null;
  const coarse=expanded?null:publicCardCount(state,seat);
  function unbeatable(c) {
    if (publicModel)return !publicModel.canOvercall(c);
    const {remaining,wildRemaining}=coarse;
    if (c.type === 'jokerBomb') return true;
    if (largest >= 4) return false; // a concealed bomb could still take control
    if (c.bomb || c.size > largest) return true;
    if (!['single','pair','triple'].includes(c.type)) return false;
    for (let rank=2; rank<=16; rank++) {
      if (rankStrength(rank,state.level)<=c.key) continue;
      // A single wild is always its natural level. For pairs/triples it can
      // supplement a non-level ordinary rank, but may never stand in for jokers.
      const available=remaining[rank]+(c.size>1 && rank!==state.level && rank<=14 ? wildRemaining : 0);
      if (available>=c.size) return false;
    }
    return true;
  }
  for (const move of moves) {
    if (move.cards.length===hand.length || !unbeatable(move.combo)) continue;
    const used=new Set(move.ids), rest=hand.filter(c=>!used.has(c.id));
    const tail=classify(rest,state.level);
    if(tail) return {move,tail,tailCards:rest};
  }
  return null;
}
/**
 * Offline coaching is a teaching heuristic, not a perfect-information solver.
 * Only own cards, legal moves, current trick and public hand counts are read.
 */
export function coachAdvice(state, seat = state?.turn) {
  if (!state || tributePending(state) || state.result || seat !== state.turn || !state.hands[seat]?.length) return null;
  const hand = state.hands[seat], moves = getLegalMoves(state, seat);
  const partner = (seat + 2) % 4, target = state.trick?.combo || null;
  const otherCounts = [0,1,2,3].filter(i => i % 2 !== seat % 2).map(i=>state.hands[i].length).filter(n=>n>0);
  const danger = Math.min(...otherCounts, 27);
  const partnerLeading = !!target && state.trick.seat === partner;
  let move = chooseFromLegalMoves(state, seat, moves,false);
  const threats=partnerLeading&&!move&&moves.length&&danger<=10?pendingOpponentFinishThreats(state,seat):null;
  const interception=threats?.length?certifiedExit(state,seat,moves,true,true,true):null;
  const certificate = move?.cards.length === hand.length ? null : certifiedExit(state,seat,moves,true,true);
  const safeLead=!certificate&&!interception?safeLeadAlternative(state,seat,moves,move):null;
  let reason, lesson;
  if(interception){
    move=interception.move;lesson='安全抢牌收尾';reason='搭档当前领先，过牌后对手仍有可能一手走完。公开剩牌已证明这一手无人能压，收回牌权后可将剩余的'
      +interception.tailCards.map(cardLabel).join(' ')+' 组成'+comboLabel(interception.tail)+'走完；不是预测对手真的持有某张牌。';
  } else if (certificate) {
    move=certificate.move;
    lesson='两手收尾'; reason='按公开剩牌，没有人能压住这一手。拿回领出权后，剩下的'
      +certificate.tailCards.map(cardLabel).join(' ')+' 可以组成'+comboLabel(certificate.tail)+'，再出一次走完。';
  } else if(safeLead){
    move=safeLead;lesson='防尾牌领出';reason='有对手只剩一两张。当前一般领出方案可能让对手直接一手出完；按公开剩牌，换成这手可排除对手当下直接走完。不代表以后无人能压或一定获胜。';
  } else if (move?.cards.length === hand.length) {
    lesson='走完优先'; reason='这手合法牌可以一次出完所有手牌，优先争取名次。';
  } else if (!moves.length && target) {
    lesson='合法跟牌'; reason='手中没有能压过桌面的合法牌，不出是当前的合法选择。';
  } else if (partnerLeading && !move) {
    if(threats?.length){const sizes=[...new Set(threats.map(i=>state.hands[i].length))].sort((a,b)=>a-b).join('、');
      lesson='搭档尾牌风险';reason='搭档掌握牌权，但有对手剩 '+sizes+' 张，按公开剩牌可能压过并一次出完；这不代表对手一定持有这些牌。先让牌可保留己方火力，也值得比较抢牌权的风险。';
    }else{lesson='搭档配合'; reason='搭档当前掌握牌权，通常先让牌，保留己方火力；并非每次都必须让。';}
  } else if (!move) {
    lesson='保留火力'; reason='目前可以选择不出以保留手牌，尤其不要轻易用炸弹换取普通牌权。';
  } else if (move.combo.bomb && target && danger <= 5) {
    lesson='对手剩牌'; reason='有对手剩牌较少，可以考虑用火力阻止其继续领出，但仍可能被反压。';
  } else if (move.combo.bomb) {
    lesson='火力取舍'; reason='这手火力可争取牌权，但消耗较大；比较保留炸弹和尽快减少手牌的价值。';
  } else if (!target) {
    lesson='领出结构'; reason='自由领出时优先考虑合法组合、减少手数，并留意搭档与对手公开剩牌。';
  } else {
    lesson='经济跟牌'; reason='普通牌能够接住当前牌型时，优先比较较小的合法跟牌，尽量保留高牌与炸弹。';
  }
  const ordinary=lesson==='火力取舍'&&target&&danger>5?chooseFromLegalMoves(state,seat,moves.filter(m=>!m.combo.bomb),false):null;
  const alternative=ordinary?{move:ordinary,reason:'普通合法跟牌也能接住这手，保留炸弹；但可能被再次压牌，不保证更优。'}:null;
  return {move,reason,lesson,partnerLeading,danger,handSize:hand.length,
    ...(alternative?{alternative}:{}),...((certificate||interception)?{certifiedExit:true}:{}),
    hasOrdinary:moves.some(m=>!m.combo.bomb), legalCount:moves.length,
    targetType:target?.type||null};
}
export function coachFeedback(advice, action) {
  if (!advice || !action || !['play','pass'].includes(action.type)) return null;
  const played = action.type === 'play';
  const recommended = advice.move;
  const same = played && recommended && action.combo?.type===recommended.combo.type
    && action.combo?.key===recommended.combo.key && action.cards?.length===recommended.cards.length
    && (!advice.certifiedExit || action.cards.every(c=>recommended.ids.includes(c.id)));
  let title, explanation;
  if (played && action.finish) {
    title='顺利走完'; explanation='你成功出完了手牌。争取名次是团队升级的重要目标。';
  } else if ((!played && !recommended) || same) {
    title='合理选择'; explanation=advice.reason;
  } else if(played&&advice.alternative&&action.combo?.type===advice.alternative.move.combo.type&&action.combo?.key===advice.alternative.move.combo.key&&action.cards?.length===advice.alternative.move.ids.length&&action.cards.every(c=>advice.alternative.move.ids.includes(c.id))){
    title='保留火力的选择';explanation=advice.alternative.reason;
  } else if (played && advice.partnerLeading) {
    title='留意搭档牌权'; explanation='你压过了搭档。若没有直接走完或紧迫理由，先让搭档领出通常更节省己方手牌。';
  } else if (played && action.combo?.bomb && advice.targetType && advice.hasOrdinary && advice.danger>5) {
    title='比较火力成本'; explanation='还有普通合法跟牌，且对手公开剩牌不算少。可以比较保留炸弹的收益与抢牌权的必要性。';
  } else if (!played && recommended && advice.danger<=2 && !advice.partnerLeading) {
    title='注意对手尾牌'; explanation='对手剩牌很少。不出有时合理，但要考虑对手可能再次领出并走完。';
  } else {
    title='另一种合法选择'; explanation='你的选择符合规则。教练建议只是基于公开信息的启发式比较，不表示你的打法一定错误。';
  }
  return {title,explanation,lesson:advice.lesson,recommendation:advice.reason,
    suggested:recommended?comboLabel(recommended.combo)+' · '+recommended.cards.map(cardLabel).join(' '):'不出'};
}

/** Fresh casual round using the prior result's progression; no tribute exchange. */
export function nextRound(state, options = {}) {
  if (!state.result) throw new Error('请先打完本局');
  const reset = state.result.matchWon;
  const fresh = createGame({ level: reset ? 2 : state.result.nextLevel,
    teamLevels: reset ? [2, 2] : state.result.teamLevels,
    dealer: state.result.order[0], difficulty: state.difficulty, ...(state.variedAI?{variedAI:true}:{}),
    ...(state.result.aFailures===undefined?{}:{aFailures:reset?[0,0]:state.result.aFailures}), ...options });
  return options.tribute && !reset ? beginTribute(fresh,state.result) : fresh;
}
