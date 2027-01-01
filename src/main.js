'use strict';
const { Rewards }=require('./rewards');
const theme=require('./theme');
// 商店视图模块较重，只在首次注册视图工厂/打开商店时 require；此类型字符串需与 src/views/shop.js 的 SHOP 保持一致。
const SHOP='openflow-shop';
const usageLog=require('./usage-log');
const {Plugin,Notice,Platform,MarkdownView,Menu,Modal,Setting,TFile}=require('obsidian');
const {SaveQueue}=require('./performance');
const {Core}=require('./core');const M=require('./model');const TM=require('./task-model');const {QuickModal}=require('./ui/quick-modal');const {LinePromptModal}=require('./ui/line-prompt');const {ReportView,ActionView,PanelView,HistoryView,rerenderView,updateActionReturn,clearActionReturn}=require('./views/views');const {FlowSettingTab,SettingsModal,DiagnosticsModal}=require('./settings');const RiverFeature=require('./river/river');const {refreshDailyIsland,removeDailyIsland}=require('./ui/daily-island');
class FlowReborn extends Plugin{
 async onload(){await usageLog.attach(this);const saved=await this.loadData()||{};this.settings={...M.DEFAULT_SETTINGS,...saved.settings};for(const k of Object.keys(M.DEFAULT_SETTINGS))if(this.settings[k]===undefined)this.settings[k]=M.DEFAULT_SETTINGS[k];this.settings.appearanceMode=theme.normalizeMode(this.settings.appearanceMode);this.data={...structuredClone(M.DEFAULT_DATA),...saved.data};this.rewards=new Rewards(this);this.core=new Core(this);this.river=new RiverFeature(this);this.saving=Promise.resolve();this.ready=false;this.registerView('openflow-panel',leaf=>new PanelView(leaf,this));this.registerView('openflow-report',leaf=>new ReportView(leaf,this));this.registerView('openflow-action',leaf=>new ActionView(leaf,this));this.registerView('openflow-history',leaf=>new HistoryView(leaf,this));this.registerView(SHOP,leaf=>new (require('./views/shop').ShopView)(leaf,this));this.addSettingTab(new FlowSettingTab(this.app,this));this.addRibbonIcon('panels-top-left','OpenFlow 面板',()=>this.openPanel());this.addRibbonIcon('chart-no-axes-combined','OpenFlow 报表',()=>this.openReport());this.addRibbonIcon('list-checks','OpenFlow 行动',()=>this.openAction());
  const commands=[['manage','管理任务、项目与领域',()=>this.openManagement()],['quick-task','快速新建任务',()=>this.openQuickTask()],['task-setup','建立任务仪表盘与模板',async()=>this.notify('已建立：'+(await this.core.ensureTaskSystem()).join('、'))],['dashboard-task','打开任务总览',()=>this.guard(()=>this.core.openDashboard('Task'))],['dashboard-project','打开项目总览',()=>this.guard(()=>this.core.openDashboard('Project'))],['dashboard-calendar','打开项目日历',()=>this.guard(()=>this.core.openDashboard('Calendar'))],['panel','打开面板',()=>this.openPanel()],['capture','快速捕捉',()=>new QuickModal(this,'capture').open()],['quick-record','记录一行…',()=>this.openRecordLine()],['new-task','新建任务…',()=>this.openNewTaskLine()],['report','打开报表',()=>this.openReport()],['action','打开行动清单',()=>this.openAction()],['shop','打开商店',()=>this.openShop()],['settings','打开设置',()=>this.openSettings()],['initialize','系统自检',()=>new DiagnosticsModal(this).open()],['today','打开今天日笔记',async()=>this.openFile(await this.core.periodic('day'))],['complete','完成当前任务或项目',()=>this.runAction('complete')],['migrate-diary','迁移旧日笔记到日记（原知识库格式）',async()=>{const r=await this.core.migrateDiaries();this.notify(`迁移完成：旧日笔记 ${r.dailyNotes} 篇、速记 ${r.entries} 条、补 笔记类型: Diary ${r.property} 篇`);}],['import-tasks','把当前笔记的行内待办转成任务',async()=>{const f=this.app.workspace.getActiveFile();if(!f)throw Error('请先打开一篇笔记');const r=await this.core.importInlineTasks([f.path]);this.notify('已转成任务 '+r.tasks+' 条，改动 '+r.files+' 篇笔记');}],['import-tasks-all','把全库的行内待办转成任务',async()=>{const r=await this.core.importInlineTasks();this.notify('已转成任务 '+r.tasks+' 条，改动 '+r.files+' 篇笔记');}]];for(const [id,name,fn]of commands.filter(c=>this.settings.vaultMode!=='adapted'||!c[0].startsWith('import-tasks')))this.addCommand({id,name:'OpenFlow：'+name,callback:()=>{
    usageLog.track('cmd:'+id);
    return this.guard(fn);
  }});
  this.addCommand({id:'usage-report',name:'OpenFlow：使用报告',callback:()=>this.guard(()=>usageLog.openReport(this))});
 this.registerEvent(this.app.metadataCache.on('changed',(file,_text,cache)=>{if(!this.ready)return;this.guard(async()=>{await this.core.rewardMetadataChanged(file,cache?.frontmatter);await this.core.refreshFile(file);if(this.settings.autoRoute)await this.core.routeFile(file);this.refreshViews();});}));
 this.registerEvent(this.app.vault.on('create',file=>{if(!this.ready||!(file instanceof TFile)||file.extension!=='md')return;this.guard(async()=>{if(this.settings.autoRoute)await this.core.routeFile(file,'create');await this.core.refreshFile(file);});}));
 this.registerEvent(this.app.vault.on('rename',(file,old)=>{if(!this.ready||!(file instanceof TFile)||file.extension!=='md'||this.core.moving.has(old)||this.core.moving.has(file.path))return;this.core.index.delete(old);this.core.followPath(old,file.path);this.guard(async()=>{if(this.settings.autoRoute)await this.core.routeFile(file,'move');await this.core.refreshFile(file);await this.saveData();this.refreshViews();});}));
 this.registerEvent(this.app.vault.on('modify',file=>{if(!this.ready||!(file instanceof TFile)||file.extension!=='md'||this.core.excluded(file.path))return;this.data.modifiedHistory=this.data.modifiedHistory||[];this.data.modifiedHistory=[{path:file.path,time:Date.now()},...(this.data.modifiedHistory||[])].slice(0,500);this.guard(()=>this.saveData());this.refreshViews(['openflow-history']);}));
  this.registerEvent(this.app.vault.on('delete',file=>{this.core.index.delete(file.path);this.refreshViews();}));
 this.registerEvent(this.app.workspace.on('file-open',file=>{updateActionReturn(this);if(!file||file.extension!=='md'||this.core.excluded(file.path))return;this.lastActivePath=file.path;this.data.recent=[{path:file.path,time:Date.now()},...this.data.recent.filter(x=>x.path!==file.path)].slice(0,this.settings.recentLimit);this.data.openHistory=[{path:file.path,time:Date.now()},...(this.data.openHistory||[])].slice(0,500);this.guard(()=>this.saveData());this.refreshViews(['openflow-panel']);}));
 this.registerEvent(this.app.workspace.on('editor-change',(editor,view)=>this.queueWords(editor,view)));
  this.registerEvent(this.app.workspace.on('active-leaf-change',()=>{updateActionReturn(this);this.flushWords();this.refreshViews();}));
  this.registerEvent(this.app.workspace.on('layout-change',()=>{updateActionReturn(this);this.refreshViews();}));
  // 当日灵动岛：独立挂在 body 上的悬浮导航。只在今日日记 / 当日河流回顾 / 今日任务显示。
  this.registerEvent(this.app.workspace.on('active-leaf-change',()=>{refreshDailyIsland(this);}));
  this.registerEvent(this.app.workspace.on('file-open',()=>{refreshDailyIsland(this);}));
  this.registerEvent(this.app.workspace.on('layout-change',()=>{refreshDailyIsland(this);}));
  this.registerDomEvent(document,'click',()=>{if(this._islandRefreshTimer)clearTimeout(this._islandRefreshTimer);this._islandRefreshTimer=window.setTimeout(()=>{this._islandRefreshTimer=null;refreshDailyIsland(this);},60);});
  this.registerDomEvent(document,'visibilitychange',()=>{this.flushWords();if(document.visibilityState==='visible')this.refreshViews();else{this.guard(()=>this.saveData());if(this.river&&this.river.flushSettings)this.guard(()=>this.river.flushSettings());}});
 this.registerEvent(this.app.workspace.on('editor-menu',(menu,editor,view)=>{const text=editor.getSelection();if(!text)return;menu.addItem(i=>i.setTitle('OpenFlow：移入草稿').setIcon('archive').onClick(()=>this.guard(async()=>{await this.core.addDraft(view.file.path,text);if(editor.getSelection()===text)editor.replaceSelection('');})));}));
 this.registerEvent(this.app.workspace.on('file-menu',(menu,file)=>{if(!(file instanceof TFile))return;menu.addItem(i=>i.setTitle('OpenFlow：加入收藏').setIcon('bookmark').onClick(()=>this.guard(async()=>{if(!this.data.favorites.some(x=>x.path===file.path))this.data.favorites.push({path:file.path,group:'默认'});await this.saveData();this.refreshViews();})));}));
 this.registerEvent(this.app.workspace.on('css-change',()=>{if(!this.ready)return;this.applyTheme();this.refreshViews();}));
 
 this.registerObsidianProtocolHandler('openflow',params=>this.handleProtocol(params));
 this.app.workspace.onLayoutReady(()=>this.guard(async()=>{await this.core.initializeVault();this.settings.initialized=true;await this.saveSettings();if(this.settings.vaultMode!=='adapted'&&!this.core.files().length){for(const wait of [600,1500,4000]){await new Promise(r=>setTimeout(r,wait));await this.core.rebuildIndex();if(this.core.files().length)break;}}if(this.core.files().length)await this.core.ensureAreas();if(this.settings.vaultMode==='adapted'&&this.settings.autoRoute)await this.core.reconcileAdaptedRoutes();this.lastActivePath=this.app.workspace.getActiveFile()?.path||this.lastActivePath;this.ready=true;await this.recoverRewards();this.refreshViews([SHOP]);this.applyTheme();this.refreshViews();if(this.settings.startupPanel&&!Platform.isMobile)await this.openPanel();refreshDailyIsland(this);}));this.registerInterval(window.setInterval(()=>this.guard(()=>this.tick()),1000));this.lastReminder=0;this.lastActivity=Date.now();this._islandDay=M.dayKey();try{await this.river.onload();if(this.settings.vaultMode==='adapted'&&this.river&&this.river.settings){this.river.settings.dailyFolder=this.settings.diaryFolder;this.river.settings.dailyFormat=this.settings.diaryFormat;await this.river.saveSettings();}}catch(e){console.error('[OpenFlow] river load failed',e);this.notify('河流模块加载失败：'+(e&&e.message||e));}
 }
 guard(fn){return Promise.resolve().then(fn).catch(e=>{console.error('[OpenFlow]',e);this.notify(e.message||String(e));});}
 // obsidian://openflow?action=panel|report|action|shop|history|settings|river|today[&tab=…]，带 text 时等价于快速捕捉
 handleProtocol(params){params=params||{};const action=String(params.action||params.do||'').trim().toLowerCase();if(params.text)return this.guard(()=>this.core.capture(params.text));if(!action||action==='panel')return this.guard(()=>this.openPanel(params.tab));if(action==='report')return this.guard(()=>this.openReport(params.tab));if(action==='action')return this.guard(()=>this.openAction());if(action==='shop')return this.guard(()=>this.openShop());if(action==='history')return this.guard(()=>this.openHistory(params.tab));if(action==='settings')return this.guard(()=>this.openSettings());if(action==='river')return this.guard(()=>this.river&&this.river.openPanel?this.river.openPanel():this.openPanel());if(action==='today')return this.guard(async()=>this.openFile(await this.core.periodic('day')));return this.guard(()=>this.openPanel());}
 notify(t){new Notice(t,6500);}
 islandDebug(msg){try{if(!this._islandLog)this._islandLog=[];this._islandLog.push(new Date().toISOString().slice(11,23)+' '+msg);if(this._islandLog.length>150)this._islandLog.shift();if(this._islandLogTimer)return;this._islandLogTimer=window.setTimeout(()=>{this._islandLogTimer=null;try{const a=this.app.vault.adapter;if(a&&typeof a.write==='function'){const ret=a.write(this.app.vault.configDir+'/plugins/openflow/island-debug.log',this._islandLog.join('\n')+'\n');if(ret&&typeof ret.catch==='function')ret.catch(()=>{});}}catch(_){}},400);}catch(_){}}
 queueWords(editor,view){
  if(!this.ready||!view?.file||this.core.excluded(view.file.path))return;
  const path=view.file.path;
  if(this.pendingWords&&(this.pendingWords.file!==view.file||this.pendingWords.editor!==editor||this.pendingWords.day!==M.dayKey()))this.flushWords();
  if(this.settings.wordExclude.some(prefix=>path.startsWith(prefix)))return;
  if(!this.wordBaseline)this.wordBaseline=new Map();
  if(!this.pendingWords)this.pendingWords={editor,file:view.file,path,day:M.dayKey(),previous:this.wordBaseline.get(path)??this.core.index.get(path)?.words};
  // Snapshot before Obsidian can reuse this Editor for a different file.
  this.pendingWords.text=editor.getValue();
  if(!this.wordCountTimer)this.wordCountTimer=window.setTimeout(()=>this.flushWords(),250);
 }
 flushWords(){
  if(this.wordCountTimer){clearTimeout(this.wordCountTimer);this.wordCountTimer=null;}
  const pending=this.pendingWords;this.pendingWords=null;if(!pending)return;
  const words=M.countWords(pending.text);this.wordBaseline.set(pending.path,words);
  if(pending.previous===undefined)return;
  this.data.wordDaily[pending.day]=(this.data.wordDaily[pending.day]||0)+words-pending.previous;
  if(!this.wordSaveTimer)this.wordSaveTimer=window.setTimeout(()=>{this.wordSaveTimer=null;this.guard(()=>this.saveData());},1500);
 }
 persistRewards(next){
  return this.getSaveQueue().transaction(async()=>{
   await super.saveData({settings:this.settings,data:{...this.data,rewards:next}});
   this.data.rewards=next;
  });
 }
 getSaveQueue(){return this.saveQueue ??= new SaveQueue(()=>super.saveData({settings:this.settings,data:this.data}));}
 persist(){
  this.flushWords();
  this.saving=this.getSaveQueue().request();return this.saving;
 }
 saveData(){return this.persist();}saveSettings(){this.applyTheme();const done=this.persist();if(this.core&&this.core.syncAiContract)this.guard(()=>this.core.syncAiContract());return done;}
 applyTheme(){const dark=theme.resolveDark(this);this._appearanceDark=dark;document.body.dataset.flowAppearance=dark?'dark':'light';try{document.querySelectorAll('.obsidian-sim').forEach(el=>theme.applyRootTheme(el,dark));}catch(_){}document.body.style.setProperty('--flow-accent',this.settings.accent);document.body.classList.toggle('flow-wide-editor',!!this.settings.wideEditor);}
 refreshViews(types=['openflow-panel','openflow-report','openflow-action','openflow-timeline',SHOP]){
  if(!this.refreshTypes)this.refreshTypes=new Set();for(const type of types)this.refreshTypes.add(type);
  if(this.refreshTimeout||this.unloading)return;
  this.refreshTimeout=window.setTimeout(()=>{
   this.refreshTimeout=null;const types=[...this.refreshTypes];this.refreshTypes.clear();
   if(document.visibilityState==='hidden')return;
   for(const type of types)for(const leaf of this.app.workspace.getLeavesOfType(type)){
    const el=leaf.containerEl||leaf.view.containerEl;
    if(el&&typeof el.isShown==='function'&&!el.isShown())continue;
    if(leaf.view.render)this.guard(()=>rerenderView(leaf.view));
   }
  },150);
 }
 async openFile(f){if(f)await this.app.workspace.getLeaf(false).openFile(f);}
 async view(type,tab){const ws=this.app.workspace;const wantSidebar=type==='openflow-panel'&&(this.settings.panelMode||'sidebar')!=='tab';const inRight=leaf=>{try{return !!leaf&&((leaf.getRoot&&leaf.getRoot()===ws.rightSplit)||!!(ws.rightSplit&&ws.rightSplit.containerEl&&leaf.containerEl&&ws.rightSplit.containerEl.contains(leaf.containerEl)));}catch(e){return false;}};let leaf=ws.getLeavesOfType(type)[0];if(leaf&&wantSidebar&&!inRight(leaf)){try{await leaf.detach();}catch(e){}leaf=null;}if(leaf&&!wantSidebar&&type==='openflow-panel'&&inRight(leaf)){try{await leaf.detach();}catch(e){}leaf=null;}if(!leaf){leaf=wantSidebar?ws.getRightLeaf(false):ws.getLeaf('tab');if(!leaf)leaf=ws.getLeaf('tab');await leaf.setViewState({type,active:true});}if(wantSidebar){try{ws.rightSplit?.expand?.();}catch(e){}}if(tab){leaf.view.tab=tab;leaf.view.activeTab=tab;try{const st=leaf.view._uiState||(leaf.view._uiState={});if(type==='openflow-report')st.reportTab=tab;else if(type==='openflow-action')st.actionTab=({今日行动:'list',未来规划:'calendar',未读剪藏:'reading'})[tab]||tab;else if(type==='openflow-panel')st.tab=({动作:'dock',速记:'capture',收藏:'recent',创作:'creation',打卡:'checkin'})[tab]||tab;}catch(e){}}if(!this.core.files().length)await this.core.rebuildIndex();await ws.revealLeaf(leaf);if(leaf.view.render)await leaf.view.render();return leaf;}
  openManagement(type,status){const {ManagementModal}=require('./management');const modal=new ManagementModal(this,type);modal.status=status||'';modal.open();return modal;}
 openQuickTask(){const {ManagementModal}=require('./management');const modal=new ManagementModal(this,'Task');modal.quick=true;modal.open();return modal;} openRecordLine(){new LinePromptModal(this,{title:'记录一行',placeholder:'现在在做什么？回车写进今天的河流',submitText:'记录',onSubmit:text=>this.guard(async()=>{const cat=this.river&&this.river.settings?this.river.settings.selectedCategory:'';const ok=await this.river.savePoint(Date.now(),text,cat);if(ok)this.notify('已记入今天的河流：'+text);})}).open();}
 openNewTaskLine(){new LinePromptModal(this,{title:'新建任务',placeholder:'任务标题，回车创建',submitText:'新建',onSubmit:text=>this.guard(async()=>{await this.core.createObject('Task',text);this.notify('已新建任务：'+text);})}).open();}
 async recoverRewards(){try{await this.rewards.recover(this.core.files('Task'));}catch(e){this.notify('积分仍待补记：'+e.message);}}
 openShop(){
  if(this.openingShop)return this.openingShop;
  this.openingShop=(async()=>{
   const ws=this.app.workspace;
   const leaf=ws.getLeavesOfType(SHOP)[0]||ws.getLeaf('tab');
   if(leaf.view?.getViewType?.()!==SHOP && !ws.getLeavesOfType(SHOP).includes(leaf))await leaf.setViewState({type:SHOP,active:true});
   await ws.revealLeaf(leaf);
   await ws.setActiveLeaf?.(leaf,{focus:true});
   await this.recoverRewards();leaf.view.render?.();return leaf;
  })().finally(()=>{this.openingShop=null;});
  return this.openingShop;
 }
 openPanel(tab){return this.view('openflow-panel',tab);}openReport(tab){return this.view('openflow-report',tab);}openAction(){return this.view('openflow-action');}async openHistory(tab){const ws=this.app.workspace;let leaf=ws.getLeavesOfType('openflow-history')[0];if(!leaf){const target=ws.getLeaf('tab');await target.setViewState({type:'openflow-history',active:true});leaf=ws.getLeavesOfType('openflow-history')[0];}if(!leaf)return;leaf.view.tab=tab||'打开历史';await ws.revealLeaf(leaf);await leaf.view.render();return leaf;}openSettings(){new SettingsModal(this).open();}
 async popout(kind){if(kind==='focus'){if(this.river&&this.river.openPomodoro)return this.river.openPomodoro();throw Error('河流模块未加载，无法打开番茄钟');}if(Platform.isMobile){new QuickModal(this,kind).open();return;}if(this.app.workspace.openPopoutLeaf){const leaf=this.app.workspace.openPopoutLeaf();await leaf.setViewState({type:'openflow-panel',active:true});leaf.view.tab='速记';leaf.view.render();}else new QuickModal(this,kind).open();}
 async tick(){if(!this.ready)return;refreshDailyIsland(this);if(this.data.sprint&&Date.now()>=this.data.sprint.end)await this.core.stopSprint();if(this.river&&this.river.tickEmbedded)this.river.tickEmbedded();if(Date.now()-this.lastReminder>30000){this.lastReminder=Date.now();await this.checkReminders();}if(Date.now()-this.lastActivity>60000){this.lastActivity=Date.now();if(document.visibilityState==='visible'&&this.app.workspace.getActiveViewOfType(MarkdownView)){const d=M.dayKey(),h=String(new Date().getHours());this.data.activity[d]??={};this.data.activity[d][h]=(this.data.activity[d][h]||0)+1;await this.saveData();}}}
 systemNotify(text){try{if(typeof Notification!=='undefined'&&Notification.permission==='granted')new Notification('OpenFlow',{body:text});}catch(_){} }
 async snoozeReminder(record,basis,until){const path=record.path;const old=this.data.reminders?.[path]||{};const cfg={...old,basis:basis||old.basis||((record.rawFm?.start_date||record.fm?.['计划开始'])?'计划开始':'计划结束'),snoozeUntil:until,advanceDays:0};this.data.reminders={...(this.data.reminders||{}),[path]:cfg};await this.saveData();return cfg;}
 async checkReminders(){if(this.settings.remindersEnabled===false)return;const dueTasks=[];for(const r of this.core.files()){if(r.fm['完成时间']||['Done','Cancel','Archived'].includes(r.status))continue;if(!['Task','Project'].includes(r.type))continue;const cfg=this.data.reminders[r.path]||{},basis=cfg.basis||(r.fm['计划开始']?'计划开始':'计划结束'),value=r.fm[basis];if(!value)continue;const due=TM.localTimestamp(cfg.snoozeUntil||value)-(cfg.snoozeUntil?0:(cfg.advanceDays??this.settings.reminderAdvanceDays??0)*86400000);const token=r.path+'|'+basis+'|'+due;if(!Number.isFinite(due)||Date.now()<due||this.data.notified[token])continue;this.data.notified[token]=Date.now();dueTasks.push(r);}
 const dueDays=[];for(const c of this.data.countdowns){if(c.archived||M.countdownDays(c)!==0||new Date().getHours()<9)continue;const token=c.id+'|'+M.dayKey();if(this.data.notified[token])continue;this.data.notified[token]=Date.now();dueDays.push(c);}
 if(!dueTasks.length&&!dueDays.length)return;const names=[...dueTasks.map(r=>r.name),...dueDays.map(c=>c.name)];const summary=names.length===1?names[0]:names.slice(0,3).join('、')+(names.length>3?' 等 '+names.length+' 项':'');const label=dueTasks.length?'排期提醒：':'倒数纪念：';this.notify(label+summary);this.systemNotify(label+summary);if(dueTasks.length===1&&!document.querySelector('.flow-reminder-modal')){const modal=new ReminderModal(this,dueTasks[0]);modal.open();modal.modalEl.classList.add('flow-reminder-modal');}
 await this.pruneNotified();await this.saveData();}
 /** 提醒去重 token 只写不清会一直涨（一年约 190KB），顺手清掉 30 天前的。 */
 async pruneNotified(){const cutoff=Date.now()-30*86400000;const map=this.data.notified||{};let removed=0;for(const [token,stamp] of Object.entries(map)){if(!(Number(stamp)>=cutoff)){delete map[token];removed++;}}this.data.notified=map;return removed;}
 async runAction(id){const r=this.core.current();switch(id){case 'complete':if(!r||!['Task','Project','Info'].includes(r.type))throw Error('请打开任务、项目或信息笔记');return this.core.complete(r.path);case 'theme':return this.toggleTheme();case 'copy-path':if(!r)return this.notify('请先打开一篇 Markdown 文档');try{await navigator.clipboard.writeText(r.path);this.notify('已复制路径');}catch(e){this.notify('当前环境不支持剪贴板：'+e.message);}break;case 'copy-link':if(!r)return this.notify('请先打开一篇 Markdown 文档');try{await navigator.clipboard.writeText('[['+r.path.replace(/\.md$/,'')+']]');this.notify('已复制内链');}catch(e){this.notify('当前环境不支持剪贴板：'+e.message);}break;case 'fold':case 'unfold':{const ok=this.app.commands.executeCommandById(id==='fold'?'editor:fold-all':'editor:unfold-all');if(!ok)this.notify('当前视图不支持'+(id==='fold'?'折叠':'展开')+'，请先打开一篇 Markdown 文档');return ok;}case 'clean-properties':if(r){const fields={};for(const [k,v]of Object.entries(r.fm))if(v===''||v===null||(Array.isArray(v)&&!v.length))fields[k]=null;return this.core.patch(r.path,fields);}break;case 'settings':return this.openSettings();case 'report':return this.openReport();case 'action':return this.openAction();case 'wide':this.settings.wideEditor=!this.settings.wideEditor;return this.saveSettings();default:this.notify('请从面板选择具体操作');}}
 async toggleTheme(){
  const current=theme.resolveDark(this);
  this.settings.appearanceMode=current?'light':'dark';
  await this.saveSettings();
  this.applyTheme();
  this.refreshViews();
  refreshDailyIsland(this);
 }
 onunload(){try{delete document.body.dataset.flowAppearance;}catch(_){}usageLog.detach(this).catch(()=>{});try{removeDailyIsland();}catch(_){}if(this._islandRefreshTimer){clearTimeout(this._islandRefreshTimer);this._islandRefreshTimer=null;}this.unloading=true;clearActionReturn(this);this.flushWords();this.guard(()=>this.saveData());try{if(this.river)this.river.onunload();}catch(e){}if(this.refreshTimeout)clearTimeout(this.refreshTimeout);if(this.wordSaveTimer)clearTimeout(this.wordSaveTimer);document.body.style.removeProperty('--flow-accent');document.body.classList.remove('flow-wide-editor');}
}
class ReminderModal extends Modal{constructor(p,r){super(p.app);this.p=p;this.r=r;}onOpen(){theme.themeModal(this,this.p);this.modalEl.classList.add('flow-reminder-modal');const root=this.contentEl;root.textContent='';root.classList.add('flow-reminder-content');root.createEl('h3',{cls:'flow-reminder-title',text:'排期提醒'});root.createEl('p',{cls:'flow-reminder-task',text:this.r.name});root.createEl('p',{cls:'flow-reminder-hint',text:'延后只调整本次提醒，任务计划时间保持不变。'});const row=root.createDiv({cls:'flow-reminder-actions'});for(const [label,ms]of [['10 分钟后',600000],['1 小时后',3600000],['明天 09:00',0]]){const b=row.createEl('button',{cls:'flow-reminder-snooze',text:label,attr:{type:'button'}});b.onclick=()=>this.p.guard(async()=>{let d=new Date(Date.now()+ms);if(!ms){d.setDate(d.getDate()+1);d.setHours(9,0,0,0);}await this.p.snoozeReminder(this.r,null,M.localStamp(d));this.p.notify('已推迟提醒');this.close();});}}onClose(){this.contentEl.empty();}}
// Preserve a readable startup error on mobile, where the developer console is unavailable.
module.exports=class OpenFlowWithStartupDiagnostics extends FlowReborn{
 async onload(){try{return await super.onload();}catch(error){const detail=String(error?.stack||error);try{await this.app.vault.adapter.write(this.app.vault.configDir+'/plugins/openflow/startup-error.txt',new Date().toISOString()+'\n'+detail);}catch(_){}console.error('[OpenFlow startup]',error);throw error;}}
};
