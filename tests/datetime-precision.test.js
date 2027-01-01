'use strict';
const {test,afterEach}=require('node:test');
const assert=require('node:assert/strict');
const env=require('./register');
const Plugin=require('../main');
const T=require('../src/task-model');
const M=require('../src/model');
const {ManagementModal}=require('../src/management');
let plugin;
afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(extra={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,remindersEnabled:false,...extra},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}

test('日期精度解析：纯日期与时分两种值，非法值拒绝',()=>{
 assert.deepEqual(T.parseWhen('2027-01-02'),{date:'2027-01-02',time:'',precision:'date'});
 assert.deepEqual(T.parseWhen('2027-01-02T09:30'),{date:'2027-01-02',time:'09:30',precision:'minute'});
 assert.equal(T.parseWhen(''),null);
 for(const bad of ['2027-02-30','2027-01-02T9:30','2027-01-02T24:00','2027-01-02T09:60','2027-01-02 '])assert.throws(()=>T.parseWhen(bad),/日期无效/,bad);
 assert.equal(T.formatWhen('2027-01-02','','date'),'2027-01-02');
 assert.equal(T.formatWhen('2027-01-02','09:30','minute'),'2027-01-02T09:30');
 assert.throws(()=>T.formatWhen('2027-01-02','','minute'));
 assert.throws(()=>T.formatWhen('2027-01-02','9:30','minute'));
 assert.throws(()=>T.formatWhen('2027-02-30','09:30','minute'));
 assert.equal(T.localTimestamp('2027-01-02'),new Date(2027,0,2,0,0).getTime());
 assert.equal(T.localTimestamp('2027-01-02T09:30'),new Date(2027,0,2,9,30).getTime());
 assert.ok(Number.isNaN(T.localTimestamp('bad')));
 assert.equal(T.localTimestamp(1798819200000),1798819200000);
 assert.deepEqual(T.readWhen('2027-01-02 09:30'),{date:'2027-01-02',time:'09:30',precision:'minute'});
 assert.deepEqual(T.readWhen('2027-01-02T09:30:59'),{date:'2027-01-02',time:'09:30',precision:'minute'});
 assert.deepEqual(T.readWhen('2027-01-02'),{date:'2027-01-02',time:'',precision:'date'});
 assert.equal(T.readWhen('bad'),null);
 assert.equal(T.localTimestamp('2027-01-02 09:30'),new Date(2027,0,2,9,30).getTime());
});

test('精度互切：时分保留，切回日期丢弃；缺时间用默认值',()=>{
 assert.equal(T.changePrecision('2027-01-02','minute','09:00'),'2027-01-02T09:00');
 assert.equal(T.changePrecision('2027-01-02','minute','18:00'),'2027-01-02T18:00');
 assert.equal(T.changePrecision('2027-01-02T09:30','minute','18:00'),'2027-01-02T09:30');
 assert.equal(T.changePrecision('2027-01-02T09:30','date','18:00'),'2027-01-02');
 assert.equal(T.changePrecision('','minute','09:00'),'');
 assert.throws(()=>T.changePrecision('2027-01-02','minute',''));
});

test('开始/截止比较兼容混合精度与旧数据',()=>{
 assert.equal(T.compareWhen('2027-01-02T10:00','2027-01-02T09:00'),1);
 assert.equal(T.compareWhen('2027-01-02T09:00','2027-01-02T10:00'),-1);
 assert.equal(T.compareWhen('2027-01-02T20:00','2027-01-02'),0);
 assert.equal(T.compareWhen('2027-01-02','2027-01-02T09:00'),0);
 assert.equal(T.compareWhen('2027-01-02','2027-01-03'),-1);
 assert.equal(T.compareWhen('2027-01-03T00:01','2027-01-02T23:59'),1);
 assert.throws(()=>T.create('Task','t',{start_date:'2027-01-02T10:00',due_date:'2027-01-02T09:00'}),/结束日期不能早于开始日期/);
 assert.doesNotThrow(()=>T.create('Task','t',{start_date:'2027-01-02T10:00',due_date:'2027-01-02T10:30'}));
 assert.doesNotThrow(()=>T.create('Task','t',{start_date:'2027-01-02T20:00',due_date:'2027-01-02'}));
 assert.doesNotThrow(()=>T.create('Task','t',{start_date:'2027-01-02',due_date:'2027-01-02T09:00'}));
 assert.doesNotThrow(()=>T.create('Task','t',{start_date:'2027-01-02T10:00',due_date:'2027-01-03'}));
 assert.throws(()=>T.create('Project','p',{start_date:'2027-01-02T10:00',target_date:'2027-01-02T09:59'}),/结束日期不能早于开始日期/);
});

test('规范属性读写往返：任务与项目都保留各自精度，排期支持混合精度',async()=>{
 const {app,p}=await setup();
 const task=await p.core.createObject('Task','精度测试',{start_date:'2027-01-02T09:30',due_date:'2027-01-03'});
 assert.equal(p.core.index.get(task.path).rawFm.start_date,'2027-01-02T09:30');
 assert.equal(p.core.index.get(task.path).rawFm.due_date,'2027-01-03');
 assert.match(await app.vault.read(task),/start_date: 2027-01-02T09:30/);
 await p.core.patch(task.path,{start_date:'2027-01-02',due_date:'2027-01-03T18:00'});
 assert.equal(p.core.index.get(task.path).rawFm.start_date,'2027-01-02');
 assert.equal(p.core.index.get(task.path).rawFm.due_date,'2027-01-03T18:00');
 await p.core.schedule(task.path,'2027-01-02T08:15','2027-01-02T09:45');
 assert.equal(p.core.index.get(task.path).rawFm.start_date,'2027-01-02T08:15');
 assert.equal(p.core.index.get(task.path).rawFm.due_date,'2027-01-02T09:45');
 await assert.rejects(()=>p.core.schedule(task.path,'2027-01-02T10:00','2027-01-02T09:00'),/结束不能早于开始/);
 await assert.rejects(()=>p.core.schedule(task.path,'2027-02-30',''),/开始日期无效/);
 await assert.rejects(()=>p.core.schedule(task.path,'2027-02-01','2027-02-30'),/结束日期无效/);
 const project=await p.core.createObject('Project','项目精度',{start_date:'2027-02-01T09:00',target_date:'2027-02-05'});
 assert.equal(p.core.index.get(project.path).rawFm.start_date,'2027-02-01T09:00');
 assert.equal(p.core.index.get(project.path).rawFm.target_date,'2027-02-05');
 await p.core.schedule(project.path,'2027-02-01','2027-02-05T18:00');
 assert.equal(p.core.index.get(project.path).rawFm.start_date,'2027-02-01');
 assert.equal(p.core.index.get(project.path).rawFm.target_date,'2027-02-05T18:00');
});

const findButton=(root,text)=>[...root.querySelectorAll('button')].find(b=>b.textContent===text);
function dateControl(root,label){
 const input=root.querySelector(`[aria-label="${label}"]`);
 assert(input,'缺少日期控件 '+label);
 const control=input.closest('.flow-form-datetime-control');
 assert(control);
 return {
   input,
   control,
   sw:control.querySelector('[role="switch"][aria-label="精确到分钟"]'),
   time:control.querySelector('input[type="time"]'),
   pill:control.querySelector('.flow-form-pill-time'),
 };
}

test('任务编辑弹窗：回显并保留已有精度，切换后按新精度保存',async()=>{
 const {p}=await setup();
 const task=await p.core.createObject('Task','精度回显',{start_date:'2027-01-02T09:30',due_date:'2027-01-03'});
 let modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(task.path));
 await env.flush();
 let root=modal.contentEl;
 let start=dateControl(root,'开始日期');
 let end=dateControl(root,'截止日期');
 assert.equal(start.sw.checked,true);
 assert.equal(start.time.value,'09:30');
 assert.equal(start.pill.hidden,false);
 assert.equal(end.sw.checked,false);
 assert.equal(end.pill.hidden,true);
 assert.equal(end.time.value,'');

 start.sw.click();
 end.sw.click();
 assert.equal(start.sw.checked,false);
 assert.equal(start.pill.hidden,true);
 assert.equal(end.sw.checked,true);
 assert.equal(end.pill.hidden,false);
 assert.equal(end.time.value,'18:00','截止没有旧时间时使用默认 18:00');
 end.input.value='2027-01-04';
 end.time.value='20:15';
 await findButton(root,'保存').onclick();
 await env.flush();
 let raw=p.core.index.get(task.path).rawFm;
 assert.equal(raw.start_date,'2027-01-02');
 assert.equal(raw.due_date,'2027-01-04T20:15');
 let text=await p.app.vault.read(task);
 assert.match(text,/start_date: 2027-01-02$/m);
 assert.match(text,/due_date: 2027-01-04T20:15/);

 modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(task.path));
 await env.flush();
 root=modal.contentEl;
 start=dateControl(root,'开始日期');
 end=dateControl(root,'截止日期');
 assert.equal(start.sw.checked,false);
 assert.equal(start.pill.hidden,true);
 assert.equal(end.sw.checked,true);
 assert.equal(end.time.value,'20:15');
 end.sw.click();
 assert.equal(end.sw.checked,false);
 assert.equal(end.pill.hidden,true);
 await findButton(root,'保存').onclick();
 await env.flush();
 raw=p.core.index.get(task.path).rawFm;
 assert.equal(raw.start_date,'2027-01-02');
 assert.equal(raw.due_date,'2027-01-04');
 text=await p.app.vault.read(task);
 assert.match(text,/due_date: 2027-01-04$/m);
});

test('项目编辑弹窗：目标日期同样支持日期/时分精度互切',async()=>{
 const {p}=await setup();
 const project=await p.core.createObject('Project','项目精度',{start_date:'2027-02-01T09:00',target_date:'2027-02-05'});
 const modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(project.path));
 await env.flush();
 const root=modal.contentEl;
 const start=dateControl(root,'开始日期');
 const target=dateControl(root,'目标日期');
 assert.equal(start.sw.checked,true);
 assert.equal(start.time.value,'09:00');
 assert.equal(target.sw.checked,false);
 target.sw.click();
 assert.equal(target.time.value,'18:00');
 await findButton(root,'保存').onclick();
 await env.flush();
 const raw=p.core.index.get(project.path).rawFm;
 assert.equal(raw.start_date,'2027-02-01T09:00');
 assert.equal(raw.target_date,'2027-02-05T18:00');
 const text=await p.app.vault.read(project);
 assert.match(text,/start_date: 2027-02-01T09:00/);
 assert.match(text,/target_date: 2027-02-05T18:00/);
});

test('提醒按本地时间解析：纯日期按当天零点，时分精度按具体分钟',async()=>{
 const {p}=await setup();
 p.settings.remindersEnabled=true;
 const now=Date.now();
 const pastStamp=M.localStamp(new Date(now-60000));
 const futureStamp=M.localStamp(new Date(now+3600000));
 const yesterday=M.dayKey(new Date(now-86400000));
 const past=await p.core.createObject('Task','已到分钟',{start_date:pastStamp});
 const future=await p.core.createObject('Task','未来分钟',{start_date:futureStamp});
 const day=await p.core.createObject('Task','昨天纯日期',{start_date:yesterday});
 for(const task of [past,future,day])p.data.reminders[task.path]={basis:'计划开始',advanceDays:0};
 await p.checkReminders();
 const tokens=Object.keys(p.data.notified||{});
 assert.ok(tokens.some(k=>k.startsWith(past.path+'|计划开始|')),'过去的具体分钟应触发提醒');
 assert.ok(!tokens.some(k=>k.startsWith(future.path+'|计划开始|')),'未来的具体分钟不应提前触发');
 assert.ok(tokens.some(k=>k.startsWith(day.path+'|计划开始|')),'纯日期应按本地当天零点触发');
});

test('编辑弹窗：旧数据空格分隔时间不会因打开保存被清空，而是归一为规范格式',async()=>{
 const {p}=await setup();
 const task=await p.core.createObject('Task','旧格式日期',{start_date:'2027-01-02T09:30',due_date:'2027-01-03'});
 const text=await p.app.vault.read(task);
 await p.app.vault.modify(task,text.replace('2027-01-02T09:30','2027-01-02 09:30'));
 await p.core.refreshFile(task);
 const modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(task.path));
 await env.flush();
 const root=modal.contentEl;
 const start=dateControl(root,'开始日期');
 assert.equal(start.input.value,'2027-01-02');
 assert.equal(start.time.value,'09:30');
 assert.equal(start.sw.checked,true);
 await findButton(root,'保存').onclick();
 await env.flush();
 assert.equal(p.core.index.get(task.path).rawFm.start_date,'2027-01-02T09:30');
});

test('旧版 full 模式：编辑弹窗读写旧的计划开始/计划结束并保持精度',async()=>{
 const {p}=await setup({vaultMode:'full'});
 const task=await p.core.createObject('Task','旧字段任务',{'计划开始':'2027-01-02T09:30','计划结束':'2027-01-03'});
 const modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(task.path));
 await env.flush();
 const root=modal.contentEl;
 const start=dateControl(root,'开始日期');
 const end=dateControl(root,'截止日期');
 assert.equal(start.sw.checked,true);
 assert.equal(start.time.value,'09:30');
 assert.equal(end.sw.checked,false);
 end.sw.click();
 assert.equal(end.time.value,'18:00');
 await findButton(root,'保存').onclick();
 await env.flush();
 const raw=p.core.index.get(task.path).rawFm;
 assert.equal(raw['计划开始'],'2027-01-02T09:30');
 assert.equal(raw['计划结束'],'2027-01-03T18:00');
 assert.ok(!('start_date'in raw)&&!('due_date'in raw),'旧格式仍写回旧属性名');
});

test('适配模式：规范日期为空时忽略残留的中文旧字段，不会被带回排期',async()=>{
 const {p}=await setup();
 const task=await p.core.createObject('Task','残留旧字段',{});
 let text=await p.app.vault.read(task);
 text=text.replace(/\n---\n/, '\n计划开始: 2099-01-01\n计划结束: 2099-01-02\n---\n');
 await p.app.vault.modify(task,text);
 await p.core.refreshFile(task);
 const modal=new ManagementModal(p);
 modal.openEditor(p.core.index.get(task.path));
 await env.flush();
 const root=modal.contentEl;
 const start=dateControl(root,'开始日期');
 const end=dateControl(root,'截止日期');
 assert.equal(start.input.value,'');
 assert.equal(end.input.value,'');
 assert.equal(start.sw.checked,false);
 await findButton(root,'保存').onclick();
 await env.flush();
 const raw=p.core.index.get(task.path).rawFm;
 assert.ok(!raw.start_date,'规范字段不应被旧字段带回');
 assert.ok(!raw.due_date,'规范字段不应被旧字段带回');
});

test('提醒推迟只记录 snoozeUntil，不覆盖任务纯日期或时分精度',async()=>{
 const {p}=await setup({remindersEnabled:true});
 const dateTask=await p.core.createObject('Task','纯日期提醒',{start_date:'2027-01-05'});
 await p.snoozeReminder(p.core.index.get(dateTask.path),null,'2027-01-05T10:00');
 assert.equal(p.core.index.get(dateTask.path).rawFm.start_date,'2027-01-05');
 assert.equal(p.data.reminders[dateTask.path].snoozeUntil,'2027-01-05T10:00');
 assert.equal(p.data.reminders[dateTask.path].basis,'计划开始');
 const minuteTask=await p.core.createObject('Task','分钟提醒',{start_date:'2027-01-05T09:30'});
 await p.snoozeReminder(p.core.index.get(minuteTask.path),'计划开始',Date.parse('2027-01-05T10:00:00'));
 assert.equal(p.core.index.get(minuteTask.path).rawFm.start_date,'2027-01-05T09:30');
 assert.equal(p.data.reminders[minuteTask.path].snoozeUntil,Date.parse('2027-01-05T10:00:00'));
});
