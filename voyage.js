// Independent offline endgame mode. Every card command goes through the standard engine.
import {classify, createGame, createDeck, sortHand, play, pass, chooseMove, getLegalMoves, cardLabel} from './engine.js';

export const PROGRESS_KEY = 'guandan-voyage-medals-v1';
const deck = createDeck();
export const STAGES = [
 {id:'embark', name:'枫桥开船', place:'枫桥', stamp:'船', goal:'self', title:'比两家对手先走完', story:'船老大敲了两声船板。手里的小牌，该一张张送，还是一起送？', tip:'看好别人能接的牌型，再决定先手。', hands:[[4,4,12],[10,3],[3,6,8],[13]]},
 {id:'ferry', name:'渡口接人', place:'古渡', stamp:'渡', goal:'partner', title:'送搭档拿头游', story:'对岸的搭档只差最后一手。你手里的最大牌，也许恰好该留下。', tip:'搭档只剩单张时，仔细看两个对手的单牌。', hands:[[3,8,14],[7],[9],[13,12]]},
 {id:'lantern', name:'灯市留炸', place:'灯市', stamp:'灯', goal:'self', title:'抢在对手之前走完', story:'灯市要收摊了。四张一样的牌拆开也能打，但你还回得来吗？', tip:'炸弹除了压牌，还能帮你先出最后一手。', hands:[[6,6,6,6,3],[14,14,10],[5,8,9],[13,13,11]]},
 {id:'loom', name:'锦坊借花', place:'锦坊', stamp:'锦', goal:'self', title:'用顺子打开出路', story:'级牌红桃 2 是逢人配。织成一条顺子，还是把它当作级牌单出？', tip:'普通顺子需要五个连续点数，红桃级牌可以补缺。', hands:[['S3','D4','C6','S7','H2','D9'],[10,10,13],[8,11,12],[14,14,5]]},
 {id:'bridge', name:'听雨让渡', place:'雨廊', stamp:'雨', goal:'partner', title:'让搭档第一个走完', story:'廊下雨声密，搭档的一对小牌正等一阵顺风。', tip:'你先出完并不算过关；这次要护送搭档。', hands:[[4,4,12,14],[11,13],[9,9],[5,10]]},
 {id:'gate', name:'双舟入城', place:'水关', stamp:'关', goal:'both', title:'与搭档包揽头游、二游', story:'城门只等这一趟船。你抢先靠岸，还得让搭档跟上。', tip:'两家连续走完才算双上，先走的人会把无人接住的牌权交给搭档。', hands:[[5,5,14],[6,10,12],[8,8],[3,9,13]]}
];
export const seats = ['你','下家','搭档','上家'];
export function deal(stage) {
 const s=createGame({level:2,difficulty:'normal',dealer:0,seed:'voyage-'+stage.id});
 const taken=new Set();
 s.hands=stage.hands.map(hand=>sortHand(hand.map(code=>{
   const exact=typeof code==='string',rank=exact?Number(code.slice(1)):code, suit=exact?code[0]:null;
   const c=deck.find(x=>x.rank===rank && (!suit||x.suit===suit) && !taken.has(x.id));
   if(!c)throw Error('残局牌面重复或超出牌组');
   taken.add(c.id);return {...c};
 }),2));
 return s;
}
export function verdict(stage,s) {
 const f=s.finished;
 if(stage.goal==='partner')return !f.length?null:f[0]===2;
 if(stage.goal==='self'){const first=f.find(v=>v!==2);return first===undefined?null:first===0;}
 if(f.some(v=>v%2===1))return false;
 if(f.includes(0)&&f.includes(2))return true;
 return null;
}
export function viableMoves(s) {
 // Only default declarations are offered by this compact puzzle controller. Canonicalize
 // every candidate to exactly the move the player's selected card IDs would execute.
 const distinct=new Map();
 for(const move of getLegalMoves(s)){
   const k=[...move.ids].sort().join(',');
   if(!distinct.has(k)){
     const cards=s.hands[0].filter(c=>move.ids.includes(c.id));
     const combo=classify(cards,s.level,s.trick?.combo||null);
     if(combo)distinct.set(k,{...move,cards,combo});
   }
 }
 return [...distinct.values(),...(s.trick&&s.trick.seat!==0?[null]:[])];
}
export function applyMove(s,m){return m?play(s,s.turn,m.ids,m.combo):pass(s,s.turn);}
export function runBots(stage,s) {
 let n=0;
 while(verdict(stage,s)===null && s.turn!==0 && !s.result){if(n++>96)throw Error('残局回合未收敛');applyMove(s,chooseMove(s,s.turn));}
 return s;
}
export function describeMove(m){return m?m.cards.map(cardLabel).join(' '):'不出';}
// Solve only against this mode's disclosed deterministic AI. All four hands are face-up.
// A route is returned only after actually reaching the stated stage goal.
export function winningRoute(stage,state,limit=4500){
 const seen=new Set();let visited=0;
 const walk=s=>{
   const end=verdict(stage,s); if(end!==null)return end?[]:null;
   if(s.result||s.turn!==0||++visited>limit)return null;
   // Include action history because the engine can use public cards when choosing a reply.
   const key=s.history.map(a=>a.seat+':'+(a.cards||[]).map(c=>c.id).join(',')+':'+(a.combo?.type||'-')+':'+(a.combo?.key??'')).join('/');
   if(seen.has(key))return null; seen.add(key);
   const moves=viableMoves(s).sort((a,b)=>(b?.cards.length||0)-(a?.cards.length||0));
   for(const m of moves){const child=JSON.parse(JSON.stringify(s));applyMove(child,m);runBots(stage,child);
     const next=walk(child);if(next)return [m,...next];}
   return null;
 };
 return walk(state);
}
export function readProgress(raw){
 let obj;try{obj=typeof raw==='string'?JSON.parse(raw):raw}catch{return {}}
 const clean={};for(const {id} of STAGES){const n=obj?.[id];if(Number.isInteger(n)&&n>=1&&n<=3)clean[id]=n;}return clean;
}
export function award(old,id,assisted,undone){
 const best=readProgress(old);if(!STAGES.some(s=>s.id===id))return best;
 best[id]=Math.max(best[id]||0,3-Number(!!assisted)-Number(!!undone));return best;
}
export const DAILY_KEY='guandan-voyage-ticket-v1';
export const dayOf=(d=new Date())=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
export function itinerary(day){
 // Rotate all eight balanced combinations on a stable local-calendar cycle (including across DST).
 const n=Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
 return [[0,1],[2,4],[3,5]].map((pool,i)=>pool[(n>>(i))&1]);
}
export function blankTicket(day){return {day,leg:0,lives:2,score:0,phase:'sailing',lit:-1,again:false,log:[],assisted:false};}
export function validTicket(raw,day){
 let t;try{t=typeof raw==='string'?JSON.parse(raw):raw}catch{return null;}
 if(!t||t.day!==day||!Number.isInteger(t.leg)||t.leg<0||t.leg>2||!Number.isInteger(t.score)||t.score<0||t.score>12
 ||!Number.isInteger(t.lives)||t.lives<0||t.lives>2||!['sailing','moored','wreck','ended','arrived'].includes(t.phase)
 ||!Number.isInteger(t.lit)||t.lit< -1||t.lit>t.leg||typeof t.again!=='boolean'||typeof t.assisted!=='boolean'
 ||!Array.isArray(t.log)||t.log.length>48)return null;
 const stage=STAGES[itinerary(day)[t.leg]];
 try{
  const state=replay(stage,t.log);
  const end=verdict(stage,state);
  if((t.phase==='sailing'&&end!==null)||(['moored','arrived'].includes(t.phase)&&end!==true)||(['wreck','ended'].includes(t.phase)&&end!==false)
  ||(t.phase==='arrived'&&t.leg!==2)||(t.phase==='moored'&&t.leg>=2)||(t.phase==='wreck'&&t.lives===0)||(t.phase==='ended'&&t.lives!==0))return null;
 }catch{return null;}
 return {...t};
}
export function replay(stage,log){
 const s=deal(stage);
 for(const cmd of log){
   if(verdict(stage,s)!==null||s.turn!==0)throw Error('残局记录超过终点');
   if(cmd===null)pass(s,0);else{
    if(!Array.isArray(cmd)||cmd.length<1||cmd.length>12||!cmd.every(id=>typeof id==='string'))throw Error('无效牌张');
    play(s,0,cmd);
   }
   runBots(stage,s);
 }
 return s;
}
export function land(t,won){
 if(t.phase!=='sailing')return t;
 if(!won)return {...t,phase:t.lives>0?'wreck':'ended'};
 const points=3-Number(t.assisted)-Number(t.again);
 return {...t,score:t.score+points+(t.lit===t.leg&&!t.again&&!t.assisted?3:0),phase:t.leg===2?'arrived':'moored'};
}
export function nextLeg(t){
 if(t.phase==='wreck'&&t.lives)return {...t,phase:'sailing',lives:t.lives-1,again:true,log:[],assisted:false};
 if(t.phase==='moored')return {...t,phase:'sailing',leg:t.leg+1,again:false,log:[],assisted:false};
 return t;
}
