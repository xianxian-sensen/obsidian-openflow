'use strict';
require('./register');
const {test}=require('node:test');const assert=require('node:assert/strict');
const River=require('../src/river/river');const I=River.__internals;
const section=lines=>'#### 🌊 河流\n'+lines.join('\n')+'\n';
test('100个并发日记读取合并一次IO，命中缓存，标题变化重新解析',async()=>{
 const r=Object.create(River.prototype);r.settings={sectionWord:'河流'};r.datePath=d=>d;let reads=0;
 const file={stat:{mtime:1,size:50}};r.app={vault:{getAbstractFileByPath:()=>file,read:async()=>{reads++;await Promise.resolve();return section(['- @09:00-10:00 读书']);}}};
 const results=await Promise.all(Array.from({length:100},()=>r.readDay('2026-12-12')));assert.equal(reads,1);assert.ok(results.every(x=>x===results[0]));
 await r.readDay('2026-12-12');assert.equal(reads,1);
 r.settings.sectionWord='其他';const changed=await r.readDay('2026-12-12');assert.equal(reads,2);assert.equal(changed.entries.length,0);
 file.stat.mtime++;await r.readDay('2026-12-12');assert.equal(reads,3);
});
test('点状记录与分类无损解析，时间点不伪造时长或空档结束',()=>{
 const at=new Date('2026-12-12T09:15:00').getTime();
 const line=I.pointLine(at,'出门 20m','出行 / 公交');
 const e=I.parseSection(section([line]),'河流')[0];
 assert.equal(e.kind,'point');assert.equal(e.startMin,555);assert.equal(e.text,'出门 20m');assert.equal(e.category,'');assert.equal(I.entryMin(e),0);
 assert.equal(I.parseDayContent('2026-12-12',section([line]),'河流').lastEnd,null);
 assert.deepEqual(I.collectSegments({entries:[e],now:at}),[]);
 assert.deepEqual(I.dayTotals([e]),[]);
});
test('分类字段在时长后，兼容旧格式和实际时长覆盖',()=>{
 const start=new Date('2026-12-12T09:00:00').getTime();
 const line=I.entryLine(start,start+3600000,'学习',25,'考试 <!-- -->');
 const e=I.parseSection(section([line,'- @10:00-10:30  旧记录 30m','- 其他手写']), '河流');
 assert.equal(e[0].text,'学习');assert.equal(e[0].category,undefined);assert.equal(I.entryMin(e[0]),25);
 assert.equal(e[1].text,'旧记录');assert.equal(e[1].category,undefined);assert.equal(e[2].kind,'plain');
 const segs=I.collectSegments({entries:e,now:start});assert.ok(I.statsOf(segs).some(x=>x.name==='学习'));
});
test('非法时刻不解析成事件，全角时间点可解析',()=>{
 const e=I.parseSection(section(['- @25:00 出门','- @12:90-13:00 错误','- ＠０９：１５  出门']), '河流');
 assert.equal(e.length,1);assert.equal(e[0].kind,'point');assert.equal(e[0].startMin,555);
});
test('胶囊仅活动中出现，复用节点、可隐藏并在卸载时清理',()=>{
 const r=Object.create(River.prototype);let opened=0;
 r.settings={running:null,paused:null,pomo:null};r.openPanel=()=>opened++;r.app={workspace:{detachLeavesOfType(){}}};
 r.updateCapsule();assert.equal(document.querySelector('.openflow-river-capsule'),null);
 r.settings.running={name:'学习 <script>',start:Date.now()-60000};r.updateCapsule();const node=r._capsule;
 assert.ok(node.textContent.includes('学习 <script>'));assert.equal(node.querySelector('script'),null);node.click();assert.equal(opened,1);
 r.updateCapsule();assert.equal(r._capsule,node);
 r.settings.capsuleEnabled=false;r.updateCapsule();assert.equal(node.isConnected,false);assert.equal(r._capsuleTimer,null);
 r.settings.capsuleEnabled=true;r.updateCapsule();r.onunload();assert.equal(document.querySelector('.openflow-river-capsule'),null);
});
test('暂停不写记录；恢复同一段，结束时扣除所有暂停，撤销匹配原文',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:[],minSeconds:60,selectedCategory:'学习'};r.undoStack=[];
 r.saveSettings=async()=>{};r.refreshPanels=()=>{};
 const start=new Date('2026-12-12T09:00:00').getTime();let now=start;
 const realNow=Date.now;Date.now=()=>now;
 const lines=[];r.ensureDailyFile=async day=>{assert.equal(day,'2026-12-12');return {file:{}};};
 r.appendToSection=async (_file,line)=>{lines.push(line);};r.app={vault:{read:async()=>section(lines)}};
 let removed;r.removeLine=async line=>{removed=line;};
 try {
  await r.startWith('读书','学习');
  now+=30000;await r.pauseCurrent();assert.equal(r.settings.running.pausedAt,now);
  now+=90000;await r.pauseCurrent();assert.equal(r.settings.running.pausedAt,start+30000);
  assert.equal(lines.length,0);
  r.settings=JSON.parse(JSON.stringify(r.settings));await r.resumePaused();
  assert.equal(r.settings.running.category,'学习');assert.equal(r.settings.running.start,start);
  now+=90000;await r.pauseCurrent();now+=150000;
  await r.stopCurrent();assert.equal(r.settings.running,null);assert.equal(lines.length,1);
  assert.match(lines[0],/@9:00-9:06\s+读书 2m/);
  assert.equal(I.entryMin(I.parseSection(section(lines),'河流')[0]),2);
  await r.undoStack[0].fn();assert.equal(removed,lines[0]);assert.equal(r.settings.running.pausedAt,start+210000);
 } finally {Date.now=realNow;}
});

test('在历史截止时间收尾时，仅扣除截止前的暂停；最低记录时长按有效时间判断',()=>{
 const start=600000;
 const run={name:'读书',start,pauses:[[start+30000,start+150000],[start+240000,start+300000]],pausedAt:start+360000};
 assert.equal(I.finishSegment(run,start+120000,60000).tooShort,true);
 assert.equal(I.finishSegment(run,start+180000,60000).written.durationMs,60000);
 assert.equal(I.finishSegment(run,start+480000,60000).written.durationMs,180000);
});
test('月历只记时间点时也保留次数，时长仍为零',async()=>{
 const r=Object.create(River.prototype);r.monthStamp=()=>'';r.readDay=async day=>({entries:day.endsWith('-12')?[{kind:'point',startMin:600,text:'出门'}]:[]});
 const days=await r.readMonthStats('2026-12');const day=days.find(d=>d.day==='2026-12-12');assert.equal(day.pointCount,1);assert.equal(day.totalMin,0);
});
test('时间点弹窗只填一个时刻，可选分类并阻止重复提交',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:['出行'],selectedCategory:'出行'};let writes=0;
 r.savePoint=async(at,text,category)=>{writes++;assert.equal(text,'出门');assert.equal(category,'出行');await Promise.resolve();return true;};r.saveSettings=async()=>{};
 const modal=new I.EntryModal({},r,{point:true});modal.onOpen();
 const catBtn=modal.contentEl.querySelector('.river-bind-category');assert.equal(catBtn.textContent,'分类');
 catBtn.click();const picker=document.body.querySelector('.river-bind-modal');assert.ok(picker);
 [...picker.querySelectorAll('.river-pick-item')].find(b=>b.textContent==='出行').click();
 assert.equal(catBtn.textContent,'出行');
 const times=modal.contentEl.querySelectorAll('input[type=time]');assert.equal(times.length,2);assert.equal(times[1].hidden,true);
 modal.contentEl.querySelector('.river-modal-input').value='出门';
 const button=modal.contentEl.querySelector('.mod-cta');button.click();button.click();await new Promise(resolve=>setTimeout(resolve,5));assert.equal(writes,1);
});
test('时间点成功后可撤销；写入失败不产生虚假撤销或修改计时',async()=>{
 const r=Object.create(River.prototype);const running={name:'学习',start:Date.now()};r.settings={running,categories:[]};r.undoStack=[];r._dayCache=new Map();r._monthCache=new Map();let body='#### 🌊 河流\n';
 r.ensureDailyFile=async()=>({file:{},fresh:false});r.appendToSection=async(f,line)=>{body+=line+'\n';};r.app={vault:{read:async()=>body}};r.saveSettings=async()=>{};r.refreshPanels=()=>{};r.removeLine=async line=>{body=body.replace(line+'\n','');};
 assert.equal(await r.savePoint(Date.now(),'出门','出行'),true);assert.equal(r.settings.running,running);assert.equal(r.undoStack.length,1);assert.equal(body.includes('river-category:'), false);
 r.appendToSection=async()=>{throw Error('写入失败');};assert.equal(await r.savePoint(Date.now(),'到达','出行'),false);assert.equal(r.undoStack.length,1);assert.equal(r.settings.running,running);
});
