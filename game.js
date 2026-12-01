import {createGame,getLegalMoves,chooseMove,play,pass,sortHand,cardLabel,comboLabel,classify,canBeat,getTrickTimeline,getCurrentTrick,publicCardCount,suggestHandPlan,coachAdvice,coachFeedback} from './engine.js';
import {arrangeHand,computeHandLayout,assessSelection} from './hand-layout.js';
import {createGameAudio,createLocalMusic} from './audio.js';
const $=s=>document.querySelector(s), names=['你','小岚','阿曜 · 搭档','星野'], icons=['♠','☾','✦','◇'];
let settings={difficulty:'normal',speed:'normal',cardSize:'normal',handOrder:'rank',coachEnabled:false,musicEnabled:false,effectsEnabled:false,musicVolume:.28,effectsVolume:.55,...read('settings',{})}, stats=read('stats',{rounds:0,wins:0}), match=read('match',{levels:[2,2],level:2}), state=null,mode='classic',selected=new Set(),timer=null,resultTimer=null,resultEpoch=0,toastTimer=null,hintIndex=0,auto=false,paused=false,roundSaved=false,reviewIndex=0,landscapeLocked=false,selectionMove=null,selectionHistory=[],pickerOpen=false,legalCache=null,nativePaused=false,pageAway=false;
const audio=createGameAudio(settings);
const localMusic=typeof createLocalMusic==='function'?createLocalMusic():{hasTrack:()=>false,sync(){},select:()=>false,clear(){},trackName:()=>''};
const customMusicAvailable=window.location?.hostname!=='appassets.androidplatform.net';
function syncAudio(){const audible=!paused&&!document.hidden&&!$('#game').hidden;audio.configure({...settings,musicEnabled:settings.musicEnabled&&!localMusic.hasTrack()});audio.setActive(audible);localMusic.sync({musicEnabled:settings.musicEnabled,musicVolume:settings.musicVolume,isActive:audible});$('#music').textContent=settings.musicEnabled?'♫ 开':'♫ 关';$('#music').setAttribute('aria-label',settings.musicEnabled?'关闭背景音乐':'开启背景音乐')}
/* Action feedback belongs to the event that caused it, never to render().
 * An ordinary redraw (hint/resize/resume) must not deal or slam the cards again.
 * No animations gate the rules, buttons, save, result dialog or next AI turn.
 */
function isPowerMove(combo){return ['bomb','straightFlush','jokerBomb'].includes(combo?.type)}
function feelMotion(node,frames,options){
 if(!node||typeof node.animate!=='function'||document.hidden||paused||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 try{node.animate(frames,{fill:'none',easing:'cubic-bezier(.16,.76,.25,1)',...options})}catch{/* Optional on older WebViews. */}
}
function dealFeedback(){
 // Animate only rows, not 27 independent buttons. Their hit areas remain active.
 const rows=$('#hand').querySelectorAll?.('.hand-row,.hand-groups')||[];
 for(let i=0;i<rows.length;i++)feelMotion(rows[i],[
  {opacity:.78,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}
 ],{duration:210+i*40});
}
function actionFeedback(action){
 if(!action)return;
 const zone=$('#play-seat-'+action.seat);
 if(action.type==='pass'){
  feelMotion(zone?.querySelector?.('.pass-badge'),[{opacity:.5},{opacity:1}],{duration:150});return;
 }
 if(action.type!=='play')return;
 const [x,y]=[[0,8],[-12,0],[0,-9],[12,0]][action.seat]||[0,0];
 const heavy=isPowerMove(action.combo);
 const frames=[{opacity:.83,transform:`translate(${x}px,${y}px) scale(${heavy ? .94 : .985})`}];
 if(heavy)frames.push({offset:.72,opacity:1,transform:'translate(0,0) scale(1.02)'});
 frames.push({opacity:1,transform:'translate(0,0) scale(1)'});
 feelMotion(zone?.querySelector?.('.mini-hand'),frames,{duration:heavy?300:195});
}
function sound(kind='select'){audio.playEffect(kind)}
function userGesture(){if(localMusic.hasTrack())localMusic.sync({musicEnabled:settings.musicEnabled,musicVolume:settings.musicVolume,isActive:!paused&&!document.hidden&&!$('#game').hidden});return settings.musicEnabled||settings.effectsEnabled?audio.unlock():Promise.resolve(false)}
function rememberSelection(){selectionHistory.push({ids:[...selected],move:selectionMove});if(selectionHistory.length>30)selectionHistory.shift()}
function clearSelectionHistory(){selectionHistory=[];selectionMove=null;legalCache=null}
function legalMoves(){const key=state?`${state.moveNumber}:${state.turn}:${state.hands[0].map(c=>c.id).join(',')}:${state.trick?.combo?.key||''}`:'';if(legalCache?.key!==key)legalCache={key,moves:state?getLegalMoves(state,0):[]};return legalCache.moves}
function read(key,fallback){try{return JSON.parse(localStorage.getItem('guandan-'+key))??fallback}catch{return fallback}}
function save(key,data){try{localStorage.setItem('guandan-'+key,JSON.stringify(data))}catch{}}
function persist(){if(state)save('game',{state,mode,roundSaved});else try{localStorage.removeItem('guandan-game')}catch{}}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2300)}
function cancelResult(){clearTimeout(resultTimer);resultTimer=null;resultEpoch++}
function modal(html){pickerOpen=false;$('#modal').classList.remove('picker-modal');clearTimeout(timer);cancelResult();$('#modal-content').innerHTML=html;if(!$('#modal').open)$('#modal').showModal()}
function closeModal(){pickerOpen=false;$('#modal').classList.remove('picker-modal');$('#modal').close();if(state&&!$('#game').hidden){renderHand();selectionLabel()}if(state?.result)queueResult();else schedule()}
$('#modal-close').onclick=closeModal;$('#modal').addEventListener('close',()=>{pickerOpen=false;$('#modal').classList.remove('picker-modal');if(state&&!$('#game').hidden){renderHand();selectionLabel()}if(state?.result)queueResult();else schedule()});
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
function rank(r){return({11:'J',12:'Q',13:'K',14:'A',15:'小王',16:'大王'})[r]||r}
function cardHTML(c,interactive=false){const red=c.suit==='H'||c.suit==='D'||c.rank===16,wild=c.suit==='H'&&c.rank===state.level,joker=c.rank>14,suit=({H:'♥',D:'♦',S:'♠',C:'♣',J:'✦'})[c.suit];return `<${interactive?'button':'div'} class="card ${red?'red':''} ${wild?'wild':''} ${c.rank===state.level?'level':''} ${joker?'joker':''} ${selected.has(c.id)&&interactive?'selected':''}" ${interactive?`data-card="${c.id}" aria-label="${cardLabel(c)}${wild?' 逢人配':''}" aria-pressed="${selected.has(c.id)}"`:''}>${rank(c.rank)}<span class="suit">${suit}</span>${!joker?`<span class="big-suit">${suit}</span>`:''}${wild?'<span class="wild-label">百搭</span>':''}</${interactive?'button':'div'}>`}
function statsUI(){$('#resume-table').hidden=!state||!!state.result;if(state&&!state.result)$('#resume-summary').textContent=`${{classic:'经典升级',quick:'快速开局',practice:'明牌练习'}[mode]} · 打 ${rank(state.level)} · 还剩 ${state.hands[0].length} 张`;$('#stat-rounds').textContent=stats.rounds;$('#stat-wins').textContent=stats.wins;$('#stat-rate').textContent=stats.rounds?Math.round(stats.wins/stats.rounds*100)+'%':'—'}
function start(m){userGesture();cancelResult();clearSelectionHistory();mode=m;auto=false;roundSaved=false;selected.clear();hintIndex=0;state=createGame({level:m==='classic'?match.level:m==='quick'?2+Math.floor(Math.random()*13):2,difficulty:settings.difficulty,teamLevels:m==='classic'?match.levels:[2,2]});$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();persist();syncAudio();sound('deal');dealFeedback();schedule()}
for(const btn of document.querySelectorAll('[data-mode]'))btn.onclick=()=>{if(state&&!state.result){modal('<div class="modal-eyebrow">YOUR TABLE IS WAITING</div><h2>还有一局没打完</h2><p>继续当前牌局，或放弃当前牌局重新开局。</p><button class="play-button wide" id="resume">继续牌局</button><button class="secondary wide" id="restart">开始新牌局</button>');$('#resume').onclick=()=>{userGesture();closeModal();$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();syncAudio();schedule()};$('#restart').onclick=()=>{closeModal();start(btn.dataset.mode)}}else start(btn.dataset.mode)};
function render(){if(!state)return;$('#wild-reminder').textContent='♥'+rank(state.level)+' 百搭';$('#mode-label').textContent={classic:'经典升级',quick:'快速开局',practice:'明牌练习'}[mode];$('#level-label').textContent=rank(state.level);$('#score-us').textContent=rank((state.teamLevels||match.levels)[0]);$('#score-them').textContent=rank((state.teamLevels||match.levels)[1]);$('#auto').textContent='托管 '+(auto?'开':'关');for(const seat of [1,2,3]){const place=state.finished.indexOf(seat),el=$('#seat-'+seat);el.classList.toggle('active',state.turn===seat&&!state.result);el.innerHTML=`<div class="avatar">${icons[seat]}${state.turn===seat&&!state.result?'<span class="thinking-dots">•••</span>':''}</div><div class="seat-name">${names[seat]}<small>${seat===2?'我的搭档':'对手'}</small><span class="remaining ${place>=0?'finish-badge':''}">${place>=0?['头游','二游','三游','末游'][place]:state.hands[seat].length+' 张'}</span></div>`}renderTrick();const mine=state.turn===0&&!state.result&&!auto;$('#game').classList.toggle('your-turn',mine);$('#table-status').textContent=state.result?'本局结束 · 查看结算，再来一局':auto?'托管中 · 点击「托管 开」可随时接手':mine?(state.trick?(legalMoves().length?'轮到你 · 压过'+(state.trick.seat===2?'搭档':names[state.trick.seat])+'，或选择不出':'没有能接的牌 · 点击「不出」'):'自由领出 · 选一手牌开始本轮'):names[state.turn]+' 正在出牌';$('#turn-status').textContent=state.finished.includes(0)?'已出完 · 观战中':state.turn===0?'● 轮到你':'';$('#hand-count').textContent=state.hands[0].length+' 张';renderHand();$('#pass').disabled=!mine||!state.trick;$('#pass').title=!state.trick?'自由领出时必须出牌':'';$('#hint').disabled=!mine;$('#hint').textContent=settings.coachEnabled?'教练提示':hintIndex?'换个提示':'提示';$('#play').innerHTML=state.result?'查看结算':'出牌';$('#sort').disabled=state.hands[0].length===0;$('#expand-hand').disabled=state.hands[0].length===0;selectionLabel()}
/* A stroke is transactional. Preview by exposed card corners and commit ONCE
 * on release. Horizontal browsing in grouped/scrollable hands stays native.
 * Independent of game state/animation and never submits a play.
 */
let rangeStroke=null,discardRangeClick=false;
function clearRangePreview(g){
 for(const el of g?.preview||[]){el.classList.remove('feel-add');el.classList.remove('feel-drop')}
}
function abortRange(){
 if(rangeStroke?.active)discardRangeClick=true;
 clearRangePreview(rangeStroke);rangeStroke=null;
}
function syncSelectedButtons(){
 for(const b of document.querySelectorAll('[data-card]')){
  const on=selected.has(b.dataset.card);
  b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));
 }
}
function installHandStroke(hand){
 const blocked=()=>!state||state.result||auto||paused||document.hidden||$('#game').hidden||
  $('#modal').open||settings.handOrder==='group'||hand.dataset.scrollable==='true';
 // X is mapped against the original fan, not the elevated selection paint.
 function endpoint(g,x,y){
  if(x<g.left||x>g.right||y<g.top-8||y>g.bottom+8)return -1;
  for(let i=g.rects.length-1;i>=0;i--)if(x>=g.rects[i].left&&x<=g.rects[i].right)return i;
  return -1;
 }
 function preview(g,end){
  if(end===g.end)return;
  clearRangePreview(g);g.end=end;
  g.preview=end<0?[]:g.cards.slice(Math.min(g.start,end),Math.max(g.start,end)+1);
  for(const node of g.preview)node.classList.add(g.add?'feel-add':'feel-drop');
 }
 function track(e){
  const g=rangeStroke;if(!g||e.pointerId!==g.pointer)return;
  if(blocked()||!g.cards[0].isConnected){abortRange();return}
  const dx=Math.abs(e.clientX-g.x),dy=Math.abs(e.clientY-g.y);
  if(!g.active&&dy>10&&dy>dx){abortRange();discardRangeClick=true;return}
  const end=endpoint(g,e.clientX,e.clientY);
  if(!g.active&&(dx<9||dx<dy||end<0||end===g.start))return;
  g.active=true;preview(g,end);
 }
 hand.addEventListener('pointerdown',e=>{
  if(!e.isPrimary){abortRange();discardRangeClick=true;return}
  discardRangeClick=false;abortRange();
  if(e.button!==0||blocked())return;
  const btn=e.target.closest?.('[data-card]'),row=btn?.closest('.hand-row');
  if(!row||!hand.contains(row))return;
  const cards=[...row.querySelectorAll('[data-card]')],start=cards.indexOf(btn);
  if(start<0)return;
  const rects=cards.map(n=>n.getBoundingClientRect());
  rangeStroke={pointer:e.pointerId,x:e.clientX,y:e.clientY,start,end:-1,cards,rects,add:!selected.has(btn.dataset.card),
   left:Math.min(...rects.map(r=>r.left)),right:Math.max(...rects.map(r=>r.right)),
   top:Math.min(...rects.map(r=>r.top)),bottom:Math.max(...rects.map(r=>r.bottom)),active:false,preview:[]};
 });
 hand.addEventListener('pointermove',track);
 // Some Android browsers otherwise carry a horizontal swipe into a fling,
 // consuming the very next tap (e.g. Undo). Only claim a confirmed stroke.
 hand.addEventListener('touchmove',e=>{if(rangeStroke?.active&&e.cancelable)e.preventDefault()},{passive:false});
 hand.addEventListener('pointerup',e=>{
  if(rangeStroke?.pointer!==e.pointerId)return;
  track(e);const g=rangeStroke;
  if(!g?.active){abortRange();return}
  // A fast release may arrive before the last move. Never commit outside the row.
  const end=endpoint(g,e.clientX,e.clientY);preview(g,end);
  if(end>=0&&!blocked()){
   userGesture();rememberSelection();selectionMove=null;
   for(const node of g.preview){const id=node.dataset.card;if(g.add)selected.add(id);else selected.delete(id)}
   syncSelectedButtons();selectionLabel();sound('select');
  }
  abortRange();
 });
 hand.addEventListener('pointercancel',e=>{if(rangeStroke?.pointer===e.pointerId){abortRange();discardRangeClick=true}});
 hand.addEventListener('pointerleave',e=>{if(rangeStroke?.pointer===e.pointerId&&e.pointerType==='mouse')abortRange()});
 hand.addEventListener('click',e=>{
  // Do not swallow keyboard/assistive clicks. New pointerdown resets the gate.
  if(discardRangeClick&&e.detail>0){discardRangeClick=false;e.preventDefault();e.stopPropagation()}
 },true);
}
installHandStroke($('#hand'));
function cardSelection(id){if(state?.result||auto)return;userGesture();rememberSelection();selectionMove=null;selected.has(id)?selected.delete(id):selected.add(id);syncSelectedButtons();selectionLabel();if(pickerOpen)pickerStatus();sound('select')}
function renderHand(){
 abortRange();
 document.body?.classList.toggle('large-cards',settings.cardSize==='large');
 const cards=arrangeHand(state.hands[0],state.level,settings.handOrder),hand=$('#hand');
 const layout=computeHandLayout(cards.length,hand.clientWidth||window.innerWidth,window.innerHeight,settings.cardSize==='large');
 hand.classList.toggle('grouped',settings.handOrder==='group');
 hand.style.setProperty('--card-width',layout.cardWidth+'px');hand.style.setProperty('--card-step',layout.step+'px');hand.style.setProperty('--row-width',layout.rowWidth+'px');hand.classList.toggle('scrollable',layout.scrollable);hand.dataset.scrollable=String(layout.scrollable);
 $('#sort').textContent=({rank:'点数排序',group:'同点分组',suit:'花色排序'})[settings.handOrder]+' ⇅';
 if(settings.handOrder==='group'){
  const groups=[];for(const c of cards){let g=groups[groups.length-1];if(!g||g[0].rank!==c.rank||g.length===3)groups.push(g=[]);g.push(c)}
  hand.innerHTML='<div class="hand-groups">'+groups.map(g=>'<div class="rank-stack">'+g.map((c,i)=>'<div class="stack-slot" style="--stack-index:'+i+'">'+cardHTML(c,true)+'</div>').join('')+'</div>').join('')+'</div>';
 }else{
  let html='';for(let i=0;i<cards.length;i+=layout.perRow)html+='<div class="hand-row">'+cards.slice(i,i+layout.perRow).map(c=>cardHTML(c,true)).join('')+'</div>';hand.innerHTML=html||'<div class="hand-empty">手牌已出完 · 为搭档加油</div>';
 }
 for(const b of document.querySelectorAll('[data-card]'))b.onclick=()=>cardSelection(b.dataset.card);
}

function selectionAssessment(){return assessSelection(state.hands[0].filter(c=>selected.has(c.id)),state.level,state.trick?.combo,selectionMove?.combo)}
function selectionLabel(){
 if(!state)return;const a=selectionAssessment(),mine=state.turn===0&&!state.result&&!auto,n=selected.size,el=$('#selection-status');
 $('#play').disabled=!state.result&&(!mine||!a.valid);$('#clear').disabled=n===0;$('#undo').disabled=selectionHistory.length===0;
 el.classList.toggle('valid',a.valid);el.classList.toggle('invalid',!!n&&!a.valid);
 if(!n)el.textContent=auto?'正在自动出牌':settings.handOrder==='group'?'左右滑动看分组 · 点牌选择':$('#hand').dataset.scrollable==='true'?'左右滑动看余牌 · 可展开大牌选择':'点牌单选 · 横划同一行连选，松手确认';
 else el.textContent=`已选 ${n} 张 · ${a.combo?comboLabel(a.combo):'暂不成牌'}${!mine?' · 等轮到你再出':a.valid?' · 可以出牌':a.reason==='too-small'?' · 压不过桌面':' · 请调整组合'}`;
}
function pickerStatus(){const a=selectionAssessment();$('#picker-status').textContent=$('#selection-status').textContent;$('#picker-play').disabled=state.turn!==0||auto||!a.valid;$('#picker-clear').disabled=!selected.size}
function showPicker(){
 modal(`<div class="modal-eyebrow">大牌选牌</div><h2>每张牌，看清再选</h2><p class="picker-tip">点击牌面选择或取消，选好后可直接出牌。</p><div class="picker-grid" id="picker-grid"></div><div class="picker-footer"><p id="picker-status"></p><div><button class="secondary" id="picker-clear">清空</button><button class="secondary" id="picker-done">选好了</button><button class="play-button" id="picker-play">出这手牌</button></div></div>`);
 pickerOpen=true;$('#modal').classList.add('picker-modal');$('#picker-grid').innerHTML=arrangeHand(state.hands[0],state.level,settings.handOrder).map(c=>cardHTML(c,true)).join('');
 for(const b of document.querySelectorAll('[data-card]'))b.onclick=()=>cardSelection(b.dataset.card);
 $('#picker-clear').onclick=()=>{rememberSelection();selected.clear();selectionMove=null;for(const b of document.querySelectorAll('[data-card]')){b.classList.remove('selected');b.setAttribute('aria-pressed','false')}selectionLabel();pickerStatus()};
 $('#picker-done').onclick=closeModal;$('#picker-play').onclick=()=>{const ids=[...selected],declaration=selectionMove?.combo;closeModal();move(ids,declaration)};pickerStatus();
}
$('#expand-hand').onclick=showPicker;

function move(ids,declaration=null){try{const actor=state.turn;const advice=actor===0&&!auto&&settings.coachEnabled?coachAdvice(state,actor):null;play(state,state.turn,ids,declaration);sound(isPowerMove(state.lastAction?.combo)?'bomb':'play');if(actor===0){selected.clear();clearSelectionHistory()}else{selectionMove=null;legalCache=null}hintIndex=0;render();actionFeedback(state.lastAction);persist();afterMove();if(advice)showCoachFeedback(coachFeedback(advice,state.lastAction))}catch(e){sound('error');toast(e.message||'这手牌暂时不能出')}}
function passTurn(){try{const seat=state.turn;const advice=seat===0&&!auto&&settings.coachEnabled?coachAdvice(state,seat):null;pass(state,seat);sound('pass');if(seat===0){selected.clear();clearSelectionHistory()}else{selectionMove=null;legalCache=null}hintIndex=0;render();actionFeedback(state.lastAction);if(state.lastAction?.trickClosed)$('#table-status').textContent=(state.lastAction.partnerLead?'接风领出':'本轮结束')+' · '+$('#table-status').textContent;persist();afterMove();if(advice)showCoachFeedback(coachFeedback(advice,state.lastAction))}catch(e){toast(e.message)}}
function queueResult(){cancelResult();if(!state?.result||paused||document.hidden||$('#game').hidden||$('#modal').open)return;const completed=state,epoch=resultEpoch;resultTimer=setTimeout(()=>{if(epoch!==resultEpoch)return;resultTimer=null;if(state===completed&&!paused&&!document.hidden&&!$('#game').hidden&&!$('#modal').open)showResult()},600)}
function afterMove(){if(state.result){clearTimeout(timer);settleRound();queueResult()}else schedule()}
function schedule(){clearTimeout(timer);if(paused||document.hidden||$('#modal').open||$('#game').hidden||!state||state.result)return;if(state.turn===0&&!auto)return;timer=setTimeout(()=>{if(paused||$('#modal').open||!state||state.result)return;try{const m=chooseMove(state,state.turn);if(m)move(m.ids,m.combo);else passTurn()}catch(e){console.error(e);toast('牌局发生异常，请返回大厅重新开局')}},settings.speed==='fast'?650:settings.speed==='slow'?1900:1300)}
$('#play').onclick=()=>{userGesture();state?.result?showResult():move([...selected],selectionMove?.combo)};$('#pass').onclick=()=>{userGesture();passTurn()};$('#clear').onclick=()=>{rememberSelection();selected.clear();selectionMove=null;renderHand();selectionLabel()};
$('#undo').onclick=()=>{const previous=selectionHistory.pop();if(!previous)return;selected=new Set(previous.ids.filter(id=>state.hands[0].some(c=>c.id===id)));selectionMove=previous.move;renderHand();selectionLabel()};
function showCoachAdvice(){const a=coachAdvice(state,0);if(!a)return;modal(`<div class="modal-eyebrow">教练 · ${a.lesson}</div><h2>${a.move?comboLabel(a.move.combo):'建议不出'}</h2><p>${a.reason}</p><div class="coach-cards">${a.move?a.move.cards.map(cardLabel).join(' '):'保留手牌'}</div><p class="coach-note">仅依据公开信息与当前手牌，建议不保证最佳。你仍然决定怎么打。</p><button class="play-button wide" id="coach-select">${a.move?'选中这些牌':'返回牌桌'}</button>`);$('#coach-select').onclick=()=>{if(a.move&&state.turn===0&&!state.result&&!auto){rememberSelection();selected=new Set(a.move.ids);selectionMove=a.move;hintIndex=0}closeModal()}}
function showCoachFeedback(f){if(!f)return;modal(`<div class="modal-eyebrow">教练 · ${f.lesson}</div><h2>${f.title}</h2><p>${f.explanation}</p><div class="coach-card"><b>教练原建议</b><p>${f.suggested}</p><small>${f.recommendation}</small></div><p class="coach-note">这是教学建议，不按胜负倒推判断，也不读取对手暗牌。</p><button class="play-button wide" id="coach-continue">继续牌局</button>`);$('#coach-continue').onclick=closeModal}
$('#hint').onclick=()=>{userGesture();if(settings.coachEnabled)return showCoachAdvice();const moves=legalMoves();if(!moves.length)return toast('没有能接的牌，可以选择不出');rememberSelection();const m=moves[hintIndex++%moves.length];selectionMove=m;selected=new Set(m.ids);render();sound('select')};
$('#sort').onclick=()=>{const orders=['rank','group','suit'];settings.handOrder=orders[(orders.indexOf(settings.handOrder)+1)%orders.length];save('settings',settings);renderHand();selectionLabel()};
$('#auto').onclick=()=>{userGesture();auto=!auto;selected.clear();clearSelectionHistory();render();schedule();toast(auto?'已托管，再点一次就能接手':'已接手，轮到你时可出牌')};
$('#home').onclick=()=>{clearTimeout(timer);cancelResult();persist();$('#game').hidden=true;$('#lobby').hidden=false;document.body?.classList.remove('playing');syncAudio();statsUI()};
$('#resume-table').onclick=()=>{userGesture();$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();syncAudio();schedule()};
$('#music').onclick=async()=>{settings.musicEnabled=!settings.musicEnabled;save('settings',settings);syncAudio();if(settings.musicEnabled){const available=await userGesture();if(settings.musicEnabled)toast(available?'轻音乐已开启 · 设置里可单独调音量':'此设备暂时无法播放声音，牌局仍可继续')}else toast('背景音乐已关闭')};

function settleRound(){if(!state?.result||roundSaved)return;const r=state.result;stats.rounds++;if(r.winnerTeam===0)stats.wins++;save('stats',stats);if(mode==='classic'){match=r.matchWon?{levels:[2,2],level:2}:{levels:r.teamLevels||state.teamLevels,level:r.nextLevel};save('match',match)}roundSaved=true;persist();statsUI()}
function showResult(){if(!state?.result)return;settleRound();const r=state.result,win=r.winnerTeam===0;sound(win?'win':'lose');modal(`<div class="modal-eyebrow">ROUND COMPLETE</div><div class="result-icon">${win?'✦':'♠'}</div><h2 class="result-title">${win?'默契制胜！':'再来，下一局！'}</h2><p style="text-align:center">${win?'你与阿曜赢下本局':'小岚与星野赢下本局'} · 升 ${r.upgrade} 级</p><div class="result-ranks">${r.order.map((s,i)=>`<div><b>${r.tiedLast?.includes(s)?'双下': ['头游','二游','三游','末游'][i]}</b>${names[s]}</div>`).join('')}</div><p>${mode==='classic'?`${r.matchWon?'打过 A，本场升级赛完成！下一场从 2 开始。':'下一局打 '+rank(r.nextLevel)+'。'}休闲升级模式不进行进贡、还贡。`:'换副牌，再试试新的配合。'}</p><button class="play-button wide" id="next-round">再来一局 ↗</button><button class="secondary wide" id="back-lobby">返回大厅</button>`);$('#next-round').onclick=()=>{closeModal();start(mode)};$('#back-lobby').onclick=()=>{closeModal();state=null;persist();$('#game').hidden=true;$('#lobby').hidden=false;document.body?.classList.remove('playing');syncAudio();statsUI()}}
function showHelp(){modal(`<div class="modal-eyebrow">3 步上手</div><h2>和对面的阿曜，一起赢</h2><div class="guide-step"><b>1</b><div><h3>先选牌，再出牌</h3><p>点击牌面选中。牌型合法且能压过桌面时，「出牌」才会亮起。牌太密？点「展开选牌」。</p><div class="guide-cards">A♠ A♥ <span>对子</span>　7♠ 7♥ 7♣ 8♠ 8♥ <span>三带二</span></div></div></div><div class="guide-step"><b>2</b><div><h3>接不上，也可以不出</h3><p>跟牌要同类型、同张数并且更大。点「提示」会选好一手，再点可换一个建议；不会替你出牌。自由领出时不能不出。</p></div></div><div class="guide-step"><b>3</b><div><h3>帮搭档先出完</h3><p>你和阿曜同队，拿到头游就赢。搭档二游升 3 级、三游升 2 级、末游升 1 级。红桃级牌是百搭，但不能代替王。</p></div></div><details><summary>支持的牌型与大小</summary><p>单张、对子、三张、三带二；5 张顺子、3 连对、2 连三张（钢板）；4 张以上同点数炸弹、同花顺、四王炸。</p><p>级牌高于 A，小王和大王更大。顺子按自然点数，A 可在最小或最大端，不能绕回。炸弹压普通牌；同花顺压 5 张及以下炸弹，低于 6 张及以上炸弹；四王炸最大。</p></details><details><summary>接风、升级与休闲规则</summary><p>其余有效玩家都不出，本轮最后出牌者重新领出；若已出完，仍有牌的搭档接风。A 必须实打，打 A 时搭档进前三即可通关并重置为 2。</p><p>本版为离线休闲升级，不含进贡、还贡、抗贡及连续三次不过 A 退级，不支持真人联网。</p></details><details><summary>音乐、存档和练习</summary><p>背景音乐和音效默认关闭，点击 ♫ 或在设置中开启；各自音量单独保存。切到后台会暂停。返回大厅会保存当前牌局。「明牌练习」可在记录中查看四家手牌。在设置中开启掼蛋教练，点击教练提示会说明建议；每次手动出牌或不出后可查看点评。</p></details>`)}
$('#help').onclick=showHelp;$('#quick-guide').onclick=showHelp;$('#table-help').onclick=showHelp;
$('#settings').onclick=showSettings;$('#game-settings').onclick=showSettings;
function showSettings(){modal(`<div class="modal-eyebrow">牌桌设置</div><h2>打得舒服，最重要</h2><div class="settings-row"><span>掼蛋教练<small>出牌建议与逐手点评</small></span><button class="toggle ${settings.coachEnabled?'on':''}" id="coach-toggle">${settings.coachEnabled?'开启':'关闭'}</button></div><div class="settings-row"><label for="difficulty">AI 难度 <small>下局生效</small></label><select id="difficulty"><option value="easy">轻松</option><option value="normal">标准</option><option value="hard">挑战</option></select></div><div class="settings-row"><label for="speed">出牌节奏</label><select id="speed"><option value="slow">慢慢打</option><option value="normal">舒适</option><option value="fast">快速</option></select></div><div class="settings-row"><label for="card-size">手牌字号</label><select id="card-size"><option value="normal">标准</option><option value="large">大字</option></select></div><div class="settings-row"><span>背景音乐<small>原创轻松旋律 · 离线播放</small></span><button class="toggle ${settings.musicEnabled?'on':''}" id="music-toggle">${settings.musicEnabled?'开启':'关闭'}</button></div><div class="volume-row"><label for="music-volume">音乐音量</label><input id="music-volume" type="range" min="0" max="100" step="5" value="${Math.round(settings.musicVolume*100)}"><output id="music-value">${Math.round(settings.musicVolume*100)}%</output></div><div class="settings-row"><span>操作音效<small>选牌、出牌、炸弹、结算</small></span><button class="toggle ${settings.effectsEnabled?'on':''}" id="sound">${settings.effectsEnabled?'开启':'关闭'}</button></div><div class="volume-row"><label for="effect-volume">音效音量</label><input id="effect-volume" type="range" min="0" max="100" step="5" value="${Math.round(settings.effectsVolume*100)}"><output id="effect-value">${Math.round(settings.effectsVolume*100)}%</output></div>${customMusicAvailable?`<div class="settings-row"><label for="local-music">本地背景音乐<small>仅浏览器当前会话，文件不上传</small></label><input type="file" id="local-music" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"></div><p id="local-track-name"></p><button class="secondary wide" id="local-music-clear">恢复原创音乐</button>`:''}<p>声音只会在你开启后播放，切到后台自动暂停。AI 只读自己的牌和公开信息；提示是合法建议，不代表最佳打法。</p>`);
 $('#card-size').value=settings.cardSize;$('#card-size').onchange=e=>{settings.cardSize=e.target.value;save('settings',settings);if(state)renderHand()};$('#difficulty').value=settings.difficulty;$('#speed').value=settings.speed;$('#difficulty').onchange=e=>{settings.difficulty=e.target.value;save('settings',settings)};$('#speed').onchange=e=>{settings.speed=e.target.value;save('settings',settings)};
 const toggle=(id,key)=>{$(id).onclick=()=>{settings[key]=!settings[key];save('settings',settings);userGesture();syncAudio();$(id).textContent=settings[key]?'开启':'关闭';$(id).classList.toggle('on',settings[key]);if(key==='effectsEnabled')sound('select')}};toggle('#sound','effectsEnabled');toggle('#music-toggle','musicEnabled');toggle('#coach-toggle','coachEnabled');if(customMusicAvailable){$('#local-track-name').textContent=localMusic.hasTrack()?localMusic.trackName():'当前使用原创音乐';$('#local-music').onchange=e=>{const f=e.target.files?.[0];if(!f)return;if(!localMusic.select(f))return toast('请选择有效的 50 MB 以内音频文件');settings.musicEnabled=true;save('settings',settings);$('#local-track-name').textContent=localMusic.trackName();$('#music-toggle').textContent='开启';$('#music-toggle').classList.add('on');syncAudio();userGesture()};$('#local-music-clear').onclick=()=>{localMusic.clear();$('#local-track-name').textContent='当前使用原创音乐';syncAudio();userGesture()}};const toggleCoach=$('#coach-toggle').onclick;$('#coach-toggle').onclick=()=>{toggleCoach();if(state)$('#hint').textContent=settings.coachEnabled?'教练提示':'提示'};
 for(const [id,key,out] of [['music-volume','musicVolume','music-value'],['effect-volume','effectsVolume','effect-value']])$('#'+id).oninput=e=>{settings[key]=Number(e.target.value)/100;$('#'+out).textContent=e.target.value+'%';save('settings',settings);syncAudio()};
}

function renderTrick(){const round=getCurrentTrick(state);$('#played').innerHTML=`<span class="trick-number">第 ${round.number} 轮</span><span class="trick-phase">${state.trick?'跟牌':'自由领出'}</span>`;for(let seat=0;seat<4;seat++){const el=$('#play-seat-'+seat),last=round.lastActions[seat],p=round.plays[seat],winning=state.trick?.seat===seat;el.classList.toggle('winning',winning);el.style.setProperty('--played-count',p?.cards.length||1);el.classList.toggle('waiting-turn',state.turn===seat&&!state.result);el.innerHTML=`<div class="play-owner">${seat===0?'你':seat===2?'搭档':names[seat]}${winning?'<span class="lead-mark">当前最大</span>':''}${last?.type==='pass'?'<span class="pass-badge">不出</span>':''}</div>${p?`<div class="mini-hand">${p.cards.map(c=>cardHTML(c)).join('')}</div><div class="play-combo${isPowerMove(p.combo)?' feel-power':''}">${comboLabel(p.combo)} · ${p.cards.length} 张</div>`:'<div class="empty-play">'+(state.finished.includes(seat)?'已出完':'等待出牌')+'</div>'}`}}
function reviewTrick(index){const rounds=getTrickTimeline(state);if(!rounds.length){toast('还没有出牌记录');return}reviewIndex=Math.max(0,Math.min(index,rounds.length-1));const r=rounds[reviewIndex];modal(`<div class="modal-eyebrow">TRICK REPLAY · ${reviewIndex+1} / ${rounds.length}</div><h2>第 ${r.number} 轮回看</h2><div class="review-controls"><button class="secondary" id="review-prev" ${reviewIndex===0?'disabled':''}>上一轮</button><span>${r.closed||state.result&&reviewIndex===rounds.length-1?'已结束':'进行中'} · ${r.actions.length} 次操作</span><button class="secondary" id="review-next" ${reviewIndex===rounds.length-1?'disabled':''}>下一轮</button></div><div class="review-seats">${[2,1,3,0].map(seat=>{const p=r.plays[seat],a=r.lastActions[seat];return `<div class="review-seat ${r.winnerSeat===seat?'review-winner':''}"><strong>${names[seat]}</strong>${r.winnerSeat===seat?'<small>本轮最大</small>':''}<div>${p?p.cards.map(cardLabel).join(' '):'未出牌'}</div><em>${p?comboLabel(p.combo):''}${a?.type==='pass'?' · 不出':''}</em></div>`}).join('')}</div><h3>本轮完整顺序</h3><div class="history-list">${r.actions.map(e=>`<div class="history-entry">${formatHistory(e)}</div>`).join('')}</div>`);$('#review-prev').onclick=()=>reviewTrick(reviewIndex-1);$('#review-next').onclick=()=>reviewTrick(reviewIndex+1)}
$('#previous-trick').onclick=()=>{const rounds=getTrickTimeline(state),i=rounds.length-1,target=rounds[i]?.closed||state.result?i:i-1;if(target<0)return toast('还没有结束的一轮，可打开牌局记录查看当前轮');reviewTrick(target)};
$('#history').onclick=()=>{const rounds=getTrickTimeline(state);modal(`<div class="modal-eyebrow">TABLE JOURNAL</div><h2>整局出牌记录</h2><button class="secondary wide" id="card-count">查看公开记牌</button><button class="secondary wide" id="hand-plan">手牌拆解建议</button>${mode==='practice'?`<div class="practice-hands">${state.hands.map((hand,i)=>`<p><strong>${names[i]} · ${hand.length} 张</strong><br>${sortHand(hand,state.level).map(cardLabel).join(' ')}</p>`).join('')}</div>`:''}<div class="history-list">${rounds.length?rounds.map((r,i)=>`<button class="history-round" id="round-${i}"><b>第 ${r.number} 轮</b><span>${r.actions.length} 次操作 · ${r.closed||state.result&&i===rounds.length-1?'已结束':'进行中'}</span><small>${r.winnerSeat!==null?names[r.winnerSeat]+'领出最大牌':''}</small></button>`).reverse().join(''):'尚未出牌，先来一手吧。'}</div>`);rounds.forEach((r,i)=>$('#round-'+i).onclick=()=>reviewTrick(i));$('#card-count').onclick=showCardCount;$('#hand-plan').onclick=showHandPlan};
function formatHistory(e){return `${names[e.seat]||''} ${e.type==='pass'?'不出':e.cards?.map(cardLabel).join(' ')||'出牌'} ${e.combo?'· '+comboLabel(e.combo):''}${e.trickClosed?' · 本轮结束':''}`}
function showCardCount(){const counts=publicCardCount(state,0);modal(`<div class="modal-eyebrow">PUBLIC CARD COUNT</div><h2>公开记牌 · 外面还有 ${counts.total} 张</h2><p>仅扣除你的手牌与已经公开打出的牌，统计搭档和对手合计的未见牌。无法确定牌在哪一家。</p><div class="card-count-grid">${Array.from({length:15},(_,i)=>i+2).map(r=>`<div class="card-count-item"><b>${rank(r)}</b><span>${counts.remaining[r]}</span></div>`).join('')}</div><p>未见红桃级牌：${counts.wildRemaining} 张（已经计入对应点数）</p><button class="secondary wide" id="card-count-back">返回出牌记录</button>`);$('#card-count-back').onclick=()=>$('#history').onclick()}
function showHandPlan(){const plan=suggestHandPlan(state.hands[0],state.level);modal(`<div class="modal-eyebrow">HAND PLAN</div><h2>手牌拆解 · 约 ${plan.estimatedPlays} 手</h2><p>仅按你目前手牌生成一种合法拆法，未预测跟牌或对手动作，不是最佳出牌顺序。</p><div class="history-list">${plan.groups.map((g,i)=>`<div class="card-count-item"><b>${i+1}. ${comboLabel(g.combo)}</b><span>${g.cards.map(cardLabel).join(' ')}</span></div>`).join('')||'手牌已经出完。'}</div><button class="secondary wide" id="plan-back">返回出牌记录</button>`);$('#plan-back').onclick=()=>$('#history').onclick()}
$('#history-top').onclick=()=>$('#history').onclick();
$('#orientation').onclick=async()=>{landscapeLocked=!landscapeLocked;$('#orientation').textContent=landscapeLocked?'自动旋转':'横屏';if(window.location?.hostname==='appassets.androidplatform.net'){window.location.href='https://appassets.androidplatform.net/ui/'+(landscapeLocked?'landscape':'auto');return}try{if(landscapeLocked){await document.documentElement.requestFullscreen?.();if(window.screen?.orientation?.lock)await window.screen.orientation.lock('landscape');else toast('请将手机横放；此浏览器不支持锁定方向')}else{window.screen?.orientation?.unlock?.();if(document.fullscreenElement)await document.exitFullscreen?.()}}catch{toast('请开启手机自动旋转后横放，牌桌会自动适配')}};
function syncLifecycle(){paused=nativePaused||pageAway||document.hidden;if(paused){clearTimeout(timer);cancelResult();persist();syncAudio()}else{syncAudio();if(state?.result)queueResult();else schedule()}}
document.addEventListener('visibilitychange',syncLifecycle);window.addEventListener('guandan-pause',()=>{nativePaused=true;syncLifecycle()});window.addEventListener('guandan-resume',()=>{nativePaused=false;syncLifecycle()});window.addEventListener('pagehide',()=>{pageAway=true;syncLifecycle()});window.addEventListener('pageshow',()=>{pageAway=false;syncLifecycle()});window.addEventListener('resize',()=>{if(state&&!$('#game').hidden){renderHand();selectionLabel()}});statsUI();const saved=read('game',null);if(saved?.state?.hands?.length===4){state=saved.state;mode=saved.mode||'classic';roundSaved=!!saved.roundSaved;settleRound();}statsUI();syncAudio();
