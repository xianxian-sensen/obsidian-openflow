'use strict';
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const D=require('../src/diary');const M=require('../src/model');const Plugin=require('../main');
let plugin;
afterEach(()=>{plugin?.onunload();env.reset();});

async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const today=()=>M.dayKey();

test('日记纯函数：标题＝周+农历+节气，路径按年月分层',()=>{
 assert.equal(D.titleLine('2025-07-05'),'周六 六月十一');
 assert.equal(D.titleLine('2025-12-07'),'周日 十月十八 大雪');
 assert.equal(D.titleLine('2025-12-21'),'周日 冬月初二 冬至');
 assert.equal(D.titleLine('2025-02-16'),D.titleLine('2025-02-16'));
 assert.equal(D.pathFor('2026-12-04',{diaryFolder:'日记',diaryFormat:'YYYY/MM/YYYY-MM-DD'}),'日记/2026/12/2026-12-04.md');
 assert.equal(D.pathFor('2026-12-04',{diaryFolder:'日记',diaryFormat:'YYYY-MM-DD'}),'日记/2026-12-04.md');
});

test('日记纯函数：追加/解析/删除 📖 日记 的条目，不动别的段落',()=>{
 const base=D.template('2026-12-04','2026-12-04T21:00');
 const one=D.appendEntry(base,'今天有点累');
 assert.match(one,/#### 📖 日记\n\n- 今天有点累\n/);
 assert.doesNotMatch(one,/#### ✅ 待办/);
 const two=D.appendEntry(one,'第二行\n续写');
 assert.match(two,/- 今天有点累\n- 第二行\n  续写\n/);
 assert.deepEqual(D.parseEntries(two).map(e=>e.text),['今天有点累','第二行\n续写']);
 const removed=D.removeEntry(two,'今天有点累');
 assert.deepEqual(D.parseEntries(removed).map(e=>e.text),['第二行\n续写']);
 assert.match(removed,/#### 🌊 河流/);
});

test('适配模式：新建日记＝原知识库格式，不再是 FLOW 日笔记',async()=>{
 const {app,p}=await setup();
 const {file,fresh}=await p.core.ensureDiary('2025-07-05');
 assert.equal(file.path,'日记/2025/07/2025-07-05.md');
 assert.equal(fresh,true);
 const text=await app.vault.read(file);
 assert.match(text,/FLO\.W: \[Note\]/);
 assert.match(text,/笔记类型: Diary/);
 assert.doesNotMatch(text,/日记: true/);
 assert.match(text,/创建时间: 2025-07-05T/);
 assert.match(text,/#### 周六 六月十一/);
 assert.match(text,/#### 📖 日记/);
 assert.doesNotMatch(text,/#### ✅ 待办/);
 assert.match(text,/#### 🌊 河流/);
 assert.doesNotMatch(text,/快速捕捉|今日打卡/);
 assert.equal(p.core.index.get(file.path).diary,true);
 // 打开日笔记走日记，不再生成 笔记/Log/YYYYMMDD - 日笔记.md
 const day=await p.core.periodic('day',new Date('2025-07-05T12:00:00'));
 assert.equal(day.path,'日记/2025/07/2025-07-05.md');
 assert.equal(app.vault.getMarkdownFiles().filter(f=>f.path.startsWith('笔记/Log/')).length,0);
});

test('适配模式：速记直接追加到当天日记的 📖 日记，可读回、删除、转化',async()=>{
 const {app,p}=await setup();
 const saved=await p.core.capture('今天想了：把日记和笔记分开');
 assert.equal(saved.path,'日记/'+today().slice(0,4)+'/'+today().slice(5,7)+'/'+today()+'.md');
 const text=await app.vault.read(app.vault.getAbstractFileByPath(saved.path));
 assert.match(text,new RegExp('- 今天想了：把日记和笔记分开'));
 assert.match(text,/#### 🌊 河流/);
 const all=await p.core.getCaptures();
 assert.equal(all.length,1);
 assert.equal(all[0].diary,true);
 assert.equal(all[0].date,today());
 await p.core.deleteCapture(all[0]);
 const after=await app.vault.read(app.vault.getAbstractFileByPath(saved.path));
 assert.doesNotMatch(after,/今天想了/);
 // 转化：生成任务，日记里那条想法保留
 await p.core.capture('把这条变成任务');
 const list=await p.core.getCaptures();
 const task=await p.core.convertCapture(list[0],'Task','由速记生成的任务');
 assert.match(task.path,/^任务\//);
 const still=await app.vault.read(app.vault.getAbstractFileByPath(saved.path));
 assert.match(still,/把这条变成任务/);
});

test('适配模式：补记往日速记会建出那天原格式的日记',async()=>{
 const {app,p}=await setup();
 const saved=await p.core.capture('上周六的想法','2025-07-05');
 assert.equal(saved.path,'日记/2025/07/2025-07-05.md');
 const text=await app.vault.read(app.vault.getAbstractFileByPath(saved.path));
 assert.match(text,/- 上周六的想法/);
 assert.match(text,/#### 周六 六月十一/);
});

test('迁移：旧日笔记的快速捕捉搬进日记，旧文件归档，旧日记不追加重复标记',async()=>{
 const {app,p}=await setup();
 await app.vault.createFolder('笔记');await app.vault.createFolder('笔记/Log');
 const old=await app.vault.create('笔记/Log/20261204 - 日笔记.md',[
  '---','FLO.W:','  - Note','笔记类型: Log','日期: 2026-12-04','---','',
  '# 2026-12-04 日笔记','','## 快速捕捉','',
  '<!-- flow-capture:abc123 -->','### 09:12','早上想到一个点子','<!-- /flow-capture:abc123 -->',
  '<!-- flow-capture:def456 -->','### 21:40','晚上补一条','<!-- /flow-capture:def456 -->','','## 今日打卡',''].join('\n'));
 await app.vault.createFolder('日记');await app.vault.createFolder('日记/2025');await app.vault.createFolder('日记/2025/07');
 const oldDiary=await app.vault.create('日记/2025/07/2025-07-05.md',['---','FLO.W: [Note]','笔记类型: Diary','创建时间: 2025-07-05T21:00','---','','#### 周六 六月十一','','#### 📖 日记','','- 旧日记里原来的想法','','#### ✅ 待办','','#### 🌊 河流',''].join('\n'));
 await p.core.rebuildIndex();
 const result=await p.core.migrateDiaries();
 assert.equal(result.dailyNotes,1);
 assert.equal(result.entries,2);
 assert.equal(result.property,0);
 const diary=await app.vault.read(app.vault.getAbstractFileByPath('日记/2026/12/2026-12-04.md'));
 assert.match(diary,/- 早上想到一个点子/);
 assert.match(diary,/- 晚上补一条/);
 assert.doesNotMatch(diary,/flow-capture/);
 assert.equal(app.vault.getAbstractFileByPath('笔记/Log/20261204 - 日笔记.md'),null);
 assert.ok(app.vault.getAbstractFileByPath('工具/归档/旧日笔记/20261204 - 日笔记.md'));
 const migrated=await app.vault.read(oldDiary);
 assert.doesNotMatch(migrated,/日记: true/);
 assert.match(migrated,/- 旧日记里原来的想法/);
});

test('适配模式：打卡只存数据，不往日记里写「今日打卡」段',async()=>{
 const {app,p}=await setup();
 p.data.habits=[{id:'h1',name:'读书'}];
 await p.core.setHabit('h1',today(),true);
 assert.equal(p.data.checks['h1|'+today()].checked,true);
 assert.equal(app.vault.getMarkdownFiles().length,0);
});

test("新日记模板不含待办，旧日记段落解析仍兼容",()=>{assert.doesNotMatch(D.DIARY_TEMPLATE,/✅ 待办/);assert.doesNotMatch(D.template("2026-12-12"),/✅ 待办/);});
