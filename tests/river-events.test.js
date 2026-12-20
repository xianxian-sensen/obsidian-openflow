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
test('分类经过开始、暂停、继续、结束仍保留，撤销匹配同一原文',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:[],minSeconds:0,selectedCategory:'学习'};r.undoStack=[];
 r.saveSettings=async()=>{};r.refreshPanels=()=>{};r.pauseLinkedPomo=()=>{};r.resumeLinkedPomo=()=>{};r.stopLinkedPomo=()=>{};
 const lines=[];r.writeLine=async(s,e,t,d,c)=>{lines.push(I.entryLine(s,e,t,undefined,c));return true;};
 await r.startWith('读书','学习');assert.equal(r.settings.running.category,'学习');r.settings.running.start-=60000;
 await r.pauseCurrent();assert.equal(r.settings.paused.category,'学习');
 await r.resumePaused();assert.equal(r.settings.running.category,'学习');r.settings.running.start-=60000;
 await r.stopCurrent();assert.equal(r.settings.running,null);assert.equal(lines.length,2);
 for(const line of lines)assert.equal(I.parseSection(section([line]),'河流')[0].category,undefined);
});
test('月历只记时间点时也保留次数，时长仍为零',async()=>{
 const r=Object.create(River.prototype);r.monthStamp=()=>'';r.readDay=async day=>({entries:day.endsWith('-12')?[{kind:'point',startMin:600,text:'出门'}]:[]});
 const days=await r.readMonthStats('2026-12');const day=days.find(d=>d.day==='2026-12-12');assert.equal(day.pointCount,1);assert.equal(day.totalMin,0);
});
test('时间点弹窗只填一个时刻，可选分类并阻止重复提交',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:['出行'],selectedCategory:'出行'};let writes=0;
 r.savePoint=async(at,text,category)=>{writes++;assert.equal(text,'出门');assert.equal(category,'出行');await Promise.resolve();return true;};r.saveSettings=async()=>{};
 const modal=new I.EntryModal({},r,{point:true});modal.onOpen();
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
