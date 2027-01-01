'use strict';
const env=require('./register');const {test}=require('node:test');const assert=require('node:assert/strict');
const {eventsForDay,layoutEvents,TimelineView,taskPlans}=require('../src/river/timeline');
test('未变化时间轴100次刷新保留DOM，任务排期只扫描一次，索引改变会失效',async()=>{
 const app=env.createApp(),leaf=env.createLeaf(app);let scans=0;
 const core={index:{revision:1},files:()=>{scans++;return[];}};
 const entries=[{kind:'time',startMin:600,endMin:660,text:'实际'}],empty=[];
 const river={app,p:{settings:{themeId:'mint'},core},settings:{},readDay:async day=>({entries:day==='2026-12-10'?entries:empty})};
 const v=new TimelineView(leaf,river);v.day='2026-12-10';await v.onOpen();const node=v.contentEl.querySelector('.flow-timeline-event');
 for(let i=0;i<100;i++)await v.render(false);
 assert.equal(v.contentEl.querySelector('.flow-timeline-event'),node);assert.equal(scans,1);
 core.index.revision++;await v.render(false);assert.equal(scans,2);assert.notEqual(v.contentEl.querySelector('.flow-timeline-event'),node);await v.onClose();
});
test('无@时间行属于计划，@实际不混算，纯日期任务不进分钟轴、混合精度按有时刻一侧显示',()=>{
 const I=require('../src/river/river').__internals;
 const entries=I.parseSection('#### 🌊 河流\n- 09:00-10:00  计划读书\n- @09:30-10:00  实际读书 30m\n- 12:00 出门\n- 普通文字','河流');
 assert.deepEqual(entries.map(e=>e.kind),['plan','time','plan-point','plain']);
 const events=eventsForDay('2026-12-12',[{day:'2026-12-12',entries}],null);
 assert.equal(events.filter(e=>e.planned).length,2);assert.equal(events.filter(e=>!e.planned).length,1);
 assert.equal(I.dayTotals(entries).reduce((n,e)=>n+e.min,0),30);
 const files=[{name:'任务',path:'任务/a.md',rawFm:{start_date:'2026-12-12T10:00',due_date:'2026-12-12T11:00'}},{rawFm:{start_date:'2026-12-12',due_date:'2026-12-13'}},{name:'截止有时刻',path:'任务/b.md',rawFm:{start_date:'2026-12-12',due_date:'2026-12-12T11:00'}},{name:'截止纯日期',path:'任务/c.md',rawFm:{start_date:'2026-12-12T10:00',due_date:'2026-12-12'}}];
 const plans=taskPlans({files:()=>files},'2026-12-12');assert.equal(plans.length,3);
 assert.deepEqual(plans.map(x=>[x.taskPath||'',x.start,x.end]),[['任务/a.md',600,660],['任务/b.md',0,660],['任务/c.md',600,1440]]);
});
test('时间轴裁剪昨日跨午夜，点记录不伪造时长，实际时长保留',()=>{
 const events=eventsForDay('2026-12-12',[
 {day:'2026-12-11',entries:[{kind:'time',startMin:1430,endMin:1470,text:'跨午夜',durMin:25}]},
 {day:'2026-12-12',entries:[{kind:'point',startMin:600,text:'出门'},{kind:'time',startMin:1430,endMin:1470,text:'今晚'}]}],null);
 assert.equal(events.length,3);assert.equal(events[0].start,0);assert.equal(events[0].end,30);assert.equal(events[0].durMin,25);assert.equal(events[0].sourceDay,'2026-12-11');assert.equal(events[1].point,true);assert.equal(events[1].start,events[1].end);assert.equal(events[2].end,1440);
});
test('重叠分栏、相邻复用列、短块与点可点击而不重叠',()=>{
 const events=layoutEvents([{start:60,end:120},{start:70,end:90},{start:92,end:115},{start:200,end:210},{start:201,end:201,point:true}]);
 assert.equal(events[0].columns,2);assert.equal(events[1].column,1);assert.equal(events[2].column,1);assert.equal(events[3].columns,2);assert.equal(events[4].column,1);
});
test('实时计时跨天只显示所选日期部分',()=>{
 const start=new Date('2026-12-11T23:30:00').getTime(),now=new Date('2026-12-12T01:00:00').getTime();
 const events=eventsForDay('2026-12-12',[],{start,name:'读书',category:'读书观影'},now);
 assert.equal(events[0].start,0);assert.equal(events[0].end,60);assert.equal(events[0].running,true);
});
test('新增计划只写指定日记无@记录，支持跨午夜且可撤销',async()=>{
 const River=require('../src/river/river'),r=Object.create(River.prototype);let body='#### 🌊 河流\n',writtenDay;
 r.settings={};r.undoStack=[];r.ensureDailyFile=async day=>{writtenDay=day;return{file:{},fresh:false};};r.appendToSection=async(f,line)=>{body+=line+'\n';};r.app={vault:{read:async()=>body}};r.refreshPanels=()=>{};r.removeLine=async line=>{body=body.replace(line+'\n','');};
 await r.addPlan('2026-12-13','23:30','00:30','阅读','读书观影');assert.equal(writtenDay,'2026-12-13');assert.ok(!body.includes('@'));const e=River.__internals.parseSection(body,'河流')[0];assert.equal(e.kind,'plan');assert.equal(e.endMin,1470);assert.equal(e.category, undefined);assert.equal(r.undoStack.length,1);
 await assert.rejects(()=>r.addPlan('2026-12-13','25:00','00:30','错误',''),/有效/);
});
test('双列独立布局、跟随主题、开关保存且滚动保留',async()=>{
 const app=env.createApp(),leaf=env.createLeaf(app);let saves=0;
 const river={app,p:{settings:{themeId:'mint'}},settings:{timelineCompare:true},saveSettings:async()=>saves++,readDay:async day=>({entries:day==='2026-12-12'?[{kind:'plan',startMin:600,endMin:660,text:'计划'},{kind:'time',startMin:600,endMin:660,text:'实际'}]:[]})};
 const v=new TimelineView(leaf,river);v.day='2026-12-12';await v.onOpen();
 assert.equal(v.contentEl.querySelectorAll('.flow-timeline-event').length,2);assert.ok(v.contentEl.querySelector('.flow-timeline-lanes'));
 const theme=v.contentEl.style.getPropertyValue('--flow-report-theme-rgb');river.p.settings.themeId='obsidian';await v.render();assert.ok(v.contentEl.style.getPropertyValue('--flow-report-theme-rgb'));
 v.contentEl.querySelector('.flow-timeline-scroll').scrollTop=300;
 const button=v.contentEl.querySelector('[aria-label="切换双列对比"]');await button.onclick();assert.equal(saves,1);assert.equal(v.contentEl.querySelectorAll('.flow-timeline-event').length,1);assert.equal(v.contentEl.querySelector('.flow-timeline-scroll').scrollTop,300);await v.onClose();
});
test('独立时间轴渲染刻度、事件、日期导航及原文安全显示',async()=>{
 const app=env.createApp();const leaf=env.createLeaf(app);const river={app,settings:{},readDay:async day=>({entries:day==='2026-12-12'?[{kind:'point',startMin:600,text:'<script>出门</script>',category:'日常'}]:[]}),openDayNote(){}};
 const view=new TimelineView(leaf,river);view.day='2026-12-12';await view.onOpen();assert.equal(view.getDisplayText(),'OpenFlow 时间轴');assert.equal(view.contentEl.querySelectorAll('.flow-timeline-hour').length,25);assert.equal(view.contentEl.querySelectorAll('.flow-timeline-event').length,1);assert.equal(view.contentEl.querySelector('script'),null);await view.navigate('2026-12-13');assert.equal(view.contentEl.querySelectorAll('.flow-timeline-event').length,0);await view.onClose();
});
