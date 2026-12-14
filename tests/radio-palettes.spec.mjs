import {test,expect} from '@playwright/test';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);const {radioPalette}=require('../scripts/radio-palette-lib');
const fs=require('node:fs');
const ids=['cfak','choq','chyz','cism','cjlo','ckut'];
const RadarDay=require('../scripts/radio-day-lib.js');
// Grille réelle (mise à jour chaque semaine par le bot) : l'instant « en cours »
// est dérivé des données présentes — semaine vérifiée la plus récente, première
// émission avec une fin publiée d'une station vérifiée — au lieu d'une date figée
// qui sort de la semaine affichée au lundi suivant (CI rouge du 9 nov. 2026).
function torontoInstant(iso,minute){
 for(const offset of [4,5]){const d=new Date(`${iso}T00:00:00Z`);d.setUTCMinutes(minute+offset*60);const m=RadarDay.moment(d);if(m.iso===iso&&m.minute===minute)return d;}
 throw new Error(`instant Toronto introuvable ${iso} ${minute}`);
}
function airingInstant(payload){
 const stations=Object.entries(payload?.stations||{});
 const week=stations.map(([,s])=>s.verifiedWeekOf).filter(w=>/^\d{4}-\d{2}-\d{2}$/.test(w||'')).sort().pop();
 if(!week)throw new Error('radio-schedules.json : aucune semaine vérifiée');
 for(const d of RadarDay.weekDates(week))for(const id of ids){
  const s=payload.stations[id];if(!s||s.verifiedWeekOf!==week||s.unverified)continue;
  const b=RadarDay.segments(s.grid,d.day).blocks.find(x=>!x.fromPrevious&&x.end-x.start>=2);
  if(b)return {at:torontoInstant(d.iso,b.start+1),station:id,title:b.slot.title};
 }
 throw new Error(`radio-schedules.json : aucune émission datée dans la semaine ${week}`);
}
const airing=airingInstant(require('../radio-schedules.json'));
async function contrast(locator,background=null,property='color'){
 return locator.evaluate((e,{background,property})=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});
  const rgb=value=>{c.clearRect(0,0,1,1);c.fillStyle=value;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3)};
  const luminance=v=>rgb(v).map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4}).reduce((a,x,i)=>a+x*[.2126,.7152,.0722][i],0);
  const s=getComputedStyle(e);let node=e;let bg=background;
  const opaque=b=>{if(!b||b==='transparent')return false;const m=String(b).match(/rgba?\(([^)]+)\)/i);if(!m)return true;const p=m[1].split(',').map(x=>x.trim());return !(p.length===4&&Number(p[3])===0);};
  while(!bg&&node){const b=getComputedStyle(node).backgroundColor;if(opaque(b))bg=b;node=node.parentElement;}
  const a=luminance(s[property]),b=luminance(bg||'#fff');return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
 },{background,property});
}
async function open(page,width,theme='light',path='/horaires/',at=new Date('2026-11-07T18:10:00Z')){
 await page.setViewportSize({width,height:1100});await page.clock.setFixedTime(at);
 await page.goto(`${path}?labFrame=1`,{waitUntil:'domcontentloaded'});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
}
// Capture document coordinates from the top, so fixed radio chrome cannot cover
// the heading when a tall section is auto-scrolled by locator.screenshot().
async function captureSection(page,selector,path){
 await page.evaluate(()=>window.scrollTo({top:0,left:0,behavior:'instant'}));
 const clip=await page.locator(selector).boundingBox();await page.screenshot({path,clip,fullPage:true});
}
function samePaint(locator,token='--bg-soft'){
 return locator.evaluate((e,token)=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});
  const rgb=v=>{c.clearRect(0,0,1,1);c.fillStyle=v;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3).join(',')};
  return rgb(getComputedStyle(e).backgroundColor)===rgb(getComputedStyle(document.documentElement).getPropertyValue(token).trim());
 },token);
}
for(const theme of ['light','dark'])for(const width of [320,390,1024,1440]){
 test(`institution palette contrasts and geometry ${theme} ${width}px @ci-critical`,async({page},info)=>{
  await open(page,width,theme,'/horaires/',airing.at);await expect(page.locator('[data-radio-day-view]')).toHaveAttribute('data-ready','true');
  await expect(page.getByRole('region',{name:'En ce moment à la radio'})).toBeVisible();
  await expect(page.locator('.seo-radio-card[data-radio-institution]')).toHaveCount(6);
  const ratios=[];
  for(const id of ids){
   const p=radioPalette(id);const card=page.locator(`.seo-radio-card[data-schedule-station="${id}"]`);const track=page.locator(`.radio-day-track[data-station="${id}"]`);
   expect(await card.evaluate(e=>e.style.getPropertyValue('--station-brand'))).toBe(p.primary);
   expect(await track.evaluate(e=>e.style.getPropertyValue('--station-brand'))).toBe(p.primary);
   for(const sel of ['.seo-radio-card__name','.seo-radio-card__place','.seo-radio-card__show','.seo-radio-card__when','.seo-radio-card__kicker']){const ratio=await contrast(card.locator(sel));ratios.push(ratio);expect(ratio,`${id} ${sel}`).toBeGreaterThanOrEqual(4.5);}
   const nowBox=card.locator('.seo-radio-card__now');if(await nowBox.count())expect(await samePaint(nowBox,'--bg-soft'),`${id} now box is --bg-soft`).toBe(true);
   const block=track.locator('.radio-day-block').first();if(await block.count()){expect(await contrast(block)).toBeGreaterThanOrEqual(4.5);expect(await samePaint(block,'--bg-soft'),`${id} day block is --bg-soft`).toBe(true);}
  }
  const current=page.locator('.radio-day-block.is-current-time').first();await expect(current).toHaveAttribute('aria-current','time');
  await expect(page.locator(`.radio-day-track[data-station="${airing.station}"] .radio-day-block.is-current-time`).first()).toBeVisible();await expect(current.locator('.radio-day-block__state')).toBeVisible();
  expect(await contrast(current.locator('.radio-day-block__state'))).toBeGreaterThanOrEqual(4.5);
  const focus=page.locator('.seo-radio-card a').first();await focus.focus();
  const focusRatio=await focus.evaluate(e=>{const s=getComputedStyle(e);return {outline:s.outlineColor,width:parseFloat(s.outlineWidth),ink:getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()}});
  const focusContrast=await contrast(focus,null,'outlineColor');expect(focusContrast).toBeGreaterThanOrEqual(3);expect(focusRatio.width).toBeGreaterThanOrEqual(2);expect(focusRatio.outline).not.toBe('rgba(0, 0, 0, 0)');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await current.focus();const currentFocus=await contrast(current,null,'outlineColor');expect(currentFocus).toBeGreaterThanOrEqual(3);expect(await current.evaluate(e=>parseFloat(getComputedStyle(e).outlineWidth))).toBeGreaterThanOrEqual(3);await current.blur();
  console.log(`WCAG ${theme} ${width}: min card text/badge ${Math.min(...ratios).toFixed(2)}:1; focus ${Math.min(focusContrast,currentFocus).toFixed(2)}:1`);
  await captureSection(page,'.seo-radio-now',info.outputPath(`hub-${theme}-${width}.png`));
  await captureSection(page,'[data-radio-day-view]',info.outputPath(`day-${theme}-${width}.png`));
 });
}
for(const theme of ['light','dark'])for(const id of ids){
 test(`weekly institution palette ${id} ${theme} @ci-critical`,async({page},info)=>{
  await open(page,390,theme,`/radios/${id}/`);const section=page.locator('#horaire[data-radio-institution]');await expect(section).toBeVisible();
  expect(await section.evaluate(e=>e.style.getPropertyValue('--station-brand'))).toBe(radioPalette(id).primary);
  const day=section.locator('.seo-day').first();const today=section.locator('.seo-day--today').first();
  expect(await samePaint(day,'--bg-soft'),`${id} ${theme} week card is site --bg-soft`).toBe(true);
  expect(await contrast(section.locator('.seo-day h3').first())).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(section.locator('.seo-day li').first())).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(today,null,'borderTopColor')).toBeGreaterThanOrEqual(3);
  const badge=section.locator('.seo-slot__badge').first();await expect(badge).toBeVisible();expect(await contrast(badge)).toBeGreaterThanOrEqual(4.5);
  const live=section.locator('li.seo-slot--live').first();
  const upcoming=section.locator('li.seo-slot--upcoming').first();
  const liveCount=await section.locator('li.seo-slot--live').count();
  const upCount=await section.locator('li.seo-slot--upcoming').count();
  expect(liveCount+upCount,`${id} ${theme} has a live or upcoming slot`).toBeGreaterThan(0);
  const air=await section.evaluate(e=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});
    const rgb=v=>{c.clearRect(0,0,1,1);c.fillStyle=v;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3).join(',')};
    const root=getComputedStyle(document.documentElement);
    const liveEl=e.querySelector('li.seo-slot--live');
    const upEl=e.querySelector('li.seo-slot--upcoming');
    const liveB=e.querySelector('li.seo-slot--live .seo-slot__badge');
    const upB=e.querySelector('li.seo-slot--upcoming .seo-slot__badge');
    const liveTok=root.getPropertyValue('--status-live').trim()||'#c8102e';
    const liveSoft=root.getPropertyValue('--status-live-soft').trim()||'#ff7d6e';
    const upTok=root.getPropertyValue('--status-upcoming').trim()||'#9a6900';
    const upSoft=root.getPropertyValue('--status-upcoming-soft').trim()||'#e8c07a';
    const dark=document.documentElement.dataset.theme==='dark';
    const station=getComputedStyle(e).getPropertyValue('--station-color').trim();
    const livePaint=liveEl?getComputedStyle(liveEl).borderLeftColor:null;
    const upPaint=upEl?getComputedStyle(upEl).borderLeftColor:null;
    return {
      liveWidth:liveEl?parseFloat(getComputedStyle(liveEl).borderLeftWidth):0,
      upWidth:upEl?parseFloat(getComputedStyle(upEl).borderLeftWidth):0,
      upStyle:upEl?getComputedStyle(upEl).borderLeftStyle:null,
      liveStyle:liveEl?getComputedStyle(liveEl).borderLeftStyle:null,
      liveMatches:liveEl?rgb(livePaint)===rgb(dark?liveSoft:liveTok):null,
      upMatches:upEl?rgb(upPaint)===rgb(dark?upSoft:upTok):null,
      liveIsStation:liveEl?rgb(livePaint)===rgb(station):null,
      upIsStation:upEl?rgb(upPaint)===rgb(station):null,
      liveBadgeMatches:liveB?rgb(getComputedStyle(liveB).backgroundColor)===rgb(dark?liveSoft:liveTok):false,
      upBadgeMatches:upB?rgb(getComputedStyle(upB).backgroundColor)===rgb(dark?upSoft:upTok):false,
    };
  });
  if(liveCount){
    expect(air.liveWidth,`${id} ${theme} live bar`).toBeGreaterThanOrEqual(3);
    expect(air.liveStyle,`${id} ${theme} live bar is solid`).toBe('solid');
    expect(air.liveMatches,`${id} ${theme} live bar is status red`).toBe(true);
    expect(air.liveIsStation,`${id} ${theme} live bar is not institution colour`).toBe(false);
    expect(air.liveBadgeMatches,`${id} ${theme} live badge matches the red bar`).toBe(true);
    expect(await contrast(live,null,'borderLeftColor')).toBeGreaterThanOrEqual(3);
    expect(await contrast(live.locator('.seo-slot__badge'))).toBeGreaterThanOrEqual(4.5);
  }
  if(upCount){
    expect(air.upWidth,`${id} ${theme} upcoming bar`).toBeGreaterThanOrEqual(3);
    expect(air.upStyle,`${id} ${theme} upcoming bar is dashed`).toBe('dashed');
    expect(air.upMatches,`${id} ${theme} upcoming bar is status yellow`).toBe(true);
    expect(air.upIsStation,`${id} ${theme} upcoming bar is not institution colour`).toBe(false);
    expect(air.upBadgeMatches,`${id} ${theme} upcoming badge matches the yellow bar`).toBe(true);
    expect(await contrast(upcoming,null,'borderLeftColor')).toBeGreaterThanOrEqual(3);
    expect(await contrast(upcoming.locator('.seo-slot__badge'))).toBeGreaterThanOrEqual(4.5);
  }
  await expect(section.locator('li:not(.seo-slot--live):not(.seo-slot--upcoming) .seo-slot__badge')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  if(id==='chyz')await captureSection(page,'#horaire',info.outputPath(`week-${theme}.png`));
  if(id==='cjlo')await captureSection(page,'#horaire',info.outputPath(`week-cjlo-${theme}.png`));
 });
}
for(const theme of ['light','dark']){
 test(`CJLO week card uses red on-air and yellow next bars ${theme} @ci-critical`,async({page})=>{
  await open(page,1280,theme,'/en/radios/cjlo/',airing.at);
  const section=page.locator('#horaire[data-radio-institution]');
  await expect(section.locator('li.seo-slot--live')).toBeVisible();
  await expect(section.locator('li.seo-slot--upcoming')).toBeVisible();
  const live=section.locator('li.seo-slot--live').first();
  const upcoming=section.locator('li.seo-slot--upcoming').first();
  expect(await contrast(live,null,'borderLeftColor')).toBeGreaterThanOrEqual(3);
  expect(await contrast(upcoming,null,'borderLeftColor')).toBeGreaterThanOrEqual(3);
  expect(await contrast(live.locator('.seo-slot__badge'))).toBeGreaterThanOrEqual(4.5);
  expect(await contrast(upcoming.locator('.seo-slot__badge'))).toBeGreaterThanOrEqual(4.5);
  const ok=await section.evaluate(e=>{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});
    const rgb=v=>{c.clearRect(0,0,1,1);c.fillStyle=v;c.fillRect(0,0,1,1);return [...c.getImageData(0,0,1,1).data].slice(0,3).join(',')};
    const root=getComputedStyle(document.documentElement);
    const dark=document.documentElement.dataset.theme==='dark';
    const liveTok=root.getPropertyValue('--status-live').trim()||'#c8102e';
    const liveSoft=root.getPropertyValue('--status-live-soft').trim()||'#ff7d6e';
    const upTok=root.getPropertyValue('--status-upcoming').trim()||'#9a6900';
    const upSoft=root.getPropertyValue('--status-upcoming-soft').trim()||'#e8c07a';
    const liveEl=e.querySelector('li.seo-slot--live');
    const upEl=e.querySelector('li.seo-slot--upcoming');
    return rgb(getComputedStyle(liveEl).borderLeftColor)===rgb(dark?liveSoft:liveTok)
      && rgb(getComputedStyle(upEl).borderLeftColor)===rgb(dark?upSoft:upTok)
      && parseFloat(getComputedStyle(liveEl).borderLeftWidth)>=3
      && parseFloat(getComputedStyle(upEl).borderLeftWidth)>=3
      && getComputedStyle(liveEl).borderLeftStyle==='solid'
      && getComputedStyle(upEl).borderLeftStyle==='dashed';
  });
  expect(ok,`${theme} CJLO bars are status red and yellow`).toBe(true);
 });
}
test('week accents follow data-theme rather than prefers-color-scheme alone @ci-critical',async({page})=>{
 await page.emulateMedia({colorScheme:'dark'});
 await open(page,390,'light','/radios/cjlo/');
 expect(await page.locator('html').getAttribute('data-theme')).toBe('light');
 expect(await samePaint(page.locator('#horaire .seo-day').first(),'--bg-soft')).toBe(true);
 const pale=await page.locator('#horaire .seo-day h3').first().evaluate(e=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const c=canvas.getContext('2d',{willReadFrequently:true});
  c.clearRect(0,0,1,1);c.fillStyle=getComputedStyle(e).color;c.fillRect(0,0,1,1);
  const [r,g,b]=c.getImageData(0,0,1,1).data;return r+g+b>480;
 });
 expect(pale,'light theme must keep the darkened burgundy, not the dark-mode mix').toBe(false);
 expect(await contrast(page.locator('#horaire .seo-day h3').first())).toBeGreaterThanOrEqual(4.5);
});
test('unset theme follows prefers-color-scheme via data-theme @ci-critical',async({page})=>{
 await page.emulateMedia({colorScheme:'dark'});
 await page.addInitScript(()=>localStorage.removeItem('radar-theme'));
 await page.setViewportSize({width:390,height:1100});
 await page.goto('/radios/cjlo/?labFrame=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
 expect(await samePaint(page.locator('#horaire .seo-day').first(),'--bg-soft')).toBe(true);
 expect(await contrast(page.locator('#horaire .seo-day h3').first())).toBeGreaterThanOrEqual(4.5);
});
test('forced-colors uses system surfaces on the week grid @ci-critical',async({page})=>{
 await open(page,390,'dark','/radios/cjlo/');
 await page.emulateMedia({forcedColors:'active'});
 const day=page.locator('#horaire .seo-day').first();await expect(day).toBeVisible();
 const heading=day.locator('h3');
 await expect(heading).toBeVisible();
 const colors=await day.evaluate(e=>{
  const s=getComputedStyle(e);const h=getComputedStyle(e.querySelector('h3'));
  return {bg:s.backgroundColor,heading:h.color,border:s.borderTopColor};
 });
 expect(colors.heading).not.toMatch(/^rgba?\(0,\s*0,\s*0,\s*0\)$/);
 expect(await contrast(heading)).toBeGreaterThanOrEqual(4.5);
 const live=page.locator('#horaire li.seo-slot--live').first();
 const upcoming=page.locator('#horaire li.seo-slot--upcoming').first();
 await expect(live).toBeVisible();
 await expect(upcoming).toBeVisible();
 const bars=await live.evaluate((liveEl)=>{
  const up=document.querySelector('#horaire li.seo-slot--upcoming');
  const ls=getComputedStyle(liveEl),us=getComputedStyle(up);
  return {liveW:parseFloat(ls.borderLeftWidth),upW:parseFloat(us.borderLeftWidth),liveC:ls.borderLeftColor,upC:us.borderLeftColor,upStyle:us.borderLeftStyle};
 });
 expect(bars.liveW).toBeGreaterThanOrEqual(3);
 expect(bars.upW).toBeGreaterThanOrEqual(3);
 expect(bars.liveC).not.toMatch(/^rgba?\(0,\s*0,\s*0,\s*0\)$/);
 expect(bars.upC).not.toMatch(/^rgba?\(0,\s*0,\s*0,\s*0\)$/);
 expect(bars.upStyle).toBe('dashed');
});
test('honest bilingual hub hierarchy and next-day labels @ci-critical',async({page})=>{
 // Grille réelle mise à jour par le robot : CFAK a parfois une émission le samedi
 // après 13 h 10 (L'Aut'Rock 17:30, 10 déc. 2026). On retire ces créneaux pour que
 // la prochaine émission tombe le dimanche, et que le test vérifie le libellé du jour.
 const live=JSON.parse(fs.readFileSync(new URL('../radio-schedules.json',import.meta.url),'utf8'));
 live.stations.cfak.grid=live.stations.cfak.grid.filter(s=>!(s.day===6&&s.start>'13:10'));
 await page.route('**/radio-schedules.json*',route=>route.fulfill({json:live}));
 await open(page,1440);await expect(page.getByRole('heading',{name:'En ce moment à la radio',exact:true})).toBeVisible();
 const cfak=page.locator('.seo-radio-card[data-schedule-station="cfak"]');await expect(cfak.locator('.seo-radio-card__kicker')).toHaveText('Prochaine émission');await expect(cfak.locator('.seo-radio-card__when')).toContainText('dimanche');
 await expect(page.locator('.seo-radio-card[data-air-state="live"] .seo-radio-card__kicker').first()).toHaveText('À l’antenne');
 await open(page,390,'light','/en/schedules/');await expect(page.getByRole('heading',{name:'On the radio right now',exact:true})).toBeVisible();await expect(page.locator('.seo-radio-card[data-air-state="upcoming"] .seo-radio-card__kicker').first()).toHaveText('Next programme');
});
test('hub changes from next programme to on air without reloading @ci-critical',async({page})=>{
 // Official Saturday CHYZ grid: Radio Futura starts at 13:00 Toronto.
 const schedule=require('./fixtures/chyz-clock-transition.json');
 await page.route('**/radio-schedules.json*',route=>route.fulfill({json:schedule}));
 const before=new Date('2026-11-07T17:59:59Z');
 await page.clock.install({time:before});await page.clock.pauseAt(before);
 await page.goto('/horaires/?labFrame=1',{waitUntil:'domcontentloaded'});
 await expect(page.locator('[data-radio-day-view]')).toHaveAttribute('data-ready','true');
 const card=page.locator('.seo-radio-card[data-schedule-station="chyz"]');
 // Wait for this fetched fixture, not the build-time SSR programme.
 await expect(card.locator('.seo-radio-card__show')).toHaveText('Radio Futura');
 await expect(card).toHaveAttribute('data-air-state','upcoming');
 await expect(card.locator('.seo-radio-card__kicker')).toHaveText('Prochaine émission');
 // Cross the real 30-second lifecycle tick once, without manual sync or reload.
 await page.clock.runFor(31000);await expect(card).toHaveAttribute('data-air-state','live');await expect(card.locator('.seo-radio-card__kicker')).toHaveText('À l’antenne');await expect(card.locator('.seo-radio-card__show')).toHaveText('Radio Futura');
});
for(const width of [320,390,1024,1440]){
 test(`player hugs content without clipping, including absent states ${width}px @ci-critical`,async({page},info)=>{
  await open(page,width);await page.waitForFunction(()=>document.querySelector('#tuner.is-dial-ready')&&window.RadarAir?._pure);
  for(const state of ['short','long','current-only','next-only','none']){
   const result=await page.evaluate(state=>{
    const wrap=document.querySelector('#tuner-nowair-wide');
    if(!wrap){
      const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
      const copy=state==='long'?'Très longue émission — SuperLongTitreSansEspacePourVérifierLeRetourÀLaLigne':state==='next-only'?'Prochaine émission dimanche':state==='none'?'Choisir un poste':'Radio Futura';
      const ticker=document.querySelector('.tuner-now-sub-text');if(ticker)ticker.textContent=copy;
      const controls=[...document.querySelectorAll('#tuner-prev,#tuner-next,#tuner-play,#tuner-select,#tuner-vol-btn')].filter(e=>e.getBoundingClientRect().width).map(box);
      return {mode:'compact',controls,bar:box(document.querySelector('#tuner')),overflow:document.documentElement.scrollWidth-innerWidth};
    }
    const live=wrap.querySelector('.tuner-wide-slot--live'),next=wrap.querySelector('.tuner-wide-slot--next');
    live.hidden=['next-only','none'].includes(state);next.hidden=['current-only','none'].includes(state);live.classList.toggle('is-wide-absent',live.hidden);wrap.classList.toggle('is-live-absent',live.hidden);
    for(const [i,slot] of [live,next].entries())slot.querySelector('.tuner-wide-slot__title').textContent=state==='long'?'Une très longue émission — titre intégral et SuperLongTitreSansEspacePourVérifierLeRetourÀLaLigne':i?'Football du Rouge et Or':'Radio Futura';
    const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
    return {wrap:box(wrap),live:box(live),next:box(next),bar:box(document.querySelector('#tuner')),titles:[...wrap.querySelectorAll('.tuner-wide-slot__title')].filter(e=>e.getBoundingClientRect().width).map(e=>({scroll:e.scrollWidth,client:e.clientWidth,scrollH:e.scrollHeight,clientH:e.clientHeight})),overflow:document.documentElement.scrollWidth-innerWidth};
   },state);
   expect(result.overflow).toBeLessThanOrEqual(1);
   if(result.mode==='compact'){expect(result.controls.length).toBeGreaterThanOrEqual(3);for(const b of result.controls){expect(b.x).toBeGreaterThanOrEqual(-1);expect(b.right).toBeLessThanOrEqual(width+1);expect(b.bottom).toBeLessThanOrEqual(result.bar.bottom+1);}if(state==='short')await page.locator('#tuner').screenshot({path:info.outputPath(`player-short-${width}.png`)});continue;}
   for(const b of [result.live,result.next].filter(b=>b.width)){expect(b.x).toBeGreaterThanOrEqual(0);expect(b.right).toBeLessThanOrEqual(width+1);expect(b.bottom).toBeLessThanOrEqual(result.bar.bottom+1);}
   for(const t of result.titles){expect(t.scroll).toBeLessThanOrEqual(t.client+1);expect(t.scrollH).toBeLessThanOrEqual(t.clientH+1);}
   if(state==='short'&&result.live.width&&result.next.width&&Math.abs(result.live.y-result.next.y)<2){expect(result.next.x-result.live.right).toBeLessThanOrEqual(20);expect(result.wrap.width-result.live.width-result.next.width).toBeLessThanOrEqual(20);}
   if(['current-only','next-only'].includes(state)&&result.wrap.width){const slot=state==='current-only'?result.live:result.next;expect(result.wrap.width-slot.width).toBeLessThanOrEqual(2);}
   if(state==='short')await page.locator('#tuner').screenshot({path:info.outputPath(`player-short-${width}.png`)});
  }
 });
}
