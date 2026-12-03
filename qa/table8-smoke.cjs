/* Last action is explicit, with earlier played cards retained/marked for one trick only. */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const E=await import('../engine.js');let fixture;
 for(let seed=0;seed<80&&!fixture;seed++){let s=E.createGame({seed,difficulty:'normal'});
  for(let n=0;n<240&&!s.result;n++){const m=E.chooseMove(s,s.turn);m?E.play(s,s.turn,m.ids,m.combo):E.pass(s,s.turn);
   const r=E.getCurrentTrick(s);if(s.turn===0&&!s.result&&r.lastActions.some((a,i)=>a?.type==='pass'&&r.plays[i])){
    fixture=structuredClone(s);break;
   }
  }
 }
 assert.ok(fixture,'real passed-after-own-play checkpoint');
 const b=await chromium.launch();
 try{for(const [width,height] of [[844,390],[390,844]]){const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(s=>localStorage.setItem('guandan-game',JSON.stringify({state:s,mode:'classic',roundSaved:false})),fixture);
  await p.goto(process.env.QA_ORIGIN||'http://127.0.0.1:8765');await p.locator('#resume-table').tap();
  const r=E.getCurrentTrick(fixture);
  for(let i=0;i<4;i++){const dock=p.locator('#play-seat-'+i),a=r.lastActions[i],c=r.plays[i];
   assert.equal(await dock.getAttribute('data-last'),a?.type||'waiting');assert.equal(await dock.locator('.mini-hand .card').count(),c?.cards.length||0);
   if(a){assert.equal(await dock.locator('.play-order').innerText(),'第 '+(r.actions.lastIndexOf(a)+1)+' 手');}
   if(a?.type==='pass'){
    assert.equal(await dock.locator('.pass-badge').innerText(),'不出');
    if(c){assert.match(await dock.locator('.play-combo').textContent(),/^先前 · /);assert.equal(await dock.locator('.mini-hand').evaluate(el=>getComputedStyle(el).opacity),'0.68');}
   }
   assert.equal(await dock.evaluate(el=>el.classList.contains('winning')),fixture.trick?.seat===i);
  }
  assert.deepEqual(errors,[]);await p.close();
  console.log(width+'×'+height+' real pass-after-play, every seat public action order and winner PASS');
 }}finally{await b.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
