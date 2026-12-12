'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const env=require('./register');
const vm=require('../src/ui/vm');
const {Core}=require('../src/core');
const M=require('../src/model');
const Plugin=require('../src/main');
const {SaveQueue}=require('../src/performance');
const {buildRecords,buildCtx}=require('../src/views/views');

test('reverse graph exactly preserves legacy link matching and source order',()=>{
 const paths=['领域/学习.md','领域/重名.md','另一处/重名.md','同目录/局部.md','唯一.md','无链接.md'];
 const records=paths.map(path=>({path,fm:{},links:[]}));
 records[4].links=['唯一'];
 const sources=[
  {path:'s.md',links:['学习','唯一','重名','领域/重名','无效'],fm:{}},
  {path:'同目录/s.md',links:['局部','学习','学习','领域/学习.md'],fm:{}},
  {path:'领域/s.md',links:['重名'],fm:{关联领域:['[[学习|别名]]','[[唯一]]']}},
  {path:'ref.md',links:[],fm:{关联项目:'[[领域/学习#小节]]'}},
  {path:'无链接.md/子.md',links:['唯一'],fm:{}},
 ];
 records.push(...sources);
 const graph=vm.createLinkGraph(records);
 for(const target of records){
  assert.deepEqual(graph.incoming(target.path),records.filter(r=>vm.linksTo(r,target.path,records)),target.path);
  assert.equal(graph.hasIncoming(target),records.some(r=>r!==target&&vm.linksTo(r,target.path,records)));
 }
});

test('graph snapshot rebuild reflects edits, ambiguous names, rename and removal',()=>{
 const a={path:'a.md',links:['x'],fm:{}},x={path:'dir/x.md',links:[],fm:{}};
 assert.deepEqual(vm.createLinkGraph([a,x]).incoming(x.path),[a]);
 const dup={path:'other/x.md',links:[],fm:{}};
 assert.deepEqual(vm.createLinkGraph([a,x,dup]).incoming(x.path),[]);
 a.links=['dir/x'];assert.deepEqual(vm.createLinkGraph([a,x,dup]).incoming(x.path),[a]);
 x.path='dir/y.md';assert.deepEqual(vm.createLinkGraph([a,x]).incoming(x.path),[]);
 a.links=['dir/y'];assert.deepEqual(vm.createLinkGraph([a,x]).incoming(x.path),[a]);
 assert.deepEqual(vm.createLinkGraph([x]).incoming(x.path),[]);
});

test('capture reads reuse indexed body without vault IO; updates, rename, deletion stay fresh',async()=>{
 const app=env.createApp();
 const p={app,settings:{...M.DEFAULT_SETTINGS},data:{},refreshViews(){}};
 const core=new Core(p);const day=M.dayKey();
 await app.vault.createFolder('日记');
 const file=await app.vault.create(`日记/${day}.md`,'---\n笔记类型: Diary\n---\n\n#### 📖 日记\n\n- 一条\n\n#### 🌊 河流\n');
 await core.rebuildIndex();
 let reads=0;const original=app.vault.cachedRead.bind(app.vault);
 app.vault.cachedRead=async f=>{reads++;return original(f);};
 assert.equal((await core.getCaptures())[0].text,'一条');
 assert.equal((await core.getCaptures())[0].text,'一条');assert.equal(reads,0);
 await app.vault.modify(file,'#### 📖 日记\n\n- 新条目\n\n#### 🌊 河流\n');
 await core.refreshFile(file);
 assert.equal((await core.getCaptures())[0].text,'新条目');assert.equal(reads,1);
 const old=file.path;await app.fileManager.renameFile(file,`日记/${day.slice(0,4)}-${day.slice(5)} - 非日期.md`);
 core.index.delete(old);await core.refreshFile(file);assert.deepEqual(await core.getCaptures(),[]);
 core.index.delete(file.path);assert.deepEqual(await core.getCaptures(),[]);
});

test('full-mode legacy captures also use the current indexed body',async()=>{
 const app=env.createApp();const core=new Core({app,settings:{...M.DEFAULT_SETTINGS,vaultMode:'full',dailyFolder:'Log'},refreshViews(){}});
 await app.vault.createFolder('Log');const day=M.dayKey();
 const file=await app.vault.create(`Log/${day.replace(/-/g,'')} - 日笔记.md`,'<!-- flow-capture:test -->\n### 09:00\n速记\n<!-- /flow-capture:test -->');
 await core.refreshFile(file);
 app.vault.cachedRead=async()=>{throw Error('render must not read vault');};
 assert.equal((await core.getCaptures())[0].text,'速记');
});

test('save queue coalesces bursts, waits for trailing writes and recovers after failure',async()=>{
 let writes=0,release;const snapshots=[];let value=1;
 const queue=new SaveQueue(async()=>{writes++;snapshots.push(value);if(writes===1)await new Promise(r=>release=r);});
 const burst=Array.from({length:100},()=>queue.request());
 await env.flush();assert.equal(writes,1);
 value=2;const trailing=queue.request();let settled=false;trailing.then(()=>settled=true);
 await env.flush();assert.equal(settled,false);release();await Promise.all([...burst,trailing]);
 assert.equal(writes,2);assert.deepEqual(snapshots,[1,2]);
 let fail=true;const recovery=new SaveQueue(async()=>{if(fail)throw Error('disk');});
 await assert.rejects(recovery.request(),/disk/);fail=false;await recovery.request();
});

test('100 rapid editor events count once, preserve net words across reused editor and flush on save',async()=>{
 const app=env.createApp();const p=new Plugin(app);p.settings={...M.DEFAULT_SETTINGS};p.data=structuredClone(M.DEFAULT_DATA);p.ready=true;p.core=new Core(p);
 const a={path:'a.md'},b={path:'b.md'};p.core.index.set(a.path,{words:1});p.core.index.set(b.path,{words:2});
 let text='one',counts=0;const editor={getValue:()=>text};const original=M.countWords;
 M.countWords=t=>{counts++;return original(t);};
 try{
  for(let i=0;i<100;i++){text='one two three';p.queueWords(editor,{file:a});}
  assert.equal(counts,0);
  text='different file text';p.queueWords(editor,{file:b});
  assert.equal(counts,1);assert.equal(p.data.wordDaily[M.dayKey()],2);
  await p.saveData();assert.equal(counts,2);assert.equal(p.data.wordDaily[M.dayKey()],3);
  text='different';p.queueWords(editor,{file:b});p.flushWords();assert.equal(p.data.wordDaily[M.dayKey()],1);
 }finally{M.countWords=original;if(p.wordSaveTimer)clearTimeout(p.wordSaveTimer);}
});

test('derived records cache invalidates on set/delete/clear; captures remain lazy in ctx',async()=>{
 const app=env.createApp();const p={app,settings:{...M.DEFAULT_SETTINGS},data:{},refreshViews(){}};p.core=new Core(p);
 const f=await app.vault.create('a.md','hello');await p.core.refreshFile(f);
 const first=buildRecords(p.core);assert.equal(buildRecords(p.core),first);
 let reads=0;const snapshot=p.core.captureSnapshot.bind(p.core);p.core.captureSnapshot=()=>{reads++;return snapshot();};
 const ctx=await buildCtx(p,null,'tasks');assert.equal(reads,0);assert.deepEqual(ctx.app.captures,[]);assert.equal(reads,1);
 await app.vault.modify(f,'hello world');await p.core.refreshFile(f);assert.notEqual(buildRecords(p.core),first);
 p.core.index.delete(f.path);assert.equal(buildRecords(p.core).length,0);
 p.core.index.set('x',{path:'x',fm:{}});assert.equal(buildRecords(p.core).length,1);
 p.core.index.clear();assert.equal(buildRecords(p.core).length,0);
});

test('concurrent refresh requests share IO, cold rebuild limits concurrency to four',async()=>{
 const app=env.createApp();const core=new Core({app,settings:M.DEFAULT_SETTINGS});
 const files=[];for(let i=0;i<40;i++)files.push(await app.vault.create(`n${i}.md`,'one two'));
 let reads=0,active=0,max=0;const original=app.vault.cachedRead.bind(app.vault);
 app.vault.cachedRead=async f=>{reads++;max=Math.max(max,++active);await new Promise(r=>setImmediate(r));active--;return original(f);};
 await Promise.all(Array.from({length:100},()=>core.refreshFile(files[0])));assert.equal(reads,1);
 reads=0;max=0;await core.rebuildIndex();assert.equal(core.index.size,40);assert.equal(reads,40);assert.equal(max,4);
});

test('file changes during an index read trigger a trailing read; deletion cannot resurrect records',async()=>{
 const app=env.createApp();const core=new Core({app,settings:M.DEFAULT_SETTINGS});const f=await app.vault.create('race.md','old');
 const read=app.vault.cachedRead.bind(app.vault);let release,reads=0;
 app.vault.cachedRead=async file=>{const text=await read(file);if(++reads===1)await new Promise(r=>release=r);return text;};
 const first=core.refreshFile(f);await env.flush();await app.vault.modify(f,'new and longer');
 const second=core.refreshFile(f);release();await Promise.all([first,second]);
 assert.equal(core.index.get(f.path).body,'new and longer');assert.equal(reads,2);
 let unblock;app.vault.cachedRead=async file=>{const text=await read(file);await new Promise(r=>unblock=r);return text;};
 const pending=core.refreshFile(f);await env.flush();await app.vault.delete(f);core.index.delete(f.path);unblock();await pending;
 assert.equal(core.index.size,0);
});

test('hidden views skip redraw; becoming visible refreshes with current data',async()=>{
 const app=env.createApp();const p=new Plugin(app);let visible=false,renders=0;
 const leaf={containerEl:{isShown:()=>visible},view:{render:async()=>{renders++;}}};
 app.workspace.getLeavesOfType=type=>type==='openflow-panel'?[leaf]:[];
 p.refreshViews();await new Promise(r=>setTimeout(r,180));assert.equal(renders,0);
 visible=true;p.refreshViews();await new Promise(r=>setTimeout(r,180));assert.equal(renders,1);
});
