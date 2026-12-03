// No network, no currency and no account; locale calendar only seeds this device's daily route.
import {cardLabel,comboLabel,rankLabel,play,pass} from './engine.js';
import {STAGES,seats,PROGRESS_KEY,DAILY_KEY,dayOf,itinerary,blankTicket,validTicket,land,nextLeg,deal,verdict,runBots,winningRoute,describeMove,replay,readProgress,award} from './voyage.js';
const $=id=>document.getElementById(id), btn=(action,label,cls='',disabled=false)=>`<button class="v-btn ${cls}" data-v="${action}" ${disabled?'disabled':''}>${label}</button>`;
const entry=$('voyage-button'), dialog=$('modal'), panel=$('modal-content');
const BEST_KEY='guandan-voyage-daily-best-v1';
let medals={},ticket=null,daily=false,idx=0,state=null,cmds=[],picked=new Set(),helped=false,rewound=false,clue=false,msg='',writeWarning=false,personalBest=null;
const load=k=>{try{return localStorage.getItem(k)}catch{writeWarning=true;return null}};
const save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{writeWarning=true}};
const stars=n=>'★'.repeat(n)+'☆'.repeat(3-n);
function sync(){
 medals={...medals};for(const [k,v] of Object.entries(readProgress(load(PROGRESS_KEY))))medals[k]=Math.max(medals[k]||0,v);
 const day=dayOf(), saved=validTicket(load(DAILY_KEY),day);
 ticket=saved||((ticket?.day===day)?ticket:null);
 try{const b=JSON.parse(load(BEST_KEY));if(b?.day===day&&Number.isInteger(b.score)&&b.score>=0&&b.score<=12)personalBest=b;else if(personalBest?.day!==day)personalBest=null}catch{personalBest=null}
}
const glyph=i=>['壹','贰','叁','肆','伍','陆'][i], level=i=>['入门','入门','进阶','高手','进阶','高手'][i];
function river(){
 return `<svg class="v-river" viewBox="0 0 560 106" preserveAspectRatio="none" aria-hidden="true"><path d="M-20 75Q40 100 99 57T220 51T348 52T472 47T582 25" stroke="#668f80" stroke-width="17" fill="none"/><path d="M-20 75Q40 100 99 57T220 51T348 52T472 47T582 25" fill="none" stroke="#cad5ae" stroke-dasharray="5 9" stroke-width="1.3"/><g fill="#7f9178" stroke="#d4c09a" stroke-width="1"><path d="M36 67Q48 41 66 59L62 56Q51 47 39 69Z M407 43Q424 21 440 36L438 38Q424 31 411 46Z"/><path d="M460 20l8-14 10 14z M474 21l9-18 13 18z M87 94l8-16 10 16z"/></g></svg>`;
}
function page(html,title,{reset=true,focus=null}={}){
 const was=dialog.open, last=focus||document.activeElement?.dataset?.v,scroll=dialog.scrollTop;
 panel.innerHTML=`<section class="voyage" aria-label="水巷行舟">${html}${writeWarning?'<p class="v-warn">本机存储当前不可用，新成绩仅在本次打开时保留。</p>':''}</section>`;
 dialog.setAttribute('aria-label',title);if(!was)dialog.showModal();
 const heading=panel.querySelector('h2');if(heading)heading.tabIndex=-1;
 const target=!reset&&last?[...panel.querySelectorAll('[data-v]')].find(el=>el.dataset.v===last&&!el.disabled):null;
 (target||heading)?.focus({preventScroll:true});dialog.scrollTop=reset?0:scroll;
}
function map(){
 sync();state=null;let total=Object.values(medals).reduce((a,b)=>a+b,0);
 const day=dayOf(),active=ticket&&!['arrived','ended'].includes(ticket.phase),trip=itinerary(day);
 page(`<header class="v-mast"><span class="v-kicker">水乡牌社　/　残局游历</span><h2>水巷行舟</h2><p>看清四家明牌，亲手决定谁先靠岸。</p>${river()}</header>
 <section class="v-ticket"><div><small>今日船票 · ${day.slice(5)} · 三站接力</small><h3>${trip.map(i=>STAGES[i].place).join(' → ')}</h3><p>${active?'已在第 '+(ticket.leg+1)+' 站 · 余 '+ticket.lives+' 次回舵':'两次回舵，一盏领航灯。不限时，可重开。'}${personalBest?' · 今日最好 '+personalBest.score+' 分':''}</p></div>${btn('daily',active?'继续航线':'开始跑船','v-primary')}</section>
 <section class="v-collection"><div class="v-section"><h3>六站印谱</h3><span id="v-medals">${Object.keys(medals).length}/6 枚章　·　${total}/18 星</span></div><div class="v-grid">${STAGES.map((x,i)=>`<button class="v-stop ${medals[x.id]?'v-earned':''}" data-v="stage-${i}"><i>${x.stamp}</i><span><small>第${glyph(i)}站 · ${level(i)}</small><b>${x.name}</b><em>${medals[x.id]?stars(medals[x.id]):'自由试打'}</em></span></button>`).join('')}</div></section>
 <p class="v-fine">印谱可随时重练。通关得一星，不用推荐、不悔棋各加一星。</p>`,'水巷行舟');
}
function begin(i,isDaily){
 idx=i;daily=isDaily;picked=new Set();clue=false;msg='';
 cmds=isDaily?ticket.log.slice():[];state=replay(STAGES[i],cmds);helped=isDaily&&ticket.assisted;rewound=isDaily&&ticket.again;board();
}
function board(reset=true){
 const st=STAGES[idx],v=verdict(st,state);
 const seen=state.history.slice(-7).filter(a=>a.type==='play'||a.trickClosed).slice(-3);
 const top=state.trick,goal=v===true?'目标达成':v===false?'这次没靠上岸':st.title;
 const active=v===null, leg=daily?'今日 • '+(ticket.leg+1)+'/3':'自由试打';
 const progressBar=daily?`<div class="v-leg" aria-label="航线进度">${itinerary(ticket.day).map((i,j)=>`<span class="${j<=ticket.leg?'on':''}">${j<ticket.leg?'✓ ':''}${STAGES[i].place}</span>`).join('')}<b>${ticket.score} 航分 · ${ticket.lives} 次回舵</b></div>`:'';
 const card=(c,i)=>`<button class="v-card ${'HD'.includes(c.suit)?'red':''}" data-v="card-${i}" aria-label="${cardLabel(c)}" aria-pressed="${picked.has(c.id)}"><b>${rankLabel(c.rank)}</b><span>${({S:'♠',C:'♣',H:'♥',D:'♦',J:'✦'})[c.suit]}</span>${c.suit==='H'&&c.rank===2?'<small>配</small>':''}</button>`;
 const starsWon=3-Number(helped)-Number(rewound);
 const result=active?'':`<div class="v-result ${v?'win':'lose'}"><i aria-hidden="true">${v?st.stamp:'≈'}</i><div><small>${v?'收下渡口印章':'江湖再会'}</small><h3>${goal}</h3><p>${v?stars(starsWon)+'　'+st.title:'先走完的是'+(state.finished.length?seats[state.finished[0]]:'对手')+'；目标是「'+st.title+'」。'}</p>${daily&&ticket.phase==='arrived'?'<strong>三站抵达 · '+ticket.score+' 航分</strong>':''}${daily&&ticket.phase==='ended'?'<strong>本航程结束，可免费重新出发。</strong>':''}</div></div>`;
 const pri=daily?(ticket.phase==='moored'?btn('next','驶向下一站 →','v-primary'):ticket.phase==='wreck'?btn('next','用一次回舵重试','v-primary'):btn('end','返回航线图','v-primary')):v?(idx<5?btn('stage-'+(idx+1),'下一站 →','v-primary'):btn('map','查看全部印章','v-primary')):btn('retry','再试同一局','v-primary');
 const plays=seen.map(a=>a.type==='pass'?(seats[a.seat]+' 不出 · 一墩收束'):(seats[a.seat]+' '+a.cards.map(cardLabel).join(' '))).join('　›　');
 page(`<div class="v-head"><span class="v-kicker">${leg}　/　${level(idx)}</span><h2>${st.name}</h2><p>${st.story}</p></div>${progressBar}
 <div class="v-board"><div class="v-observe"><div class="v-objective"><small>本局目标</small><strong>${st.title}</strong></div><div class="v-seats">${[1,2,3].map(i=>`<div class="${i===2?'ally':''}"><small>${seats[i]}</small><b>${state.hands[i].map(cardLabel).join(' ')||'已走完'}</b></div>`).join('')}</div><div class="v-trick"><small>明牌残局 · 打 2</small><strong>${!active?'本局已结':top?seats[top.seat]+' · '+comboLabel(top.combo)+' '+top.cards.map(cardLabel).join(' '):'你领出，任意合法牌型'}</strong></div>
 ${plays?`<p class="v-feed"><small>最近出牌</small> ${plays}</p>`:''}
 </div><div class="v-controls">${active?`<div class="v-section"><h3>你的手牌</h3><span>${state.hands[0].length} 张 · 点选后出牌</span></div><div class="v-hand">${state.hands[0].map(card).join('')}</div>
 <div class="v-actions">${btn('submit','出牌','v-primary',!picked.size)}${btn('pass','不出','',!top)}</div><p class="v-message" id="v-msg" role="status">${msg||'四家都是明牌，只有你能决定自己的出牌。'}</p>
 <div class="v-aux">${btn('clue',clue?'推荐一步':'给点思路','v-link')}${!daily?btn('undo','悔一步','v-link',!cmds.length):''}${daily&&ticket.lit===-1&&!cmds.length?btn('light','点亮领航灯','v-link'):''}</div>${daily?'<p class="v-fine">'+(ticket.lit===ticket.leg?'领航灯已点亮；不回舵、不看推荐过关 +3 航分。':ticket.lit===-1?'领航灯每航程限一次：首手前点亮本站，独立首过多得 3 分。':'本航程领航灯已使用。')+'</p>':''}`:`${result}<div class="v-actions">${pri}${!daily?(v?btn('retry','再练本站'):btn('undo','回到上一步','',!cmds.length)):''}</div>`}</div></div>
 <div class="v-footer">${btn('map','‹ 航线图','v-link')}${daily?'本航程自动记录':'独立练习，不计入经典胜率'}</div>`,st.name,{reset});
}
function persistTicket(){if(ticket)save(DAILY_KEY,ticket);}
function move(ids){const st=STAGES[idx];
 try{ids?play(state,0,ids):pass(state,0);}catch(e){msg=e.message;board(false);return;}
 cmds.push(ids);runBots(st,state);picked.clear();clue=false;msg='';const v=verdict(st,state);
 if(daily){ticket={...ticket,log:cmds.slice(),assisted:helped};if(v!==null)ticket=land(ticket,v);persistTicket();}
 if(v===true){const current=readProgress(load(PROGRESS_KEY));for(const [key,val] of Object.entries(current))medals[key]=Math.max(val,medals[key]||0);
   medals=award(medals,st.id,helped,rewound);save(PROGRESS_KEY,medals);
   if(daily&&ticket.phase==='arrived'){let last;try{last=JSON.parse(load(BEST_KEY))}catch{} personalBest={day:ticket.day,score:Math.max(ticket.score,personalBest?.day===ticket.day?personalBest.score:0,last?.day===ticket.day&&Number.isInteger(last?.score)&&last.score<=12?last.score:0)};save(BEST_KEY,personalBest);}
 }board(v!==null);
}
function act(action){
 if(action==='map'||action==='end')return map();
 if(action==='daily'){sync();if(!ticket||['arrived','ended'].includes(ticket.phase))ticket=blankTicket(dayOf());persistTicket();return begin(itinerary(ticket.day)[ticket.leg],true);}
 if(action.startsWith('stage-')){const i=Number(action.slice(6));if(STAGES[i])begin(i,false);return;}
 if(!state)return;
 if(action==='next'&&daily){ticket=nextLeg(ticket);persistTicket();return begin(itinerary(ticket.day)[ticket.leg],true);}
 if(action==='retry'&&!daily)return begin(idx,false);
 if(action==='undo'&&!daily&&cmds.length){cmds.pop();state=replay(STAGES[idx],cmds);picked.clear();rewound=true;clue=false;msg='已回到你上一次选择前。';return board(false);}
 if(verdict(STAGES[idx],state)!==null)return;
 if(action.startsWith('card-')){const c=state.hands[0][Number(action.slice(5))];if(!c)return;picked.has(c.id)?picked.delete(c.id):picked.add(c.id);
  const b=panel.querySelector('[data-v="'+action+'"]');b.setAttribute('aria-pressed',picked.has(c.id));panel.querySelector('[data-v="submit"]').disabled=!picked.size;msg='';panel.querySelector('#v-msg').textContent=picked.size?'已选 '+picked.size+' 张':'点选手牌';return;}
 if(action==='submit'&&picked.size)return move([...picked]);
 if(action==='pass')return move(null);
 if(action==='light'&&daily&&ticket.lit===-1&&!cmds.length){ticket.lit=ticket.leg;persistTicket();return board(false);}
 if(action==='clue'){
  if(!clue){clue=true;msg=STAGES[idx].tip+' 再点「推荐一步」会少一星。';}
  else{const route=winningRoute(STAGES[idx],state);if(!route?.length){msg='当前走法已找不到通往目标的路线。可以按自己的思路继续，或重试。';}
    else{helped=true;if(daily){ticket.assisted=true;persistTicket();}const m=route[0];picked=new Set(m?.ids||[]);msg=m?'已选中可过关路线的下一手：'+describeMove(m)+'。你决定是否打出。':'这一手选择「不出」有一条可过关路线。';}}
  board(false);
 }
}
if(entry&&dialog&&panel){
 entry.addEventListener('click',map);
 panel.addEventListener('click',event=>{const b=event.target.closest?.('[data-v]');if(b&&b.closest('.voyage')&&!b.disabled)act(b.dataset.v)});
}
