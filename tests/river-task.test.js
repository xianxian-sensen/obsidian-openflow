'use strict';
require('./register');
const {test}=require('node:test');const assert=require('node:assert/strict');
const River=require('../src/river/river');const I=River.__internals;
const section=lines=>'#### 🌊 河流\n'+lines.join('\n')+'\n';
const task={path:'任务/写测试',name:'写测试'};

test('河流记录行绑定任务：双链写在正文和行尾时长之间，时间点同样支持',()=>{
 const start=new Date('2027-01-01T09:00:00').getTime();
 const line=I.entryLine(start,start+3600000,'写代码',45,'学习',false,task);
 assert.equal(line,'- @9:00-10:00  写代码 [[任务/写测试|写测试]] 45m <!-- river-category:%E5%AD%A6%E4%B9%A0 -->');
 const at=new Date('2027-01-01T14:20:00').getTime();
 assert.equal(I.pointLine(at,'记了个时间点','',task),'- @14:20  记了个时间点 [[任务/写测试|写测试]]');
});

test('任务双链解析往返、只认末尾绑定链接，普通正文双链和旧记录保持兼容',()=>{
 const start=new Date('2027-01-01T09:00:00').getTime();
 const withTask=I.entryLine(start,start+3600000,'参考 [[资料/需求]] 写代码',45,'',false,task);
 const point=I.pointLine(start,'记了个时间点','',task);
 const entries=I.parseSection(section([withTask,point,'- @10:00-10:30  旧记录 30m','- @11:00  旧时间点']),'河流');
 assert.equal(entries[0].text,'参考 [[资料/需求]] 写代码');
 assert.deepEqual(entries[0].task,task);
 assert.equal(I.entryMin(entries[0]),45);
 assert.equal(entries[1].kind,'point');
 assert.equal(entries[1].text,'记了个时间点');
 assert.deepEqual(entries[1].task,task);
 assert.equal(entries[2].text,'旧记录');
 assert.equal('task' in entries[2],false);
 assert.equal(entries[3].text,'旧时间点');
 assert.equal('task' in entries[3],false);
});

test('任务对象规范化：兼容路径、.md、双链字符串并统一输出别名双链',()=>{
 assert.deepEqual(I.normalizeTask('任务/写测试.md'),{path:'任务/写测试',name:'写测试'});
 assert.deepEqual(I.normalizeTask('[[任务/写测试|写测试]]'),task);
 assert.deepEqual(I.normalizeTask({path:'任务/写测试.md',name:'写测试'}),task);
 assert.equal(I.taskLinkText(task),'[[任务/写测试|写测试]]');
 assert.equal(I.normalizeTask(''),null);
 assert.equal(I.normalizeTask({path:'  '}),null);
 assert.equal(I.taskLinkText(null),'');
});

test('计时开始把任务带进 running，停止时写进记录并可撤销',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:[],minSeconds:60,selectedCategory:''};r.undoStack=[];
 r.saveSettings=async()=>{};r.refreshPanels=()=>{};
 const start=new Date('2027-01-01T09:00:00').getTime();let now=start;
 const realNow=Date.now;Date.now=()=>now;
 const lines=[];r.ensureDailyFile=async()=>({file:{}});
 r.appendToSection=async (_file,line)=>{lines.push(line);};r.app={vault:{read:async()=>section(lines)}};
 let removed;r.removeLine=async line=>{removed=line;};
 try {
  await r.startWith('写作业','学习',task);
  assert.deepEqual(r.settings.running.task,task);
  now+=5*60000;
  await r.stopCurrent();
  assert.equal(r.settings.running,null);
  assert.equal(lines.length,1);
  assert.equal(lines[0],'- @9:00-9:05  写作业 [[任务/写测试|写测试]] 5m <!-- river-category:%E5%AD%A6%E4%B9%A0 -->');
  assert.deepEqual(I.parseSection(section(lines),'河流')[0].task,task);
  await r.undoStack[0].fn();
  assert.equal(removed,lines[0]);
 } finally {Date.now=realNow;}
});

test('切换计时时上一段带各自任务落行，新一段保留新任务',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:[],minSeconds:60,selectedCategory:''};r.undoStack=[];
 r.saveSettings=async()=>{};r.refreshPanels=()=>{};
 const start=new Date('2027-01-01T09:00:00').getTime();let now=start;
 const realNow=Date.now;Date.now=()=>now;
 const lines=[];r.ensureDailyFile=async()=>({file:{}});
 r.appendToSection=async (_file,line)=>{lines.push(line);};r.app={vault:{read:async()=>section(lines)}};
 r.removeLine=async()=>{};
 const task2={path:'任务/读书',name:'读书'};
 try {
  await r.startWith('写作业','学习',task);
  now+=10*60000;
  await r.startWith('看一章书','',task2);
  assert.equal(lines.length,1);
  assert.equal(lines[0],'- @9:00-9:10  写作业 [[任务/写测试|写测试]] 10m <!-- river-category:%E5%AD%A6%E4%B9%A0 -->');
  assert.deepEqual(r.settings.running.task,task2);
 } finally {Date.now=realNow;}
});

test('修改记录可改绑任务，不传任务时保留原绑定',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:[]};r.pushUndo=()=>{};r.refreshPanels=()=>{};
 let written;r.replaceLine=async (_old,next)=>{written=next;return true;};
 const start=new Date('2027-01-01T09:00:00').getTime();
 const old=I.entryLine(start,start+3600000,'写代码',45,'学习',false,task);
 assert.equal(await r.updateEntry(old,start,start+3600000,'改文字','学习',{path:'任务/新任务',name:'新任务'}),true);
 assert.equal(written,'- @9:00-10:00  改文字 [[任务/新任务|新任务]] 45m <!-- river-category:%E5%AD%A6%E4%B9%A0 -->');
 assert.equal(await r.updateEntry(old,start,start+3600000,'只改文字','学习'),true);
 assert.equal(written,'- @9:00-10:00  只改文字 [[任务/写测试|写测试]] 45m <!-- river-category:%E5%AD%A6%E4%B9%A0 -->');
});


test('界面：两个低矮胶囊默认未选，分类可输入新分类，任务可搜索选择并取消绑定',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:['学习'],selectedCategory:'旧分类'};
 r.p={core:{files:()=>[{path:'任务/写测试.md',name:'写测试',canonicalStatus:'todo'},{path:'任务/背单词.md',name:'背单词',canonicalStatus:'doing'}]}};
 const calls=[];r.startWith=async(...args)=>{calls.push(args);};
 const modal=new I.QuickStartModal({},r);modal.open();
 assert.equal(modal.contentEl.querySelector('.river-bind-category').textContent,'分类');
 assert.equal(modal.contentEl.querySelector('.river-bind-task').textContent,'选择任务');
 // 选新分类
 modal.contentEl.querySelector('.river-bind-category').click();
 let picker=[...document.body.querySelectorAll('.river-bind-modal')].pop();
 const catInput=picker.querySelector('.river-modal-input');catInput.value='运动';
 picker.querySelector('.mod-cta').click();
 assert.equal(modal.contentEl.querySelector('.river-bind-category').textContent,'运动');
 // 搜索选任务
 modal.contentEl.querySelector('.river-bind-task').click();
 picker=[...document.body.querySelectorAll('.river-bind-modal')].pop();
 assert.ok(picker.textContent.includes('共 2 个'));
 const search=picker.querySelector('.flow-search-select-input');search.value='写';search.oninput();
 assert.ok([...picker.querySelectorAll('.flow-search-select-item')].some(b=>b.textContent.includes('写测试')));
 [...picker.querySelectorAll('.flow-search-select-item')].find(b=>b.textContent.includes('写测试')).click();
 assert.equal(modal.contentEl.querySelector('.river-bind-task').textContent,'写测试');
 modal.contentEl.querySelector('.river-modal-input').value='写代码';
 modal.contentEl.querySelector('.mod-cta').click();await new Promise(res=>setTimeout(res,5));
 assert.equal(calls.length,1);
 assert.deepEqual(calls[0],['写代码','运动',{path:'任务/写测试',name:'写测试'}]);
 modal.close();
});

test('界面：编辑已有记录回显分类和任务，可取消绑定；时间点弹窗默认不沿用上次选择',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:['学习'],selectedCategory:'旧分类'};
 r.p={core:{files:()=>[{path:'任务/写测试.md',name:'写测试',canonicalStatus:'todo'}]}};
 r.updateEntry=async(...args)=>{r._updated=args;return true;};r.saveSettings=async()=>{};
 const start=new Date('2027-01-01T09:00:00').getTime();
 const old=I.entryLine(start,start+3600000,'写代码',45,'学习',false,task);
 const entry=I.parseSection(section([old]),'河流')[0];
 entry.category='学习';
 const modal=new I.EntryModal({},r,{entry});modal.open();
 const catBtn=modal.contentEl.querySelector('.river-bind-category'),taskBtn=modal.contentEl.querySelector('.river-bind-task');
 assert.equal(catBtn.textContent,'学习');assert.equal(taskBtn.textContent,'写测试');
 taskBtn.click();const picker=[...document.body.querySelectorAll('.river-bind-modal')].pop();
 assert.ok(picker.querySelector('.river-pick-clear'));
 picker.querySelector('.river-pick-clear').click();
 assert.equal(taskBtn.textContent,'选择任务');
 modal.contentEl.querySelector('.mod-cta').click();await new Promise(res=>setTimeout(res,5));
 assert.equal(r._updated[4],'学习');assert.equal(r._updated[5],null);
 modal.close();

 const point=new I.EntryModal({},r,{point:true,todayKey:p=>p,category:'不吃',task});
 // 新建时间点默认不选，除非从主输入区带入
 const fresh=new I.EntryModal({},r,{point:true});fresh.open();
 assert.equal(fresh.contentEl.querySelector('.river-bind-category').textContent,'分类');
 assert.equal(fresh.contentEl.querySelector('.river-bind-task').textContent,'选择任务');
 fresh.close();
 const carried=new I.EntryModal({},r,{point:true,category:'学习',task});carried.open();
 assert.equal(carried.contentEl.querySelector('.river-bind-category').textContent,'学习');
 assert.equal(carried.contentEl.querySelector('.river-bind-task').textContent,'写测试');
 carried.close();
});

test('界面：主计时输入区共用胶囊控件，开始计时把任务带进 running，默认不沿用旧分类',async()=>{
 const r=Object.create(River.prototype);r.settings={categories:['学习'],selectedCategory:'旧分类',uiTab:'timer',pomo:null};r.undoStack=[];r.lastWriteError=null;
 r.app={};r.p={core:{files:()=>[{path:'任务/写测试.md',name:'写测试',canonicalStatus:'todo'}]}};
 const started=[],points=[];r.startWith=async(...args)=>{started.push(args);};r.openPointModal=(text,opts)=>{points.push([text,opts]);};r.refreshPanels=()=>{};
 const box=document.createElement('div');document.body.appendChild(box);
 await I.renderRiverUI(box,r,{status:{now:Date.now(),entries:[],run:null,paused:null,gap:null}});
 const catBtn=box.querySelector('.river-bind-category'),taskBtn=box.querySelector('.river-bind-task');
 assert.equal(catBtn.textContent,'分类');assert.equal(taskBtn.textContent,'选择任务');
 // 未选任何内容直接开始：不带旧分类
 box.querySelector('.river-input').value='写代码';box.querySelector('.river-go').click();await new Promise(res=>setTimeout(res,5));
 assert.deepEqual(started[0],['写代码','',null]);
 // 选择分类和任务后点「记此刻」带入时间点弹窗
 catBtn.click();let picker=[...document.body.querySelectorAll('.river-bind-modal')].pop();
 [...picker.querySelectorAll('.river-pick-item')].find(b=>b.textContent==='学习').click();
 taskBtn.click();picker=[...document.body.querySelectorAll('.river-bind-modal')].pop();
 [...picker.querySelectorAll('.flow-search-select-item')].find(b=>b.textContent.includes('写测试')).click();
 box.querySelector('.river-input').value='记一下';
 box.querySelector('.river-point-go').click();
 assert.deepEqual(points[0],['记一下',{category:'学习',task:{path:'任务/写测试',name:'写测试'}}]);
 // 再次开始：带分类和任务进 running
 box.querySelector('.river-input').value='写代码';
 box.querySelector('.river-go').click();await new Promise(res=>setTimeout(res,5));
 assert.equal(started.length,2);
 assert.deepEqual(started[1],['写代码','学习',{path:'任务/写测试',name:'写测试'}]);
});
