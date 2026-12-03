import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=n=>readFileSync(new URL('../'+n,import.meta.url),'utf8');
const html=read('index.html'), css=read('style.css');
// Catch regressions between the editable print and its self-contained offline copy.
test('original folio is embedded once, decorative and self-contained',()=>{
  const scene=read('design/atelier/canal.svg').trim();
  assert.ok(html.includes(scene)); assert.equal(html.split('class="canal-scroll"').length,2);
  assert.ok(scene.includes('aria-hidden="true"'));assert.doesNotMatch(scene,/<(?:script|image|foreignObject)\b|\bhref=/i);
  for(const name of ['heron','stag','fox','felt','lotus','deckcrest','fan']){
    const normalized=read(`design/atelier/${name}.svg`).trim().split(/\s+/).join(' ');
    const payloads=[...css.matchAll(/data:image\/svg\+xml,([^"']+)/g)].map(m=>decodeURIComponent(m[1]));
    assert.ok(payloads.includes(normalized),`missing embedded ${name}`);
  }
  assert.match(html,/class="mode-direc east" aria-hidden="true"/);assert.doesNotMatch(html,/<b>↗<\/b>/);
});
test('overlapping cards preserve visible small and big joker names separately',()=>{
  assert.match(css,/\.hand \.card\.joker:before[^}]*content:"小王"/);assert.match(css,/\.hand \.card\.joker\.red:before[^}]*content:"大王"/);
  assert.match(css,/\.hand \.card\.joker\.selected:after[^}]*content:"✓"/);
});

test('R11 lobby key art is referenced locally and conforms to its WebP budget',()=>{
  const bytes=readFileSync(new URL('../art_lantern_hall.webp',import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.ok(bytes.length<=140*1024,`lobby artwork exceeds 140KiB: ${bytes.length}`);
  assert.match(css,/url\("art_lantern_hall\.webp"\)/);assert.match(css,/\.atelier-poster \.canal-scroll\{display:none!important\}/);assert.match(css,/\.atelier-poster\{background-image:[^}]*art_lantern_hall\.webp/);assert.doesNotMatch(css,/\.atelier-poster:before\{[^}]*background-image/);
});

test('R12 portrait atlas and silk surface meet exact WebP asset budget',()=>{
  for(const [file,limit] of [['art_avatars.webp',40*1024],['art_felt.webp',95*1024]]){
    const bytes=readFileSync(new URL('../'+file,import.meta.url));assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<=limit,`${file}: ${bytes.length} > ${limit}`);assert.ok(css.includes(`url("${file}")`));
  }
  assert.match(css,/background-size:300% 100%/);assert.match(css,/writing-mode:vertical-rl;text-orientation:upright;letter-spacing:0;flex-shrink:0/);
});


test('R32 morning venue is a bounded local WebP, not a remote asset',()=>{
 const bytes=readFileSync(new URL('../art_bamboo_hall.webp',import.meta.url));assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<=140*1024);assert.match(css,/url\("art_bamboo_hall\.webp"\)/);
});

test('7.0 original hero and second cast stay under a bounded offline art budget',()=>{
  const assets=[['art7_hero.webp',240*1024],['art7/cast-left.webp',35*1024],['art7/cast-partner.webp',35*1024],['art7/cast-right.webp',35*1024]];
  const sheet=read('art7/table.css');let total=0;
  for(const [name,budget] of assets){const bytes=readFileSync(new URL('../'+name,import.meta.url));assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<=budget,name+' exceeds offline budget');total+=bytes.length;assert.ok(css.includes(name)||sheet.includes(name.split('/').at(-1)));}
  assert.ok(total<=345*1024);assert.match(html,/href="art7\/table\.css"/);assert.match(sheet,/body\[data-venue=bamboo\]/);
});


test('8.0 bright hero is a bounded original offline WebP and theme is explicitly linked',()=>{
 const bytes=readFileSync(new URL('../art8_sunlit.webp',import.meta.url)),palette=read('palette8.css');
 assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<=220*1024);
 assert.match(html,/href="palette8\.css"/);assert.match(html,/href="table8\.css"/);assert.match(palette,/art8_sunlit\.webp/);
});

test('9.0 original orbit art is bounded, locally embedded and linked',()=>{
 const palette=read('palette10.css');
 for(const [name,limit] of [['orbit-hero.webp',240*1024],['orbit-cast.webp',64*1024]]){
  const bytes=readFileSync(new URL('../art10/'+name,import.meta.url));
  assert.equal(bytes.toString('ascii',0,4),'RIFF');assert.equal(bytes.toString('ascii',8,12),'WEBP');assert.ok(bytes.length<=limit,name+' too large');assert.ok(palette.includes('art10/'+name));
 }
 assert.match(html,/href="palette10\.css"/);assert.match(html,/href="feel10\.css"/);
 for(const f of ['orbit-mark.svg','orbit-cardback.svg']){
  const svg=read('art10/'+f).trim();
  assert.doesNotMatch(svg,/<(?:script|image|foreignObject)\b|\bhref=/i);
 }
 assert.match(read('android/make-orbit-icon.py'),/orbit-mark\.svg/);
});
