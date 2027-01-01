'use strict';
const {test,afterEach}=require('node:test');const assert=require('node:assert/strict');const env=require('./register');const M=require('../src/model');const TM=require('../src/task-model');const TV=require('../src/task-views');const Plugin=require('../main');const {ManagementModal,fieldsFor}=require('../src/management');
let plugin;afterEach(()=>{plugin?.onunload();env.reset();});
async function setup(settings={}){env.reset();const app=env.createApp();app.__pluginData={settings:{startupPanel:false,...settings},data:{}};plugin=new Plugin(app);await plugin.onload();await app.workspace._triggerLayoutReady();await env.flush();return {app,p:plugin};}
const click=async(root,text)=>{const b=[...root.querySelectorAll('button')].find(x=>x.textContent===text);assert(b,'缺少按钮 '+text);await b.onclick();return b;};

test('适配启动不铺仪表盘、模板与系统目录',async()=>{const {app,p}=await setup();const paths=app.vault.getMarkdownFiles().map(f=>f.path);assert(!paths.some(x=>x.startsWith('仪表盘/')||x.startsWith('模板/')));assert.equal(app.vault.getAbstractFileByPath('主页'),null);assert(!p._commands.some(c=>c.id.startsWith('import-tasks')));});

test('建立任务系统：两个模板与三个 Base，打开后生成真实文件',async()=>{const {app,p}=await setup();const made=await p.core.ensureTaskSystem();assert.deepEqual(made,['仪表盘/任务总览.base','仪表盘/项目总览.base','仪表盘/项目日历.base']);for(const path of made)assert(await app.vault.read(app.vault.getAbstractFileByPath(path)));const taskTpl=await app.vault.read(app.vault.getAbstractFileByPath('模板/任务.md'));assert.match(taskTpl,/type: task/);assert.match(taskTpl,/^#### 完成标准/m);assert.doesNotMatch(taskTpl,/^## 完成标准/m);const projectTpl=await app.vault.read(app.vault.getAbstractFileByPath('模板/项目.md'));assert.match(projectTpl,/note\.project == this\.file\.asLink\(\)/);const dash=await app.vault.read(app.vault.getAbstractFileByPath('仪表盘/任务总览.base'));assert.match(dash,/note\.type == "task"/);assert.match(dash,/收集箱/);assert.match(dash,/已放弃/);const opened=await p.core.openDashboard('Calendar');assert.equal(opened.path,'仪表盘/项目日历.base');assert.equal(p.app.workspace.activeFile.path,'仪表盘/项目日历.base');});

test('快速收集只需标题：默认 inbox、小写属性、不写旧字段，并套用模板正文',async()=>{const {app,p}=await setup();await p.core.ensureTaskSystem();const modal=new ManagementModal(p);modal.open();await click(modal.contentEl,'新建任务');modal.contentEl.querySelector('[aria-label="标题"]').value='买牛奶';await click(modal.contentEl,'创建任务');const [task]=p.core.files('Task');assert.equal(task.name,M.dayKey().replace(/-/g,'')+' - 买牛奶');const text=await app.vault.read(task.file);assert.match(text,/status: inbox/);assert.match(text,/^#### 完成标准/m);assert.doesNotMatch(text,/^## 完成标准/m);assert.doesNotMatch(text,/FLO\.W:/);assert.doesNotMatch(text,/Status:/);modal.close();});

test('任务日期前缀优先开始日期，无排期用创建日期，项目不变',async()=>{const {p}=await setup();const a=await p.core.createObject('Task','有排期',{created:'2026-10-01',start_date:'2026-11-09'});assert.equal(a.basename,'20261109 - 有排期');const b=await p.core.createObject('Task','无排期',{created:'2026-10-01',due_date:'2026-11-09'});assert.equal(b.basename,'20261001 - 无排期');const c=await p.core.createObject('Project','项目名');assert.equal(c.basename,'项目名');});
test('任务可挂单个项目，项目页与总览通过 Base 聚合',async()=>{const {p}=await setup();const project=await p.core.createObject('Project','River Tracker 插件开发');await p.core.createObject('Task','设计数据结构',{'关联项目':[`[[${project.path.replace(/\.md$/,'')}]]`]});const task=p.core.files('Task')[0];assert.equal(task.rawFm.project,`[[${project.path.replace(/\.md$/,'')}]]`);assert.equal(task.rawFm.type,'task');const modal=new ManagementModal(p);modal.open();await click(modal.contentEl,'新建任务');modal.contentEl.querySelector('[aria-label="标题"]').value='实现计时功能';const search=modal.contentEl.querySelector('.flow-search-select-input');search.value='River';search.dispatchEvent(new window.Event('input'));
const pick=modal.contentEl.querySelector('.flow-search-select-item');assert(pick,'搜索项目后应出现候选项');pick.click();
await click(modal.contentEl,'创建任务');assert.equal(p.core.files('Task').length,2);assert.ok(p.core.files('Task').every(r=>r.rawFm.project===`[[${project.path.replace(/\.md$/,'')}]]`));modal.close();});

test('五状态与四状态分开，完成写完成日期，重开清除',async()=>{const {app,p}=await setup();const task=await p.core.createObject('Task','数学练习');await p.core.patch(task.path,{status:'doing'});assert.equal(p.core.index.get(task.path).rawFm.status,'doing');await p.core.complete(task.path);const done=p.core.index.get(task.path).rawFm;assert.equal(done.status,'done');assert.ok(done.completed_date);await p.core.patch(task.path,{status:'todo'});assert.ok(!p.core.index.get(task.path).rawFm.completed_date);const project=await p.core.createObject('Project','项目A');await assert.rejects(()=>p.core.patch(project.path,{status:'inbox'}));await assert.rejects(()=>p.core.patch(task.path,{status:'active'}));await assert.rejects(()=>p.core.patch(task.path,{project:['[[a]]','[[b]]']}));assert.match(await app.vault.read(task),/type: task/);});

test('字段构造与标签：优先级默认普通，日期类型随对象变化',async()=>{const t=fieldsFor('Task',{});assert.equal(t.status,'inbox');assert.equal(t.priority,'Normal');const pr=fieldsFor('Project',{});assert.equal(pr.status,'todo');assert.ok('target_date'in pr);assert(!('due_date'in pr));assert.throws(()=>fieldsFor('Task',{start:'2026-12-12',end:'2026-12-11'}));});

test('适配体检只刷新索引，且按当前库报告任务数量',async()=>{const {app,p}=await setup();await p.core.createObject('Task','t1');const before=app.vault.getMarkdownFiles().length;const report=await p.core.diagnose(true);assert.match(report.join(' '),/安全适配/);assert.equal(app.vault.getMarkdownFiles().length,before);});

test('生成视图语法稳定：日期范围按当天计算且可重复生成不重复建文件',async()=>{const {app,p}=await setup();await p.core.ensureTaskSystem();const n=app.vault.getMarkdownFiles().length;await p.core.ensureTaskSystem();assert.equal(app.vault.getMarkdownFiles().length,n);const dash=await app.vault.read(app.vault.getAbstractFileByPath('仪表盘/项目日历.base'));assert.match(dash,new RegExp(TV.projectCalendar().split('\n')[0]));assert.match(dash,/note\.type == "project"/);assert.match(dash,/note\.start_date\.date\(\) >= date/);assert.match(dash,/note\.due_date\.date\(\) <= date/);const taskDash=await app.vault.read(app.vault.getAbstractFileByPath('仪表盘/任务总览.base'));assert.match(taskDash,/note\.start_date\.date\(\) <= date/);assert.match(taskDash,/note\.due_date\.date\(\) >= date/);assert.match(taskDash,/note\.due_date\.date\(\) < date/);});

test('新建任务：能直接选状态和截止日期，保存后打开刚建好的笔记',async()=>{const {app,p}=await setup();const modal=new ManagementModal(p);modal.open();await click(modal.contentEl,'新建任务');const titleInput=modal.contentEl.querySelector('[aria-label="标题"]');titleInput.value='整理错题';const status=modal.contentEl.querySelector('[aria-label="状态"]');assert(status,'新建任务页应该有状态');assert.equal(status.value,'inbox','默认还是收集箱');status.value='doing';const end=modal.contentEl.querySelector('[aria-label="截止日期"]');assert(end,'新建任务页应该有截止日期');end.value='2026-12-20';
titleInput.dispatchEvent(new env.window.KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));await env.flush();const [task]=p.core.files('Task');assert.equal(task.name,M.dayKey().replace(/-/g,'')+' - 整理错题');assert.equal(task.rawFm.status,'doing');assert.equal(task.rawFm.due_date,'2026-12-20');assert.equal(app.workspace.activeFile&&app.workspace.activeFile.path,task.path,'保存后应该打开新建的笔记');modal.close();});

test('适配模式自动归位：新建就进状态子目录，改状态会跟着搬',async()=>{const {app,p}=await setup({autoRoute:true});const doing=await p.core.createObject('Task','练字',{status:'doing'});assert.equal(doing.path,'任务/进行中/'+M.dayKey().replace(/-/g,'')+' - 练字.md','新建的任务按状态进子目录');await p.core.patch(doing.path,{status:'done'});await env.flush();const moved=p.core.index.get('任务/已完成/'+M.dayKey().replace(/-/g,'')+' - 练字.md');assert(moved,'改状态后应搬到 任务/已完成');assert.equal(moved.rawFm.status,'done');assert.equal(app.vault.getAbstractFileByPath('任务/进行中/'+M.dayKey().replace(/-/g,'')+' - 练字.md'),null);});

test('新建对象选的模板会真的套进正文（以前选了等于没选）',async()=>{const {app,p}=await setup();await p.core.folder('模板');await app.vault.create('模板/任务.md','# {{title}}\n\n#### 我的检查清单\n\n- [ ] 一行\n');await p.core.folder('模板/自定义/Task');await app.vault.create('模板/自定义/Task/速记法.md','# {{title}}\n\n#### 速记三步\n');const [a]=[await p.core.createObject('Task','套默认模板')];const [b]=[await p.core.createObject('Task','套指定模板',{},'', '模板/自定义/Task/速记法.md')];const textA=await app.vault.read(a);const textB=await app.vault.read(b);assert.match(textA,/我的检查清单/);assert.match(textB,/速记三步/);assert.doesNotMatch(textB,/我的检查清单/,'指定模板优先于默认模板');assert.match(textB,/套指定模板/,'{{title}} 会被替换');});

test('旧任务正文的 ## 引导标题会一次性降到 h4',async()=>{const {app,p}=await setup();await p.core.folder('任务');await app.vault.create('任务/旧格式.md','---\ntype: task\nstatus: inbox\ncreated: 2026-12-01\n---\n\n# 旧格式\n\n## 完成标准\n\n## 执行记录\n');await env.flush();p.settings.taskHeadingVersion=0;const n=await p.core.migrateTaskHeadings();assert.equal(n,1);const text=await app.vault.read(app.vault.getAbstractFileByPath('任务/旧格式.md'));assert.match(text,/^#### 完成标准/m);assert.doesNotMatch(text,/^## 完成标准/m);assert.equal(p.settings.taskHeadingVersion,2,'迁移只跑一次');});

test('手机快速创建：中文选词不提交，预览归位路径，打开后收起抽屉',async()=>{
 const {app,p}=await setup({autoRoute:true});app.isMobile=true;let shown;
 app.workspace.rightSplit={collapse(){shown=app.workspace.activeFile?.path;}};
 const modal=p.openQuickTask(),root=modal.contentEl;
 assert(!root.querySelector('details').open);const title=root.querySelector('[aria-label="标题"]');title.value='写作文';
 const event=new env.window.KeyboardEvent('keydown',{key:'Enter'});Object.defineProperty(event,'isComposing',{value:true});title.dispatchEvent(event);await env.flush();assert.equal(p.core.files('Task').length,0);
 const state=root.querySelector('[aria-label="状态"]');state.value='doing';state.onchange();assert.match(root.querySelector('.flow-task-path').textContent,/任务\/进行中/);
 await click(root,'创建任务');assert.equal(shown,'任务/进行中/'+M.dayKey().replace(/-/g,'')+' - 写作文.md');assert.equal(modal.isOpen,false);
});

test('面板创建领域：打开领域表单，写入指定目录并跳转，不产生任务',async()=>{
 const {app,p}=await setup({autoRoute:true,objectFolders:{Area:'我的领域',Task:'任务',Project:'项目'}});
 p.data.dockCommon=['create-area'];const leaf=await p.openPanel('动作');await env.flush();
 leaf.view.contentEl.querySelector('[data-action-id="create-area"]').click();await env.flush();
 const root=env.document.querySelector('.modal-content');assert.match(root.textContent,/新建领域/);
 const input=root.querySelector('input');input.value='学习';input.dispatchEvent(new window.Event('input',{bubbles:true}));
 const submit=[...root.querySelectorAll('button')].find(b=>b.textContent==='创建');submit.click();submit.click();await env.flush();
 assert.equal(p.core.files('Task').length,0);assert.equal(p.core.files('Area').length,1);
 assert.equal(app.workspace.activeFile.path,'我的领域/学习.md');
});

const panelActions=async p=>(await require('../src/views/views').buildCtx(p,(await p.openPanel('动作')).view,'动作')).actions;
test('领域关联可累加，插入空属性不覆盖日期或已有领域',async()=>{
 const {p}=await setup();const actions=await panelActions(p);
 for(const kind of ['Task','Project']){
  const f=await p.core.createObject(kind,'计划',{start_date:'2026-12-13'});await p.openFile(f);
  for(const name of ['学习','健康','学习'])await p.core.addLink(f.path,'领域/'+name+'.md','Area');
  await actions.addEmptyField('关联领域');await actions.addEmptyField('计划开始');
  const fm=p.core.index.get(f.path).rawFm;assert.equal(fm.start_date,'2026-12-13');assert.deepEqual(fm.area,['[[领域/学习]]','[[领域/健康]]']);
 }
});
test('编辑模板与创建共用自定义目录，任务和项目标题不写成类型名',async()=>{
 const {p,app}=await setup({templatesFolder:'个人模板'});await p.core.ensureTaskSystem();
 for(const [kind,name] of [['Task','任务'],['Project','项目']]){
  const tpl=await p.core.editDefaultTemplate(kind);assert.equal(tpl.path,'个人模板/'+name+'.md');
  const text=await app.vault.read(tpl);assert.ok(text.includes('{{title}}'));
  await app.vault.modify(tpl,text.replace('{{title}}',name));
  const file=await p.core.createObject(kind,'复习');assert.match(await app.vault.read(file),kind==='Task'?new RegExp('^# '+M.dayKey().replace(/-/g,'')+' - 复习$','m'):/^# 复习$/m);
 }
});
test('新建白板和数据库打开对应文件；写入失败不误报成功',async()=>{
 const {p,app}=await setup();const a=await panelActions(p);
 for(const [method,ext] of [['createCanvas','canvas'],['createBase','base']]){await a[method]();assert.equal(app.workspace.activeFile.extension,ext);}
 await p.openFile(await p.core.createObject('Task','检查'));const notices=[];p.notify=m=>notices.push(m);
 p.core.insertRelated=async()=>{throw Error('测试写入失败');};await a.insertRelatedBase('Task');assert.deepEqual(notices,['测试写入失败']);
});

for(const [id,type,label] of [['task','Task','任务'],['project','Project','项目'],['note','Note','笔记'],['info','Info','剪藏']]){
 test('动作面板：创建'+label+'不串类型，打开新文件',async()=>{
  const {app,p}=await setup({autoRoute:true});p.data.dockCommon=['create-'+id];
  const leaf=await p.openPanel('动作');await env.flush();
  if(type==='Info') (await panelActions(p)).create(type);
  else leaf.view.contentEl.querySelector('[data-action-id="create-'+id+'"]').click();
  await env.flush();
  const root=env.document.querySelector('.modal-content');assert.match(root.textContent,new RegExp('新建'+label));
  const input=root.querySelector('input');input.value='测试'+label;input.dispatchEvent(new window.Event('input',{bubbles:true}));
  const labelBtn=type==='Task'?'创建任务':type==='Project'?'保存':'创建';
  [...root.querySelectorAll('button')].find(b=>b.textContent===labelBtn).click();await env.flush();
  assert.equal(p.core.files(type).length,1);assert.equal(app.workspace.activeFile.path,p.core.files(type)[0].path);
 });
}

test('任务与项目标题显式为文本框，带统一控件类和占位提示',async()=>{
 const {p}=await setup();
 for(const type of ['Task','Project']){
  const modal=new ManagementModal(p,type);modal.quick=true;modal.open();
  const input=modal.contentEl.querySelector('[aria-label="标题"]');
  assert.equal(input.getAttribute('type'),'text');
  assert(input.classList.contains('flow-management-title-input'));
  assert(input.placeholder);modal.close();
 }
});

test('更改任务状态：点击不直接完成，确认后归位，重开清除完成日期',async()=>{
 const {p}=await setup({autoRoute:true});
 const f=await p.core.createObject('Task','测试状态');await p.openFile(f);
 p.data.dockCommon=['complete-flow-object'];const leaf=await p.openPanel('动作');await env.flush();
 const button=leaf.view.contentEl.querySelector('[data-action-id="complete-flow-object"]');
 assert.match(button.textContent,/更改任务状态/);button.click();await env.flush();
 let root=env.document.querySelector('.openflow-field-modal');assert(root);
 assert.equal(p.core.index.get(f.path).rawFm.status,'inbox');
 assert.equal(root.querySelectorAll('option').length,5);
 await click(root,'取消');assert.equal(p.core.index.get(f.path).rawFm.status,'inbox');
 const actions=await panelActions(p);
 for(const status of ['doing','done','todo']){
  const modal=actions.changeStatus(f.path);root=modal.contentEl;
  root.querySelector('select').value=status;await click(root,'确定');
  const rec=p.core.index.get(f.path);assert.equal(rec.rawFm.status,status);
  assert.equal(!!rec.rawFm.completed_date,status==='done');
  assert.match(f.path,new RegExp({doing:'进行中',done:'已完成',todo:'待处理'}[status]));
 }
});
test('行动清单状态方标预选当前状态，取消不写入，已放弃也能重新打开',async()=>{
 const {p}=await setup();const f=await p.core.createObject('Task','行动状态方标',{status:'abandon'});
 const leaf=await p.openAction();leaf.view._uiState.actionStatus='all';leaf.view.render();await env.flush();
 const mark=leaf.view.contentEl.querySelector('[data-task-status="abandon"]');assert(mark);
 mark.click();await env.flush();let root=env.document.querySelector('.openflow-field-modal');assert(root);
 assert.equal(root.querySelector('select').value,'abandon');await click(root,'取消');assert.equal(p.core.index.get(f.path).rawFm.status,'abandon');
 mark.click();await env.flush();root=env.document.querySelector('.openflow-field-modal');root.querySelector('select').value='doing';await click(root,'确定');
 assert.equal(p.core.index.get(f.path).rawFm.status,'doing');await leaf.view.render();assert(leaf.view.contentEl.querySelector('[data-task-status="doing"]'));
});
test('行动任务标题打开笔记，左箭头回到原清单及滚动位置',async()=>{
 const {app,p}=await setup();const f=await p.core.createObject('Task','返回行动测试',{status:'doing'});
 const source=await p.openAction();source.view._uiState.actionStatus='doing';await source.view.render();
 const scroll=()=>source.view.contentEl.querySelector('.workspace-leaf-content > .view-content')||source.view.contentEl;
 scroll().scrollTop=123;scroll().scrollLeft=4;
 source.view.contentEl.querySelector('.flow-action-row-title').click();await env.flush();
 const note=app.workspace.activeLeaf;assert.notEqual(note,source);assert.equal(note.view.file,f);
 const ball=note.containerEl.querySelector('.flow-action-return-ball');assert(ball);assert(ball.querySelector('svg path'));
 const unrelated=await app.vault.create('无关.md','');const other=app.workspace.getLeaf('tab');await other.openFile(unrelated);assert(!note.containerEl.querySelector('.flow-action-return-ball'));
 await app.workspace.revealLeaf(note);assert.equal(note.containerEl.querySelector('.flow-action-return-ball'),ball);
 await ball.onclick();assert.equal(app.workspace.activeLeaf,source);assert.equal(source.view._uiState.actionStatus,'doing');assert.equal(scroll().scrollTop,123);assert.equal(scroll().scrollLeft,4);assert(!ball.parentNode);
});
test('项目状态选择器不提供收集箱',async()=>{
 const {p}=await setup();const f=await p.core.createObject('Project','项目状态');
 const modal=(await panelActions(p)).changeStatus(f.path);
 assert.deepEqual([...modal.contentEl.querySelectorAll('option')].map(o=>o.value),['todo','doing','done','abandon']);modal.close();
});
