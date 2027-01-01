'use strict';
require('./register');
const {test}=require('node:test');const assert=require('node:assert/strict');
const River=require('../src/river/river');
test('河流新记录路径独立于日记',()=>{
 const river=Object.create(River.prototype);river.settings={recordFolder:'记录/河流',dailyFolder:'日记',dailyFormat:'YYYY/MM/YYYY-MM-DD'};
 assert.equal(river.riverPath('2026-12-20'),'记录/河流/2026/2026-12.md');
 assert.equal(river.datePath('2026-12-20'),'日记/2026/12/2026-12-20.md');
});
test('番茄历史超过100条和90天仍完整保留，追加不改旧记录',()=>{
 const river=Object.create(River.prototype);river.settings={pomoLog:[],pomoDays:{}};
 const start=new Date('2025-01-01T10:00:00');
 for(let i=0;i<400;i++){const d=new Date(start);d.setDate(d.getDate()+i);const day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;river.countPomo(1500000,'读书'+i,d.getTime(),d.getTime()+1500000,day);}
 assert.equal(river.settings.pomoLog.length,400);assert.equal(Object.keys(river.settings.pomoDays).length,400);
 assert.equal(river.settings.pomoLog[0].task,'读书0');assert.equal(river.settings.pomoDays['2025-01-01'].n,1);
 const first=JSON.stringify(river.settings.pomoLog[0]);river.countPomo(1500000,'补一段',start.getTime()+3600000,start.getTime()+5100000,'2025-01-01');
 assert.equal(river.settings.pomoLog.length,401);assert.equal(river.settings.pomoDays['2025-01-01'].n,2);assert.equal(JSON.stringify(river.settings.pomoLog[0]),first);
 const restored=JSON.parse(JSON.stringify(river.settings));assert.equal(restored.pomoLog.length,401);assert.equal(Object.keys(restored.pomoDays).length,400);
});
test('月视图整月只读一次文件，不再按天重复读同一个文件',async()=>{
 const r=Object.create(River.prototype);r.settings={recordFolder:'记录/河流',sectionWord:'河流'};
 const file={path:'记录/河流/2027/2027-01.md',stat:{mtime:1,size:100}};
 let reads=0;
 const content=['## 2027-01-01','- @09:00-10:00  写代码','## 2027-01-02','- @10:00-10:30  看书'].join('\n');
 r.app={vault:{getAbstractFileByPath:()=>file,read:async()=>{reads++;return content;}}};
 const rows=await r.readMonthStats('2027-01');
 assert.equal(reads,1);
 assert.equal(rows.length,31);
 assert.equal(rows.find(x=>x.day==='2027-01-01').totalMin,60);
 assert.equal(rows.find(x=>x.day==='2027-01-02').totalMin,30);
});
test('手机河流弹窗点击页签会立即重绘，不是只改设置',async()=>{
 const env=require('./register');
 const obs=require('obsidian');
 const Flow=require('../main.js');
 const prev={isMobile:obs.Platform.isMobile,isMobileApp:obs.Platform.isMobileApp,isPhone:obs.Platform.isPhone};
 obs.Platform.isMobile=true;obs.Platform.isMobileApp=true;obs.Platform.isPhone=true;
 try{
  env.reset();
  const app=env.createApp();
  await app.vault.createFolder('笔记');
  const p=new Flow(app);
  await p.onload();await env.flush();
  p.river.openPanel();await new Promise(r=>setTimeout(r,30));await env.flush();
  const m=p.river._panelModal;assert.ok(m);
  assert.ok(m._hostEl.classList.contains('flow-unified-panel-slot')&&m._hostEl.classList.contains('flow-river-view'),'手机弹窗复用面板河流外观，下面不再是旧版样式');
  assert.equal(p.river.settings.uiTab,'timer');
  const titleTexts=[...m._hostEl.querySelectorAll('.river-tabs-title')].map(el=>el.textContent);
  assert.deepEqual(titleTexts,['计时','报表'],'顶层不再有独立的「专注」页签');
  assert.deepEqual([...m._hostEl.querySelectorAll('.river-tabs-sub-option')].map(el=>el.textContent),['正计时','番茄']);
  const pomoRadio=m._hostEl.querySelector('input.river-tabs-radio--mode-pomo');
  assert.ok(pomoRadio);
  pomoRadio.click();
  await new Promise(r=>setTimeout(r,30));await env.flush();
  assert.equal(p.river.settings.uiTab,'timer');
  assert.equal(p.river.settings.timerMode,'pomo');
  assert.equal(m._hostEl.querySelector('input.river-tabs-radio--mode-pomo').checked,true);
  assert.equal(m._hostEl.querySelector('input.river-tabs-radio--tab-timer').checked,true);
  assert.equal(m._hostEl.querySelector('.river-cur .river-cur-mode')?.textContent,'番茄专注');
  assert.equal(m._hostEl.querySelector('.river-timer-presets').style.display,'');
  assert.ok(m._hostEl.querySelector('.river-pomo-log-slot'));
  // 切到报表：等待嵌套控件过渡结束后重绘，不是只改设置
  const reportRadio=m._hostEl.querySelector('input.river-tabs-radio--tab-reports');
  reportRadio.click();
  await new Promise(r=>setTimeout(r,380));await env.flush();
  assert.equal(p.river.settings.uiTab,'reports');
  assert.ok(m._hostEl.querySelector('.river-viewtoggle'));
  assert.equal(m._hostEl.querySelector('input.river-tabs-radio--tab-reports').checked,true);
  m.close();p.onunload();
 }finally{
  obs.Platform.isMobile=prev.isMobile;obs.Platform.isMobileApp=prev.isMobileApp;obs.Platform.isPhone=prev.isPhone;
  env.reset();
 }
});
