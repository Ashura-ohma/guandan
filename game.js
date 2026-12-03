import {beginTribute,getTributeChoices,receivedTribute,tributeRecommendation,chooseTributeCard,submitTribute,tributePending,validTributeSnapshot,validAFailures,validAChallengeSnapshot,createGame,getLegalMoves,distinctHints,chooseMove,play,pass,sortHand,cardLabel,comboLabel,classify,canBeat,getTrickTimeline,getCurrentTrick,publicCardCount,publicKnownTribute,suggestHandPlan,coachAdvice,coachFeedback} from './engine.js';
import {arrangeHand,computeHandLayout,assessSelection,sameDeclaration} from './hand-layout.js';
import {createGameAudio,createLocalMusic} from './audio.js';
const $=s=>document.querySelector(s), names=['你','小岚','阿曜 · 搭档','星野'], icons=['♠','☾','✦','◇'];
const failedStorageReads=new Map();
let checkpointObserved=false,checkpointRaw=null,checkpointConflict=false;
const checkpointConflictNotice='另一窗口已更新存档，本窗口只保留临时进度，不会覆盖更新的进度。返回大厅读取最新存档。';
const failedStorageWrites=new Set(), storageWriteNotice='本机存储不可用或已满，本局仍可玩，但新进度可能无法保存。';
let aiEpoch=0;
let settings=normalizeSettings(read('settings',{})), stats=normalizeStats(read('stats',{})), match=normalizeMatch(read('match',{})), state=null,mode='classic',selected=new Set(),timer=null,resultTimer=null,resultEpoch=0,toastTimer=null,hintIndex=0,auto=false,paused=false,roundSaved=false,reviewIndex=0,landscapeLocked=false,selectionMove=null,selectionHistory=[],pickerOpen=false,legalCache=null,nativePaused=false,pageAway=false;
const audio=createGameAudio(settings);
let announcedAudioRound=null,audioGestureEpoch=0,audioActionEpoch=0,routeAudioPaused=false;
const localMusic=typeof createLocalMusic==='function'?createLocalMusic():{hasTrack:()=>false,sync(){},select:()=>false,clear(){},trackName:()=>''};
const customMusicAvailable=window.location?.hostname!=='appassets.androidplatform.net';
function localTrackLabel(){const track=localMusic.getState?.();return localMusic.hasTrack()?localMusic.trackName()+(track?.error?' · 此文件暂无法播放，请更换音频。':''):'当前使用原创音乐'}
function syncAudio(){const audible=!routeAudioPaused&&!paused&&!document.hidden&&!$('#game').hidden;audio.configure({...settings,musicEnabled:settings.musicEnabled&&!localMusic.hasTrack()});audio.setActive(audible);const localPlayback=localMusic.sync({musicEnabled:settings.musicEnabled,musicVolume:settings.musicVolume,isActive:audible&&!audio.getState?.()?.previewMode});if(localMusic.hasTrack())Promise.resolve(localPlayback).then(()=>{const label=$('#local-track-name');if(label)label.textContent=localTrackLabel()});$('#music').textContent=routeAudioPaused?'♫ 暂停':settings.musicEnabled?'♫ 开':'♫ 关';$('#music').setAttribute('aria-label',routeAudioPaused?'恢复设备声音':settings.musicEnabled?'关闭背景音乐':'开启背景音乐');const restore=$('#audio-restore');if(restore)restore.hidden=!routeAudioPaused}
/* Action feedback belongs to the event that caused it, never to render().
 * An ordinary redraw (hint/resize/resume) must not deal or slam the cards again.
 * No animations gate the rules, buttons, save, result dialog or next AI turn.
 */
function isPowerMove(combo){return ['bomb','straightFlush','jokerBomb'].includes(combo?.type)}
const ownedMotions=new Set();
function cancelOwnedMotions(){
 for(const motion of ownedMotions)try{motion.cancel()}catch{}
 ownedMotions.clear();
}
const reduceMotionPreference=window.matchMedia?.('(prefers-reduced-motion: reduce)');
const onMotionPreference=event=>{if(event.matches)cancelOwnedMotions()};
if(typeof reduceMotionPreference?.addEventListener==='function')
 reduceMotionPreference.addEventListener('change',onMotionPreference);
else reduceMotionPreference?.addListener?.(onMotionPreference);
function feelMotion(node,frames,options){
 if(!node||typeof node.animate!=='function'||document.hidden||paused||reduceMotionPreference?.matches||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 try{
  const motion=node.animate(frames,{fill:'none',easing:'cubic-bezier(.16,.76,.25,1)',...options});
  if(motion&&typeof motion.cancel==='function'){
   ownedMotions.add(motion);
   const release=()=>ownedMotions.delete(motion);
   if(motion.finished&&typeof motion.finished.then==='function')motion.finished.then(release,release);
   else{motion.addEventListener?.('finish',release,{once:true});motion.addEventListener?.('cancel',release,{once:true})}
  }
 }catch{/* Optional on older WebViews. */}
}
function dealFeedback(){
 // Animate only rows, not 27 independent buttons. Their hit areas remain active.
 const rows=$('#hand').querySelectorAll?.('.hand-row,.hand-groups')||[];
 for(let i=0;i<rows.length;i++)feelMotion(rows[i],[
  {opacity:.78},{opacity:1}
 ],{duration:210+i*40});
}
function actionFeedback(action){
 if(!action)return;
 const zone=$('#play-seat-'+action.seat);
 if(action.type==='pass'){
  feelMotion(zone?.querySelector?.('.pass-badge'),[{opacity:.38,transform:'scale(.89)'},{opacity:1,transform:'scale(1)'}],{duration:165});return;
 }
 if(action.type!=='play')return;
 const [x,y]=[[0,21],[-22,0],[0,-16],[22,0]][action.seat]||[0,0];
 const heavy=isPowerMove(action.combo);
 const frames=[{opacity:.48,transform:`translate(${x}px,${y}px) scale(${heavy ? .94 : .985})`}];
 if(heavy)frames.push({offset:.72,opacity:1,transform:'translate(0,0) scale(1.02)'});
 frames.push({opacity:1,transform:'translate(0,0) scale(1)'});
 feelMotion(zone?.querySelector?.('.mini-hand'),frames,{duration:heavy?300:205});
}
function sound(kind='select',detail){return audio.playEffect(kind,detail)}
// Resume during the initial click is asynchronous on some WebViews. Never
// block dealing on sound, nor replay a cue after its table has changed.
function cueAfterGesture(kind,ready,detail){
 const epoch=++audioGestureEpoch;
 if(sound(kind,detail)||!settings.effectsEnabled)return;
 const target=state,turn=state?.moveNumber,started=Date.now();
 ready.then(ok=>{if(ok&&epoch===audioGestureEpoch&&state===target&&state?.moveNumber===turn&&Date.now()-started<450&&!paused&&!document.hidden&&!$('#game').hidden)sound(kind,detail)}).catch(()=>{});
}
function cueAfterCommit(kind,ready,detail){
 // Rules commit synchronously; only sound may arrive after the native
 // resume promise. Never ask the AI or renderer to wait for audio hardware.
 if(sound(kind,detail)||!ready||!settings.effectsEnabled)return;
 const table=state,move=state?.moveNumber,started=Date.now(),lifecycle=audioActionEpoch;
 Promise.resolve(ready).then(ok=>{
  if(ok&&lifecycle===audioActionEpoch&&state===table&&state?.moveNumber===move&&
    Date.now()-started<450&&!paused&&!document.hidden&&!$('#game').hidden&&!routeAudioPaused)
   sound(kind,detail);
 }).catch(()=>{});
}
function syncMusicScene(){
 // Only visible counts and public game phase; no use of opponents' ranks.
 if(!state)return;
 audio.setScene(state.result?'settled':tributePending(state)?'opening':
   state.finished.length||state.hands.some(hand=>hand.length>0&&hand.length<=5)?'endgame':
   state.moveNumber<8?'opening':'table');
}
function userGesture(enteringTable=false){if(routeAudioPaused||paused||document.hidden||(!enteringTable&&$('#game').hidden))return Promise.resolve(false);const hasLocal=localMusic.hasTrack();
 const local=hasLocal?localMusic.sync({musicEnabled:settings.musicEnabled,musicVolume:settings.musicVolume,isActive:!paused&&!document.hidden&&(enteringTable||!$('#game').hidden)&&!audio.getState?.()?.previewMode}):false;
 return (settings.musicEnabled&&settings.musicVolume>0&&!hasLocal)||(settings.effectsEnabled&&settings.effectsVolume>0)?audio.unlock():Promise.resolve(local).then(Boolean);
}
function rememberSelection(){selectionHistory.push({ids:[...selected],move:selectionMove});if(selectionHistory.length>30)selectionHistory.shift()}
function clearSelectionHistory(){selectionHistory=[];selectionMove=null;legalCache=null}
function legalMoves(){
 const combo=state?.trick?.combo,key=state?`${state.moveNumber}:${state.turn}:${state.level}:${state.tribute?.phase||''}:${!!state.result}:${state.hands[0].map(c=>c.id).join(',')}:${combo?.type||''}:${combo?.size||''}:${combo?.key??''}`:'';
 if(legalCache?.key!==key||legalCache?.state!==state)legalCache={key,state,moves:state?getLegalMoves(state,0):[],hints:null};
 return legalCache.moves;
}
function hintChoices(){const moves=legalMoves();if(legalCache.hints===null)legalCache.hints=distinctHints(moves);return legalCache.hints}
// The active hand and its credited statistics share a single atomic localStorage record.
// The separate stats/match keys are retained as compatibility mirrors, never authoritative
// when a versioned checkpoint is present.
function objectRecord(value){return !!value&&typeof value==='object'&&!Array.isArray(value)}
function levelValue(v){return Number.isInteger(v)&&v>=2&&v<=14}
function seatValue(v){return Number.isInteger(v)&&v>=0&&v<4}
function integerIn(v,min,max){return Number.isSafeInteger(v)&&v>=min&&v<=max}
function validLevels(v){return Array.isArray(v)&&v.length===2&&v.every(levelValue)}
function normalizeSettings(raw){
 const defaults={difficulty:'normal',speed:'normal',cardSize:'normal',handOrder:'rank',venue:'lantern',highContrastUI:false,coachEnabled:false,variedAIEnabled:false,tributeEnabled:false,aChallengeEnabled:false,musicEnabled:false,effectsEnabled:false,quietTable:false,musicVolume:.28,effectsVolume:.55};
 const result={...defaults,...(objectRecord(raw)?raw:{})};
 for(const [k,allowed] of Object.entries({difficulty:['easy','normal','hard'],speed:['slow','normal','fast'],cardSize:['normal','large'],handOrder:['rank','group','suit'],venue:['lantern','bamboo']}))if(!allowed.includes(result[k]))result[k]=defaults[k];
 for(const k of ['coachEnabled','variedAIEnabled','tributeEnabled','aChallengeEnabled','musicEnabled','effectsEnabled','quietTable','highContrastUI'])if(typeof result[k]!=='boolean')result[k]=defaults[k];
 for(const k of ['musicVolume','effectsVolume'])if(typeof result[k]!=='number'||!Number.isFinite(result[k]))result[k]=defaults[k];else result[k]=Math.min(1,Math.max(0,result[k]));
 return result;
}
function normalizeStats(raw){
 const rounds=integerIn(raw?.rounds,0,Number.MAX_SAFE_INTEGER-1)?raw.rounds:0;
 const wins=integerIn(raw?.wins,0,rounds)?raw.wins:0;
 return {rounds,wins,journey:normalizeJourney(raw?.journey)};
}
function normalizeMatch(raw){
 if(!validLevels(raw?.levels)||!levelValue(raw?.level))return {levels:[2,2],level:2};
 const clean={...raw,levels:[...raw.levels],level:raw.level};if(!Array.isArray(clean.lastOrder)||clean.lastOrder.length!==4||!clean.lastOrder.every(seatValue)||new Set(clean.lastOrder).size!==4)delete clean.lastOrder;if(!validAFailures(clean.aFailures,clean.levels))delete clean.aFailures;return clean;
}
function storedCard(c){
 return objectRecord(c)&&typeof c.id==='string'&&/^[\w-]{1,48}$/.test(c.id)&&integerIn(c.rank,2,16)&&(c.rank>14?c.suit==='J':['S','H','C','D'].includes(c.suit));
}
// A genuine active table contains each of the 108 physical cards exactly once
// across remaining hands and public plays. IDs encode pack/suit/rank; accepting
// merely unique arbitrary strings would silently continue a damaged deck.
function physicalCard(c){
 const m=/^([01])-([SHCDJ])-(\d+)$/.exec(c.id);return !!m&&m[2]===c.suit&&m[3]===String(c.rank)&&(c.pack===undefined||c.pack===Number(m[1]));
}
function storedCards(cards,min=0,max=27){return Array.isArray(cards)&&integerIn(cards.length,min,max)&&cards.every(storedCard)&&new Set(cards.map(c=>c.id)).size===cards.length}
function storedCombo(v,size){
 return objectRecord(v)&&['single','pair','triple','fullHouse','straight','pairRun','tripleRun','bomb','straightFlush','jokerBomb'].includes(v.type)&&v.size===size&&Number.isFinite(v.key)&&integerIn(v.rank,2,16);
}
function storedPlay(v){return objectRecord(v)&&seatValue(v.seat)&&storedCards(v.cards,1,10)&&storedCombo(v.combo,v.cards.length)}
function validHistory(action){return objectRecord(action)&&seatValue(action.seat)&&(action.type==='play'?storedPlay(action):action.type==='pass'&&Array.isArray(action.cards)&&action.cards.length===0)}
function validFinish(r){
 return objectRecord(r)&&r.order?.length===4&&Array.isArray(r.order)&&r.order.every(seatValue)&&new Set(r.order).size===4&&[0,1].includes(r.winnerTeam)&&integerIn(r.upgrade,1,3)&&validLevels(r.teamLevels)&&levelValue(r.nextLevel)&&typeof r.matchWon==='boolean'&&(!('tiedLast' in r)||(Array.isArray(r.tiedLast)&&r.tiedLast.every(seatValue)));
}
// Rebuild the original post-exchange hands from physical public plays, then
// run the same legality engine. A syntactically valid JSON checkpoint must
// not fabricate turn order, a trick, or a winner and receive credit on load.
function historyConsistent(s){
 if(s.moveNumber!==s.history.length||s.history.some((a,i)=>a.number!==undefined&&a.number!==i+1))return false;
 const initial=s.hands.map(h=>h.slice());
 for(const a of s.history)if(a.type==='play')initial[a.seat].push(...a.cards);
 if(!initial.every(h=>h.length===27))return false;
 if(!s.history.length)return s.passes===0&&s.trick===null&&s.lastTrick==null&&s.lastAction==null&&!s.result&&!s.finished.length;
 if(tributePending(s)||(s.tribute?.leader!==undefined&&s.tribute.leader!==s.history[0].seat))return false;
 const replay={version:1,level:s.level,teamLevels:s.teamLevels?[...s.teamLevels]:[s.level,s.level],...(s.aFailures===undefined?{}:{aFailures:[...s.aFailures]}),difficulty:s.difficulty,turn:s.history[0].seat,hands:initial,trick:null,passes:0,finished:[],result:null,history:[],lastAction:null,lastTrick:null,moveNumber:0};
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const optional=(actual,expected,fields)=>fields.every(k=>actual[k]===undefined||equal(actual[k],expected[k]));
 const combo=(a,b)=>!!a&&!!b&&['type','rank','key','size','bomb','bombTier','pairRank','suit'].every(k=>a[k]===b[k])&&optional(a,b,['wildUsed','wildAssignments','sequence']);
 const sameCards=(a,b)=>a.length===b.length&&a.every((c,i)=>physicalCard(c)&&c.id===b[i].id);
 const publicAction=(a,b)=>!!a&&!!b&&a.type===b.type&&a.seat===b.seat&&sameCards(a.cards,b.cards)&&(a.type==='pass'||combo(a.combo,b.combo))&&optional(a,b,['number','finish','place','trickClosed','nextSeat','partnerLead']);
 const tableTrick=(a,b)=>a==null||b==null?a==null&&b==null:a.seat===b.seat&&sameCards(a.cards,b.cards)&&combo(a.combo,b.combo)&&optional(a,b,['nextSeat','partnerLead']);
 try{
  for(const a of s.history){
   if(a.type==='play')play(replay,a.seat,a.cards.map(c=>c.id),a.combo);else pass(replay,a.seat);
   if(!publicAction(a,replay.lastAction))return false;
  }
 }catch{return false}
 if(s.turn!==replay.turn||s.passes!==replay.passes||!equal(s.finished,replay.finished)||!tableTrick(s.trick,replay.trick)||s.lastTrick!==undefined&&!tableTrick(s.lastTrick,replay.lastTrick)||s.lastAction!=null&&(!validHistory(s.lastAction)||!publicAction(s.lastAction,replay.lastAction)))return false;
 if(!s.result||!replay.result)return !s.result&&!replay.result;
 return ['winnerTeam','order','upgrade','nextLevel','teamLevels','matchWon'].every(k=>equal(s.result[k],replay.result[k]))&&optional(s.result,replay.result,['finished','doubleDown','partnerPlace','previousLevel','tiedLast','aFailures','demotedTeams']);
}
function checkedState(s){
 if(!objectRecord(s)||!levelValue(s.level)||!Array.isArray(s.hands)||s.hands.length!==4||!s.hands.every(h=>storedCards(h))||!Array.isArray(s.finished)||!s.finished.every(seatValue)||new Set(s.finished).size!==s.finished.length)return false;
 if(s.version!==undefined&&s.version!==1)return false;
 if(s.variedAI!==undefined&&typeof s.variedAI!=='boolean')return false;
 if(!validTributeSnapshot(s)||!validAChallengeSnapshot(s))return false;
 if(s.teamLevels!==undefined&&!validLevels(s.teamLevels))return false;
 if(!Array.isArray(s.history)||s.history.length>500||!s.history.every(validHistory)||!integerIn(s.moveNumber,0,500)||!integerIn(s.passes,0,3))return false;
 const dealt=s.hands.flat().concat(s.history.filter(a=>a.type==='play').flatMap(a=>a.cards));
 if(dealt.length!==108||!dealt.every(physicalCard)||new Set(dealt.map(c=>c.id)).size!==dealt.length)return false;
 if(!s.hands.every((h,i)=>s.finished.includes(i)===(h.length===0)))return false;
 if(s.trick!==null&&!storedPlay(s.trick))return false;
 if(s.trick&&s.trick.cards.some(c=>s.hands.some(h=>h.some(d=>d.id===c.id))))return false;
 if(s.lastTrick!=null&&!storedPlay(s.lastTrick))return false;
 if(!historyConsistent(s))return false;
 if(s.result!==null)return s.turn===null&&validFinish(s.result);
 return seatValue(s.turn)&&s.hands[s.turn].length>0&&s.trick?.seat!==s.turn;
}
function restoreCheckpoint(){
 const raw=read('game',null);
 if(raw===null)return;
 if(!objectRecord(raw)||raw.schema!==undefined&&raw.schema!==2){failedStorageReads.set('game','旧牌局格式无法恢复，仍可开始新局。');return}
 if(raw.schema===2){
  if(integerIn(raw.stats?.rounds,0,Number.MAX_SAFE_INTEGER-1)&&integerIn(raw.stats?.wins,0,raw.stats.rounds))stats=normalizeStats(raw.stats);
  else failedStorageReads.set('game','对局统计已尝试从上次兼容记录恢复。');
  if(validLevels(raw.match?.levels)&&levelValue(raw.match?.level))match=normalizeMatch(raw.match);
  else failedStorageReads.set('game','升级记录已尝试从上次兼容记录恢复。');
 }
 if(raw.state===null)return;
 if(!['classic','quick','practice'].includes(raw.mode??'classic')||!checkedState(raw.state)){
  failedStorageReads.set('game','上次牌局记录不完整，无法安全继续。积分仍会尽量保留；开始新局将替换旧牌局。');return;
 }
 // A versioned terminal checkpoint and its credited statistics are atomic.
 // An absent/nonboolean marker is ambiguous, not proof that credit is owed.
 // Keep already-readable counters/match, but never silently settle twice.
 if(raw.schema===2&&raw.state.result&&typeof raw.roundSaved!=='boolean'){
  failedStorageReads.set('game','上次牌局的结算标记不完整。为避免重复计分，本局未自动入账，已保存统计仍保留；开始新局将替换此记录。');return;
 }
 state=raw.state;mode=raw.mode??'classic';roundSaved=raw.roundSaved===true&&!!state.result;
 if(!validLevels(state.teamLevels))state.teamLevels=[...match.levels];
 if(!['easy','normal','hard'].includes(state.difficulty))state.difficulty=settings.difficulty;
 if(!validHistory(state.lastAction))state.lastAction=state.history.at(-1)||null;
 settleRound();
}
function paintStorageNotice(){const notice=checkpointConflict?checkpointConflictNotice:failedStorageWrites.size?storageWriteNotice:failedStorageReads.get('game')||failedStorageReads.values().next().value||'';const el=$('#save-warning');if(el){el.hidden=!notice;el.textContent=notice}const reload=$('#save-reload');if(reload)reload.hidden=!checkpointConflict;
 const banner=$('#table-save-warning'),message=$('#table-save-text'),action=$('#table-save-action');
 const tableNotice=checkpointConflict?'另一窗口已保存更新进度；本桌临时进度不会覆盖存档。':failedStorageWrites.has('game')?'存档失败 · 当前牌局进度未保存。':'';
 if(banner){banner.hidden=!tableNotice;document.body?.classList.toggle('has-table-storage-warning',!!tableNotice)}
 if(message&&message.textContent!==tableNotice)message.textContent=tableNotice;
 if(action)action.textContent=checkpointConflict?'读取最新':'重试保存';
}
function flagCheckpointConflict(){if(!checkpointConflict){checkpointConflict=true;paintStorageNotice();toast(checkpointConflictNotice)}}
function failStorageWrite(key){const warn=failedStorageWrites.size===0;failedStorageWrites.add(key);paintStorageNotice();if(warn)toast(storageWriteNotice)}
function read(key,fallback){try{const raw=localStorage.getItem('guandan-'+key);if(key==='game'){checkpointRaw=raw;checkpointObserved=true}return JSON.parse(raw)??fallback}catch{if(!failedStorageReads.has(key))failedStorageReads.set(key,'本机记录暂时无法读取，已使用安全默认值。');return fallback}}
function save(key,data,required=true,encoded){
 try{localStorage.setItem('guandan-'+key,encoded??JSON.stringify(data));const recoveredWrite=failedStorageWrites.delete(key),recoveredRead=failedStorageReads.delete(key);if(recoveredWrite||recoveredRead)paintStorageNotice();return true}catch{
  // Compatibility mirrors are redundant once the authoritative schema:2
  // checkpoint succeeded. Failing these must not falsely say progress was lost.
  if(!required)return false;
  failStorageWrite(key);return false;
 }
}
function persist(){
 const checkpoint={schema:2,state,mode,roundSaved,stats,match};
 // A tab that has not observed the latest durable checkpoint must never
 // overwrite it on a late move, visibility change or unload. Compare the
 // exact prior serialized value (also handles legacy schemas), not just
 // moveNumber, since a fresh deal starts back at move zero.
 if(checkpointConflict)return false;
 let current,encoded;
 try{current=localStorage.getItem('guandan-game');encoded=JSON.stringify(checkpoint)}
 catch{failStorageWrite('game');return false}
 if((checkpointObserved&&current!==checkpointRaw)||(!checkpointObserved&&current!==null)){flagCheckpointConflict();return false}
 if(encoded===current&&!failedStorageWrites.has('game'))return true;
 if(!save('game',checkpoint,true,encoded))return false;
 checkpointObserved=true;checkpointRaw=encoded;
 // The newly saved main record also contains valid stats and match values.
 const statsRead=failedStorageReads.delete('stats'),matchRead=failedStorageReads.delete('match');if(statsRead||matchRead)paintStorageNotice();
 if(state?.result&&roundSaved){save('stats',stats,false);save('match',match,false)}
 return true;
}
function toast(s){$('#toast').textContent=s;$('#toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('visible'),2300)}
function cancelAI(){clearTimeout(timer);timer=null;aiEpoch++}
function cancelResult(){clearTimeout(resultTimer);resultTimer=null;resultEpoch++}
function modal(html){++audioGestureEpoch;audio.cancelPreview?.();
 abortRange(true);pickerOpen=false;const dialog=$('#modal'),content=$('#modal-content');
 const wasOpen=dialog.open,oldTitle=content.querySelector?.('h2')?.textContent,oldFocus=document.activeElement?.id;
 dialog.classList.remove('picker-modal');cancelAI();cancelResult();content.innerHTML=html;
 const title=content.querySelector?.('h2');if(title)dialog.setAttribute('aria-label',title.textContent);
 if(!wasOpen)dialog.showModal();
 // The native dialog remains open between nested screens. If its old button
 // disappeared, focus the new heading rather than an orphaned body focus.
 // Same-screen redraws preserve an enabled control (e.g. replay arrows).
 if(title){
  const same=wasOpen&&oldTitle===title.textContent&&oldFocus?document.getElementById?.(oldFocus):null;
  if(same&&dialog.contains?.(same)&&!same.disabled&&!same.hidden)same.focus?.({preventScroll:true});
  else{dialog.scrollTop=0;title.tabIndex=-1;title.focus?.({preventScroll:true})}
 }
}
function closeModal(){++audioGestureEpoch;audio.cancelPreview?.();pickerOpen=false;$('#modal').classList.remove('picker-modal');$('#modal').close();if(state&&!$('#game').hidden){renderHand();selectionLabel()}if(state?.result)queueResult();else schedule()}
$('#modal-close').onclick=closeModal;$('#modal').addEventListener('cancel',()=>{++audioGestureEpoch});$('#modal').addEventListener('close',()=>{
 // Native close is asynchronous; an old close event must not reset a newer open dialog.
 if($('#modal').open)return;
 audio.cancelPreview?.();pickerOpen=false;$('#modal').classList.remove('picker-modal');if(state&&!$('#game').hidden){renderHand();selectionLabel()}if(state?.result)queueResult();else schedule()});
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
function rank(r){return({11:'J',12:'Q',13:'K',14:'A',15:'小王',16:'大王'})[r]||r}
// Spoken names use language, not glyph pronunciation; distinguish both decks.
function spokenCard(c){
 const suit={S:'黑桃',H:'红桃',C:'梅花',D:'方块',J:''}[c.suit]||'';
 const special=c.rank===state.level?(c.suit==='H'?'，逢人配':'，级牌'):'';
 return suit+rank(c.rank)+special+(c.pack===0?'，第一副':c.pack===1?'，第二副':'');
}
/* Fully exposed cards print their real suit pips. The compact hand corner,
 * grouped hand, selection semantics and aria-label remain authoritative. */
const facePipPositions={2:[[50,14],[50,86]],3:[[50,14],[50,50],[50,86]],4:[[22,14],[78,14],[22,86],[78,86]],5:[[22,14],[78,14],[50,50],[22,86],[78,86]],6:[[22,14],[78,14],[22,50],[78,50],[22,86],[78,86]],7:[[22,14],[78,14],[50,32],[22,50],[78,50],[22,86],[78,86]],8:[[22,14],[78,14],[50,32],[22,50],[78,50],[50,68],[22,86],[78,86]],9:[[22,12],[78,12],[22,37],[78,37],[50,50],[22,63],[78,63],[22,88],[78,88]],10:[[22,12],[78,12],[50,25],[22,37],[78,37],[22,63],[78,63],[50,75],[22,88],[78,88]]};
function printedFace(c,suit){
 const positions=facePipPositions[c.rank];
 if(positions)return `<span class="face-print numbered" data-face-rank="${c.rank}" aria-hidden="true">${positions.map(([x,y])=>`<span class="face-pip${y>50?' inverse':''}" style="--pip-x:${x}%;--pip-y:${y}%">${suit}</span>`).join('')}</span><span class="face-corner" aria-hidden="true">${rank(c.rank)}${suit}</span>`;
 if(c.rank===14)return `<span class="face-print face-ace" data-face-rank="14" aria-hidden="true"><span>${suit}</span></span><span class="face-corner" aria-hidden="true">A${suit}</span>`;
 if(c.rank>14)return `<span class="face-print face-joker" data-face-rank="${c.rank}" aria-hidden="true"><span>✦</span><small>${rank(c.rank)}</small></span>`;
 return `<span class="face-print face-court" data-face-rank="${c.rank}" aria-hidden="true"><span>${rank(c.rank)}</span><small>${suit}</small></span><span class="face-corner" aria-hidden="true">${rank(c.rank)}${suit}</span>`;
}
function cardHTML(c,interactive=false,stacked=false,fullFace=false){
 const red=c.suit==='H'||c.suit==='D'||c.rank===16,wild=c.suit==='H'&&c.rank===state.level,
  joker=c.rank>14,suit=({H:'♥',D:'♦',S:'♠',C:'♣',J:'✦'})[c.suit];
 // Grouped cards overlap vertically: their entire rank and suit must occupy
 // the exposed top strip, not the default button's vertically centered text.
 const content=stacked?`<span class="stack-corner" aria-hidden="true"><span class="stack-rank">${rank(c.rank)}</span>${joker?'':`<span class="stack-suit">${suit}</span>`}</span><span class="stack-pip" aria-hidden="true">${suit}</span>`:
  `${rank(c.rank)}<span class="suit">${suit}</span>${!joker?`<span class="big-suit">${suit}</span>`:''}`;
 return `<${interactive?'button':'div'} class="card ${red?'red':''} ${wild?'wild':''} ${c.rank===state.level?'level':''} ${joker?'joker':''} ${selected.has(c.id)&&interactive?'selected':''} ${stacked?'stack-card':''}" ${interactive?`data-card="${c.id}" aria-label="${spokenCard(c)}" aria-pressed="${selected.has(c.id)}"`:''}>${content}${fullFace&&!stacked&&interactive?printedFace(c,suit):''}${wild?'<span class="wild-label">百搭</span>':''}</${interactive?'button':'div'}>`;
}
function applyContrast(){document.body?.classList.toggle('high-contrast-ui',settings.highContrastUI===true)}
function applyVenue(){
 const bamboo=settings.venue==='bamboo';document.body?.setAttribute('data-venue',settings.venue);
 const title=$('#atelier-title'),eyebrow=$('#venue-eyebrow'),tagline=$('#venue-tagline'),folio=$('#venue-folio'),control=$('#venue-switch');
 if(title)title.innerHTML=bamboo?'竹院<br><span>牌局</span>':'星曜<br><span>牌局</span>';
 if(eyebrow)eyebrow.innerHTML=bamboo?'GARDEN CLUB <i></i>':'ORBIT CLUB <i></i>';
 if(tagline)tagline.textContent=bamboo?'轻松开局，默契搭档。':'一张桌，四个方向。';
 if(folio)folio.textContent=bamboo?'GARDEN':'ORBIT';
 if(control){control.textContent=bamboo?'换景 · 竹院':'换景 · 星曜';control.setAttribute('aria-label',bamboo?'当前场景竹院牌局，切换场景':'当前场景星曜牌局，切换场景')}
}
if($('#venue-switch'))$('#venue-switch').onclick=()=>{settings.venue=settings.venue==='bamboo'?'lantern':'bamboo';save('settings',settings);applyVenue()};
function statsUI(){$('#resume-table').hidden=!state||!!state.result;if(state&&!state.result){const left=state.hands[0].length,played=Math.max(0,Math.min(27,27-left));$('#resume-summary').textContent=`${{classic:'经典升级',quick:'快速开局',practice:'明牌练习'}[mode]} · 打 ${rank(state.level)}`;$('#resume-detail').textContent=left===0?'你已出完 · 等待搭档':`你的手牌：已出 ${played} · 还剩 ${left}`;$('#resume-progress').value=played;}$('#stat-rounds').textContent=stats.rounds;$('#stat-wins').textContent=stats.wins;$('#stat-rate').textContent=stats.rounds?Math.round(stats.wins/stats.rounds*100)+'%':'—';paintStorageNotice()}
function focusTableEntry(){
 const status=$('#table-status');status.tabIndex=-1;status.focus?.({preventScroll:true});
}
function focusLobbyEntry(){
 const resume=$('#resume-table');
 const target=!resume.hidden&&!resume.disabled?resume:document.querySelector('[data-mode="classic"]');
 target?.focus?.({preventScroll:true});
}
function start(m){if(!inputAwake())return;orientationGeneration++;cancelOwnedMotions();++audioActionEpoch;++audioGestureEpoch;audio.beginRound?.();const ready=userGesture(true);cancelAI();cancelResult();clearSelectionHistory();mode=m;auto=false;roundSaved=false;selected.clear();hintIndex=0;state=createGame({level:m==='classic'?match.level:m==='quick'?2+Math.floor(Math.random()*13):2,difficulty:settings.difficulty,variedAI:settings.variedAIEnabled,teamLevels:m==='classic'?match.levels:[2,2],...(m==='classic'&&settings.aChallengeEnabled?{aFailures:validAFailures(match.aFailures,match.levels)?match.aFailures:[0,0]}:{})});if(m==='classic'&&settings.tributeEnabled&&match.lastOrder){try{beginTribute(state,{order:match.lastOrder});if(state.tribute?.phase==='resisted')toast(tributeReport())}catch{toast('缺少有效上局名次，这副不贡还')}}$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();focusTableEntry();persist();syncAudio();cueAfterGesture('deal',ready);dealFeedback();schedule()}
for(const btn of document.querySelectorAll('[data-mode]'))btn.onclick=()=>{if(!inputAwake())return;if(state&&!state.result){modal('<div class="modal-eyebrow">YOUR TABLE IS WAITING</div><h2>还有一局没打完</h2><p>继续当前牌局，或放弃当前牌局重新开局。</p><button class="play-button wide" id="resume">继续牌局</button><button class="secondary wide" id="restart">开始新牌局</button>');$('#resume').onclick=()=>{if(!inputAwake())return;userGesture(true);closeModal();$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();focusTableEntry();syncAudio();schedule()};$('#restart').onclick=()=>{if(!inputAwake())return;closeModal();start(btn.dataset.mode)}}else start(btn.dataset.mode)};
function paintTableStatus(mine){
 const el=$('#table-status');let text,detail;
 if(state.result)text='本局结束 · 查看结算，再来一局';
 else if(auto)text='托管中 · 点击「托管 开」可随时接手';
 else if(mine&&!state.trick)text='自由领出 · 选一手牌开始本轮';
 else if(mine){
  const target=state.trick.combo,partner=state.trick.seat===2;
  const leader=partner?'搭档领先':names[state.trick.seat]+'领先',can=legalMoves().length>0;
  // Present both legal choices neutrally; partner control is context, not a
  // rule forbidding a useful overtake. Only public declarations are shown.
  const action=can?(partner?'可不出，也可接牌':'可接牌或不出'):'没有能接的牌 · 可不出';
  text=leader+' · '+action+' · '+comboLabel(target);
  detail=leader+' · '+declarationTitle(target)+' · '+action;
 }else text=names[state.turn]+' 正在出牌';
 el.textContent=text;el.title=detail||text;
}
const publicMarkup=new WeakMap();
function patchPublicMarkup(node,html){
 if(publicMarkup.get(node)===html)return;
 node.innerHTML=html;publicMarkup.set(node,html);
}
function render(){if(!state)return;syncMusicScene();$('#wild-reminder').textContent='♥'+rank(state.level)+' 百搭';$('#mode-label').textContent={classic:'经典升级',quick:'快速开局',practice:'明牌练习'}[mode];$('#level-label').textContent=rank(state.level);$('#score-us').textContent=rank((state.teamLevels||match.levels)[0]);$('#score-them').textContent=rank((state.teamLevels||match.levels)[1]);$('#auto').textContent='托管 '+(auto?'开':'关');$('#auto').setAttribute('aria-pressed',String(auto));$('#auto').setAttribute('aria-label',auto?'停止托管，接手牌局':'开始托管');$('#auto').disabled=!!state.result||!inputAwake();for(const seat of [1,2,3]){const place=state.finished.indexOf(seat),el=$('#seat-'+seat);const active=state.turn===seat&&!state.result,status=place>=0?['头游','二游','三游','末游'][place]:state.hands[seat].length+' 张';el.classList.toggle('active',active);el.setAttribute('data-finish',place>=0?String(place+1):'');el.setAttribute('data-team',seat===2?'ally':'rival');el.setAttribute('role','group');el.setAttribute('aria-label',`${names[seat]}，${seat===2?'我方搭档':'对手'}，${status}${active?'，正在出牌':''}`);patchPublicMarkup(el,`<div class="avatar">${icons[seat]}${active?'<span class="thinking-dots" aria-hidden="true">•••</span>':''}</div><div class="seat-name">${names[seat]}<small>${seat===2?'我的搭档':'对手'}</small><span class="remaining ${place>=0?'finish-badge':''}">${status}</span></div>`)}renderTrick();const mine=canHumanTurn();$('#game').classList.toggle('your-turn',mine);paintTableStatus(mine);$('#turn-status').textContent=state.finished.includes(0)?'已出完 · 观战中':state.turn===0?'● 轮到你':'';$('#hand-count').textContent=state.hands[0].length+' 张';renderHand();$('#pass').disabled=!mine||!state.trick;$('#pass').title=!state.trick?'自由领出时必须出牌':'';$('#hint').disabled=!mine;$('#hint').textContent=settings.coachEnabled?'教练提示':hintIndex?'换个提示':'提示';$('#play').innerHTML=state.result?'查看结算':'出牌';$('#sort').disabled=state.hands[0].length===0;$('#expand-hand').disabled=state.hands[0].length===0;selectionLabel()}
/* A stroke is transactional. Preview by exposed card corners and commit ONCE
 * on release. Horizontal browsing in grouped/scrollable hands stays native.
 * Independent of game state/animation and never submits a play.
 */
let rangeStroke=null,discardRangeClick=false,strokeCommittedUntil=0;
function clearRangePreview(g){
 for(const el of g?.preview||[]){el.classList.remove('feel-add');el.classList.remove('feel-drop')}
}
function abortRange(releaseClick=false){
 if(rangeStroke&&(rangeStroke.active||releaseClick))discardRangeClick=true;
 clearRangePreview(rangeStroke);delete $('#selection-status').dataset.strokePreview;rangeStroke=null;
}
function paintCardOwnership(){
 if(!state)return;
 const locked=!canEditSelection();
 for(const b of document.querySelectorAll('[data-card]')){b.disabled=locked;b.setAttribute('aria-disabled',String(locked))}
}
function syncSelectedButtons(){
 for(const b of document.querySelectorAll('[data-card]')){
  const on=selected.has(b.dataset.card);
  if(b.classList.contains('selected')!==on)b.classList.toggle('selected',on);
  if(b.getAttribute?.('aria-pressed')!==String(on))b.setAttribute('aria-pressed',String(on));
 }
}
function installHandStroke(hand){
 const blocked=()=>!state||state.result||tributePending(state)||auto||paused||document.hidden||$('#game').hidden||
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
  if(end<0){delete $('#selection-status').dataset.strokePreview;return;}
  const changed=g.preview.filter(node=>selected.has(node.dataset.card)!==g.add).length;
  const total=selected.size+(g.add?changed:-changed);
  $('#selection-status').dataset.strokePreview=(g.add?'连选':'取消')+' '+changed+' 张 · 松手确认（共 '+total+' 张）';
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
  abortRange();discardRangeClick=false;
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
   const ready=userGesture();rememberSelection();selectionMove=null;
   for(const node of g.preview){const id=node.dataset.card;if(g.add)selected.add(id);else selected.delete(id)}
   syncSelectedButtons();selectionLabel();strokeCommittedUntil=Date.now()+900;cueAfterGesture('select',ready,{selected:g.add,count:g.preview.length});
  }
  abortRange();
 });
 const cancelPointer=e=>{if(rangeStroke?.pointer===e.pointerId)abortRange(true)};
 hand.addEventListener('pointercancel',cancelPointer);hand.addEventListener('lostpointercapture',cancelPointer);
 hand.addEventListener('pointerleave',e=>{if(rangeStroke?.pointer===e.pointerId&&e.pointerType==='mouse')abortRange(true)});
 hand.addEventListener('click',e=>{
  // Do not swallow keyboard/assistive clicks. New pointerdown resets the gate.
  if(discardRangeClick&&e.detail>0){discardRangeClick=false;e.preventDefault();e.stopPropagation()}
 },true);
}
installHandStroke($('#hand'));
// Some mobile Chromium/WebView builds deliver pointer/touch events for the
// very next tap after a successful horizontal stroke, but suppress its click.
// Recover ONLY the next stationary touch on a table control; preventDefault
// suppresses the synthetic click, so there is exactly one ordinary activation.
// Keyboard, mouse, swipes, multitouch, later taps and disabled buttons are unchanged.
for(const id of ['undo','clear','play','pass','hint']){
 const button=$('#'+id);let candidate=null;
 button.addEventListener('touchstart',e=>{
  candidate=null;
  if(Date.now()>strokeCommittedUntil||e.touches.length!==1||button.disabled||!tableInputActive()||$('#modal').open)return;
  const t=e.touches[0];candidate={identifier:t.identifier,x:t.clientX,y:t.clientY,state,move:state.moveNumber,generation:orientationGeneration};
 },{passive:true});
 button.addEventListener('touchmove',e=>{
  if(!candidate)return;
  const t=[...e.touches].find(t=>t.identifier===candidate.identifier);
  if(e.touches.length!==1||!t||Math.hypot(t.clientX-candidate.x,t.clientY-candidate.y)>9)candidate=null;
 },{passive:true});
 button.addEventListener('touchcancel',()=>{candidate=null},{passive:true});
 button.addEventListener('touchend',e=>{
  const old=candidate;candidate=null;if(!old||!e.cancelable||e.touches.length||old.state!==state||old.move!==state?.moveNumber||old.generation!==orientationGeneration||button.disabled||!tableInputActive()||$('#modal').open)return;
  const t=[...e.changedTouches].find(t=>t.identifier===old.identifier),r=button.getBoundingClientRect();
  if(!t||Math.hypot(t.clientX-old.x,t.clientY-old.y)>9||t.clientX<r.left||t.clientX>r.right||t.clientY<r.top||t.clientY>r.bottom)return;
  e.preventDefault();strokeCommittedUntil=0;button.click();
 },{passive:false});
}

window.addEventListener('blur',()=>{strokeCommittedUntil=0;abortRange(true)});
// Keep ordinary native buttons and Tab navigation; arrows only step among
// cards when a keyboard is already focused on the fan or expanded picker.
function installCardNavigation(container){
 container.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
  const card=e.target.closest?.('[data-card]'),grid=card?.closest('#hand,#picker-grid');
  if(!grid)return;
  const cards=[...grid.querySelectorAll('[data-card]')],i=cards.indexOf(card);if(i<0)return;
  let next=null;
  if(e.key==='Home')next=cards[0];else if(e.key==='End')next=cards.at(-1);
  else if(e.key==='ArrowLeft')next=cards[i-1];else if(e.key==='ArrowRight')next=cards[i+1];
  else{
   const center=node=>{const r=node.getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}};
   const from=center(card),sign=e.key==='ArrowUp'?-1:1;let best=Infinity;
   for(const candidate of cards){
    const to=center(candidate),dy=(to.y-from.y)*sign;
    if(dy<18)continue; // Ignore the small lift of selected neighbors in the same row.
    const distance=dy*dy+4*(to.x-from.x)**2;
    if(distance<best){next=candidate;best=distance}
   }
  }
  e.preventDefault();
  if(next){next.focus({preventScroll:true});next.scrollIntoView?.({block:'nearest',inline:'nearest'})}
 });
}
installCardNavigation($('#hand'));
installCardNavigation($('#modal-content'));

function cardSelection(id){if(!state||state.result||auto||paused||document.hidden||$('#game').hidden||tributePending(state))return;const ready=userGesture();rememberSelection();selectionMove=null;selected.has(id)?selected.delete(id):selected.add(id);syncSelectedButtons();const assessment=selectionLabel();if(pickerOpen)pickerStatus(assessment);cueAfterGesture('select',ready,{selected:selected.has(id)})}
let handRenderState=null,handRenderKey='';
function renderHand(){
 document.body?.classList.toggle('large-cards',settings.cardSize==='large');
 const cards=arrangeHand(state.hands[0],state.level,settings.handOrder),hand=$('#hand');
 const layout=computeHandLayout(cards.length,hand.clientWidth||window.innerWidth,window.innerHeight,settings.cardSize==='large');
 const key=JSON.stringify([state.level,settings.handOrder,settings.cardSize,layout,cards.map(c=>[c.id,c.rank,c.suit])]);
 // AI responses often change only another seat. Preserve actual hand controls,
 // scroll, focus and active pointer targets rather than rebuilding the fan.
 if(handRenderState===state&&handRenderKey===key){syncSelectedButtons();paintCardOwnership();return}
 // A real rotation or sort may replace the fan. Keep focus on that same
 // physical card, never a different duplicate, only within the same round.
 const focused=document.activeElement;
 const focusedID=handRenderState===state&&hand.contains?.(focused)?focused?.dataset?.card:null;
 abortRange(true);handRenderState=state;handRenderKey=key;
 hand.classList.toggle('grouped',settings.handOrder==='group');
 hand.style.setProperty('--card-width',layout.cardWidth+'px');hand.style.setProperty('--card-step',layout.step+'px');hand.style.setProperty('--row-width',layout.rowWidth+'px');hand.classList.toggle('scrollable',layout.scrollable);hand.dataset.scrollable=String(layout.scrollable);
 $('#sort').textContent=({rank:'点数排序',group:'同点分组',suit:'花色排序'})[settings.handOrder]+' ⇅';
 if(settings.handOrder==='group'){
  const groups=[];for(const c of cards){let g=groups[groups.length-1];if(!g||g[0].rank!==c.rank||g.length===3)groups.push(g=[]);g.push(c)}
  hand.innerHTML='<div class="hand-groups">'+groups.map(g=>'<div class="rank-stack">'+g.map((c,i)=>'<div class="stack-slot" style="--stack-index:'+i+'">'+cardHTML(c,true,true)+'</div>').join('')+'</div>').join('')+'</div>';
 }else{
  let html='';for(let i=0;i<cards.length;i+=layout.perRow)html+='<div class="hand-row">'+cards.slice(i,i+layout.perRow).map(c=>cardHTML(c,true)).join('')+'</div>';hand.innerHTML=html||'<div class="hand-empty">手牌已出完 · 为搭档加油</div>';
 }
 for(const b of document.querySelectorAll('[data-card]'))b.onclick=()=>cardSelection(b.dataset.card);paintCardOwnership();
 if(settings.handOrder==='group'&&Number.isFinite(hand.scrollWidth)){
  const scroll=hand.scrollWidth>hand.clientWidth+1;
  hand.classList.toggle('scrollable',scroll);hand.dataset.scrollable=String(scroll);
 }
 if(focusedID){
  const next=[...(hand.querySelectorAll?.('[data-card]')||[])].find(c=>c.dataset.card===focusedID);
  if(next){next.focus({preventScroll:true});next.scrollIntoView?.({block:'nearest',inline:'nearest'})}
 }
}

function visibleHandSelection(){
 const hand=$('#hand'),cards=[...(hand.querySelectorAll?.('[data-card]')||[])].filter(c=>selected.has(c.dataset.card));
 return {hand,cards};
}
function paintHiddenSelection(){
 const hand=$('#hand'),button=$('#expand-hand');let hidden=0;
 if(selected.size&&hand.dataset.scrollable==='true'){
  const {cards}=visibleHandSelection(),box=hand.getBoundingClientRect();
  hidden=cards.filter(c=>{const x=c.getBoundingClientRect().left+7;return x<box.left||x>box.right}).length;
 }
 const next=hidden?'查看已选':'展开选牌',label=hidden?`展开大牌查看已选 ${selected.size} 张，其中 ${hidden} 张当前不在视窗内`:'展开选牌';
 if(button.textContent!==next)button.textContent=next;
 if(button.getAttribute?.('aria-label')!==label)button.setAttribute('aria-label',label);
}
function revealHintSelection(){
 const {hand,cards}=visibleHandSelection();
 if(!cards.length||hand.dataset.scrollable!=='true'){paintHiddenSelection();return}
 const box=hand.getBoundingClientRect(),rects=cards.map(c=>c.getBoundingClientRect()),
  left=Math.min(...rects.map(r=>r.left)),right=Math.max(...rects.map(r=>Math.min(r.right,r.left+25)));
 // Only an explicit hint changes the hand viewport. Keep browsing/manual
 // selection stable. If the selected spread doesn't fit, show its first card.
 const room=box.right-box.left-10;let dx=0;
 if(right-left>room)dx=left-box.left-5;
 else if(left<box.left+5)dx=left-box.left-5;
 else if(right>box.right-5)dx=right-box.right+5;
 if(dx)hand.scrollLeft+=dx;
 paintHiddenSelection();
}
$('#hand').addEventListener('scroll',paintHiddenSelection);
function selectionAssessment(){return assessSelection(state.hands[0].filter(c=>selected.has(c.id)),state.level,state.trick?.combo,selectionMove?.combo)}
// Dynamic controls can disappear or become disabled after keyboard activation.
 // Keep focus within the currently usable selection controls, not document.body.
function focusAvailable(selectors){
 if(!inputAwake())return;
 for(const selector of selectors){
  const b=$(selector);
  if(b&&!b.hidden&&!b.disabled&&b.isConnected!==false&&(!b.getClientRects||b.getClientRects().length)&&typeof b.focus==='function'){
   b.focus({preventScroll:true});return;
  }
 }
}
function selectionLabel(){
 if(!state)return;if(tributePending(state)){setDeclarationControl('#choose-declaration',0);return tributeControls()}const a=selectionAssessment(),mine=canHumanTurn(),n=selected.size,el=$('#selection-status');
 const clear=$('#clear'),undo=$('#undo'),clearFocused=document.activeElement===clear,undoFocused=document.activeElement===undo;
 $('#play').disabled=!inputAwake()||(!state.result&&(!mine||!a.valid));clear.disabled=!inputAwake()||n===0;undo.disabled=!inputAwake()||selectionHistory.length===0;
 if(clearFocused&&clear.disabled)focusAvailable(['#undo','#expand-hand']);
 if(undoFocused&&undo.disabled)focusAvailable(['#clear','#expand-hand']);
 el.classList.toggle('valid',mine&&a.valid);el.classList.toggle('invalid',mine&&!!n&&!a.valid);setDeclarationControl('#choose-declaration',mine?a.choices.length:0);
 if(!n)el.textContent=auto?'正在自动出牌':settings.handOrder==='group'?'左右滑动看分组 · 点牌选择':$('#hand').dataset.scrollable==='true'?'左右滑动看余牌 · 可展开大牌选择':'点牌单选 · 横划同一行连选，松手确认';
 else {
  const verdict=!mine?'等轮到你':a.valid?'可出牌':
   a.reason==='wrong-pattern'?'需'+comboLabel(state.trick.combo):a.reason==='need-power'?'需更强火力':a.reason==='too-small'?'压不过桌面':'暂不成牌';
  el.textContent=verdict+(a.combo?' · '+(a.choices.length>1?declarationTitle(a.combo):comboLabel(a.combo)):'')+' · '+n+' 张';
 }
 el.title=el.textContent;$('#play').title=el.textContent;paintHiddenSelection();return a;
}
function declarationTitle(c){
 const label=comboLabel(c),safeRank=r=>Number.isInteger(r)&&r>=2&&r<=16?rank(r):'?',suit=({S:'黑桃',H:'红桃',D:'方块',C:'梅花'})[c.suit]||'';
 if(c.type==='fullHouse')return label+' '+safeRank(c.rank)+'带'+safeRank(c.pairRank);
 if(Array.isArray(c.sequence))return label+' '+c.sequence.map(safeRank).join('–')+(suit?' '+suit:'');
 if(c.type==='jokerBomb')return label;
 return label+' '+safeRank(c.rank);
}
// Wildcard substitutions are public declarations once played. A short rank
// label on every seat/history entry avoids showing indistinguishable ♥2 pairs.
function publicComboLabel(c){return c&&Number.isFinite(c.wildUsed)&&c.wildUsed>0?declarationTitle(c):comboLabel(c)}
function declarationDetail(c){
 if(!c.wildAssignments?.length)return '自然牌组合';
 return c.wildAssignments.map((w,i)=>'百搭'+(c.wildAssignments.length>1?String(i+1):'')+' → '+(c.suit?({S:'♠',H:'♥',D:'♦',C:'♣'})[w.suit]:'')+rank(w.rank)).join(' · ');
}
function setDeclarationControl(selector,count){
 const button=$(selector);if(!button)return;
 const held=document.activeElement===button;
 button.hidden=count<2;
 if(held&&button.hidden)focusAvailable(selector==='#picker-declaration'?['#picker-undo','#picker-done']:['#undo','#expand-hand']);
 if(count>=2){button.textContent='牌型 '+count+'种';button.setAttribute('aria-label','可选择 '+count+' 种合法牌型')}
}
function canDeclare(){return !!state&&!state.result&&state.turn===0&&!auto&&!paused&&!document.hidden&&!$('#game').hidden&&!tributePending(state)}
function showDeclarationOptions(fromPicker=false){
 if(!canDeclare())return;
 const original=selectionAssessment();if(original.choices.length<2)return;
 const ids=[...selected],sameIds=()=>ids.length===selected.size&&ids.every(id=>selected.has(id));
 const pickerView=fromPicker?capturePickerViewport():null;
 const back=()=>fromPicker?showPicker(pickerView):closeModal();
 modal(`<div class="modal-eyebrow">逢人配 · 合法牌型</div><h2>这手牌，按哪种打？</h2><p class="declaration-help">同样的手牌可以有多种合法解释。选择只调整牌型，仍要点出牌才会打出去。</p><div class="declaration-list">${original.choices.map((c,i)=>{const active=sameDeclaration(c,original.combo);return `<button class="declaration-option${active?' current':''}" id="declaration-${i}" data-declaration-rank="${c.rank}" aria-pressed="${active}"><span><b>${declarationTitle(c)}</b><small>${declarationDetail(c)}</small></span><em>${active?'当前':'选择'}</em></button>`}).join('')}</div><button class="secondary wide" id="declaration-back">${fromPicker?'取消 · 返回大牌选牌':'取消 · 返回牌桌'}</button>`);
 $('#declaration-back').onclick=back;
 original.choices.forEach((choice,i)=>$('#declaration-'+i).onclick=()=>{
  if(!canDeclare()||!sameIds())return back();
  const latest=selectionAssessment(), legal=latest.choices.find(c=>sameDeclaration(c,choice));
  if(!legal)return back();
  if(!sameDeclaration(latest.combo,legal)){rememberSelection();selectionMove={ids:[...ids],combo:legal};}
  if(fromPicker){selectionLabel();showPicker(pickerView)}else closeModal();
 });
}
$('#choose-declaration').onclick=()=>showDeclarationOptions(false);
// A rank-group action is deliberately limited to one printed rank; it never
// adds a different-rank wildcard by inference or submits any move.
function pickerRankGroup(){
 const chosen=state.hands[0].filter(c=>selected.has(c.id));
 if(!chosen.length||!chosen.every(c=>c.rank===chosen[0].rank))return null;
 const same=state.hands[0].filter(c=>c.rank===chosen[0].rank);
 return same.length>1?{rank:chosen[0].rank,cards:same,all:same.every(c=>selected.has(c.id))}:null;
}
function paintPickerGroup(){
 const button=$('#picker-group'),group=canEditSelection()?pickerRankGroup():null,held=document.activeElement===button;
 button.hidden=!group;
 if(held&&!group)focusAvailable(['#picker-undo','#picker-done']);
 if(group)button.textContent=(group.all?'取消':'补齐')+rank(group.rank)+' · '+group.cards.length+'张';
}
function togglePickerGroup(){
 if(!pickerOpen||!state||state.result||auto||paused||document.hidden||tributePending(state))return;
 const group=pickerRankGroup();if(!group)return;
 userGesture();rememberSelection();selectionMove=null;
 for(const card of group.cards)if(group.all)selected.delete(card.id);else selected.add(card.id);
 syncSelectedButtons();pickerStatus(selectionLabel());sound('select');
}
function pickerStatus(a=selectionAssessment()){
 const observing=auto||state.result||!canEditSelection();
 $('#picker-status').textContent=auto?'托管暂停 · 仅查看，关闭后继续':state.result?'牌局已结束 · 仅查看':observing?'牌桌已暂停 · 仅查看':$('#selection-status').textContent;
 $('#picker-done').textContent=auto?'返回托管':observing?'返回牌桌':'选好了';
 const clear=$('#picker-clear'),undo=$('#picker-undo'),clearFocused=document.activeElement===clear,undoFocused=document.activeElement===undo;
 $('#picker-play').disabled=!canHumanTurn()||!a.valid;clear.disabled=!canEditSelection()||!selected.size;undo.disabled=!canEditSelection()||selectionHistory.length===0;
 setDeclarationControl('#picker-declaration',canDeclare()?a.choices.length:0);paintPickerGroup();
 if(clearFocused&&clear.disabled)focusAvailable(['#picker-undo','#picker-done']);
 if(undoFocused&&undo.disabled)focusAvailable(['#picker-clear','#picker-done']);
}
function capturePickerViewport(){
 const grid=$('#picker-grid');if(!grid?.querySelectorAll)return null;
 const top=grid.getBoundingClientRect().top,bottom=grid.getBoundingClientRect().bottom;
 const anchor=[...grid.querySelectorAll('[data-card]')].find(c=>{const r=c.getBoundingClientRect();return r.bottom>top+1&&r.top<bottom-1});
 return anchor?{anchorId:anchor.dataset.card,offset:anchor.getBoundingClientRect().top-top}:null;
}
function restorePickerViewport(view){
 const grid=$('#picker-grid');if(!grid?.querySelectorAll)return;
 const cards=[...grid.querySelectorAll('[data-card]')],bounds=grid.getBoundingClientRect();
 if(view?.anchorId){
  const anchor=cards.find(c=>c.dataset.card===view.anchorId);
  if(anchor)grid.scrollTop=Math.max(0,grid.scrollTop+anchor.getBoundingClientRect().top-bounds.top-view.offset);
  const control=$('#picker-declaration');if(!control.hidden)control.focus?.({preventScroll:true});
 }else{
  // When opening the tray from the fan, reveal the first selected card
  // instead of hiding it several rows below the visible scroll region.
  const first=cards.find(c=>selected.has(c.dataset.card));if(!first)return;
  const r=first.getBoundingClientRect();
  if(r.top<bounds.top)grid.scrollTop+=r.top-bounds.top;
  else if(r.bottom>bounds.bottom)grid.scrollTop+=r.bottom-bounds.bottom+3;
 }
}
// Chromium may clear a button's native active state between Space down/up
// immediately after a touch tap, losing the keyboard click. Keep Undo's
// activation tied to the keyboard press itself, once, with cancel semantics.
function installUndoSpace(button){
 let armed=false;
 button.addEventListener('keydown',e=>{
  if(e.key!==' '||e.altKey||e.ctrlKey||e.metaKey||button.disabled||e.defaultPrevented)return;
  e.preventDefault();if(!e.repeat)armed=true;
 });
 button.addEventListener('keyup',e=>{
  if(e.key!==' '||!armed)return;
  armed=false;e.preventDefault();
  if(button.isConnected&&!button.disabled&&document.activeElement===button)button.click();
 });
 const cancel=()=>{armed=false};
 button.addEventListener('blur',cancel);button.addEventListener('pointerdown',cancel);
}
function showPicker(view){
 if(!tableInputActive())return;
 modal(`<div class="modal-eyebrow">大牌选牌</div><h2>每张牌，看清再选</h2><p class="picker-tip">点击牌面选择或取消，选好后可直接出牌。</p><div class="picker-grid" id="picker-grid"></div><div class="picker-footer"><div class="picker-verdict"><p id="picker-status" role="status"></p><button class="text-button declaration-control" id="picker-group" hidden>同点</button><button class="text-button declaration-control" id="picker-declaration" hidden>牌型</button></div><div><button class="secondary" id="picker-clear">清空</button><button class="secondary" id="picker-undo" aria-label="撤销最近一次选牌">撤销</button><button class="secondary" id="picker-done">选好了</button><button class="play-button" id="picker-play">出这手牌</button></div></div>`);
 pickerOpen=true;$('#modal').classList.add('picker-modal');$('#picker-grid').innerHTML=arrangeHand(state.hands[0],state.level,settings.handOrder).map(c=>cardHTML(c,true,false,true)).join('');
 for(const b of document.querySelectorAll('[data-card]'))b.onclick=()=>cardSelection(b.dataset.card);paintCardOwnership();
 $('#picker-clear').onclick=()=>{if(!canEditSelection())return;rememberSelection();selected.clear();selectionMove=null;for(const b of document.querySelectorAll('[data-card]')){b.classList.remove('selected');b.setAttribute('aria-pressed','false')}pickerStatus(selectionLabel())};
 $('#picker-group').onclick=togglePickerGroup;$('#picker-undo').onclick=undoSelection;installUndoSpace($('#picker-undo'));$('#picker-done').onclick=closeModal;$('#picker-declaration').onclick=()=>showDeclarationOptions(true);$('#picker-play').onclick=()=>{if(!canHumanTurn()||tributePending(state))return;const ready=userGesture(),ids=[...selected],declaration=selectionAssessment().combo;closeModal();move(ids,declaration,ready)};pickerStatus();restorePickerViewport(view);
}
$('#expand-hand').onclick=showPicker;

function move(ids,declaration=null,ready=null){try{const actor=state.turn;const advice=actor===0&&!auto&&settings.coachEnabled?coachAdvice(state,actor):null;play(state,state.turn,ids,declaration);cueAfterCommit(isPowerMove(state.lastAction?.combo)?state.lastAction.combo.type:'play',actor===0?ready:null,{seat:actor,count:state.lastAction?.cards?.length,combo:state.lastAction?.combo?.type});if(actor===0){selected.clear();clearSelectionHistory()}else{selectionMove=null;legalCache=null}hintIndex=0;render();actionFeedback(state.lastAction);persist();afterMove();if(advice)showCoachFeedback(coachFeedback(advice,state.lastAction))}catch(e){sound('error');toast(e.message||'这手牌暂时不能出')}}
function passTurn(ready=null){try{const seat=state.turn;const advice=seat===0&&!auto&&settings.coachEnabled?coachAdvice(state,seat):null;pass(state,seat);cueAfterCommit('pass',seat===0?ready:null,{seat});if(state.lastAction?.trickClosed&&state.lastAction.partnerLead)cueAfterCommit('lead',seat===0?ready:null,{seat:state.turn});if(seat===0){selected.clear();clearSelectionHistory()}else{selectionMove=null;legalCache=null}hintIndex=0;render();actionFeedback(state.lastAction);if(state.lastAction?.trickClosed){const prefix=(state.lastAction.partnerLead?'接风领出':'本轮结束')+' · ',el=$('#table-status');el.textContent=prefix+el.textContent;el.title=prefix+el.title;}persist();afterMove();if(advice)showCoachFeedback(coachFeedback(advice,state.lastAction))}catch(e){toast(e.message)}}
function queueResult(){cancelResult();if(!state?.result||paused||document.hidden||$('#game').hidden||$('#modal').open)return;const completed=state,epoch=resultEpoch;resultTimer=setTimeout(()=>{if(epoch!==resultEpoch)return;resultTimer=null;if(state===completed&&!paused&&!document.hidden&&!$('#game').hidden&&!$('#modal').open)showResult()},600)}
function afterMove(){if(state.result){cancelAI();settleRound();queueResult()}else{if(state.turn===0&&!auto&&state.lastAction?.seat!==0&&!state.lastAction?.partnerLead)sound('yourTurn');schedule()}}
function schedule(){cancelAI();if(paused||document.hidden||$('#modal').open||$('#game').hidden||!state||state.result)return;if(state.turn===0&&!auto)return;
 const epoch=aiEpoch,expectedState=state,expectedTurn=state.turn,expectedMove=state.moveNumber;
 timer=setTimeout(()=>{if(epoch!==aiEpoch)return;timer=null;
 if(paused||document.hidden||$('#game').hidden||$('#modal').open||state!==expectedState||state.result||state.turn!==expectedTurn||state.moveNumber!==expectedMove||state.turn===0&&!auto)return;try{if(tributePending(state)){const c=chooseTributeCard(state);return commitTribute(state.turn,c.id)}const m=chooseMove(state,state.turn);if(m)move(m.ids,m.combo);else passTurn()}catch(e){console.error(e);toast('牌局发生异常，请返回大厅重新开局')}},settings.speed==='fast'?650:settings.speed==='slow'?1900:1300)}
$('#play').onclick=()=>{if(!tableInputActive()||(!state.result&&!canHumanTurn()))return;const ready=userGesture();if(tributePending(state))return showTributeChoice();state?.result?showResult():move([...selected],selectionAssessment().combo,ready)};$('#pass').onclick=()=>{if(!canHumanTurn()||tributePending(state)||!state.trick)return;const ready=userGesture();passTurn(ready)};$('#clear').onclick=()=>{if(!canEditSelection())return;rememberSelection();selected.clear();selectionMove=null;renderHand();selectionLabel()};
function undoSelection(){
 if(!canEditSelection())return;
 const previous=selectionHistory.pop();if(!previous)return;
 selected=new Set(previous.ids.filter(id=>state.hands[0].some(c=>c.id===id)));selectionMove=previous.move;
 renderHand();const assessment=selectionLabel();if(pickerOpen)pickerStatus(assessment);
}
$('#undo').onclick=undoSelection;installUndoSpace($('#undo'));
function tributeReport(){
 const t=state?.tribute;if(!t)return '';
 if(t.phase==='resisted')return '两张大王抗贡，'+names[t.head]+' 先手。';
 if(t.phase!=='done')return '本局正在完成'+(t.double?'双贡':'单贡')+'，所有还牌锁定后才公开。';
 const deck=[...state.hands.flat(),...state.history.flatMap(a=>a.cards||[])],label=id=>{const c=deck.find(c=>c.id===id);return c?cardLabel(c):'一张牌'};
 return t.pairs.map(p=>`${names[p.from]} 给 ${names[p.to]} ${label(t.offers[p.from])}，收回 ${label(t.returns[p.to])}`).join('；')+'。'+names[t.leader]+' 先手。';
}
function tributeControls(){
 const t=state.tribute,human=canHumanTurn(),verb=t.phase==='offer'?'进贡':'还贡';
 $('#table-status').textContent=(t.double?'双贡':'单贡')+' · '+names[state.turn]+' 选'+verb+'牌';$('#table-status').title=$('#table-status').textContent;
 $('#turn-status').textContent=human?'轮到你选牌':'';$('#selection-status').textContent=human?'点击右侧按钮，只列出合法选择':'正在等待对方选牌';
 $('#play').disabled=!human;$('#play').textContent='选择'+verb+'牌';
 for(const id of ['pass','hint','expand-hand','undo','clear'])$('#'+id).disabled=true;
}
function commitTribute(seat,id,ready=null){
 submitTribute(state,seat,id);cueAfterCommit('pairExchange',seat===0?ready:null,{seat});selected.clear();clearSelectionHistory();persist();render();
 if(!tributePending(state))toast('换牌完成 · '+names[state.turn]+' 先手，详情见记录');schedule();
}
function showTributeChoice(){
 if(!canHumanTurn()||!tributePending(state))return;
 const t=state.tribute,offering=t.phase==='offer',choices=getTributeChoices(state),gift=receivedTribute(state,0),recommendation=tributeRecommendation(state,0);
 modal(`<div class="modal-eyebrow">局间贡还 · ${t.double?'双贡':'单贡'}</div><h2>${offering?'选一张进贡牌':'选一张还贡牌'}</h2><p>${offering?'必须选最大单牌（红桃级牌除外）。有相同大小时，你可以决定给哪张。':'收到 '+(gift?cardLabel(gift):'贡牌')+'。选牌力不超过 10 的牌；若全手都更大，则还最小牌。'}</p>${recommendation?`<p class="coach-note"><b>${recommendation.kind==='offer'?'建议贡':'建议还'} ${cardLabel(recommendation.card)}</b> · ${recommendation.reason} 你仍可任选合法牌。</p>`:''}<div class="tribute-options">${choices.map((c,i)=>`<button class="secondary" id="tribute-choice-${i}">${cardLabel(c)}${recommendation?.card.id===c.id?' · 推荐':''}</button>`).join('')}</div>`);
 choices.forEach((c,i)=>{$('#tribute-choice-'+i).onclick=()=>{if(!canHumanTurn()||!tributePending(state))return;const ready=userGesture();commitTribute(0,c.id,ready);closeModal()}});
}

function showCoachAdvice(){const a=coachAdvice(state,0);if(!a)return;sound('hint');modal(`<div class="modal-eyebrow">教练 · ${a.lesson}</div><h2>${a.move?comboLabel(a.move.combo):'建议不出'}</h2><p>${a.reason}</p><div class="coach-cards">${a.move?a.move.cards.map(cardLabel).join(' '):'保留手牌'}</div><p class="coach-note">仅依据公开信息与当前手牌，建议不保证最佳。你仍然决定怎么打。</p><button class="play-button wide" id="coach-select">${a.move?'选中这些牌':'返回牌桌'}</button>${a.alternative?`<div class="coach-card"><b>另一种：保留火力</b><p>${a.alternative.reason}</p><small>${a.alternative.move.cards.map(cardLabel).join(' ')}</small></div><button class="secondary wide" id="coach-alternative">选中保留火力方案</button>`:''}`);const apply=m=>{const applied=!!m&&canHumanTurn();if(applied){rememberSelection();selected=new Set(m.ids);selectionMove=m;hintIndex=0}closeModal();if(applied)revealHintSelection()};$('#coach-select').onclick=()=>apply(a.move);if(a.alternative)$('#coach-alternative').onclick=()=>apply(a.alternative.move)}
function showCoachFeedback(f){if(!f)return;modal(`<div class="modal-eyebrow">教练 · ${f.lesson}</div><h2>${f.title}</h2><p>${f.explanation}</p><div class="coach-card"><b>教练原建议</b><p>${f.suggested}</p><small>${f.recommendation}</small></div><p class="coach-note">这是教学建议，不按胜负倒推判断，也不读取对手暗牌。</p><button class="play-button wide" id="coach-continue">继续牌局</button>`);$('#coach-continue').onclick=closeModal}
$('#hint').onclick=()=>{if(!canHumanTurn()||tributePending(state))return;userGesture();if(settings.coachEnabled)return showCoachAdvice();const moves=hintChoices();if(!moves.length)return toast(state.trick?.seat===2?'搭档领先，当前没有能接的牌，可以不出':'没有能接的牌，可以选择不出');rememberSelection();const m=moves[hintIndex++%moves.length];selectionMove=m;selected=new Set(m.ids);syncSelectedButtons();selectionLabel();revealHintSelection();$('#hint').textContent='换个提示';sound('hint')};
$('#sort').onclick=()=>{if(!tableInputActive())return;const orders=['rank','group','suit'];settings.handOrder=orders[(orders.indexOf(settings.handOrder)+1)%orders.length];save('settings',settings);renderHand();selectionLabel()};
$('#auto').onclick=()=>{if(!tableInputActive()||state.result)return;++audioGestureEpoch;abortRange(true);userGesture();auto=!auto;selected.clear();clearSelectionHistory();render();schedule();toast(auto?'已托管，再点一次就能接手':'已接手，轮到你时可出牌')};
$('#home').onclick=()=>{if(!tableInputActive())return;orientationGeneration++;cancelOwnedMotions();++audioActionEpoch;++audioGestureEpoch;abortRange(true);cancelAI();cancelResult();persist();$('#game').hidden=true;$('#lobby').hidden=false;document.body?.classList.remove('playing');syncAudio();statsUI();focusLobbyEntry()};
$('#resume-table').onclick=()=>{if(!inputAwake())return;userGesture(true);$('#lobby').hidden=true;$('#game').hidden=false;document.body?.classList.add('playing');render();focusTableEntry();syncAudio();schedule()};
$('#music').onclick=async()=>{if(routeAudioPaused){await restoreAudioRoute();return}settings.musicEnabled=!settings.musicEnabled;save('settings',settings);syncAudio();if(settings.musicEnabled){if(settings.musicVolume===0){toast('背景音乐已开启 · 当前音乐音量为 0，可在设置内调高。');return}const available=await userGesture();if(settings.musicEnabled)toast(localMusic.getState?.()?.error?'本地音乐暂无法播放，请在设置内更换文件。':available?'轻音乐已开启 · 设置里可单独调音量':'此设备暂时无法播放声音，牌局仍可继续')}else toast('背景音乐已关闭')};

function settleRound(){if(!state?.result||roundSaved)return;const r=state.result;stats.rounds++;if(r.winnerTeam===0)stats.wins++;stats.journey=journeyAfterRound(stats.journey,state,mode);if(mode==='classic'){match=r.matchWon?{levels:[2,2],level:2}:{levels:r.teamLevels||state.teamLevels,level:r.nextLevel,lastOrder:[...r.order],...(r.aFailures?{aFailures:[...r.aFailures]}:{})}}roundSaved=true;persist();statsUI()}
function aChallengeProgressLabel(r){
 if(r.matchWon)return '成功过 A';
 if(r.demotedTeams?.includes(r.winnerTeam))return '本队退回 2';
 const actual=r.previousLevel===undefined?r.upgrade:r.nextLevel-r.previousLevel;
 return actual>0?'升 '+actual+' 级':'未升级';
}
function aChallengeResultText(r){
 if(!r.aFailures||r.matchWon)return '';
 const teams=['我方','对方'],notes=r.demotedTeams.map(team=>teams[team]+' 三次不过 A，退回 2');
 for(let team=0;team<2;team++)if(r.teamLevels[team]===14&&r.aFailures[team])notes.push(teams[team]+' 过 A 未成功 '+r.aFailures[team]+'/3 次');
 return notes.join('；');
}
function showResult(){if(!state?.result)return;settleRound();const r=state.result,win=r.winnerTeam===0;if(announcedAudioRound!==state){announcedAudioRound=state;if(typeof audio.finishRound==='function')audio.finishRound(win);else sound(win?'win':'lose')}modal(`<div class="result-shell"><div class="result-scroll"><div class="modal-eyebrow">${win?'本局胜出':'本局结束'} · 牌友榜</div><div class="result-icon ${win?'result-win':'result-loss'}" aria-hidden="true">${win?'✦':'♠'}</div><h2 class="result-title">${win?'默契制胜！':'再来，下一局！'}</h2><p style="text-align:center">${win?'你与阿曜赢下本局':'小岚与星野赢下本局'} · ${aChallengeProgressLabel(r)}</p><div class="result-ranks">${r.order.map((s,i)=>`<div class="result-place" data-place="${i+1}" data-tied="${r.tiedLast?.includes(s)?'true':'false'}" data-team="${s%2===0?'ally':'rival'}"><b>${r.tiedLast?.includes(s)?'双下': ['头游','二游','三游','末游'][i]}</b><span class="result-seat-name">${names[s]}<small>${s%2===0?'我方':'对方'}</small></span></div>`).join('')}</div><p>${mode==='classic'?`${r.matchWon?'打过 A，本场升级赛完成！下一场从 2 开始。':'下一局打 '+rank(r.nextLevel)+'。'}${aChallengeResultText(r)?aChallengeResultText(r)+'。':''}${settings.tributeEnabled?'已开启局间贡还。':'默认休闲模式不进贡、不还贡。'}`:'换副牌，再试试新的配合。'}</p>${journeyResultBlock(state,mode)}</div><div class="result-actions"><button class="play-button wide" id="next-round">再来一局 ↗</button><button class="secondary wide" id="back-lobby">返回大厅</button></div></div>`);$('#result-journal').onclick=()=>$('#history').onclick();$('#result-journey').onclick=()=>showJourney(true);$('#next-round').onclick=()=>{if(!inputAwake())return;closeModal();start(mode)};$('#back-lobby').onclick=()=>{if(!inputAwake())return;cancelOwnedMotions();++audioActionEpoch;++audioGestureEpoch;closeModal();state=null;persist();$('#game').hidden=true;$('#lobby').hidden=false;document.body?.classList.remove('playing');syncAudio();statsUI();focusLobbyEntry()}}
// Public replay reconstruction uses played cards, already disclosed locked tribute cards,
// and anonymous rankless placeholders. No unrevealed original hand is archived.
function replayResultSnapshot(r){
 if(!objectRecord(r))return null;
 return Object.fromEntries(['winnerTeam','order','finished','doubleDown','partnerPlace','upgrade','previousLevel','nextLevel','teamLevels','matchWon','tiedLast','aFailures','demotedTeams'].filter(k=>r[k]!==undefined).map(k=>[k,r[k]]));
}
function publicTributeCard(id){
 if(typeof id!=='string')return null;const m=/^([01])-([SHCDJ])-(\d+)$/.exec(id);
 const c=m&&{id,rank:Number(m[3]),suit:m[2]};return storedCard(c)&&physicalCard(c)?c:null;
}
function replayTributeFromState(s){
 const t=s.tribute;if(!t)return null;
 if(!validTributeSnapshot(s)||!['done','resisted'].includes(t.phase))throw Error('invalid tribute');
 return {phase:t.phase,head:t.head,double:t.double,payers:[...t.payers],leader:t.leader,
  transfers:t.phase==='done'?t.pairs.map(p=>({from:p.from,to:p.to,offer:publicTributeCard(t.offers[p.from]),returned:publicTributeCard(t.returns[p.to])})):[]};
}
function normalizeReplayTribute(raw,level,leader){
 if(raw===null)return {summary:null,owners:new Map()};
 if(!objectRecord(raw)||!['done','resisted'].includes(raw.phase)||!seatValue(raw.head)||typeof raw.double!=='boolean'||!Array.isArray(raw.payers)||raw.payers.length!==(raw.double?2:1)||Array.from(raw.payers).some(x=>!seatValue(x)||x===raw.head)||new Set(raw.payers).size!==raw.payers.length||raw.leader!==leader||!Array.isArray(raw.transfers))throw Error('invalid public tribute');
 if(raw.double&&(raw.payers[0]!==((raw.head+1)%4)||raw.payers[1]!==((raw.head+3)%4)))throw Error('invalid double tribute');
 const owners=new Map(),summary={phase:raw.phase,head:raw.head,double:raw.double,payers:[...raw.payers],leader,transfers:[]};
 if(raw.phase==='resisted'){
  if(leader!==raw.head||raw.transfers.length)throw Error('invalid resistance');
  return {summary,owners};
 }
 if(raw.transfers.length!==raw.payers.length||!raw.payers.includes(leader))throw Error('invalid transfer count');
 const seenFrom=new Set(),seenReturned=new Set();
 raw.transfers.forEach((p,i)=>{
  if(!raw.payers.includes(p?.from)||seenFrom.has(p.from)||p.to!==(i===0?raw.head:(raw.head+2)%4)||i===0&&p.from!==leader)throw Error('invalid public recipients');
  const offer=publicTributeCard(p.offer?.id),returned=publicTributeCard(p.returned?.id);
  if(!offer||!returned||offer.rank!==p.offer.rank||offer.suit!==p.offer.suit||returned.rank!==p.returned.rank||returned.suit!==p.returned.suit||offer.rank===level&&offer.suit==='H'||owners.has(offer.id))throw Error('invalid public offer');
  seenFrom.add(p.from);owners.set(offer.id,{seat:p.to,card:offer});summary.transfers.push({from:p.from,to:p.to,offer,returned});
 });
 if(summary.double){
  const [first,second]=summary.transfers,strength=c=>c.rank>14?c.rank+1:c.rank===level?15:c.rank;
  if(strength(first.offer)<strength(second.offer)||strength(first.offer)===strength(second.offer)&&first.from!==(summary.head+1)%4)throw Error('invalid public offer order');
 }
 for(const p of summary.transfers){
  const prior=owners.get(p.returned.id);
  if(seenReturned.has(p.returned.id)||prior&&prior.seat!==p.to)throw Error('invalid public return');
  seenReturned.add(p.returned.id);owners.set(p.returned.id,{seat:p.from,card:p.returned});
 }
 return {summary,owners};
}
function replayTributeText(t){
 if(!t)return '';
 if(t.phase==='resisted')return '公开贡还：'+(t.double?'双贡':'单贡')+'，贡方 '+t.payers.map(i=>names[i]).join('、')+' 两张大王抗贡，'+names[t.leader]+' 领出。';
 return '公开贡还：'+t.transfers.map(p=>names[p.from]+' 给 '+names[p.to]+' '+cardLabel(p.offer)+'，收回 '+cardLabel(p.returned)).join('；')+'。'+names[t.leader]+' 领出。';
}
function publicReplay(s){
 if(!s?.result||!Array.isArray(s.history)||!s.history.length||!s.history.every(validHistory))return null;
 const actions=s.history.map(a=>a.type==='pass'?{type:'pass',seat:a.seat}:{
  type:'play',seat:a.seat,cards:a.cards.map(({id,rank,suit})=>({id,rank,suit})),
  declaration:{type:a.combo.type,key:a.combo.key,size:a.combo.size,...(a.combo.pairRank===undefined?{}:{pairRank:a.combo.pairRank}),...(a.combo.suit===undefined?{}:{suit:a.combo.suit})}
 });
 let raw;
 try{raw={version:2,level:s.level,actions,context:{teamLevels:validLevels(s.teamLevels)?[...s.teamLevels]:[2,2],...(s.aFailures===undefined?{}:{aFailures:[...s.aFailures]}),tribute:replayTributeFromState(s),result:replayResultSnapshot(s.result)}}}catch{return null}
 const model=replayModel(raw);
 if(!model||model.result.order.some((seat,i)=>s.result.order[i]!==seat)||model.frames.at(-1).remaining.some((n,i)=>n!==s.hands[i].length))return null;
 return model.replay;
}
function replayModel(raw){
 if(![1,2].includes(raw?.version)||!levelValue(raw.level)||!Array.isArray(raw.actions)||raw.actions.length<1||raw.actions.length>500)return null;
 try{
  const publicHands=[[],[],[],[]],seen=new Set(),faceCounts=new Map(),actions=[];
  let context=null,owners=new Map();
  if(raw.version===2){
   const c=raw.context;
   if(!objectRecord(c)||!validLevels(c.teamLevels)||c.aFailures!==undefined&&!validAFailures(c.aFailures,c.teamLevels)||!objectRecord(c.result))return null;
   const tribute=normalizeReplayTribute(c.tribute,raw.level,raw.actions[0]?.seat);owners=tribute.owners;
   context={teamLevels:[...c.teamLevels],...(c.aFailures===undefined?{}:{aFailures:[...c.aFailures]}),tribute:tribute.summary};
  }
  for(const a of raw.actions){
   if(!seatValue(a?.seat))return null;
   if(a.type==='pass'){actions.push({type:'pass',seat:a.seat});continue}
   if(a.type!=='play'||!storedCards(a.cards,1,10)||!objectRecord(a.declaration))return null;
   const d=a.declaration;
   if(typeof d.type!=='string'||!Number.isFinite(d.key)||d.size!==a.cards.length)return null;
   const cards=a.cards.map(({id,rank,suit})=>({id,rank,suit}));
   for(const c of cards){
    const face=c.suit+':'+c.rank,count=(faceCounts.get(face)||0)+1;
    if(seen.has(c.id)||count>2||raw.version===2&&!physicalCard(c))return null;
    const known=owners.get(c.id);if(known&&(known.seat!==a.seat||known.card.rank!==c.rank||known.card.suit!==c.suit))return null;
    seen.add(c.id);faceCounts.set(face,count);publicHands[a.seat].push(c);
   }
   actions.push({type:'play',seat:a.seat,cards,declaration:{type:d.type,key:d.key,size:d.size,...(d.pairRank===undefined?{}:{pairRank:d.pairRank}),...(d.suit===undefined?{}:{suit:d.suit})}});
  }
  for(const [id,known] of owners)if(!seen.has(id)){
   const c=known.card,face=c.suit+':'+c.rank,count=(faceCounts.get(face)||0)+1;if(count>2)return null;
   seen.add(id);faceCounts.set(face,count);publicHands[known.seat].push(c);
  }
  if(publicHands.some(h=>h.length>27))return null;
  const shadow={version:1,level:raw.level,teamLevels:context?.teamLevels??[2,2],...(context?.aFailures?{aFailures:[...context.aFailures]}:{}),difficulty:'normal',turn:actions[0].seat,hands:publicHands.map((h,i)=>[...h,...Array.from({length:27-h.length},(_,j)=>({id:'?'+i+'-'+j}))]),trick:null,passes:0,finished:[],result:null,history:[],lastAction:null,lastTrick:null,moveNumber:0};
  const frame=(previous=null,actor=null,explanation='四家各 27 张，仅回放已公开的操作。')=>({remaining:shadow.hands.map(h=>h.length),turn:shadow.turn,trick:shadow.trick,previous,action:actor,explanation,finished:[...shadow.finished]});
  const frames=[frame(null,null,context?'四家各 27 张 · 原始级别 我方 '+rank(context.teamLevels[0])+' / 对方 '+rank(context.teamLevels[1])+'。'+replayTributeText(context.tribute):undefined)],highlights=[],highlightKeys=new Set();
  for(let i=0;i<actions.length;i++){
   const a=actions[i],previous=shadow.trick;
   if(a.type==='play')play(shadow,a.seat,a.cards.map(c=>c.id),a.declaration);else pass(shadow,a.seat);
   const played=shadow.lastAction,mark=(key,title)=>{if(!highlightKeys.has(key)){highlights.push({step:i+1,title});highlightKeys.add(key)}};
   let explanation;
   if(played.type==='play'){
    const type=played.combo,target=previous?.combo;
    if(!target)explanation='自由领出：'+publicComboLabel(type)+'，牌型合法。';
    else if(type.bombTier>target.bombTier)explanation=publicComboLabel(type)+'的火力等级高于桌面的'+publicComboLabel(target)+'，可以压过。';
    else if(type.bombTier>0)explanation='同等火力等级，按牌型比较点数，'+publicComboLabel(type)+'更大。';
    else explanation='同牌型、同张数，'+publicComboLabel(type)+'的比较点数更大，可以压过。';
    if(type.wildAssignments?.some(x=>x.rank!==raw.level||x.suit!=='H'))explanation+=' 本手声明：'+declarationDetail(type)+'。';
    if(type.bomb&&a.seat===0)mark('power','你的火力');
    if(played.finish){explanation+=' '+names[a.seat]+'出完手牌。';mark('finish','首次出完')}
   }else{
    explanation='不出是合法选择；记录不能证明这位牌手没有可跟的牌。';
    if(played.trickClosed){explanation+=' 其余有效牌手均不出，'+names[shadow.turn]+(played.partnerLead?(shadow.turn===(previous.seat+2)%4?'获得接风牌权。':'按顺序接续领出。'):'重新领出。');if(played.partnerLead&&shadow.turn===(previous.seat+2)%4)mark('lead','接风')}
   }
   if(shadow.result){explanation+=' 本局结算。'+(context?(shadow.result.matchWon?'成功过 A。':aChallengeProgressLabel(shadow.result)+'；下一副打 '+rank(shadow.result.nextLevel)+'。')+(aChallengeResultText(shadow.result)?aChallengeResultText(shadow.result)+'。':''):'');mark('final','本局结尾')}
   frames.push(frame(previous,played,explanation));
  }
  if(!shadow.result)return null;
  if(!highlights.length)highlights.push({step:1,title:'开局'});
  if(context){
   const actual=replayResultSnapshot(shadow.result);
   if(JSON.stringify(replayResultSnapshot(raw.context.result))!==JSON.stringify(actual))return null;
   context.result=actual;
  }
  return {replay:{version:raw.version,level:raw.level,actions,...(context?{context}:{})},frames,highlights,result:shadow.result};
 }catch{return null}
}
function replayOwnStep(frames,at,dir){
 for(let i=at+dir;i>=0&&i<frames.length;i+=dir)if(frames[i].action?.seat===0)return i;
 return null;
}
// These are observable situations, not diagnoses or counterfactual claims.
function replayLearningPoints(model){
 const groups=[
  {key:'partner',title:'搭档领先时的选择',training:'partner',steps:[],plays:0,passes:0,note:'让牌和争先都可能合理，需看剩牌；不能仅凭胜负判断哪手更好。'},
  {key:'pressure',title:'对手报少时的回应',training:'follow',steps:[],plays:0,passes:0,note:'对手已出到两张以内，留意牌型与牌权，但公开张数不能证明暗牌。'},
  {key:'power',title:'火力使用时机',training:'defend',steps:[],plays:0,passes:0,note:'使用炸弹不一定浪费，保留也不一定更好；对照当时的目标与余张数。'},
  {key:'wild',title:'百搭声明',training:'wild-route',steps:[],plays:0,passes:0,note:'本局的声明是确定事实，其他声明是否更好需看己方当时手牌。'}
 ];
 for(let i=1;i<model.frames.length;i++){
  const f=model.frames[i],before=model.frames[i-1],a=f.action;if(a?.seat!==0)continue;
  const target=before.trick?.seat,matched=[target===2,(target===1||target===3)&&before.remaining[target]<=2,!!a.combo?.bomb,a.combo?.wildUsed>0];
  groups.forEach((g,j)=>{if(matched[j]){g.steps.push(i);if(a.type==='pass')g.passes++;else g.plays++}});
 }
 return groups.filter(g=>g.steps.length);
}
function showReplayInsights(model,openStep,back){
 const observations=replayLearningPoints(model);
 modal(`<section class="replay-insight"><div class="modal-eyebrow">本局牌艺 · 学习回顾</div><h2>从真实操作找练习方向</h2><p>只根据公开牌况，含托管操作；不是技术评分，不猜测暗牌，也不因输赢判责。</p><div class="replay-insight-list">${observations.map((g,i)=>`<article><h3>${g.title}</h3><b>${g.steps.length} 次 · 出牌 ${g.plays} · 不出 ${g.passes}</b><p>${g.note}</p><div class="replay-insight-steps">${g.steps.slice(0,5).map((n,j)=>`<button class="secondary" id="replay-insight-step-${i}-${j}">第 ${n} 步</button>`).join('')}${g.steps.length>5?'<small>另有 '+(g.steps.length-5)+' 次，可在完整回放查看。</small>':''}</div><button class="secondary wide" id="replay-insight-practice-${i}">练习相关残局 ↗</button></article>`).join('')||'<p>本局没有命中这些观察场景。仍可查看完整公开操作。</p>'}</div><button id="replay-insight-back" class="play-button wide">返回公开回放</button></section>`);
 observations.forEach((g,i)=>{
  g.steps.slice(0,5).forEach((n,j)=>$('#replay-insight-step-'+i+'-'+j).onclick=()=>openStep(n));
  $('#replay-insight-practice-'+i).onclick=()=>openTactic(g.training,()=>showReplayInsights(model,openStep,back));
 });
 $('#replay-insight-back').onclick=back;$('#modal').scrollTop=0;
}
// A replay question has an objectively correct answer in this recorded public
// transition. Never ask the player to guess an unknown private hand.
function replayQuizQuestions(model){
 const questions=[],used=new Set(),add=(q)=>{if(!used.has(q.key)){used.add(q.key);questions.push(q)}};
 const choices=(values,label)=>[...new Set(values)].map(value=>({value,label:label(value)}));
 for(let i=1;i<model.frames.length;i++){
  const prior=model.frames[i-1],f=model.frames[i],a=f.action;
  if(a?.type==='pass'&&a.trickClosed&&f.turn!==null&&prior.trick){
   add({key:'lead',step:i,question:names[prior.trick.seat]+' 是本轮最后出牌者，其他有效牌手都不出。谁接下来领出？',
    context:prior.remaining.map((n,j)=>names[j]+' '+n+' 张').join(' · '),answer:f.turn,choices:choices([0,1,2,3],v=>names[v]),
    explain:f.explanation});
  }
  if(a?.type==='play'){
   const n=prior.remaining[a.seat],after=f.remaining[a.seat],options=[Math.max(0,after-1),after,Math.min(27,after+1),n].sort((x,y)=>x-y);
   if(n<=10||after<=2)add({key:'count',step:i,question:names[a.seat]+' 原来有 '+n+' 张，这次打出 '+a.cards.length+' 张，剩几张？',
    context:a.cards.map(cardLabel).join(' '),answer:after,choices:choices(options,v=>v+' 张'),
    explain:n+' − '+a.cards.length+' = '+after+' 张。'+(after===0?'这位牌手已经出完。':'')});
   const assignment=a.combo?.wildAssignments;
   if(a.combo?.wildUsed>0&&assignment?.length===1){
    const r=assignment[0].rank,values=[r,r===14?13:r+1,r===2?3:r-1,r===2||r===14?7:2].sort((x,y)=>x-y);
    add({key:'wild',step:i,question:'记录中这手声明是 '+declarationTitle(a.combo)+'。这张百搭实际代替哪个点数？',
     context:a.cards.map(cardLabel).join(' '),answer:r,choices:choices(values,v=>rank(v)),
     explain:'实际公开声明：'+declarationDetail(a.combo)+'。不是根据后续输赢猜测。'});
   }
  }
 }
 return questions;
}
function showReplayQuiz(model,openStep,back){
 const questions=replayQuizQuestions(model);let at=0,answered=false,selected=null;
 function renderQuiz(){
  const q=questions[at];
  modal(`<section class="replay-quiz"><div class="modal-eyebrow">真实回放练习 · 公开信息</div><h2>看牌况，作判断</h2>${q?`<p>第 ${at+1} / ${questions.length} 题 · 来自本局第 ${q.step} 步</p><h3>${q.question}</h3><p class="coach-card">${q.context}</p><div class="replay-quiz-options">${q.choices.map((c,i)=>`<button class="secondary" id="replay-quiz-answer-${i}" aria-pressed="${answered&&selected===c.value}" ${answered?'disabled':''}>${c.label}</button>`).join('')}</div><p id="replay-quiz-feedback" role="status">${answered?(selected===q.answer?'正确 · ':'再看一次 · ')+q.explain:'请选择一个答案。无需猜测暗牌。'}</p><div class="replay-quiz-actions"><button class="secondary" id="replay-quiz-step" ${answered?'':'disabled'}>查看真实第 ${q.step} 步</button><button class="play-button" id="replay-quiz-next" ${answered?'':'disabled'}>${at<questions.length-1?'下一题 →':'完成本次练习'}</button><button class="secondary" id="replay-quiz-back">返回公开回放</button></div>`:'<p>本局暂没有合适的公开判断题。</p><button class="secondary wide" id="replay-quiz-back">返回公开回放</button>'}</section>`);
  if(q){
   q.choices.forEach((c,i)=>$('#replay-quiz-answer-'+i).onclick=()=>{if(answered)return;answered=true;selected=c.value;const feedback=$('#replay-quiz-feedback');feedback.textContent=(selected===q.answer?'正确 · ':'再看一次 · ')+q.explain;q.choices.forEach((choice,j)=>{const button=$('#replay-quiz-answer-'+j);button.disabled=true;button.setAttribute('aria-pressed',String(choice.value===selected))});$('#replay-quiz-step').disabled=false;$('#replay-quiz-next').disabled=false});
   $('#replay-quiz-step').onclick=()=>{if(answered)openStep(q.step)};
   $('#replay-quiz-next').onclick=()=>{if(!answered)return;if(at+1===questions.length)return back();at++;answered=false;selected=null;renderQuiz()};
  }
  $('#replay-quiz-back').onclick=back;
 }
 renderQuiz();
}
function showPublicReplay(raw,back){
 const model=replayModel(raw);if(!model){toast('这局没有可验证的完整回放');return}
 const last=model.frames.length-1;let playback=null,playing=false;
 function stopPlayback(){playing=false;clearTimeout(playback);playback=null}
 function schedulePlayback(at){
  const control=$('#replay-play');
  playback=setTimeout(()=>{
   if(!playing||!$('#modal').open||document.hidden||paused||$('#replay-play')!==control){stopPlayback();if($('#replay-play')===control){control.textContent='▶ 连续播放';control.setAttribute('aria-pressed','false')}return}
   if(at>=last){stopPlayback();renderReplayAt(last);return}
   const focused=document.activeElement?.id;
   renderReplayAt(at+1,focused?.startsWith('replay-')?focused:null);
  },800);
 }
 function renderReplayAt(requested,focusId=null){
  const at=Math.min(last,Math.max(0,requested)),f=model.frames[at],a=f.action,prior=f.previous,after=f.trick;
  const owner=names[a?.seat]||'开局',next=f.turn===null?'本局已结束':names[f.turn]+' 下一手';
  const ownPrev=replayOwnStep(model.frames,at,-1),ownNext=replayOwnStep(model.frames,at,1);
  if(at===last)stopPlayback();
  const cards=a?.type==='play'?a.cards.map(c=>`<span class="replay-card ${['H','D'].includes(c.suit)||c.rank===16?'red':''}">${cardLabel(c)}</span>`).join(''):'';
  modal(`<section class="public-replay"><div class="modal-eyebrow">星曜回放 · 仅公开牌况</div><h2>关键回合复盘</h2><div class="replay-header"><span>打 ${rank(raw.level)} · ${at}/${last} 步</span><b>${next}</b></div><div class="replay-body"><div class="replay-highlights"><button class="text-button" id="replay-begin">开局</button><button class="text-button" id="replay-insights">本局学习回顾</button><button class="text-button" id="replay-quiz">公开牌况问答</button>${model.highlights.map((h,i)=>`<button class="text-button" id="replay-highlight-${i}" aria-pressed="${at===h.step}">${h.title}</button>`).join('')}</div><div class="replay-table"><div class="replay-seats">${[2,1,3,0].map(seat=>`<div class="replay-seat ${a?.seat===seat?'acted':''}"><span>${names[seat]}</span><b>${f.remaining[seat]} 张</b>${f.finished.includes(seat)?'<small>已出完</small>':''}</div>`).join('')}</div><div class="replay-event"><small>${owner}${a?' · 本步':''}</small><strong>${a?.type==='pass'?'不出':a?.combo?publicComboLabel(a.combo):'未出牌'}</strong><div class="replay-cards">${cards}</div><div class="replay-trick">${prior?'上一步牌权：'+names[prior.seat]+' · '+publicComboLabel(prior.combo):'自由领出'}<br>${after?'当前最大：'+names[after.seat]+' · '+publicComboLabel(after.combo):'当前无跟牌目标'}</div></div></div><p class="replay-explanation" role="status">${f.explanation}</p></div><div class="replay-controls"><div class="replay-slider-row"><label class="replay-seek-label" for="replay-position">跳转至第 ${at} 步</label><input id="replay-position" class="replay-seek" type="range" min="0" max="${last}" value="${at}"></div><div class="replay-jumps"><button class="secondary" id="replay-own-prev" ${ownPrev===null?'disabled':''}>‹ 我的上一步</button><button class="secondary" id="replay-play" aria-pressed="${playing}" ${at===last?'disabled':''}>${playing?'Ⅱ 暂停':'▶ 连续播放'}</button><button class="secondary" id="replay-own-next" ${ownNext===null?'disabled':''}>我的下一步 ›</button></div><div class="replay-actions"><button class="secondary" id="replay-prev" ${at===0?'disabled':''}>‹ 上一步</button><button class="secondary" id="replay-back">返回记录</button><button class="play-button" id="replay-next" ${at===last?'disabled':''}>下一步 ›</button></div></div></section>`);
  const jump=(step,id)=>{stopPlayback();renderReplayAt(step,id)};
  $('#replay-begin').onclick=()=>jump(0,'replay-begin');
  $('#replay-insights').onclick=()=>{stopPlayback();showReplayInsights(model,n=>renderReplayAt(n),()=>renderReplayAt(at))};
  $('#replay-quiz').onclick=()=>{stopPlayback();showReplayQuiz(model,n=>renderReplayAt(n),()=>renderReplayAt(at))};
  model.highlights.forEach((h,i)=>$('#replay-highlight-'+i).onclick=()=>jump(h.step,'replay-highlight-'+i));
  $('#replay-prev').onclick=()=>jump(at-1,'replay-prev');$('#replay-next').onclick=()=>jump(at+1,'replay-next');
  $('#replay-own-prev').onclick=()=>{if(ownPrev!==null)jump(ownPrev,'replay-own-prev')};
  $('#replay-own-next').onclick=()=>{if(ownNext!==null)jump(ownNext,'replay-own-next')};
  $('#replay-play').onclick=()=>{if(playing)stopPlayback();else playing=true;renderReplayAt(at,'replay-play')};
  $('#replay-position').onpointerdown=()=>{if(playing){stopPlayback();$('#replay-play').textContent='▶ 连续播放';$('#replay-play').setAttribute('aria-pressed','false')}};
  $('#replay-position').onchange=e=>jump(Number(e.target.value),'replay-position');$('#replay-back').onclick=()=>{stopPlayback();back()};
  if(focusId){const el=$('#'+focusId);if(!el.disabled)el.focus?.({preventScroll:true})}
  if(playing)schedulePlayback(at);
 }
 renderReplayAt(model.highlights[0]?.step??0);
}

// Optional local milestones, no timers, streak, currencies or rewards.
// Table events include autoplay; they measure seat outcomes, not personal skill.
function journeyDefinitions(){return [
 {key:'head',title:'独占鳌头',detail:'经典或快速中，你的牌座成为头游。'},
 {key:'double',title:'携手双上',detail:'经典或快速中，自己与搭档占头游、二游。'},
 {key:'clear-a',title:'打过 A',detail:'经典升级中，我方成功打过 A。'}
]}
function normalizeJourney(raw){
 const keys=journeyDefinitions().map(d=>d.key);
 const milestones=keys.filter(k=>Array.isArray(raw?.milestones)&&raw.milestones.includes(k));
 const records=(Array.isArray(raw?.records)?raw.records:[]).slice(0,12).filter(r=>objectRecord(r)&&['classic','quick','practice'].includes(r.mode)&&levelValue(r.level)&&['easy','normal','hard'].includes(r.difficulty)&&[0,1].includes(r.winner)&&integerIn(r.place,1,4)&&typeof r.tied==='boolean'&&integerIn(r.plays,0,108)&&integerIn(r.passes,0,500)&&integerIn(r.bombs,0,r.plays));
 return {milestones,records:records.map(({mode,level,difficulty,winner,place,tied,plays,passes,bombs,replay},i)=>{
  const entry={mode,level,difficulty,winner,place,tied,plays,passes,bombs};
  if(i<3&&replay?.level===level){const m=replayModel(replay);if(m&&m.result.winnerTeam===winner&&m.result.order[place-1]===0)entry.replay=m.replay}
  return entry;
 })};
}
function journeyRound(s,m){
 const own=(s.history||[]).filter(a=>a.seat===0),plays=own.filter(a=>a.type==='play');
 return {mode:m,level:s.level,difficulty:['easy','normal','hard'].includes(s.difficulty)?s.difficulty:'normal',
  winner:s.result.winnerTeam,place:s.result.order.indexOf(0)+1,tied:!!s.result.tiedLast?.includes(0),plays:plays.length,passes:own.filter(a=>a.type==='pass').length,bombs:plays.filter(a=>isPowerMove(a.combo)).length};
}
function journeyAfterRound(raw,s,m){
 const journey=normalizeJourney(raw);if(!s?.result)return journey;
 const entry=journeyRound(s,m),earned=new Set(journey.milestones);
 const archive=publicReplay(s);if(archive)entry.replay=archive;
 if(m!=='practice'){
  if(entry.place===1)earned.add('head');
  if(s.result.winnerTeam===0&&s.result.order.slice(0,2).every(seat=>seat===0||seat===2))earned.add('double');
  if(m==='classic'&&s.result.winnerTeam===0&&s.result.matchWon)earned.add('clear-a');
 }
 return normalizeJourney({milestones:[...earned],records:[entry,...journey.records]});
}
function journeyGoal(){const key=read('journey-goal-v1',null);return journeyDefinitions().some(d=>d.key===key)?key:null}
function journeyResultBlock(s,m){
 const r=journeyRound(s,m),goal=journeyDefinitions().find(d=>d.key===journeyGoal());
 return `<section class="journey-result"><div class="journey-result-title"><strong>本局牌座记录</strong><span>含托管操作</span></div><div class="journey-numbers"><span><b>${r.plays}</b> 出牌</span><span><b>${r.passes}</b> 不出</span><span><b>${r.bombs}</b> 火力</span></div>${goal&&stats.journey.milestones.includes(goal.key)?`<p>自选目标「${goal.title}」已达成。</p>`:''}<div class="journey-result-actions"><button class="secondary" id="result-journal">本局回看</button><button class="secondary" id="result-journey">我的牌艺</button></div></section>`;
}
function showJourney(fromResult=false){
 const journey=normalizeJourney(stats.journey),defs=journeyDefinitions(),goal=journeyGoal();
 const modeLabel={classic:'经典',quick:'快速',practice:'明牌练习'},difficultyLabel={easy:'轻松',normal:'标准',hard:'挑战'};
 modal(`<section class="journey"><div class="modal-eyebrow">星曜 · 个人牌艺档案</div><h2>我的牌艺</h2><p>记录一起打过的牌，不为分数而打。这里没有每日任务，也没有限时奖励。</p><div class="journey-totals"><div><strong>${stats.rounds}</strong><small>累计对局</small></div><div><strong>${stats.wins}</strong><small>我方胜场</small></div><div><strong>${schoolStars().length}/${schoolLessons.length}</strong><small>已练课程</small></div></div><h3>三项自选挑战</h3><p class="journey-note">目标可随时选择或取消，不会改变牌局。成就来自实际牌座结果，含托管；明牌练习只留记录，不授实战成就。</p><div class="journey-goals">${defs.map(d=>{const earned=journey.milestones.includes(d.key);return `<article class="journey-goal ${earned?'earned':''}"><span class="journey-mark" aria-hidden="true">${earned?'✓':'◇'}</span><div><h4>${d.title} <small>${earned?'已达成':'尚未达成'}</small></h4><p>${d.detail}</p></div><button class="secondary" id="journey-goal-${d.key}" aria-pressed="${goal===d.key}" ${goal===d.key?'disabled':''}>${goal===d.key?'当前目标':'设为目标'}</button></article>`}).join('')}</div>${goal?'<button class="text-button" id="journey-clear">取消自选目标</button>':''}<h3>最近对局 · 最多 12 局</h3><div class="journey-records">${journey.records.map((r,i)=>`<article><strong>${modeLabel[r.mode]} · 打 ${rank(r.level)} · ${difficultyLabel[r.difficulty]}</strong><span class="${r.winner===0?'won':''}">${r.winner===0?'我方胜':'对方胜'} · ${r.tied?'双下':['头游','二游','三游','末游'][r.place-1]}</span><small>出牌 ${r.plays} · 不出 ${r.passes} · 火力 ${r.bombs}</small>${r.replay?`<button class="secondary journey-replay" id="journey-replay-${i}">关键回合复盘 ↗</button>`:''}</article>`).join('')||'<p>暂无详细对局；旧版的累计对局仍保留。</p>'}</div><button class="play-button wide" id="journey-lessons">去实战小练</button><button class="secondary wide" id="journey-tactics">战术残局训练</button>${fromResult?'<button class="secondary wide" id="journey-back">返回本局结算</button>':''}</section>`);
 journey.records.forEach((r,i)=>{if(r.replay)$('#journey-replay-'+i).onclick=()=>showPublicReplay(r.replay,()=>showJourney(fromResult))});
 defs.forEach(d=>$('#journey-goal-'+d.key).onclick=()=>{save('journey-goal-v1',d.key);showJourney(fromResult)});
 if(goal)$('#journey-clear').onclick=()=>{save('journey-goal-v1',null);showJourney(fromResult)};
 $('#journey-lessons').onclick=showSchool;$('#journey-tactics').onclick=()=>showTactics(()=>showJourney(fromResult));
 if(fromResult)$('#journey-back').onclick=showResult;
}
$('#journey-button').onclick=()=>showJourney();

// A visual atlas uses legal physical face counts from two decks; no cards are
// attached to a real hand and no hidden opponent state is accessed.
const RULE_ATLAS=[
 ['single','single',[[8,'C']],'一张牌。跟牌须比同类型更大。'],
 ['pair','pair',[[7,'C'],[7,'D']],'两张同点数。'],
 ['triple','triple',[[9,'C'],[9,'D'],[9,'S']],'三张同点数。'],
 ['house','fullHouse',[[6,'C'],[6,'D'],[6,'S'],[8,'C'],[8,'H']],'三张加一对；大小看三张的点数。'],
 ['straight','straight',[[5,'C'],[6,'D'],[7,'S'],[8,'C'],[9,'H']],'恰好五张自然连续点数。'],
 ['pair-run','pairRun',[[7,'S'],[7,'H'],[8,'C'],[8,'D'],[9,'S'],[9,'H']],'三个相邻对子，共六张。'],
 ['triple-run','tripleRun',[[10,'C'],[10,'D'],[10,'S'],[11,'C'],[11,'D'],[11,'S']],'两个相邻三张，共六张。'],
 ['ace-low','straight',[[14,'S'],[2,'C'],[3,'D'],[4,'S'],[5,'H']],'A 在最小端：A–2–3–4–5。'],
 ['ace-high','straight',[[10,'C'],[11,'D'],[12,'S'],[13,'C'],[14,'H']],'A 在最大端：10–J–Q–K–A。不能绕回。'],
 ['wild-straight','straight',[[5,'C'],[6,'D'],[2,'H'],[8,'S'],[9,'C']],'打 2：♥2 这手当 7，不能代替王。'],
 ['bomb4','bomb',[[7,'S'],[7,'H'],[7,'C'],[7,'D']],'四张同点数；压普通牌。'],
 ['bomb5','bomb',[[7,'S'],[7,'H'],[7,'C'],[7,'D'],[7,'S']],'双副牌能有重复花色；五炸压四炸。'],
 ['flush','straightFlush',[[3,'S'],[4,'S'],[5,'S'],[6,'S'],[7,'S']],'五张同花色连续牌，压五炸及以下。'],
 ['bomb6','bomb',[[7,'S'],[7,'H'],[7,'C'],[7,'D'],[7,'S'],[7,'H']],'六张及以上同点数炸弹压同花顺。'],
 ['four-joker','jokerBomb',[[15,'J'],[15,'J'],[16,'J'],[16,'J']],'两小王加两大王，火力最大。']
];
function ruleExampleCards(faces){
 const seen=new Map();return faces.map(([rank,suit])=>{const face=suit+'-'+rank,pack=seen.get(face)||0;seen.set(face,pack+1);return {rank,suit,pack,id:pack+'-'+face}});
}
function ruleCardStrip(faces){
 return '<div class="rule-cards">'+ruleExampleCards(faces).map(c=>'<span data-rule-card="'+c.id+'" class="info-card '+(['H','D'].includes(c.suit)||c.rank===16?'info-red':'')+'" aria-label="'+({S:'黑桃',H:'红桃',C:'梅花',D:'方块',J:''}[c.suit])+rank(c.rank)+'">'+cardLabel(c)+'</span>').join('')+'</div>';
}
function ruleExampleHTML([key,type,faces,note]){
 const combo=classify(ruleExampleCards(faces),2);
 if(!combo||combo.type!==type)return '';
 return `<article class="rule-example" data-rule-example="${key}" data-rule-type="${type}" data-rule-level="2"><h3>${comboLabel(combo)}${key==='ace-low'?' · A 小':key==='ace-high'?' · A 大':key==='wild-straight'?' · 百搭': ''}</h3>${ruleCardStrip(faces)}<p>${note}</p></article>`;
}
function showHelp(){
 const topics=[['start','3 步上手'],['patterns','牌型大小'],['match','升级贡还'],['device','声音存档']];
 modal(`<section class="rules-atlas"><div class="modal-eyebrow">3 步先前 · 牌型图鉴</div><h2>和对面的阿曜，一起赢</h2><button class="play-button wide" id="school-start">去牌桌小练 · 亲自试牌</button><nav class="rule-topic-nav" aria-label="玩法主题">${topics.map(([key,label],i)=>`<button class="text-button" id="rule-topic-${key}" aria-controls="rule-pane-${key}" aria-pressed="${i===0}">${label}</button>`).join('')}</nav><div class="rule-pane-body">
 <section class="rule-pane" id="rule-pane-start"><div class="guide-step"><b>1</b><div><h3>先选牌，再出牌</h3><p>点击牌面选中。牌型合法且能压过桌面时，「出牌」才会亮起。牌太密？点「展开选牌」。</p><div class="rule-flow"><div><small>桌面 · 一对 6</small>${ruleCardStrip([[6,'C'],[6,'D']])}</div><span aria-hidden="true">→</span><div><small>你选 · 一对 7</small>${ruleCardStrip([[7,'C'],[7,'D']])}</div><strong>能跟牌 ✓</strong></div></div></div><div class="guide-step"><b>2</b><div><h3>接不上，也可以不出</h3><p>跟牌通常要同类型、同张数并且更大。点「提示」选好一手，再点可换建议；不会替你出牌。炸弹可压普通牌；自由领出时不能不出。</p></div></div><div class="guide-step"><b>3</b><div><h3>帮搭档先出完</h3><p>你和阿曜同队，拿到头游就赢。搭档二游升 3 级、三游升 2 级、末游升 1 级。红桃级牌是百搭，但不能代替王。</p></div></div></section>
 <section class="rule-pane" id="rule-pane-patterns" hidden><p class="rule-note">以下是打 2 的独立牌例，每一手均可合法领出。普通牌必须同型同张数比较，不能把单张和对子直接比较大小。</p><h3>单张级牌如何比较</h3><div class="rule-strength" data-rule-chain="single">${[[14,'S'],[2,'C'],[15,'J'],[16,'J']].map((f,i)=>(i?'<span aria-hidden="true">‹</span>':'')+ruleCardStrip([f])).join('')}</div><p>级牌高于 A（打 A 时 A 本身就是级牌）；王更大。顺子依自然点数。</p><div class="rule-example-grid">${RULE_ATLAS.slice(0,10).map(ruleExampleHTML).join('')}</div><h3>火力阶梯 · 从小到大</h3><p>炸弹压普通牌；同种火力比较点数。以下阶梯按牌型和张数，从低到高。</p><div class="rule-power-grid">${RULE_ATLAS.slice(10).map((ex,i)=>`<div class="rule-power-step"><span class="rule-power-order" aria-hidden="true">${i+1}</span>${ruleExampleHTML(ex)}</div>`).join('')}</div></section>
 <section class="rule-pane" id="rule-pane-match" hidden><h3>接风、升级与休闲规则</h3><p>其余有效玩家都不出，本轮最后出牌者重新领出；若已出完，仍有牌的搭档接风。A 必须实打，打 A 时搭档进前三即可通关并重置为 2。</p><div class="rule-steps"><div><b>头游 + 二游</b><span>升 3 级</span></div><div><b>头游 + 三游</b><span>升 2 级</span></div><div><b>头游 + 末游</b><span>升 1 级</span></div></div><p>默认休闲版不含进贡；可在设置开启「局间贡还」，经典升级第 2 副起执行单贡、双贡或双大王抗贡。进贡排除红桃级牌；还贡选牌力不超过 10，若无则选最小。双贡同点时头游下家贡给头游并先手，否则贡大者先手。抗贡由上副头游先手。</p><p>可另行开启「三次不过 A 退级」，仅经典升级实际打 A 且本队已到 A 才累计一次；两队均到 A 时均有资格，过 A 成功先结算全场。暂不支持真人联网。</p></section>
 <section class="rule-pane" id="rule-pane-device" hidden><h3>音乐、存档和练习</h3><p>背景音乐和音效默认关闭，点击 ♫ 或在设置中开启；各自音量单独保存。切到后台会暂停。</p><p>返回大厅会保存当前牌局。「明牌练习」可在记录中查看四家手牌。</p><p>在设置中开启掼蛋教练，点击教练提示会说明建议；每次手动出牌或不出后可查看点评。</p></section>
 </div></section>`);
 topics.forEach(([key])=>$('#rule-topic-'+key).onclick=()=>{
  topics.forEach(([k])=>{$('#rule-topic-'+k).setAttribute('aria-pressed',String(k===key));$('#rule-pane-'+k).hidden=k!==key});
  $('.rule-pane-body').scrollTop=0;
 });
 $('#school-start').onclick=showSchool;
}
// Fixed practice hands, independent of the current match, using the live rules engine.
// Frozen public prefixes from genuine seeded matches. No dark cards stored in the fixture.
const TACTIC_SCENARIOS=[{"key":"follow","title":"报单时抢回牌权","scene":"桌上最大是一对 Q，两位对手都只剩一张。你还有 6 张。","lesson":"先考虑桌面的对子和对手余牌；单张会给报单对手机会。","seed":"tactics/2","level":4,"prefix":[[0,["1-S-8","0-H-9","0-S-10","0-S-11","1-S-12"],"straight",12,5,null,null],[1,["1-H-10","0-H-11","1-H-4","0-C-13","0-S-14"],"straight",14,5,null,null],[2],[3],[0],[1,["1-D-3","0-S-4","0-D-5","0-H-6","1-S-7"],"straight",7,5,null,null],[2,["0-D-9","0-C-10","0-C-11","0-D-12","0-S-13"],"straight",13,5,null,null],[3,["1-S-11","1-H-11","1-C-11","0-D-11","1-D-11"],"bomb",11,5,null,null],[0],[1],[2],[3,["0-S-8","1-D-8","0-S-9","0-C-9","1-S-10","0-D-10"],"pairRun",10,6,null,null],[0],[1],[2],[3,["0-S-7","0-H-7","1-H-7","0-H-14","0-D-14"],"fullHouse",7,5,14,null],[0,["1-C-9","1-D-9","0-H-4","0-C-3","0-D-3"],"fullHouse",9,5,3,null],[1,["1-S-14","1-H-14","1-D-14","0-C-6","1-D-6"],"fullHouse",14,5,6,null],[2],[3],[0],[1,["1-H-2","0-C-2","1-D-2","0-H-5","1-H-5"],"fullHouse",2,5,5,null],[2,["0-S-5","0-C-5","1-C-5","0-C-14","1-C-14"],"fullHouse",5,5,14,null],[3,["1-S-13","1-H-13","1-D-13","0-S-12","0-C-12"],"fullHouse",13,5,12,null],[0],[1],[2],[3,["0-D-2"],"single",2,1,null,null],[0,["0-C-4"],"single",15,1,null,null],[1,["1-J-15"],"single",16,1,null,null],[2,["1-J-16"],"single",17,1,null,null],[3],[0],[1],[2,["1-S-6"],"single",6,1,null,null],[3,["0-D-4"],"single",15,1,null,null],[0,["0-J-15"],"single",16,1,null,null],[1],[2],[3,["0-J-16"],"single",17,1,null,null],[0,["0-C-7","1-C-7","0-D-7","1-D-7"],"bomb",7,4,null,null],[1],[2],[3],[0,["0-S-6","1-H-6","0-D-6","0-H-10","1-C-10"],"fullHouse",6,5,10,null],[1,["1-H-8","1-C-8","0-D-8","1-S-4","1-D-4"],"fullHouse",8,5,4,null],[2,["0-S-3","1-S-3","0-H-3","1-H-3","1-C-3"],"bomb",3,5,null,null],[3],[0],[1],[2,["0-S-2","1-C-2"],"pair",2,2,null,null],[3,["1-C-12","1-D-12"],"pair",12,2,null,null]]},{"key":"lead","title":"四张牌如何走完","scene":"你获得自由领出，剩 4 张；两家对手均已报单。","lesson":"试试保持对子完整，避免让对手轻松接到单张。","seed":"tactics/2","level":4,"prefix":[[0,["1-S-8","0-H-9","0-S-10","0-S-11","1-S-12"],"straight",12,5,null,null],[1,["1-H-10","0-H-11","1-H-4","0-C-13","0-S-14"],"straight",14,5,null,null],[2],[3],[0],[1,["1-D-3","0-S-4","0-D-5","0-H-6","1-S-7"],"straight",7,5,null,null],[2,["0-D-9","0-C-10","0-C-11","0-D-12","0-S-13"],"straight",13,5,null,null],[3,["1-S-11","1-H-11","1-C-11","0-D-11","1-D-11"],"bomb",11,5,null,null],[0],[1],[2],[3,["0-S-8","1-D-8","0-S-9","0-C-9","1-S-10","0-D-10"],"pairRun",10,6,null,null],[0],[1],[2],[3,["0-S-7","0-H-7","1-H-7","0-H-14","0-D-14"],"fullHouse",7,5,14,null],[0,["1-C-9","1-D-9","0-H-4","0-C-3","0-D-3"],"fullHouse",9,5,3,null],[1,["1-S-14","1-H-14","1-D-14","0-C-6","1-D-6"],"fullHouse",14,5,6,null],[2],[3],[0],[1,["1-H-2","0-C-2","1-D-2","0-H-5","1-H-5"],"fullHouse",2,5,5,null],[2,["0-S-5","0-C-5","1-C-5","0-C-14","1-C-14"],"fullHouse",5,5,14,null],[3,["1-S-13","1-H-13","1-D-13","0-S-12","0-C-12"],"fullHouse",13,5,12,null],[0],[1],[2],[3,["0-D-2"],"single",2,1,null,null],[0,["0-C-4"],"single",15,1,null,null],[1,["1-J-15"],"single",16,1,null,null],[2,["1-J-16"],"single",17,1,null,null],[3],[0],[1],[2,["1-S-6"],"single",6,1,null,null],[3,["0-D-4"],"single",15,1,null,null],[0,["0-J-15"],"single",16,1,null,null],[1],[2],[3,["0-J-16"],"single",17,1,null,null],[0,["0-C-7","1-C-7","0-D-7","1-D-7"],"bomb",7,4,null,null],[1],[2],[3],[0,["0-S-6","1-H-6","0-D-6","0-H-10","1-C-10"],"fullHouse",6,5,10,null],[1,["1-H-8","1-C-8","0-D-8","1-S-4","1-D-4"],"fullHouse",8,5,4,null],[2,["0-S-3","1-S-3","0-H-3","1-H-3","1-C-3"],"bomb",3,5,null,null],[3],[0],[1],[2,["0-S-2","1-C-2"],"pair",2,2,null,null],[3,["1-C-12","1-D-12"],"pair",12,2,null,null],[0,["1-C-13","0-D-13"],"pair",13,2,null,null],[1],[2],[3]]},{"key":"partner","title":"搭档领先，火力留在手中","scene":"搭档的三带二目前最大，你还有 8 张，其中有炸弹。","lesson":"搭档目前领跑；想一想此时花掉炸弹是否必要。","seed":"tactics/91","level":2,"prefix":[[0,["0-D-5","1-D-5","1-H-6","0-D-6","1-S-7","1-H-7"],"pairRun",7,6,null,null],[1,["0-C-12","1-H-2","0-C-13","1-D-13","1-S-14","1-C-14"],"pairRun",14,6,null,null],[2],[3],[0],[1,["1-H-3"],"single",3,1,null,null],[2,["1-S-4"],"single",4,1,null,null],[3,["1-H-5"],"single",5,1,null,null],[0,["0-S-13"],"single",13,1,null,null],[1,["1-J-16"],"single",17,1,null,null],[2],[3],[0],[1,["1-C-5"],"single",5,1,null,null],[2,["0-S-6"],"single",6,1,null,null],[3,["1-S-9"],"single",9,1,null,null],[0,["0-H-14"],"single",14,1,null,null],[1,["0-C-2"],"single",15,1,null,null],[2,["1-J-15"],"single",16,1,null,null],[3],[0],[1],[2,["0-C-7","0-H-8","0-H-2","0-S-10","0-S-11"],"straight",11,5,null,null],[3,["1-S-10","0-H-11","0-S-12","1-C-13","0-S-14"],"straight",14,5,null,null],[0],[1],[2],[3,["0-H-6","0-C-6","1-C-6","0-H-4","0-C-4"],"fullHouse",6,5,4,null],[0,["0-C-11","0-D-11","1-D-11","1-C-8","0-D-8"],"fullHouse",11,5,8,null],[1],[2],[3,["0-S-3","1-S-3","0-H-3","1-C-3"],"bomb",3,4,null,null],[0],[1],[2],[3,["0-S-2"],"single",15,1,null,null],[0,["0-J-16"],"single",17,1,null,null],[1],[2],[3],[0,["0-S-4","0-D-4","1-D-4","1-H-12","0-D-12"],"fullHouse",4,5,12,null],[1,["0-S-8","1-S-8","1-H-8","1-H-4","1-C-4"],"fullHouse",8,5,4,null],[2,["0-C-14","0-D-14","1-D-14","0-C-9","0-D-9"],"fullHouse",14,5,9,null],[3]]},{"key":"defend","title":"火力该出手的时刻","scene":"对手打 Q 后只剩两张。你手里是两组四炸，无普通单张能压过。","lesson":"既有两组可用火力，也面临短手对手；保留炸弹不是绝对原则。基线标准 AI 下，此处任何四炸都可夺回牌权并赢，直接不出则输。","seed":"r57/832","level":2,"prefix":[[0,["0-S-8","0-D-9","0-H-10","0-D-11","1-D-12"],"straight",12,5,null,null],[1,["0-H-2","1-D-10","1-D-11","0-C-12","0-D-13"],"straight",13,5,null,null],[2,["0-S-3","0-H-3","1-C-3","1-D-3"],"bomb",3,4,null,null],[3],[0],[1],[2,["0-H-8","0-C-8","0-H-9","1-C-9","0-S-10","1-C-10"],"pairRun",10,6,null,null],[3,["0-S-6","1-S-6","0-H-6","0-C-6","1-C-6"],"bomb",6,5,null,null],[0],[1],[2],[3,["1-H-9","0-C-9","1-D-9","0-S-2","1-S-2"],"fullHouse",9,5,2,null],[0,["1-C-2","0-D-2","1-D-2","0-S-14","1-S-14"],"fullHouse",15,5,14,null],[1],[2],[3],[0,["0-C-4","1-C-4","1-D-4","0-S-5","1-C-5"],"fullHouse",4,5,5,null],[1,["0-H-14","1-H-14","0-C-14","0-S-9","1-S-9"],"fullHouse",14,5,9,null],[2],[3],[0],[1,["0-S-4","0-H-4","0-D-4","1-H-10","0-D-10"],"fullHouse",4,5,10,null],[2,["1-C-13","1-D-13","1-H-2","0-D-14","1-D-14"],"fullHouse",13,5,14,null],[3],[0],[1],[2,["0-D-5"],"single",5,1,null,null],[3,["0-C-10"],"single",10,1,null,null],[0,["0-S-13"],"single",13,1,null,null],[1,["1-C-14"],"single",14,1,null,null],[2,["0-J-16"],"single",17,1,null,null],[3],[0],[1],[2,["1-H-6"],"single",6,1,null,null],[3,["0-C-11"],"single",11,1,null,null],[0,["1-J-16"],"single",17,1,null,null],[1],[2],[3],[0,["1-D-6"],"single",6,1,null,null],[1,["1-C-8"],"single",8,1,null,null],[2,["0-H-11"],"single",11,1,null,null],[3,["0-D-12"],"single",12,1,null,null],[0],[1],[2,["0-J-15"],"single",16,1,null,null],[3],[0],[1],[2,["1-S-4","1-H-4"],"pair",4,2,null,null],[3,["0-S-7","1-C-7"],"pair",7,2,null,null],[0],[1],[2,["0-H-12","1-C-12"],"pair",12,2,null,null],[3,["1-S-8","1-H-8","0-D-8","1-D-8"],"bomb",8,4,null,null],[0],[1],[2],[3,["0-H-5"],"single",5,1,null,null],[0,["1-S-10"],"single",10,1,null,null],[1,["0-C-2"],"single",15,1,null,null],[2,["1-J-15"],"single",16,1,null,null],[3,["1-S-13","0-H-13","1-H-13","0-C-13"],"bomb",13,4,null,null],[0],[1],[2],[3,["1-H-12"],"single",12,1,null,null]]},{"key":"wild-route","title":"百搭与对子留法","scene":"自由领出，剩七张：两对、两张单牌和一张红桃级牌。","lesson":"同一张百搭可能补成不同牌型，也可以留作后续组合。合法出法不同，剩牌结构随之改变；具体胜负仍取决于后续牌局。","seed":"r57alt/1127","level":11,"prefix":[[0,["0-H-5","0-S-6","0-H-11","0-C-8","0-C-9"],"straight",9,5,null,null],[1,["0-S-8","1-S-8","1-H-8","0-D-8"],"bomb",8,4,null,null],[2],[3],[0],[1,["1-H-3","0-D-3","1-D-3","0-C-2","0-D-2"],"fullHouse",3,5,2,null],[2,["0-S-5","1-C-5","1-D-5","0-S-7","1-H-7"],"fullHouse",5,5,7,null],[3,["1-S-6","0-H-6","0-C-6","0-D-9","1-D-9"],"fullHouse",6,5,9,null],[0,["0-H-10","1-H-10","0-D-10","0-S-12","0-H-12"],"fullHouse",10,5,12,null],[1,["0-C-12","1-C-12","0-D-12","0-S-4","1-H-4"],"fullHouse",12,5,4,null],[2],[3],[0,["0-S-14","0-H-14","0-D-14","0-S-3","1-C-3"],"fullHouse",14,5,3,null],[1],[2],[3],[0,["1-S-11","0-C-11","1-D-11","1-C-7","1-D-7"],"fullHouse",15,5,7,null],[1],[2],[3]]}];
function tacticDefinition(key){return TACTIC_SCENARIOS.find(t=>t.key===key)}
function tacticRecord(a){
 if(a.type==='pass')return [a.seat];
 return [a.seat,a.cards.map(c=>c.id),a.combo.type,a.combo.key,a.combo.size,a.combo.pairRank??null,a.combo.suit??null];
}
function applyTacticAction(s,row){
 if(!Array.isArray(row)||!seatValue(row[0])||row[0]!==s.turn)throw new Error('练习记录不完整');
 if(row.length===1){pass(s,row[0]);return}
 const [seat,ids,type,key,size,pairRank,suit]=row;
 if(row.length!==7||!Array.isArray(ids)||ids.length!==size||ids.length<1||ids.length>10||ids.some(x=>typeof x!=='string'))throw new Error('练习记录不完整');
 play(s,seat,ids,{type,key,size,...(pairRank===null?{}:{pairRank}),...(suit===null?{}:{suit})});
}
function loadTactic(key,suffix=[]){
 const d=tacticDefinition(key);if(!d||!Array.isArray(suffix)||suffix.length>160)return null;
 try{
  const s=createGame({seed:d.seed,level:d.level,difficulty:'normal'});
  for(const row of d.prefix)applyTacticAction(s,row);
  if(s.result||s.turn!==0||s.hands[0].length<2||s.hands[0].length>8)return null;
  for(const row of suffix)applyTacticAction(s,row);
  return s.result||s.turn===0?s:null;
 }catch{return null}
}
// At most two distinct completed public suffixes per fixed training scenario.
function tacticRouteIdentity(rows){return JSON.stringify(rows.map(row=>row.length===1?row:[row[0],[...row[1]].sort(),...row.slice(2)]))}
function normalizeTacticAttempts(raw){
 const out={};
 for(const d of TACTIC_SCENARIOS){
  const xs=raw?.[d.key];if(!Array.isArray(xs))continue;
  const clean=[],seen=new Set();
  for(const suffix of xs.slice(0,2)){
   const s=loadTactic(d.key,suffix);if(!s?.result)continue;
   const rows=s.history.slice(d.prefix.length).map(tacticRecord),key=tacticRouteIdentity(rows);
   if(!seen.has(key)){seen.add(key);clean.push(rows)}
  }
  if(clean.length)out[d.key]=clean;
 }
 return out;
}
function tacticAttemptHistory(){return normalizeTacticAttempts(read('tactics-route-history-v1',{}))}
function recordTacticAttempt(key,suffix){
 const s=loadTactic(key,suffix),d=tacticDefinition(key);if(!s?.result||!d)return;
 const data=tacticAttemptHistory(),rows=s.history.slice(d.prefix.length).map(tacticRecord),id=tacticRouteIdentity(rows);
 if(data[key]?.[0]&&tacticRouteIdentity(data[key][0])===id)return;
 data[key]=[rows,...(data[key]||[]).filter(a=>tacticRouteIdentity(a)!==id)].slice(0,2);save('tactics-route-history-v1',data);
}
function tacticChoiceIdentity(a){
 if(!a)return null;
 return a.type==='pass'?'pass':JSON.stringify([a.cards.map(c=>c.id).sort(),a.combo.type,a.combo.key,a.combo.size,a.combo.pairRank??null,a.combo.suit??null]);
}
function tacticRouteComparison(key){
 const d=tacticDefinition(key),routes=(tacticAttemptHistory()[key]||[]).map(suffix=>{
  const s=loadTactic(key,suffix),actions=s.history.slice(d.prefix.length),human=actions.filter(a=>a.seat===0);
  return {won:s.result.winnerTeam===0,actions:actions.length,human,remaining:s.hands.map(h=>h.length)};
 });
 let divergence=null;
 if(routes.length===2){
  const [a,b]=routes.map(r=>r.human);
  for(let i=0;i<Math.max(a.length,b.length);i++)if(tacticChoiceIdentity(a[i])!==tacticChoiceIdentity(b[i])){
   divergence={index:i,actions:[a[i]||null,b[i]||null]};break;
  }
 }
 return {routes,divergence};
}
function tacticActionText(a){
 return !a?'该路线已结束':a.type==='pass'?'不出':publicComboLabel(a.combo)+' · '+a.cards.map(cardLabel).join(' ');
}
function showTacticRoutes(key,back){
 const model=tacticRouteComparison(key),d=tacticDefinition(key);
 modal(`<section class="tactic-route-review"><div class="modal-eyebrow">真实残局 · 尝试记录</div><h2>两条路线对照</h2><p>${d.title}。只保存本练习完成过的最近两条不同公开路线，不预测另一手一定能赢。</p><div class="school-evidence-list">${model.routes.map((r,i)=>`<article><h3>${i?'上条路线':'最近路线'} · ${r.won?'我方胜':'对方胜'}</h3><p>你作出 ${r.human.length} 次决策 · 共 ${r.actions} 次公开操作</p><p>结局余张：${r.remaining.map((n,j)=>names[j]+' '+n+' 张').join(' · ')}</p></article>`).join('')||'<p>尚无完整尝试。</p>'}</div>${model.divergence?`<section class="route-difference"><h3>首个不同选择 · 第 ${model.divergence.index+1} 次决策</h3><p>最近：${tacticActionText(model.divergence.actions[0])}</p><p>上次：${tacticActionText(model.divergence.actions[1])}</p><p>不同路线的最终结果是记录事实，不证明这一手具有唯一因果作用。</p></section>`:'<p>完成至少两条不同路线后可以比较；如果人的选牌相同，不虚构差异。</p>'}<button class="play-button wide" id="tactic-routes-back">返回残局</button></section>`);
 $('#tactic-routes-back').onclick=back;
}
function tacticProgress(){
 const raw=read('tactics-completed-v1',[]);
 return TACTIC_SCENARIOS.map(d=>d.key).filter(k=>Array.isArray(raw)&&raw.includes(k));
}
// Keep the existing key and active projection for compatibility; one atomic write per checkpoint.
function tacticSavedSession(raw,key){
 if(!tacticDefinition(key))return null;
 const suffix=raw?.key===key?raw.suffix:raw?.sessions?.[key];
 return Array.isArray(suffix)&&loadTactic(key,suffix)?suffix:null;
}
function tacticSessions(raw){
 const result={};for(const d of TACTIC_SCENARIOS){const suffix=tacticSavedSession(raw,d.key);if(suffix)result[d.key]=suffix}
 return result;
}
function showTactics(back=showSchool){
 const progress=tacticProgress(),sessions=tacticSessions(read('tactics-state-v1',null));
 modal(`<section class="tactics tactics-menu"><div class="modal-eyebrow">进阶训练 · 固定实战局面</div><h2>战术残局</h2><p>从真实发牌和历史出牌走到关键时刻，亲自接手剩余牌局。三位 AI 会正常应对，胜负由引擎结算；不计正式胜率。</p><p class="tactic-progress">已达成 ${progress.length} / ${TACTIC_SCENARIOS.length} · 无时间限制，可随时重练</p><div class="tactic-list">${TACTIC_SCENARIOS.map((d,i)=>`<button class="school-row tactic-scenario" id="tactic-scenario-${i}"><strong>0${i+1}</strong><span><b>${d.title}</b><small>${d.scene}</small></span><em>${sessions[d.key]?.length?'上次练习':progress.includes(d.key)?'已达成':'挑战 →'}</em></button>`).join('')}</div><button class="secondary wide" id="tactic-menu-back">返回</button></section>`);
 TACTIC_SCENARIOS.forEach((d,i)=>$('#tactic-scenario-'+i).onclick=()=>openTactic(d.key,back));
 $('#tactic-menu-back').onclick=back;
}
// Each persisted suffix ends at a human turn or result. Roll back one whole decision,
 // including every standard AI response, by replaying the previous validated boundary.
function previousTacticDecision(suffix){
 for(let i=suffix.length-1;i>=0;i--)if(suffix[i][0]===0)return suffix.slice(0,i);
 return null;
}
function tacticLastDecision(key,suffix){
 if(!Array.isArray(suffix)||suffix.some(row=>!Array.isArray(row)))return null;
 const old=previousTacticDecision(suffix);if(old===null)return null;
 const before=loadTactic(key,old),after=loadTactic(key,suffix);
 if(!before||!after||before.result||before.turn!==0)return null;
 const actions=after.history.slice(before.history.length),actual=actions[0];if(actual?.seat!==0)return null;
 const advice=coachAdvice(before,0),feedback=coachFeedback(advice,actual);if(!feedback)return null;
 return {actual,feedback,beforeCounts:before.hands.map(h=>h.length),afterCounts:after.hands.map(h=>h.length),target:before.trick,responses:actions.slice(1),newTarget:after.trick,finished:!!after.result,winner:after.result?.winnerTeam??null};
}
function showTacticDecisionReview(key,suffix,back){
 const r=tacticLastDecision(key,suffix);if(!r)return;
 modal(`<section class="tactic-decision-review"><div class="modal-eyebrow">上次决策 · 真实残局</div><h2>${r.feedback.title}</h2><p>按当前版本教练重新计算决策前的己方手牌与公开信息，不是假称当时确实显示过这条提示，也不从后来输赢倒推。</p><article class="coach-card"><h3>当时局面</h3><p>${r.target?names[r.target.seat]+' 领先 · '+publicComboLabel(r.target.combo):'你自由领出'}</p><p>${r.beforeCounts.map((n,i)=>names[i]+' '+n+' 张').join(' · ')}</p></article><article class="coach-card"><h3>你实际选择</h3><p>${tacticActionText(r.actual)}</p><h3>当时建议（现版重算）</h3><p>${r.feedback.suggested}</p><small>${r.feedback.recommendation}</small><p>${r.feedback.explanation}</p></article><h3>实际公开回应</h3><div class="history-list">${r.responses.map(a=>`<div class="history-entry">${names[a.seat]} · ${tacticActionText(a)}</div>`).join('')||'<p>未有其他牌手动作。</p>'}</div><p>${r.afterCounts.map((n,i)=>names[i]+' '+n+' 张').join(' · ')}${r.finished?' · 已结算 '+(r.winner===0?'我方胜':'对方胜'):r.newTarget?' · '+names[r.newTarget.seat]+' 当前最大':' · 自由领出'}</p><button class="play-button wide" id="tactic-decision-back">返回残局</button></section>`);
 $('#tactic-decision-back').onclick=back;
}
function tacticDecisionSummary(training,prefixLength){
 const actions=training.history.slice(prefixLength),human=actions.filter(a=>a.seat===0),last=human.at(-1);
 if(!last)return '';
 const kind=last.type==='pass'?'不出':publicComboLabel(last.combo);
 const ownCards=human.filter(a=>a.type==='play').reduce((n,a)=>n+a.cards.length,0);
 return '你共作出 '+human.length+' 次决策，打出 '+ownCards+' 张；最近一次 '+kind+'。'+(training.result?'可以回到最后一次决策，尝试另一种合法路线。':'');
}
function tacticSelection(training,selected,declaration=null){
 return assessSelection(training.hands[0].filter(c=>selected.has(c.id)),training.level,training.trick?.combo,declaration);
}
function openTactic(key,back=showSchool,restart=false){
 const def=tacticDefinition(key),saved=read('tactics-state-v1',null);
 const sessions=tacticSessions(saved);
 let training=!restart&&sessions[key]?loadTactic(key,sessions[key])||loadTactic(key):loadTactic(key);
 if(!def||!training){toast('此规则版本无法载入该训练');return}
 const selected=new Set();let declaration=null,tip='点牌操作，或向教练要一个建议。';
 function checkpoint(){
  const suffix=training.history.slice(def.prefix.length).map(tacticRecord);sessions[key]=suffix;
  save('tactics-state-v1',{key,suffix,sessions});
  if(training.result)recordTacticAttempt(key,suffix);
  if(training.result?.winnerTeam===0)save('tactics-completed-v1',[...new Set([...tacticProgress(),key])]);
 }
 function renderPractice(){
  const finished=!!training.result,won=training.result?.winnerTeam===0,hand=sortHand(training.hands[0],training.level),trick=training.trick;
  const suffix=training.history.slice(def.prefix.length).map(tacticRecord),canUndo=previousTacticDecision(suffix)!==null;
  const recent=training.history.slice(def.prefix.length).slice(-4),hasRoutes=!!tacticAttemptHistory()[key]?.length;
  modal(`<section class="tactics tactic-deal"><div class="modal-eyebrow">战术残局 · 打 ${rank(training.level)} · 标准AI</div><h2>${def.title}</h2><div class="tactic-objective">目标 · 我和阿曜赢下本局 · 不计正式胜率</div><div class="tactic-board"><div class="tactic-counts">${[2,1,3,0].map(i=>`<span>${names[i]} <b>${training.hands[i].length} 张</b></span>`).join('')}</div><div class="tactic-target"><small>${trick?names[trick.seat]+' 当前最大':'自由领出'}</small><strong>${trick?comboLabel(trick.combo):'轮到你领牌'}</strong><div class="replay-cards">${trick?trick.cards.map(c=>`<span class="replay-card ${['H','D'].includes(c.suit)||c.rank===16?'red':''}">${cardLabel(c)}</span>`).join(''):''}</div></div></div>${finished?`<div id="tactic-result" class="tactic-summary"><strong>${won?'目标达成 · 我方胜利':'目标未达成 · 对方胜利'}</strong><p>${def.lesson} 这只是一组固定局面的结果，实战选择需随牌况调整。</p><small class="tactic-decision-summary">${tacticDecisionSummary(training,def.prefix.length)}</small></div>`:`<div class="tactic-hand school-hand" aria-label="残局练习手牌">${hand.map((c,i)=>`<button class="school-card ${['H','D'].includes(c.suit)||c.rank===16?'school-red':''}" id="tactic-card-${i}" data-tactic-card="${c.id}" aria-label="${cardLabel(c)}" aria-pressed="${selected.has(c.id)}"><b>${rank(c.rank)}</b><span>${({H:'♥',D:'♦',S:'♠',C:'♣',J:'✦'})[c.suit]}</span></button>`).join('')}</div><p class="tactic-tip" id="tactic-tip" role="status">${tip}</p><div class="tactic-actions"><select id="tactic-declaration" class="tactic-declaration" aria-label="选择百搭声明" hidden></select><button class="secondary" id="tactic-pass" ${trick?'':'disabled'}>不出</button><button class="secondary" id="tactic-hint">教练提示</button><button class="play-button" id="tactic-submit">出牌</button></div>`}<div class="tactic-recent"><small>最近动态</small>${recent.map(a=>`<p>${names[a.seat]} · ${a.type==='pass'?'不出':comboLabel(a.combo)+' '+a.cards.map(cardLabel).join(' ')}${a.trickClosed?' · 本轮结束':''}</p>`).join('')||'<p>当前局面来自固定真实发牌。</p>'}</div><div class="tactic-footer"><button class="text-button" id="tactic-back">‹ 选择残局</button>${canUndo?'<button class="secondary" id="tactic-undo">↶ 回到上次决策</button><button class="secondary" id="tactic-decision-review">上一手复盘</button>':''}${hasRoutes?'<button class="secondary" id="tactic-routes">路线对照</button>':''}<button class="secondary" id="tactic-retry">重新练习</button></div></section>`);
  if(hasRoutes)$('#tactic-routes').onclick=()=>showTacticRoutes(key,renderPractice);
  $('#tactic-back').onclick=()=>showTactics(back);$('#tactic-retry').onclick=()=>openTactic(key,back,true);
  if(canUndo)$('#tactic-decision-review').onclick=()=>showTacticDecisionReview(key,suffix,renderPractice);
  if(canUndo)$('#tactic-undo').onclick=()=>{
   const previous=loadTactic(key,previousTacticDecision(suffix));
   if(!previous)return toast('无法回到该决策');
   training=previous;selected.clear();declaration=null;tip='已回到上次决策，可以尝试另一种打法。';checkpoint();renderPractice();
  };
  if(finished)return;
  function status(text){tip=text;$('#tactic-tip').textContent=text}
  function mark(){hand.forEach((c,i)=>$('#tactic-card-'+i).setAttribute('aria-pressed',String(selected.has(c.id))))}
  function refreshDeclaration(show=true){
   const assessment=tacticSelection(training,selected,declaration),input=$('#tactic-declaration');
   declaration=assessment.combo&&assessment.valid?assessment.combo:null;
   input.hidden=assessment.choices.length<2;
   input.innerHTML=assessment.choices.map((c,i)=>'<option value="'+i+'">'+declarationTitle(c)+' · '+declarationDetail(c)+'</option>').join('');
   input.value=String(Math.max(0,assessment.choices.findIndex(c=>sameDeclaration(c,declaration))));
   input.onchange=e=>{const chosen=assessment.choices[Number(e.target.value)];if(chosen){declaration=chosen;refreshDeclaration()}};
   if(show)status(selected.size?(assessment.valid?'可以出牌 · '+declarationTitle(declaration)+(declaration.wildUsed?' · '+declarationDetail(declaration):''):'当前选牌不能合法出牌，请调整'):'尚未选牌。');
  }
  refreshDeclaration(false);
  hand.forEach((c,i)=>$('#tactic-card-'+i).onclick=()=>{declaration=null;selected.has(c.id)?selected.delete(c.id):selected.add(c.id);mark();refreshDeclaration()});
  function makeMove(isPass){
   try{
    const next=JSON.parse(JSON.stringify(training));
    if(isPass)pass(next,0);else play(next,0,[...selected],declaration);
    let n=0;while(!next.result&&next.turn!==0&&n++<160){const move=chooseMove(next,next.turn);if(move)play(next,next.turn,move.ids,move.combo);else pass(next,next.turn)}
    if(!next.result&&next.turn!==0)throw new Error('这段练习暂时无法继续，请重新练习');
    training=next;selected.clear();declaration=null;tip='现在轮到你。';checkpoint();renderPractice();
   }catch(e){status(e.message||'这手暂时不能出')}
  }
  $('#tactic-submit').onclick=()=>makeMove(false);$('#tactic-pass').onclick=()=>makeMove(true);
  $('#tactic-hint').onclick=()=>{const a=coachAdvice(training,0);if(!a)return;selected.clear();declaration=a.move?.combo??null;a.move?.ids.forEach(id=>selected.add(id));mark();refreshDeclaration(false);status(a.move?'建议选牌 · '+a.reason:'建议不出 · '+a.reason)};
 }
 checkpoint();renderPractice();
}

const SCHOOL_LEVEL = 2;
const schoolCard = (rank,suit,id) => ({rank,suit,id});
const schoolDeal = pairs => pairs.map(([rank,suit],i)=>schoolCard(rank,suit,'school-'+i));
const schoolLessons = [
  {key:'pair',name:'刚好压过',scene:'对手领出一对 6。你还握着两对牌，想留住最大的那对。',goal:'用最小的合法对子接住。',hint:'单张再大也不能接对子。数一数，哪两张相同、又刚好比 6 大？',
   table:schoolDeal([[6,'D'],[6,'S']]), hand:schoolDeal([[5,'H'],[7,'C'],[7,'D'],[12,'S'],[12,'H']]),owner:'对手'},
  {key:'wild',name:'补一张顺子',scene:'本局打 2，你自由领出。5、6、8、9 中间只空了一格。',goal:'选出五张顺子，把 K 留在手里。',hint:'红桃级牌是百搭。本题把 ♥2 放到 6 和 8 之间，不能用 K 来凑。',
   table:[],hand:schoolDeal([[5,'C'],[6,'D'],[8,'S'],[9,'C'],[2,'H'],[13,'D']]),owner:''},
  {key:'partner',name:'把牌权留给搭档',scene:'搭档的 K 目前最大。两位对手都还有八张，搭档只剩一张；你手里还有一对和一张 A。',goal:'练习一次不拆牌、不抢搭档牌权的选择。',hint:'可以接不等于非接不可。搭档此刻领先，你没有一手走完的机会。',
   table:schoolDeal([[13,'D']]),hand:schoolDeal([[5,'S'],[5,'D'],[14,'C']]),owner:'搭档'},
  {key:'finish',name:'最后一手，不必让',scene:'搭档这一轮打出一对 7，轮到你。你手里只剩一对 Q，还没有人出完。',goal:'抓住机会，争取头游。',hint:'先数自己的余牌。如果一次能全部打完，接搭档不一定是坏事。',
   table:schoolDeal([[7,'H'],[7,'S']]),hand:schoolDeal([[12,'D'],[12,'C']]),owner:'搭档'},
  {key:'level',name:'级牌高于 A',level:9,scene:'本局打 9。对手出了一张 A。',goal:'不用王，找一张能压过 A 的牌。',hint:'除了王以外，本局级牌单张最大。这里打 9，不是打 2。',
   table:schoolDeal([[14,'S']]),hand:schoolDeal([[8,'S'],[11,'D'],[9,'C'],[14,'H']]),owner:'对手',goalCombo:['single',9],explain:'打 9 时，单张 9 大过 A。级牌的顺子自然点数仍是 9。'},
  {key:'house',name:'三带二一次走五张',scene:'你自由领出，还有三张 6、两张 8 和一张 K。',goal:'选出三带二，保留 K。',hint:'三张相同点数作为主牌，再带另一对。',
   table:[],hand:schoolDeal([[6,'C'],[6,'D'],[6,'S'],[8,'D'],[8,'H'],[13,'C']]),owner:'',goalCombo:['fullHouse',6],explain:'三张 6 带一对 8，组成三带二；大小比较看三张的点数。'},
  {key:'pair-run',name:'三连对',scene:'你自由领出，手里有三组相邻点数的对子。',goal:'一次出六张三连对。',hint:'每个点数恰好两张，必须是三组连续自然点数。',
   table:[],hand:schoolDeal([[7,'S'],[7,'H'],[8,'D'],[8,'C'],[9,'S'],[9,'H'],[13,'D']]),owner:'',goalCombo:['pairRun',9],explain:'77、88、99 连续成三连对，六张一起出。它不同于两个三张组成的钢板。'},
  {key:'steel',name:'两组连三 · 钢板',scene:'你自由领出，手里有三张 10、三张 J 和一张 Q。',goal:'练习一次六张钢板。',hint:'两个相邻的三张，合起来六张。',
   table:[],hand:schoolDeal([[10,'S'],[10,'D'],[10,'C'],[11,'S'],[11,'D'],[11,'C'],[12,'H']]),owner:'',goalCombo:['tripleRun',11],explain:'三张 10 和三张 J 是两连三张，也叫钢板。Q 继续留作后手。'},
  {key:'joker',name:'百搭不能当王',scene:'本局打 2。对方出一对小王，你有一张大王和红桃 2。',goal:'判断这手是否有合法跟法。',hint:'红桃级牌可代替普通牌，不能补成第二张大王。',
   table:schoolDeal([[15,'J'],[15,'J']]),hand:schoolDeal([[16,'J'],[2,'H'],[8,'S'],[10,'C']]),owner:'对手',passSuccess:true,explain:'只有一张大王，红桃 2 不能代替王；这里没有合法的跟牌，选择不出。'},
  {key:'flush',name:'同花顺压五炸',scene:'对手打出五张 7 的炸弹。你有五张连续黑桃。',goal:'找出可以压过五张炸弹的同花顺。',hint:'5 张及以下炸弹可以被同花顺压过；六张炸弹则大过同花顺。',
   table:schoolDeal([[7,'S'],[7,'H'],[7,'D'],[7,'C'],[7,'C']]),hand:schoolDeal([[3,'S'],[4,'S'],[5,'S'],[6,'S'],[7,'S'],[13,'D']]),owner:'对手',goalCombo:['straightFlush',7],explain:'黑桃 3 到 7 构成同花顺，压过五张炸弹，但六张或更多的普通炸弹可以再压它。'},
  {key:'save-bomb',name:'炸弹不是非用不可',scene:'对手出一对 6，你有一对 7、四张 8 炸弹以及一张 K。暂时没有谁只剩一手。',goal:'既接住对手，又完整保留炸弹。',hint:'普通对子就能接，不必把四张 8 拆开或炸出去。',
   table:schoolDeal([[6,'D'],[6,'C']]),hand:schoolDeal([[7,'S'],[7,'H'],[8,'S'],[8,'H'],[8,'C'],[8,'D'],[13,'S']]),owner:'对手',goalCombo:['pair',7],explain:'一对 7 已够接住，四张 8 完整保留。实战中有压制即将走完的对手等情况，才可能值得用炸弹。'},
  {key:'pressure',name:'抵挡报单压力',scene:'对手刚打出单张 8，只剩一张。你有 A、9 和一对 4。',goal:'本题练习用手里最大的普通单张压住对手。',hint:'对手已经报单，优先考虑防止他再轻松接上一张；这里你没有王或级牌。',
   table:schoolDeal([[8,'S']]),hand:schoolDeal([[14,'C'],[9,'H'],[4,'S'],[4,'D']]),owner:'对手',goalCombo:['single',14],explain:'A 比 9 更难被另一张普通牌接走，增加了阻挡机会，但不能保证对手没有更大的级牌或王。'}
];
// Repeatable rule variations: deterministic index, real two-deck faces, no daily pressure.
function schoolLabLesson(index){
 const n=Math.max(0,Math.min(9999,Number.isInteger(index)?index:0)),variant=n%8,k=Math.floor(n/8),level=2+k%13;
 const ordinary=Array.from({length:13},(_,i)=>i+2).filter(r=>r!==level);
 const start=(k*7)%8, [low,mid,high]=ordinary.slice(start,start+3),suits=['S','H','C','D'],a=suits[k%4],b=suits[(k+1)%4],c=suits[(k+2)%4];
 let detail;
 if(variant===0)detail={topic:'economy',name:'刚好接住同型',scene:'对手出一对 '+rank(low)+'。你有一对 '+rank(mid)+'、一对 '+rank(high)+'。',goal:'节省大牌：用最小的合法对子跟牌。',table:[[low,a],[low,b]],hand:[[high,c],[mid,a],[high,a],[mid,b]],goalCombo:['pair',mid],hint:'先比较普通点数，不要把更大对子用掉。',explain:'一对 '+rank(mid)+' 刚好够接，留下 '+rank(high)+' 对。'};
 else if(variant===1)detail={topic:'level',name:'级牌和王牌力',scene:'打 '+rank(level)+'，对手出 A（若打 A，则对手出 K）。',goal:'找普通花色级牌跟上，不动王。',table:[[level===14?13:14,a]],hand:[[ordinary[(k+3)%ordinary.length],b],[level,'S'],[16,'J'],[15,'J']],goalCombo:['single',level],hint:'除王以外，当前级牌单张最大。',explain:rank(level)+' 是这一局的级牌，王仍留在手里。'};
 else if(variant===2){
  const first=3+k%8,seq=Array.from({length:5},(_,i)=>first+i),wildLevel=seq.includes(2)?14:2;
  return labCards({key:'lab-'+n,topic:'wild',name:'百搭补缺口',scene:'打 '+rank(wildLevel)+'。四张自然牌的顺子中间缺 '+rank(first+2)+'。',goal:'用红桃级牌补中间缺口，出五张顺子。',owner:'',level:wildLevel,table:[],hand:[[first,a],[first+1,b],[first+3,c],[first+4,a],[wildLevel,'H']],goalCombo:['straight',first+4],hint:'自然点数连续五张，红桃级牌可当空缺的普通点数。',explain:'用红桃级牌补成 '+rank(first+2)+'，完成五张顺子。'});
 }else if(variant===3)detail={topic:'power',name:'同花顺的火力',scene:'对手出五张 '+rank(low)+' 的炸弹。',goal:'选择完整五张同花顺压过。',table:[[low,'S'],[low,'H'],[low,'C'],[low,'D'],[low,'C']],hand:Array.from({length:5},(_,i)=>[3+k%8+i,k%2?'D':'S']),goalCombo:['straightFlush',7+k%8],hint:'同花顺比五张炸弹更大。同花顺需要同花色连续五张。',explain:'同花顺可以压五张炸弹；六张炸弹又大于同花顺。'};
 else if(variant===4)detail={topic:'sequence',name:'A 的低位顺子',level:9+k%5,owner:'',scene:'自由领出，有 A、2、3、4、5 和另一张高牌。',goal:'使用 A 作自然低端，组成 A–5 顺子。',table:[],hand:[[14,'C'],[2,'D'],[3,'S'],[4,'H'],[5,'C'],[13,'D']],goalCombo:['straight',5],hint:'A 可在 A–5 或 10–A 的顺子端点，但不能绕回。',explain:'A 在这手顺子中当低端，顺子比较点数为 5。'};
 else if(variant===5)detail={topic:'house',name:'三带二先比较三张',scene:'对手三张 '+rank(low)+' 带一对 A。你可以用三张 '+rank(mid)+' 带更小对子。',goal:'选择主牌更大的三带二，大小不看附带对子。',table:[[low,'S'],[low,'C'],[low,'D'],[14,'S'],[14,'C']],hand:[[mid,'S'],[mid,'C'],[mid,'D'],[low,'S'],[low,'H'],[14,'D']],goalCombo:['fullHouse',mid,low],hint:'只比较三张主牌的点数；对子仅作附带。',explain:'三张 '+rank(mid)+' 大于 '+rank(low)+'，因此即使附带对子较小也能接。'};
 else if(variant===6){
  const r=8+k%6;
  detail={topic:'power',name:'六炸压同花顺',level:2,scene:'桌面是黑桃 3–7 同花顺。你有六张 '+rank(r)+' 和一张小牌。',goal:'用完整六炸压过同花顺。',table:[[3,'S'],[4,'S'],[5,'S'],[6,'S'],[7,'S']],hand:[[r,'S'],[r,'S'],[r,'C'],[r,'C'],[r,'D'],[r,'D'],[3,'H']],goalCombo:['bomb',r],hint:'五炸仍比同花顺小，至少六张同点牌才够。',explain:'六张同点数炸弹的火力级别高于同花顺。'};
 }else detail={topic:'joker',name:'不能跟牌时不出',scene:'对手一对小王。你只有一张大王、红桃级牌和两张普通牌。',goal:'检查是否真有合法跟法，再决定。',table:[[15,'J'],[15,'J']],hand:[[16,'J'],[level,'H'],[8,'S'],[10,'C']],passSuccess:true,hint:'百搭不能补王；一张大王不能压一对小王，手里也没有炸弹。',explain:'没有任何合法跟牌，选择不出。'};
 return labCards({key:'lab-'+n,level,owner:'对手',...detail});
}
function labCards(l){
 return {...l,hand:l.hand.map(([r,s],i)=>schoolCard(r,s,'lab-hand-'+i)),table:l.table.map(([r,s],i)=>schoolCard(r,s,'lab-table-'+i))};
}
function schoolDeclarationLesson(index){
 const definitions=[
  {name:'同一手两种三带二',scene:'打 2，手里两对 4、8 加一个红桃级牌。',goal:'明确声明三张 4 带一对 8，不要使用默认更大的三带二。',hand:[[4,'S'],[4,'D'],[8,'C'],[8,'D'],[2,'H']],goalCombo:['fullHouse',4,8],hint:'相同五张牌既可把百搭作 4，也可作 8。选牌后在声明菜单选择主牌为 4。',explain:'三带二的大小比较看三张的点数；此手声明 4 带 8。'},
  {name:'两张百搭成一对',scene:'打 2，手里只有两副牌各自的红桃 2。',goal:'明确声明一对 7，而不是默认级牌。',hand:[[2,'H'],[2,'H']],goalCombo:['pair',7],hint:'两张百搭可表示普通对子，但不能表示任何对子王。',explain:'两张红桃级牌在这次声明中均作 7，离开该手仍是级牌。'},
  {name:'顺子两端的取舍',scene:'打 2，手里有 4、5、6、7 和红桃级牌。',goal:'声明较小的 3–7 顺子。',hand:[[4,'S'],[5,'C'],[6,'D'],[7,'S'],[2,'H']],goalCombo:['straight',7],hint:'百搭可补 3 或 8，形成两种合法五张顺子。',explain:'声明成 3 后是 3–7 顺子；同一组牌也可以声明 4–8。'}
 ];
 const i=Math.max(0,Math.min(definitions.length-1,index|0));return labCards({key:'declaration-'+i,topic:'declaration',level:2,table:[],owner:'',...definitions[i]});
}
function showSchoolDeclarationLab(index=0,back=showSchool){
 openSchoolLesson(0,{lesson:schoolDeclarationLesson(index),number:index,label:'百搭声明实验',next:()=>showSchoolDeclarationLab((index+1)%3,back),back});
}
function schoolLabIndex(){const n=read('school-lab-v1',0);return Number.isInteger(n)&&n>=0&&n<10000?n:0}
function showSchoolLab(index=schoolLabIndex()){
 openSchoolLesson(0,{lesson:schoolLabLesson(index),number:index});
}
// Optional bounded evidence: counts of submitted exercise actions, not a player rating.
function schoolTopics(){return [
 {key:'economy',title:'经济跟牌',lesson:'pair'},{key:'level',title:'级牌顺序',lesson:'level'},
 {key:'wild',title:'百搭补缺',lesson:'wild'},{key:'declaration',title:'百搭声明',lesson:null},
 {key:'sequence',title:'连续组合',lesson:'pair-run'},{key:'house',title:'三带二',lesson:'house'},
 {key:'power',title:'火力取舍',lesson:'flush'},{key:'joker',title:'王与不出',lesson:'joker'},
 {key:'partner',title:'搭档配合',lesson:'partner'},{key:'finish',title:'走完机会',lesson:'finish'},
 {key:'pressure',title:'对手尾牌',lesson:'pressure'}
]}
function schoolLessonTopic(l){
 if(schoolTopics().some(t=>t.key===l.topic))return l.topic;
 return {pair:'economy',wild:'wild',partner:'partner',finish:'finish',level:'level',house:'house','pair-run':'sequence',steel:'sequence',joker:'joker',flush:'power','save-bomb':'power',pressure:'pressure'}[l.key]||null;
}
function normalizeSchoolEvidence(raw){
 const result={},keys=['submits','rule','goal','solo','helped','hints'];
 for(const {key} of schoolTopics()){
  const r=raw?.[key];
  if(!objectRecord(r)||!keys.every(k=>integerIn(r[k],0,9999))||r.rule+r.goal+r.solo+r.helped!==r.submits)continue;
  result[key]=Object.fromEntries(keys.map(k=>[k,r[k]]));
 }
 return result;
}
function schoolEvidence(){return normalizeSchoolEvidence(read('school-evidence-v1',{}))}
function recordSchoolEvidence(lesson,event){
 const key=schoolLessonTopic(lesson);if(!key||!['rule','goal','solo','helped','hints'].includes(event))return;
 const data=schoolEvidence(),r=data[key]||{submits:0,rule:0,goal:0,solo:0,helped:0,hints:0};
 if(event==='hints'){if(r.hints<9999)r.hints++}
 else if(r.submits<9999){r.submits++;r[event]++}
 data[key]=r;save('school-evidence-v1',data);
}
function schoolEvidenceRecommendation(data){
 return schoolTopics().filter(t=>data[t.key]&&data[t.key].rule+data[t.key].goal>data[t.key].solo)
  .sort((a,b)=>{const x=data[a.key],y=data[b.key];return (y.rule+y.goal)/y.submits-(x.rule+x.goal)/x.submits||(y.rule+y.goal)-(x.rule+x.goal)})[0]||null;
}
function schoolTopicNextIndex(topic,from){
 for(let off=0;off<8;off++){const index=((from+off)%10000+10000)%10000;if(schoolLabLesson(index).topic===topic)return index}
 return null;
}
function showSchoolTopicPractice(topic,from=0){
 const definition=schoolTopics().find(t=>t.key===topic);if(!definition)return;
 if(topic==='declaration')return showSchoolDeclarationLab(0,showSchoolEvidence);
 const index=schoolTopicNextIndex(topic,from);
 if(index!==null)return openSchoolLesson(0,{lesson:schoolLabLesson(index),number:index,label:'定向复练 · '+definition.title,next:()=>showSchoolTopicPractice(topic,index+1),back:showSchoolEvidence});
 const course=schoolLessons.findIndex(l=>l.key===definition.lesson);
 if(course>=0)openSchoolLesson(course,{lesson:schoolLessons[course],number:course,label:'定向复练 · '+definition.title,course:true,next:showSchoolEvidence,nextLabel:'返回学习证据',back:showSchoolEvidence});
}
function showSchoolEvidence(){
 const data=schoolEvidence(),rows=schoolTopics().filter(t=>data[t.key]),recommended=schoolEvidenceRecommendation(data);
 modal(`<section class="school-evidence"><div class="modal-eyebrow">独立学习记录</div><h2>我的练习证据</h2><p>记录你主动提交的练习，不用胜率评价你。无提示一次通过、需要提示或再试均有价值。</p>${recommended?'<p>该方向的规则/目标提醒比独立一次通过更多，仅作为复练线索。</p><button class="play-button wide" id="school-evidence-recommend">建议练习 · '+recommended.title+' →</button>':''}<div class="school-evidence-list">${rows.map(t=>{const r=data[t.key];return `<article><h3>${t.title}</h3><p>提交 ${r.submits} 次 · 规则或操作提醒 ${r.rule} · 合法但未达题目目标 ${r.goal}</p><p>独立一次通过 ${r.solo} · 借助提示或改正后通过 ${r.helped} · 使用线索 ${r.hints}</p><button class="secondary wide" id="school-evidence-practice-${t.key}">定向复练 ↗</button></article>`}).join('')||'<p>暂时没有详细练习证据。之前的课程完成记录仍保留。</p>'}</div><button class="play-button wide" id="school-evidence-back">返回课程</button></section>`);
 if(recommended)$('#school-evidence-recommend').onclick=()=>showSchoolTopicPractice(recommended.key);
 rows.forEach(t=>$('#school-evidence-practice-'+t.key).onclick=()=>showSchoolTopicPractice(t.key));
 $('#school-evidence-back').onclick=showSchool;
}
function schoolStars(){
  const raw=read('school-v1',[]);
  return schoolLessons.map(l=>l.key).filter(key=>Array.isArray(raw)&&raw.includes(key));
}
function schoolReviewKeys(){
  const raw=read('school-review-v2',[]);
  return schoolLessons.map(l=>l.key).filter(key=>Array.isArray(raw)&&raw.includes(key));
}
function markSchoolReview(key,needed){
  const review=new Set(schoolReviewKeys());if(needed)review.add(key);else review.delete(key);
  save('school-review-v2',[...review]);
}
function schoolSelectionPreview(lesson,indices,declaration=null){
 const level=lesson.level??SCHOOL_LEVEL,cards=lesson.hand.filter((_,i)=>indices.has(i));
 return assessSelection(cards,level,lesson.table.length?classify(lesson.table,level):null,declaration);
}
function gradeSchool(lesson,indices,passAction,declaration=null){
  const level=lesson.level??SCHOOL_LEVEL;
  const cards=lesson.hand.filter((_,i)=>indices.has(i)), target=lesson.table.length?classify(lesson.table,level):null;
  if(passAction){
    if(!target) return {kind:'rule',text:'现在是自由领出，不能选择不出。'+(lesson.key==='wild'?'试试选出五张牌。':'试着领出题目要求的一手。')};
    if(lesson.passSuccess)return {kind:'success',text:lesson.explain};
    if(lesson.goalCombo)return {kind:'legal',text:'不出是合法的；这手的练习目标是：'+lesson.goal};
    if(lesson.key==='partner') return {kind:'success',text:'你没有盖过搭档，也没有拆散手里的对子。若另外两家也不压，搭档就能再领一手；并不是保证搭档一定能赢。'};
    return {kind:'legal',text:lesson.key==='finish'?'不出是合法的，但你手上只剩两张，眼前就有争头游的机会。':'不出是合法的。这一题专练跟牌，试着找一对比 6 大的。'};
  }
  if(!cards.length) return {kind:'rule',text:'先点手牌选中，再点「试着出牌」。'};
  const natural=classify(cards,level),assessment=schoolSelectionPreview(lesson,indices,declaration),combo=assessment.valid?assessment.combo:null;
  if(declaration&&!assessment.choices.some(c=>sameDeclaration(c,declaration)))return {kind:'rule',text:'该牌型声明不能合法出牌，请重新选择。'};
  if(!natural) return {kind:'rule',text:'这几张还不能组成合法牌型，可以点回已选的牌重新搭配。'};
  if(!combo) return {kind:'rule',text:(target&&natural.type!==target.type&&!natural.bomb?'牌型对不上：':'这手压不住：')+'桌面是'+comboLabel(target)+'，你选了'+comboLabel(natural)+'。'};
  if(lesson.key==='pair')return combo.type==='pair'&&combo.rank===7?{kind:'success',text:'一对 7 刚好大过一对 6，而一对 Q 还在手中。对方后面若再出对子，你仍有高牌可用。'}:{kind:'legal',text:'这对 Q 确实能接，但会先用掉大对子。还有更节省的跟法，再试一次。'};
  if(lesson.key==='wild')return combo.type==='straight'&&combo.wildAssignments?.some(a=>a.rank===7)?{kind:'success',text:'♥2 在这手牌中当 7：5、6、7、8、9 成顺，手里还剩 K。离开这手牌，♥2 不会永远变成 7。'}:{kind:'legal',text:'这手可以领出，但还不是本题要练的五张顺子。缺口在 6 和 8 之间。'};
  if(lesson.key==='partner')return {kind:'legal',text:'用 A 接 K 在规则上没错，但你还剩一对 5。此题想让搭档保留领下一手的机会，试试另一种选择。'};
  if(lesson.goalCombo)return combo.type===lesson.goalCombo[0]&&combo.rank===lesson.goalCombo[1]&&(lesson.goalCombo[2]==null||combo.pairRank===lesson.goalCombo[2])?{kind:'success',text:lesson.explain}:{kind:'legal',text:'这手符合规则，但不是本题要练的决策。'+lesson.hint};
  if(lesson.passSuccess)return {kind:'legal',text:lesson.hint};
  return {kind:'success',text:'一对 Q 压过一对 7，你的两张手牌一次出完，拿到头游。让搭档是策略，不是硬性规则。'};
}
function showSchool(){
  const done=schoolStars(),review=schoolReviewKeys(),total=schoolLessons.length;
  const reviewIndex=schoolLessons.findIndex(l=>review.includes(l.key)),nextIndex=reviewIndex>=0?reviewIndex:schoolLessons.findIndex(l=>!done.includes(l.key));
  const groups=[['入门 · 四个决定',0,4],['进阶 · 组合与级牌',4,8],['实战 · 火力与判断',8,total]];
  const currentChapter=Math.max(0,groups.findIndex(([,from,to])=>nextIndex>=from&&nextIndex<to));
  const row=(l,i)=>`<button id="school-lesson-${i}" class="school-row"><strong>${String(i+1).padStart(2,'0')}</strong><span>${l.name}</span><small>${review.includes(l.key)?'建议复习':done.includes(l.key)?'✓ 已练':'演练 →'}</small></button>`;
  modal(`<section class="school school-curriculum"><div class="modal-eyebrow">阿曜的牌课 · 离线练习</div><h2>星曜牌课 · ${total} 手实战</h2><p>逐个练习牌型、搭档配合与关键决策。不计时，做错可以重来。</p><div class="school-meter" aria-label="已完成 ${done.length} 课，共 ${total} 课"><b style="width:${100*done.length/total}%"></b></div><p class="school-notice">已掌握 ${done.length} / ${total} · 不计胜率，不动当前牌局</p>${nextIndex>=0?`<button id="school-recommended" class="play-button wide">${reviewIndex>=0?'建议复习':'继续学习'} · ${schoolLessons[nextIndex].name}</button>`:'<p class="school-finished">课程已全部练过，随时回来看任意一手。</p>'}<nav class="school-routes" aria-label="练习路径"><button id="school-evidence" class="secondary" aria-label="我的练习证据">学习证据</button><button id="school-lab" class="secondary" aria-label="规则实验室，可换新题">规则实验室</button><button id="school-declaration-lab" class="secondary" aria-label="百搭声明实验">百搭声明</button><button id="school-tactics" class="secondary" aria-label="进阶训练，战术残局">战术残局</button><button id="school-rules" class="secondary" aria-label="查看基础规则">基础规则</button></nav><nav class="school-chapter-nav" aria-label="课程章节">${groups.map(([title,from,to],i)=>`<button class="text-button" id="school-chapter-select-${i}" aria-controls="school-chapter-${i}" aria-pressed="${currentChapter===i}"><b>${title.split(' · ')[0]}</b><small>${schoolLessons.slice(from,to).filter(l=>done.includes(l.key)).length}/${to-from}</small></button>`).join('')}</nav><div class="school-list">${groups.map(([title,from,to],i)=>`<section class="school-chapter" id="school-chapter-${i}" ${currentChapter===i?'':'hidden'}><h3>${title}</h3>${schoolLessons.slice(from,to).map((l,i)=>row(l,i+from)).join('')}</section>`).join('')}</div></section>`);
  groups.forEach((_,i)=>$('#school-chapter-select-'+i).onclick=()=>{
   groups.forEach((__,j)=>{$('#school-chapter-select-'+j).setAttribute('aria-pressed',String(i===j));$('#school-chapter-'+j).hidden=i!==j});
  });
  schoolLessons.forEach((_,i)=>$('#school-lesson-'+i).onclick=()=>openSchoolLesson(i));
  if(nextIndex>=0)$('#school-recommended').onclick=()=>openSchoolLesson(nextIndex);
  $('#school-evidence').onclick=showSchoolEvidence;$('#school-lab').onclick=()=>showSchoolLab();$('#school-declaration-lab').onclick=()=>showSchoolDeclarationLab();$('#school-tactics').onclick=()=>showTactics(showSchool);$('#school-rules').onclick=showHelp;
}
function openSchoolLesson(index,lab=null){
  const l=lab?.lesson??schoolLessons[index], picked=new Set();let cleared=false,usedHint=false,declaration=null,hadSubmission=false;
  modal(`<section class="school school-lesson"><div class="modal-eyebrow">${lab?(lab.label||'规则实验室')+' · 第 '+(lab.number+1)+' 题':'牌桌小练 · '+(index+1)+' / '+schoolLessons.length} · 打 ${rank(l.level??SCHOOL_LEVEL)}</div><h2>${l.name}</h2><p>${l.scene}</p><div class="school-board"><small>${l.owner?l.owner+'当前出牌':'桌面牌权'}</small><strong>${l.table.length?l.table.map(cardLabel).join('　'):'你自由领出'}</strong></div><h3>${l.goal}</h3><div class="school-hand" aria-label="练习手牌">${l.hand.map((c,i)=>`<button id="school-card-${i}" aria-label="${cardLabel(c)}" aria-pressed="false" class="school-card ${['H','D'].includes(c.suit)||c.rank===16?'school-red':''}"><b>${rank(c.rank)}</b><span>${({H:'♥',D:'♦',C:'♣',S:'♠',J:'✦'})[c.suit]}</span></button>`).join('')}</div><div class="school-commands"><select id="school-declaration" class="school-declaration" aria-label="选择合法百搭声明" hidden></select><button id="school-pass" class="secondary">不出</button><button id="school-submit" class="play-button">试着出牌</button></div><p id="school-response" role="status" aria-live="polite">点手牌可选中，再点一次取消。</p><button id="school-next" class="play-button wide" hidden>${lab?(lab.nextLabel||'下一道新题 →'):index<schoolLessons.length-1?'下一手 →':'回看学习进度'}</button><div class="school-links"><button class="text-button" id="school-back">‹ 课程</button><button class="text-button" id="school-hint">给个线索</button>${lab?'<button id="school-lab-skip" class="text-button">换一题</button>':''}</div></section>`);
  const answer=$('#school-response');
  $('#school-next').hidden=true;
  const clearFeedback=()=>{
    const preview=schoolSelectionPreview(l,picked,declaration),input=$('#school-declaration');
    declaration=preview.valid?preview.combo:null;
    input.hidden=preview.choices.length<2;
    input.innerHTML=preview.choices.map((c,i)=>'<option value="'+i+'">'+declarationTitle(c)+' · '+declarationDetail(c)+'</option>').join('');
    input.value=String(Math.max(0,preview.choices.findIndex(c=>sameDeclaration(c,declaration))));
    input.onchange=e=>{const chosen=preview.choices[Number(e.target.value)];if(chosen){declaration=chosen;clearFeedback()}};
    answer.dataset.kind=preview.valid?'ready':'';
    if(!picked.size)answer.textContent='尚未选牌。';
    else if(preview.valid)answer.textContent='可以出牌 · '+declarationTitle(preview.combo)+(preview.combo.wildUsed?' · '+declarationDetail(preview.combo):'')+'。是否符合本题目标？试着提交。';
    else if(preview.combo)answer.textContent='已选 '+picked.size+' 张 · '+(preview.reason==='wrong-pattern'?'不同牌型':preview.reason==='need-power'?'需要更高火力':'暂时压不过桌面')+'，可继续调整。';
    else answer.textContent='已选 '+picked.size+' 张 · 尚未成牌，可以继续调整。';
  };
  l.hand.forEach((_,i)=>{
    const card=$('#school-card-'+i);
    card.onclick=()=>{if(cleared)return; declaration=null;if(picked.has(i))picked.delete(i);else picked.add(i);card.setAttribute('aria-pressed',String(picked.has(i)));clearFeedback();};
  });
  const submit=passAction=>{
    if(cleared)return;
    const result=gradeSchool(l,picked,passAction,declaration);answer.dataset.kind=result.kind;
    recordSchoolEvidence(l,result.kind==='rule'?'rule':result.kind==='legal'?'goal':usedHint||hadSubmission?'helped':'solo');hadSubmission=true;
    answer.textContent=({rule:'规则提醒：',legal:'合法，但换个思路：',success:'这一手过关：'})[result.kind]+result.text;
    if(!lab||lab.course)markSchoolReview(l.key,result.kind!=='success'||usedHint);
    if(result.kind==='success'){
      cleared=true; if(!lab||lab.course)save('school-v1',[...new Set([...schoolStars(),l.key])]);
      l.hand.forEach((_,i)=>$('#school-card-'+i).disabled=true);
      for(const id of ['school-submit','school-pass','school-hint','school-declaration'])$('#'+id).disabled=true;
      $('#school-next').hidden=false;
    }
  };
  $('#school-pass').onclick=()=>submit(true);$('#school-submit').onclick=()=>submit(false);
  $('#school-hint').onclick=()=>{if(!usedHint)recordSchoolEvidence(l,'hints');usedHint=true;if(!lab||lab.course)markSchoolReview(l.key,true);answer.dataset.kind='hint';answer.textContent='线索：'+l.hint;};
  const nextLab=()=>{if(lab.next)return lab.next();const next=(lab.number+1)%10000;save('school-lab-v1',next);showSchoolLab(next)};
  if(lab)$('#school-lab-skip').onclick=nextLab;
  $('#school-next').onclick=()=>{if(cleared){if(lab)nextLab();else if(index<schoolLessons.length-1)openSchoolLesson(index+1);else showSchool();}};
  $('#school-back').onclick=lab?.back||showSchool;
}
$('#help').onclick=showHelp;$('#quick-guide').onclick=showSchool;$('#table-help').onclick=showHelp;
$('#settings').onclick=showSettings;$('#game-settings').onclick=showSettings;
function focusSettingsGroup(group){
 const section=$('#settings-'+group),heading=$('#settings-'+group+'-title');
 section.scrollIntoView?.({block:'start',behavior:'instant'});
 if(heading){heading.tabIndex=-1;heading.focus?.({preventScroll:true})}
}
function showSettings(){modal(`<div class="modal-eyebrow">牌桌设置</div><h2>打得舒服，最重要</h2><nav class="settings-nav" aria-label="设置分类"><button type="button" class="text-button" id="settings-jump-rules" aria-controls="settings-rules" aria-pressed="false">玩法</button><button type="button" class="text-button" id="settings-jump-display" aria-controls="settings-display" aria-pressed="false">操作</button><button type="button" class="text-button" id="settings-jump-audio" aria-controls="settings-audio" aria-pressed="false">声音</button></nav><div class="settings-pane-body"><section class="settings-group" id="settings-rules" aria-labelledby="settings-rules-title"><h3 id="settings-rules-title"><span aria-hidden="true">01</span> 玩法与教练</h3><div class="settings-row"><span>局间贡还<small>仅经典升级 · 从有上局名次的下一副起</small></span><button class="toggle ${settings.tributeEnabled?'on':''}" id="tribute-toggle" aria-label="局间贡还" aria-pressed="${settings.tributeEnabled}">${settings.tributeEnabled?'开启':'关闭'}</button></div><div class="settings-row"><span>三次不过 A 退级<small>仅经典 · 下局生效 · 三次失败退回 2</small></span><button class="toggle ${settings.aChallengeEnabled?'on':''}" id="a-challenge-toggle" aria-label="三次不过 A 退级" aria-pressed="${settings.aChallengeEnabled}">${settings.aChallengeEnabled?'开启':'关闭'}</button></div><div class="settings-row"><span>掼蛋教练<small>出牌建议与逐手点评</small></span><button class="toggle ${settings.coachEnabled?'on':''}" id="coach-toggle" aria-label="掼蛋教练" aria-pressed="${settings.coachEnabled}">${settings.coachEnabled?'开启':'关闭'}</button></div><div class="settings-row"><label for="difficulty">AI 难度 <small>下局生效</small></label><select id="difficulty"><option value="easy">轻松</option><option value="normal">标准</option><option value="hard">挑战</option></select></div><div class="settings-row"><span>牌友打法变化<small>同分合法打法会变化 · 下局生效</small></span><button class="toggle ${settings.variedAIEnabled?'on':''}" id="varied-ai-toggle" aria-label="牌友打法变化" aria-pressed="${settings.variedAIEnabled}">${settings.variedAIEnabled?'开启':'关闭'}</button></div></section><section class="settings-group" id="settings-display" aria-labelledby="settings-display-title"><h3 id="settings-display-title"><span aria-hidden="true">02</span> 操作与显示</h3><div class="settings-row"><label for="speed">出牌节奏</label><select id="speed"><option value="slow">慢慢打</option><option value="normal">舒适</option><option value="fast">快速</option></select></div><div class="settings-row"><label for="card-size">手牌字号</label><select id="card-size"><option value="normal">标准</option><option value="large">大字</option></select></div><div class="settings-row"><span>高对比界面<small>增强状态与边缘识别</small></span><button class="toggle ${settings.highContrastUI?'on':''}" id="contrast-toggle" aria-label="高对比界面" aria-pressed="${settings.highContrastUI}">${settings.highContrastUI?'开启':'关闭'}</button></div></section><section class="settings-group" id="settings-audio" aria-labelledby="settings-audio-title"><h3 id="settings-audio-title"><span aria-hidden="true">03</span> 声音与音乐</h3><div class="settings-row"><span>背景音乐<small>原创轻松旋律 · 离线播放</small></span><button class="toggle ${settings.musicEnabled?'on':''}" id="music-toggle" aria-label="背景音乐" aria-pressed="${settings.musicEnabled}">${settings.musicEnabled?'开启':'关闭'}</button></div><div class="volume-row"><label for="music-volume">音乐音量</label><input id="music-volume" type="range" min="0" max="100" step="5" value="${Math.round(settings.musicVolume*100)}"><output id="music-value">${Math.round(settings.musicVolume*100)}%</output></div><button class="secondary wide" id="music-preview">试听原创音乐（约 1 秒）</button><div class="settings-row"><span>操作音效<small>选牌、出牌、炸弹、结算</small></span><button class="toggle ${settings.effectsEnabled?'on':''}" id="sound" aria-label="操作音效" aria-pressed="${settings.effectsEnabled}">${settings.effectsEnabled?'开启':'关闭'}</button></div><div class="volume-row"><label for="effect-volume">音效音量</label><input id="effect-volume" type="range" min="0" max="100" step="5" value="${Math.round(settings.effectsVolume*100)}"><output id="effect-value">${Math.round(settings.effectsVolume*100)}%</output></div><button class="secondary wide" id="effects-preview">试听操作音效（约 1 秒）</button><div class="settings-row"><span>专注牌桌<small>减少电脑普通出牌和过牌声，保留重要提醒</small></span><button class="toggle ${settings.quietTable?'on':''}" id="quiet-table" aria-label="专注牌桌" aria-pressed="${settings.quietTable}">${settings.quietTable?'开启':'关闭'}</button></div><p id="audio-preview-status" aria-live="polite"></p><button class="secondary wide" id="audio-restore" ${routeAudioPaused?'':'hidden'}>恢复设备声音</button>${customMusicAvailable?`<div class="settings-row"><label for="local-music">本地背景音乐<small>仅浏览器当前会话，文件不上传</small></label><input type="file" id="local-music" accept="audio/*,.mp3,.m4a,.wav,.ogg,.flac,.aac"></div><p id="local-track-name"></p><button class="secondary wide" id="local-music-clear">恢复原创音乐</button>`:''}</section><p class="settings-disclaimer">声音只会在你开启后播放，切到后台自动暂停。AI 只读自己的牌和公开信息；提示是合法建议，不代表最佳打法。</p></div>`);
 const settingsGroups=['rules','display','audio'];
 const selectSettingsGroup=group=>{
  for(const g of settingsGroups){$('#settings-'+g).hidden=g!==group;$('#settings-jump-'+g).setAttribute('aria-pressed',String(g===group))}
  $('.settings-pane-body').scrollTop=0;
 };
 selectSettingsGroup(routeAudioPaused?'audio':'rules');
 for(const group of settingsGroups)$('#settings-jump-'+group).onclick=()=>{selectSettingsGroup(group);focusSettingsGroup(group)};
 $('#card-size').value=settings.cardSize;$('#card-size').onchange=e=>{settings.cardSize=e.target.value;save('settings',settings);if(state)renderHand()};$('#difficulty').value=settings.difficulty;$('#speed').value=settings.speed;$('#difficulty').onchange=e=>{settings.difficulty=e.target.value;save('settings',settings)};$('#speed').onchange=e=>{settings.speed=e.target.value;save('settings',settings)};
 const toggle=(id,key)=>{$(id).onclick=()=>{settings[key]=!settings[key];save('settings',settings);syncAudio();const audioSetting=['musicEnabled','effectsEnabled'].includes(key);if(audioSetting&&settings[key]&&!$('#game').hidden){const ready=userGesture();if(key==='effectsEnabled')cueAfterGesture('select',ready)}$(id).textContent=settings[key]?'开启':'关闭';$(id).classList.toggle('on',settings[key]);$(id).setAttribute('aria-pressed',String(settings[key]))}};toggle('#tribute-toggle','tributeEnabled');toggle('#a-challenge-toggle','aChallengeEnabled');toggle('#sound','effectsEnabled');toggle('#quiet-table','quietTable');toggle('#music-toggle','musicEnabled');toggle('#coach-toggle','coachEnabled');toggle('#varied-ai-toggle','variedAIEnabled');toggle('#contrast-toggle','highContrastUI');const contrastToggle=$('#contrast-toggle').onclick;$('#contrast-toggle').onclick=()=>{contrastToggle();applyContrast()};if(customMusicAvailable){$('#local-track-name').textContent=localTrackLabel();$('#local-music').onchange=e=>{const f=e.target.files?.[0];if(!f)return;if(!localMusic.select(f))return toast('请选择有效的 50 MB 以内音频文件');settings.musicEnabled=true;save('settings',settings);$('#local-track-name').textContent=localMusic.trackName();$('#music-toggle').textContent='开启';$('#music-toggle').classList.add('on');$('#music-toggle').setAttribute('aria-pressed','true');syncAudio();userGesture()};$('#local-music-clear').onclick=()=>{localMusic.clear();$('#local-track-name').textContent='当前使用原创音乐';syncAudio();userGesture()}};const toggleCoach=$('#coach-toggle').onclick;$('#coach-toggle').onclick=()=>{toggleCoach();if(state)$('#hint').textContent=settings.coachEnabled?'教练提示':'提示'};
 const audition=kind=>async()=>{
  if(paused||document.hidden)return;
  const status=$('#audio-preview-status'),volume=kind==='music'?settings.musicVolume:settings.effectsVolume;
  if(routeAudioPaused){status.textContent='声音已因输出设备变化暂停，请先点击「恢复设备声音」。';return}
  if(volume===0){status.textContent='音量为 0，请先调高对应音量。';return}
  localMusic.sync({isActive:false});
  const done=()=>{if(status.isConnected!==false)status.textContent='试听结束（不会更改开关）';syncAudio()};
  const ok=await audio.preview?.(kind,done);
  if(status.isConnected!==false&&$('#modal').open)status.textContent=ok?'正在试听…':'暂时无法试听，牌局仍可正常进行。';
  if(!ok)syncAudio();
 };
 $('#music-preview').onclick=audition('music');$('#effects-preview').onclick=audition('effects');$('#audio-restore').onclick=restoreAudioRoute;
 for(const [id,key,out] of [['music-volume','musicVolume','music-value'],['effect-volume','effectsVolume','effect-value']])$('#'+id).oninput=e=>{settings[key]=Number(e.target.value)/100;$('#'+out).textContent=e.target.value+'%';save('settings',settings);syncAudio()};
}

function renderTrick(){
 const round=getCurrentTrick(state);
 patchPublicMarkup($('#played'),`<span class="trick-number">第 ${round.number} 轮</span><span class="trick-phase">${state.trick?'跟牌':'自由领出'}</span>`);
 for(let seat=0;seat<4;seat++){
  const el=$('#play-seat-'+seat),last=round.lastActions[seat],p=round.plays[seat],winning=state.trick?.seat===seat;
  const passLast=last?.type==='pass',order=last?round.actions.lastIndexOf(last)+1:0;
  el.classList.toggle('winning',winning);el.style.setProperty('--played-count',p?.cards.length||1);
  el.classList.toggle('waiting-turn',state.turn===seat&&!state.result);
  el.setAttribute('data-last',last?.type||'waiting');
  el.setAttribute('data-recent',String(!!last&&round.actions.at(-1)===last));
  el.setAttribute('data-team',seat%2===0?'ally':'rival');
  el.setAttribute('role','group');
  const owner=seat===0?'你':seat===2?'搭档':names[seat];
  const turnLabel=order?'第 '+order+' 手':'';
  el.setAttribute('aria-label',owner+'，'+(turnLabel?turnLabel+'，':'')+(passLast?'不出':p?publicComboLabel(p.combo):state.finished.includes(seat)?'已出完':'等待出牌')+(winning?'，当前最大':''));
  patchPublicMarkup(el,`<div class="play-owner">${owner}${order?`<span class="play-order">${turnLabel}</span>`:''}${winning?'<span class="lead-mark">最大</span>':''}${passLast&&p?'<span class="pass-badge">不出</span>':''}</div>${p?`<div class="mini-hand">${p.cards.map(c=>cardHTML(c)).join('')}</div><div class="play-combo${isPowerMove(p.combo)?' feel-power':''}">${passLast?'先前 · ':''}${publicComboLabel(p.combo)} · ${p.cards.length} 张</div>`:passLast?'<span class="pass-badge pass-banner">不出</span>':`<div class="empty-play">${state.finished.includes(seat)?'已出完':'等待出牌'}</div>`}`);
 }
}
/* Inert, public/own card chips for the journal and lesson information panels. */
function infoCardStrip(cards){return `<div class="info-card-strip">${cards.map(c=>`<span class="info-card ${c.suit==='H'||c.suit==='D'||c.rank===16?'info-red':''}" data-info-card="${c.id}" aria-label="${spokenCard(c)}">${cardLabel(c)}</span>`).join('')}</div>`}
function reviewTrick(index,returnView=null){const rounds=getTrickTimeline(state);if(!rounds.length){toast('还没有出牌记录');return}reviewIndex=Math.max(0,Math.min(index,rounds.length-1));const r=rounds[reviewIndex];modal(`<div class="modal-eyebrow">TRICK REPLAY · ${reviewIndex+1} / ${rounds.length}</div><h2>第 ${r.number} 轮回看</h2><button class="secondary wide" id="review-back">‹ 返回出牌记录</button><div class="review-controls"><button class="secondary" id="review-prev" ${reviewIndex===0?'disabled':''}>上一轮</button><span>${r.closed||state.result&&reviewIndex===rounds.length-1?'已结束':'进行中'} · ${r.actions.length} 次操作</span><button class="secondary" id="review-next" ${reviewIndex===rounds.length-1?'disabled':''}>下一轮</button></div><div class="review-seats">${[2,1,3,0].map(seat=>{const p=r.plays[seat],a=r.lastActions[seat];return `<div class="review-seat ${r.winnerSeat===seat?'review-winner':''}"><strong>${names[seat]}</strong>${r.winnerSeat===seat?'<small>本轮最大</small>':''}${p?infoCardStrip(p.cards):'<div class="info-empty">未出牌</div>'}<em>${p?publicComboLabel(p.combo):''}${a?.type==='pass'?' · 不出':''}</em></div>`}).join('')}</div><h3>本轮完整顺序</h3><div class="history-list">${r.actions.map(e=>`<div class="history-entry">${formatHistory(e)}</div>`).join('')}</div>`);$('#review-prev').onclick=()=>reviewTrick(reviewIndex-1,returnView);$('#review-next').onclick=()=>reviewTrick(reviewIndex+1,returnView);$('#review-back').onclick=()=>showHistory(returnView||{roundIndex:reviewIndex})}
$('#previous-trick').onclick=()=>{const rounds=getTrickTimeline(state),i=rounds.length-1,target=rounds[i]?.closed||state.result?i:i-1;if(target<0)return toast('还没有结束的一轮，可打开牌局记录查看当前轮');reviewTrick(target)};
function showHistory(view){const rounds=getTrickTimeline(state),archive=state?.result?publicReplay(state):null;modal(`<div class="modal-eyebrow">TABLE JOURNAL</div><h2>整局出牌记录</h2>${archive?'<button class="play-button wide" id="replay-highlights">关键回合复盘 ↗</button>':''}${state?.tribute?`<p>局间贡还：${tributeReport()}</p>`:''}<button class="secondary wide" id="card-count">查看公开记牌</button><button class="secondary wide" id="hand-plan">手牌拆解建议</button>${mode==='practice'?`<div class="practice-hands">${state.hands.map((hand,i)=>`<p><strong>${names[i]} · ${hand.length} 张</strong><br>${sortHand(hand,state.level).map(cardLabel).join(' ')}</p>`).join('')}</div>`:''}<div class="history-list" id="history-round-list">${rounds.length?rounds.map((r,i)=>`<button class="history-round" id="round-${i}"><b>第 ${r.number} 轮</b><span>${r.actions.length} 次操作 · ${r.closed||state.result&&i===rounds.length-1?'已结束':'进行中'}</span><small>${r.winnerSeat!==null?names[r.winnerSeat]+'领出最大牌':''}</small></button>`).reverse().join(''):'尚未出牌，先来一手吧。'}</div>`);rounds.forEach((r,i)=>$('#round-'+i).onclick=()=>reviewTrick(i,{roundIndex:i,scrollTop:$('#history-round-list').scrollTop,modalTop:$('#modal').scrollTop}));if(archive)$('#replay-highlights').onclick=()=>showPublicReplay(archive,$('#history').onclick);$('#card-count').onclick=showCardCount;$('#hand-plan').onclick=showHandPlan;
 if(Number.isInteger(view?.roundIndex)&&view.roundIndex>=0&&view.roundIndex<rounds.length){
  const list=$('#history-round-list'),target=$('#round-'+view.roundIndex);
  if(Number.isFinite(view.scrollTop))list.scrollTop=view.scrollTop;
  if(Number.isFinite(view.modalTop))$('#modal').scrollTop=view.modalTop;
  target.focus?.({preventScroll:true});
  if(!Number.isFinite(view.scrollTop))target.scrollIntoView?.({block:'nearest',inline:'nearest'});
 }
}
$('#history').onclick=showHistory;
function formatHistory(e){return `${names[e.seat]||''} ${e.type==='pass'?'不出':e.cards?.map(cardLabel).join(' ')||'出牌'} ${e.combo?'· '+publicComboLabel(e.combo):''}${e.trickClosed?' · 本轮结束':''}`}
function showCardCount(){const counts=publicCardCount(state,0),known=publicKnownTribute(state,0),resist=state.tribute?.phase==='resisted'&&counts.remaining[16]>0;modal(`<div class="modal-eyebrow">PUBLIC CARD COUNT</div><h2>公开记牌 · 外面还有 ${counts.total} 张</h2><p>仅扣除你的手牌与已经公开打出的牌，统计搭档和对手合计的未见牌。除已公开的贡还或抗贡信息外，无法确定牌在哪一家。</p><div class="card-count-grid">${Array.from({length:15},(_,i)=>i+2).map(r=>{const n=counts.remaining[r],capacity=r>14?2:8;return `<div class="card-count-item count-tile ${n===0?'depleted':''}" data-count-rank="${r}" data-remaining="${n}"><div class="count-title"><b>${rank(r)}</b><span>${n} / ${capacity}</span></div><div class="count-pips" aria-hidden="true">${Array.from({length:capacity},(_,j)=>`<i class="${j<n?'unseen':''}"></i>`).join('')}</div></div>`}).join('')}</div><p class="count-legend"><span aria-hidden="true">■</span> 亮格 = 外面未见，空格 = 已知</p><p>未见红桃级牌：${counts.wildRemaining} 张（已经计入对应点数）</p>${known?.length?`<p class="coach-note"><b>公开可确认归属（尚未出牌）</b><br>${known.map(x=>names[x.seat]+'：'+cardLabel(x.card)).join('；')}</p>`:''}${resist&&state.tribute.double?'<p class="coach-note">双抗贡：未见大王只能来自公开的贡牌方两家，不代表已确定具体持牌者。</p>':''}<button class="secondary wide" id="card-count-back">返回出牌记录</button>`);$('#card-count-back').onclick=()=>$('#history').onclick()}
function showHandPlan(){const plan=suggestHandPlan(state.hands[0],state.level);modal(`<div class="modal-eyebrow">HAND PLAN</div><h2>手牌拆解 · ${plan.exact?'最少':'约'} ${plan.estimatedPlays} 手</h2><p>${plan.exact?'十张以内已完整计算最少合法组数。':'手牌较多时生成一种快速合法拆法。'}未预测跟牌或对手动作，不代表实际几手出完，也不是最佳出牌顺序。</p><div class="history-list">${plan.groups.map((g,i)=>`<div class="plan-row"><div class="plan-caption"><b>${i+1}. ${comboLabel(g.combo)}</b><span>${g.cards.length} 张</span></div>${infoCardStrip(g.cards)}</div>`).join('')||'手牌已经出完。'}</div><button class="secondary wide" id="plan-back">返回出牌记录</button>`);$('#plan-back').onclick=()=>$('#history').onclick()}
$('#history-top').onclick=()=>$('#history').onclick();
let orientationBusy=false,orientationGeneration=0,orientationOwnedFullscreen=false,orientationFullscreenBound=false;
function paintOrientationControl(){
 const button=$('#orientation');button.textContent=landscapeLocked?'自动旋转':'横屏';
 button.disabled=orientationBusy||!inputAwake();
 button.setAttribute('aria-pressed',String(landscapeLocked));
}
async function unwindOrientationFullscreen(){
 if(orientationOwnedFullscreen&&document.fullscreenElement&&typeof document.exitFullscreen==='function'){
  try{await document.exitFullscreen()}catch{return}
 }
 orientationOwnedFullscreen=false;
}
async function toggleOrientation(){
 if(!tableInputActive()||orientationBusy)return;
 if(window.location?.hostname==='appassets.androidplatform.net'){
  landscapeLocked=!landscapeLocked;paintOrientationControl();
  window.location.href='https://appassets.androidplatform.net/ui/'+(landscapeLocked?'landscape':'auto');return;
 }
 const screenOrientation=window.screen?.orientation,round=state,generation=orientationGeneration;
 orientationBusy=true;paintOrientationControl();
 try{
  if(landscapeLocked){
   try{screenOrientation?.unlock?.()}catch{toast('自动旋转暂无法恢复，请稍后再试');return}
   landscapeLocked=false;orientationFullscreenBound=false;await unwindOrientationFullscreen();return;
  }
  if(typeof screenOrientation?.lock!=='function'){toast('请将手机横放；此浏览器不支持锁定方向');return}
  if(!document.fullscreenElement&&typeof document.documentElement.requestFullscreen==='function'){
   await document.documentElement.requestFullscreen();
   orientationOwnedFullscreen=!!document.fullscreenElement;
  }
  if(generation!==orientationGeneration||round!==state||!tableInputActive())throw Error('orientation superseded');
  await screenOrientation.lock('landscape');
  if(generation!==orientationGeneration||round!==state||!tableInputActive()){
   try{screenOrientation.unlock?.()}catch{}
   throw Error('orientation superseded');
  }
  landscapeLocked=true;orientationFullscreenBound=!!document.fullscreenElement;
 }catch{
  landscapeLocked=false;orientationFullscreenBound=false;await unwindOrientationFullscreen();
  if(tableInputActive())toast('请开启手机自动旋转后横放，牌桌会自动适配');
 }finally{orientationBusy=false;paintOrientationControl()}
}
$('#orientation').onclick=toggleOrientation;
document.addEventListener('fullscreenchange',()=>{
 if(orientationFullscreenBound&&!document.fullscreenElement){
  try{window.screen?.orientation?.unlock?.()}catch{}
  orientationFullscreenBound=false;orientationOwnedFullscreen=false;landscapeLocked=false;paintOrientationControl();
 }
});

async function restoreAudioRoute(){
 if(paused||document.hidden)return;
 routeAudioPaused=false;audio.restoreOutput?.();syncAudio();
 const enabled=settings.musicEnabled||settings.effectsEnabled;
 const audibleVolume=(settings.musicEnabled&&settings.musicVolume>0)||(settings.effectsEnabled&&settings.effectsVolume>0);
 if(enabled&&!audibleVolume){toast('声音输出已允许，当前已开启的音量均为 0。');return}
 const ok=await userGesture();toast(ok?'已恢复声音设置':enabled?'声音输出已允许；当前没有可播放的声音':'声音输出已允许，开关仍保持关闭');
}
window.addEventListener('guandan-audio-route-lost',()=>{
 if(!settings.musicEnabled&&!settings.effectsEnabled&&audio.getState?.()?.outputAvailable!==false)return;
 routeAudioPaused=true;++audioGestureEpoch;++audioActionEpoch;audio.cancelPreview?.();syncAudio();
 toast('耳机或音频设备已断开。声音暂停，牌局仍可继续。');
});
// Native pause is an input-ownership transition, not only an AI timer stop.
function inputAwake(){return !paused&&!document.hidden}
function tableInputActive(){return !!state&&inputAwake()&&!$('#game').hidden}
function canHumanTurn(){return tableInputActive()&&!state.result&&!auto&&state.turn===0}
function canEditSelection(){return tableInputActive()&&!state.result&&!auto&&!tributePending(state)}
const pausedControlStates=new Map();
function paintPausedControls(){
 if(paused){
  const fixed=['play','pass','hint','sort','expand-hand','auto','undo','clear','home','resume-table','choose-declaration'];
  const modalActions=$('#modal-content').querySelectorAll?.('button[id^="picker-"],button[id^="tribute-choice-"],button[id^="declaration-"],#coach-select,#next-round,#restart,#resume')||[];
  for(const button of [...fixed.map(id=>$('#'+id)),...modalActions]){
   if(!button)continue;if(!pausedControlStates.has(button))pausedControlStates.set(button,button.disabled);
   button.disabled=true;
  }
  // The mock UI and older browser variants may not expose a scoped query.
  if(pickerOpen)for(const id of ['picker-play','picker-clear','picker-undo','picker-group','picker-declaration','picker-done']){
   const b=$('#'+id);if(b){if(!pausedControlStates.has(b))pausedControlStates.set(b,b.disabled);b.disabled=true}
  }
 }else{
  for(const [button,prior] of pausedControlStates)if(button.isConnected!==false)button.disabled=prior;
  pausedControlStates.clear();
 }
}
function syncLifecycle(){paused=nativePaused||pageAway||document.hidden;paintPausedControls();paintOrientationControl();paintCardOwnership();if(state&&pickerOpen)pickerStatus();if(paused){orientationGeneration++;cancelOwnedMotions();++audioGestureEpoch;++audioActionEpoch;abortRange(true);cancelAI();cancelResult();if(state)persist();syncAudio()}else{syncAudio();if(state?.result)queueResult();else schedule()}}
document.addEventListener('visibilitychange',syncLifecycle);window.addEventListener('guandan-pause',()=>{nativePaused=true;syncLifecycle()});window.addEventListener('guandan-resume',()=>{nativePaused=false;syncLifecycle()});window.addEventListener('pagehide',()=>{pageAway=true;syncLifecycle()});window.addEventListener('pageshow',()=>{pageAway=false;syncLifecycle()});window.addEventListener('storage',e=>{if((e.key==='guandan-game'||e.key===null)&&checkpointObserved&&e.newValue!==checkpointRaw)flagCheckpointConflict()});$('#save-reload').onclick=()=>window.location.reload();$('#table-save-action').onclick=()=>{if(checkpointConflict){window.location.reload();return}persist();paintStorageNotice()};window.addEventListener('resize',()=>{if(state&&!$('#game').hidden){renderHand();selectionLabel()}});restoreCheckpoint();applyVenue();applyContrast();statsUI();syncAudio();
