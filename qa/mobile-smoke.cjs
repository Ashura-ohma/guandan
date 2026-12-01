/* Browser-only acceptance test: play from entry point, capture real pixels. */
const { chromium } = require('playwright');
const { strict: assert } = require('node:assert');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch();
  fs.mkdirSync('qa/screenshots', { recursive: true });
  try {
    for (const [name, width, height] of [['portrait',390,844],['landscape',844,390],['compact',360,640]]) {
      const page = await browser.newPage({ viewport:{width,height}, deviceScaleFactor:1, isMobile:true, hasTouch:true });
      const errors=[]; page.on('pageerror', e=>errors.push(e.message));
      await page.goto('http://127.0.0.1:8765');
      await page.locator('[data-mode=classic]').waitFor({state:'visible'});
      await page.screenshot({path:`qa/screenshots/${name}-lobby.png`,fullPage:true});
      await page.locator('[data-mode=classic]').click();
      await page.locator('#game').waitFor({state:'visible'});
      await page.waitForFunction(()=>!document.querySelector('#hint').disabled,{},{timeout:30000});
      const cardCount = await page.locator('#hand [data-card]').count(); assert(cardCount>0 && cardCount<=27);
      const action = await page.locator('#play').boundingBox(); assert(action && action.y+action.height<=height+1, `${name}: play button below viewport: ${JSON.stringify(action)}`);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${name}: horizontal page scroll`);
      await page.screenshot({path:`qa/screenshots/${name}-table.png`});
      await page.locator('#hint').click();
      if(await page.locator('#play').isEnabled()) await page.locator('#play').click();
      else if(await page.locator('#pass').isEnabled()) await page.locator('#pass').click();
      await page.locator('#home').click();
      await page.locator('#resume-table').waitFor({state:'visible'});
      await page.reload(); await page.locator('#resume-table').click();
      await page.locator('#game').waitFor({state:'visible'});
      assert.deepEqual(errors,[],`${name}: runtime errors`);
      await page.close(); console.log(`${name}: PASS`);
    }
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
