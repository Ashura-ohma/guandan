/* Browser-only local music: system APK WebView never enables this feature.
 * Serve the repository root, not Android prepared assets, for this test.
 */
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.env.QA_LOCAL_ORIGIN||'http://127.0.0.1:8766';
(async()=>{
 const browser=await chromium.launch();
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const Real=window.AudioContext;window.localSynthContexts=0;window.AudioContext=class extends Real{constructor(o){super(o);window.localSynthContexts++}};const RealAudio=window.Audio;window.localMedia=[];window.Audio=function(...args){const element=new RealAudio(...args);window.localMedia.push(element);return element}});
 await page.goto(origin);
 await page.locator('#settings').click();
 await page.locator('#settings-jump-audio').click();
 await page.locator('#local-music').setInputFiles({name:'invalid.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid WAV for QA')});
 await page.locator('#modal-close').click();await page.locator('[data-mode=classic]').click();
 await page.locator('#game-settings').click();
 await page.locator('#settings-jump-audio').click();
 await page.waitForFunction(()=>document.querySelector('#local-track-name')?.textContent.includes('暂无法播放'));
 assert.equal(await page.evaluate(()=>localSynthContexts),0,'local track failure must not create unrelated synth');
 const sr=24000,length=12000,wav=Buffer.alloc(44+length*2);
 wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(sr,24);wav.writeUInt32LE(sr*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(length*2,40);
 for(let i=0;i<length;i++)wav.writeInt16LE(Math.round(Math.sin(2*Math.PI*240*i/sr)*4000),44+i*2);
 await page.locator('#local-music').setInputFiles({name:'original-test-tone.wav',mimeType:'audio/wav',buffer:wav});
 await page.waitForFunction(()=>document.querySelector('#local-track-name')?.textContent==='original-test-tone.wav'&&localMedia.at(-1)?.readyState>=2&&!localMedia.at(-1).paused&&localMedia.at(-1).currentTime>0);
 await page.locator('#modal-close').click();await page.locator('#hint').click();
 assert.equal(await page.evaluate(()=>localSynthContexts),0,'valid music-only local file has no redundant Web Audio output');
 assert.deepEqual(errors,[]);
 console.log('browser-only local media invalid decode reports status; replacing by synthetic WAV clears it and creates no unused synth context');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
