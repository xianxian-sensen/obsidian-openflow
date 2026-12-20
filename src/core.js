'use strict';
const {TFile,TFolder,normalizePath,stringifyYaml,parseYaml,Notice}=require('obsidian');
const R=require('./rewards');
const {RevisionMap}=require('./performance');
const TM=require('./task-model');const TV=require('./task-views');const M=require('./model');const D=require('./diary');const AI=require('./ai-skills');const IT=require('./inline-tasks');
class Core{
 constructor(p){this.p=p;this.app=p.app;this.index=new RevisionMap();this.indexReads=new Map();this.patchWrites=new WeakMap();this.rewardStates=new WeakMap();this.queue=Promise.resolve();this.moving=new Set();this.diaryEntryCache=new WeakMap();}
 excluded(path){const p=String(path||'').replace(/\\/g,'/').replace(/^\.\//,'');return p==='记录'||p.startsWith('记录/');}
 serial(fn){const r=this.queue.then(fn);this.queue=r.catch(()=>{});return r;}
 async folder(path){path=normalizePath(path);let s='';for(const bit of path.split('/')){if(!bit)continue;s=s?s+'/'+bit:bit;if(!this.app.vault.getAbstractFileByPath(s)){try{await this.app.vault.createFolder(s);}catch(e){if(!this.app.vault.getAbstractFileByPath(s))throw e;}}}}
 async unique(path,content){await this.folder(path.slice(0,path.lastIndexOf('/')));const dot=path.lastIndexOf('.'),base=path.slice(0,dot),ext=path.slice(dot);for(let i=0;i<1000;i++){const dest=i?`${base} - ${i+1}${ext}`:path;if(this.app.vault.getAbstractFileByPath(dest))continue;try{return await this.app.vault.create(dest,content);}catch(e){if(!this.app.vault.getAbstractFileByPath(dest))throw e;}}throw Error('同名文件过多，已停止创建，未覆盖任何文件');}
 /* 写入后再读一遍：Obsidian 在 requestSave 防抖窗口里 process/modify 可能静默不落盘，
    所以写完核对一次，没生效就隔一会儿重试，最多 3 次。 */
 async process(path,fn,{retries=3}={}){
   const f=typeof path==='string'?this.app.vault.getAbstractFileByPath(path):path;
   if(!(f instanceof TFile))throw Error('文件不存在');
   if(this.excluded(f.path))throw Error('记录文件夹由独立插件管理，OpenFlow 不修改');
   let expected=null;
   for(let i=0;i<retries;i++){
     const before=await this.app.vault.read(f);
     const next=fn(before);
     if(next===undefined||next===null||next===before)return f;
     if(this.app.vault.process)await this.app.vault.process(f,()=>next);
     else await this.app.vault.modify(f,next);
     const after=await this.app.vault.read(f);
     if(after===next)return f;
     expected=next;
     if(i<retries-1)await new Promise(r=>window.setTimeout(r,120*(i+1)));
   }
   throw Error('写入没有生效，可能有其他窗口正在编辑这个文件，请稍后重试');
 }
 split(text){const match=text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);const raw=match?(parseYaml(match[1])||{}):{};const fix=v=>v instanceof Date?M.utcStamp(v):v;const fm={};for(const[k,v]of Object.entries(raw))fm[k]=Array.isArray(v)?v.map(fix):fix(v);return {fm,body:match?text.slice(match[0].length):text};}
 async refreshFile(file){
  if(!(file instanceof TFile)||file.extension!=='md')return;
  if(this.excluded(file.path)){this.index.delete(file.path);return;}
  const path=file.path,stamp=`${file.stat.mtime}:${file.stat.size}`;
  const pending=this.indexReads.get(path);
  if(pending){await pending.promise;if(file.path!==path||pending.stamp!==`${file.stat.mtime}:${file.stat.size}`)return this.refreshFile(file);return;}
  const entry={stamp,promise:null};
  entry.promise=this.readIndexFile(file,path).finally(()=>{if(this.indexReads.get(path)===entry)this.indexReads.delete(path);});
  this.indexReads.set(path,entry);return entry.promise;
 }
 async readIndexFile(file,path){const text=await this.app.vault.cachedRead(file),{fm,body}=this.split(text);if(this.excluded(file.path)||file.path!==path||this.app.vault.getAbstractFileByPath(path)!==file)return;const type=this.inFolder(file.path,'templatesFolder')||this.inFolder(file.path,'dashboardsFolder')?null:(TM.kind(fm)||M.one(fm['FLO.W']));const display=TM.viewFields(fm);if(type==='Task'&&!this.rewardStates.has(file))this.rewardStates.set(file,this.rewardStatus(fm));const links=[...text.matchAll(/\[\[([^\]|#]+)(?:[^\]]*)\]\]/g)].map(x=>x[1]);this.index.set(file.path,{file,path:file.path,name:file.basename,type,diary:M.isDiary(fm),status:M.one(display.Status)||'',canonicalStatus:(type==='Task'||type==='Project')?TM.normalizeStatus(type,fm.status):(M.one(fm.Status)||null),fm:display,rawFm:fm,created:M.parseStamp(fm.created||fm['创建时间'])||file.stat.ctime,modified:file.stat.mtime,words:M.countWords(text),links,body});}
 async rebuildIndex(){
  // Four bounded readers overlap IO without flooding the phone. Yield between
  // batches so a large cold index does not monopolize the UI thread.
  const files=this.app.vault.getMarkdownFiles();
  for(let i=0;i<files.length;i+=32){
   const batch=files.slice(i,i+32);let cursor=0;
   await Promise.all(Array.from({length:Math.min(4,batch.length)},async()=>{while(cursor<batch.length)await this.refreshFile(batch[cursor++]);}));
   if(i+32<files.length)await new Promise(resolve=>setTimeout(resolve,0));
  }
  for(const key of this.index.keys())if(this.excluded(key)||!(this.app.vault.getAbstractFileByPath(key) instanceof TFile))this.index.delete(key);
 }
 inFolder(path,key){const dir=String(this.p.settings[key]||'').replace(/\/$/,'');return !!dir&&(path===dir||path.startsWith(dir+'/'));}
 files(type){return [...this.index.values()].filter(r=>!this.excluded(r.path)&&(!type||r.type===type));}
 current(){const T=this.app.vault;let f=this.app.workspace.getActiveFile();if(!f&&this.p.lastActivePath){const g=T.getAbstractFileByPath(this.p.lastActivePath);if(g instanceof TFile&&g.extension==='md')f=g;}if(!f&&Array.isArray(this.p.data&&this.p.data.recent))for(const r of this.p.data.recent){const g=T.getAbstractFileByPath(r&&r.path);if(g instanceof TFile&&g.extension==='md'){f=g;break;}}if(!f)return null;return this.index.get(f.path)||null;}
 rewardStatus(fm){return TM.normalizeStatus('Task',TM.kind(fm)?fm.status:M.one(fm.Status));}
 async rewardMetadataChanged(file,fm){
  if(!(file instanceof TFile)||!fm||this.excluded(file.path)||this.inFolder(file.path,'templatesFolder')||this.inFolder(file.path,'dashboardsFolder'))return;
  if((TM.kind(fm)||M.one(fm['FLO.W']))!=='Task'){this.rewardStates.delete(file);return;}
  const previous=this.rewardStates.get(file),next=this.rewardStatus(fm);
  this.rewardStates.set(file,next);
  if(!previous||previous==='done'||next!=='done'||!R.validPoints(R.rewardOf(fm))||R.receiptOf(fm))return;
  await this.patch(file,{}, {externalCompletion:true});
 }
 async patch(path,fields,{onlyMissing=false,externalCompletion=false}={}){
  const f=typeof path==='string'?this.app.vault.getAbstractFileByPath(path):path;
  if(!(f instanceof TFile))throw Error('笔记不存在');
  if(this.excluded(f.path))throw Error('记录文件夹由独立插件管理，OpenFlow 不修改');
  let receipt;
  const writing=(this.patchWrites.get(f)||Promise.resolve()).then(()=>this.app.fileManager.processFrontMatter(f,fm=>{
   const type=TM.kind(fm),task=(type||M.one(fm['FLO.W']))==='Task';
   const updates=type?TM.canonicalFields(type,fields):{...fields};
   delete updates[R.RECEIPT];delete updates[R.TASK_ID];delete updates[R.GRANTED];
   const status=()=>TM.normalizeStatus('Task',type?fm.status:M.one(fm.Status));
   const previous=status();
    if(externalCompletion&&(!task||previous!=='done'||R.receiptOf(fm)||!R.validPoints(R.rewardOf(fm))))return;
   const oldReceipt=task?R.receiptOf(fm):null;
    if(task)fm[R.TASK_ID]=R.taskId(fm)||R.id();
    // Preserve the original transaction key when upgrading a legacy receipt.
    if(oldReceipt&&oldReceipt.id===fm[R.TASK_ID]&&Object.hasOwn(fm,R.RECEIPT)){
     fm[R.GRANTED]=oldReceipt.points;delete fm[R.RECEIPT];receipt=oldReceipt;
    }
    if(Object.hasOwn(updates,R.POINTS)){
    if(!task||previous==='done'||R.receiptOf(fm))delete updates[R.POINTS];
    else updates[R.POINTS]=R.points(updates[R.POINTS]);
   }
   if(type&&!externalCompletion){
    if(updates.status)updates.completed_date=updates.status==='done'?(updates.completed_date||fm.completed_date||M.dayKey()):null;
    const merged={...fm,...updates};
    for(const k of ['created','start_date','due_date','target_date','completed_date'])if(merged[k] instanceof Date)merged[k]=M.utcStamp(merged[k]);
    TM.validate(type,merged);
   }
   for(const [k,v]of Object.entries(updates)){
    if(onlyMissing&&Object.hasOwn(fm,k))continue;
    if(v===undefined||v===null)delete fm[k];else fm[k]=v;
   }
   if(task&&Object.hasOwn(updates,R.POINTS)&&(!onlyMissing||!Object.hasOwn(fm,R.LEGACY_POINTS)))delete fm[R.LEGACY_POINTS];
    if(task&&(externalCompletion||previous!=='done')&&status()==='done'&&!R.receiptOf(fm)&&R.validPoints(R.rewardOf(fm))){
     const amount=R.rewardOf(fm);fm[R.POINTS]=amount;delete fm[R.LEGACY_POINTS];
     fm[R.GRANTED]=amount;receipt=R.receiptOf(fm);
    }
   }));
  this.patchWrites.set(f,writing.catch(()=>{}));
  await writing;
  if(receipt){
   try{
    const saved=R.receiptOf(this.split(await this.app.vault.read(f)).fm);
    if(saved?.id!==receipt.id)throw Error('任务奖励凭证未写入，请检查任务属性');
    try{
     const added=await this.p.rewards.credit([{receipt,name:f.basename}]);
     if(added){this.p.notify('获得 '+added+' 积分');this.p.refreshViews(['openflow-shop']);}
    }catch(e){this.p.notify('任务已完成，积分待补记：'+e.message);}
   }catch(e){this.p.notify('积分未到账：'+e.message);}
  }
  await this.refreshFile(f);if(this.p.settings.autoRoute)await this.routeFile(f);this.p.refreshViews();return f;
 }
 async routeFile(file,source='metadata'){if(!(file instanceof TFile)||file.extension!=='md'||this.excluded(file.path)||this.moving.has(file.path))return;if(this.p.settings.vaultMode==='adapted')return this.routeAdapted(file,source);return this.serial(async()=>{const text=await this.app.vault.read(file),{fm}=this.split(text);const inferred=M.inferRoute(file.path,this.p.settings);if(source==='move'||source==='create'){if(inferred){await this.app.fileManager.processFrontMatter(file,v=>Object.assign(v,inferred));await this.refreshFile(file);}return;}
 // 自建子文件夹是自由区：不自动拉回，启动只读。
 const parent=file.parent?.path||file.path.slice(0,file.path.lastIndexOf('/'));const PROTECTED=['工具/','模板/','主页/','.obsidian/','dsh/','nutstore-sync/'];if(PROTECTED.some(prefix=>file.path.startsWith(prefix)))return;const type=M.one(fm['FLO.W']);const registeredFolders=new Set([...M.routes(this.p.settings).map(r=>r.folder),...M.defaultRoutes().map(r=>r.folder)]);const registered=registeredFolders.has(parent);const diaryFolder=String(this.p.settings.diaryFolder||'日记').replace(/\/$/,'');const diaryFree=type==='Note'&&M.isDiary(fm)&&(file.path===diaryFolder||file.path.startsWith(diaryFolder+'/'));const movable=type==='Task'||type==='Project'||type==='Info'||(type==='Note'&&!diaryFree);if(diaryFree)return;if(!registered&&!movable)return;const target=M.routeFor(fm,this.p.settings);if(!target||target===parent)return;await this.folder(target);let dest=target+'/'+file.name;if(this.app.vault.getAbstractFileByPath(dest)){const name=file.basename+' - 冲突 - '+M.localStamp().replace(/[-:T]/g,'');dest=target+'/'+name+'.md';let i=2;while(this.app.vault.getAbstractFileByPath(dest))dest=target+'/'+name+' - '+i+++'.md';}
 const old=file.path;this.moving.add(old);this.moving.add(dest);try{await this.app.fileManager.renameFile(file,dest);this.index.delete(old);this.followPath(old,dest);await this.refreshFile(file);}finally{this.moving.delete(old);this.moving.delete(dest);}await this.p.saveData();});}
 /**
  * 适配模式自动归位：只动 2.0 对象目录（任务/项目）里的笔记，按状态进子目录。
  * 收集箱留在对象根目录；手动拖动（move）不拉回，位置由用户决定。
  */
 async routeAdapted(file,source='metadata'){
  if(this.excluded(file.path)||source==='move')return;
  return this.serial(async()=>{
   const parent=file.parent?.path||'';
   const text=await this.app.vault.read(file),{fm}=this.split(text);
   const type=TM.kind(fm);if(!type)return;
   const base=M.objectFolder(type,this.p.settings);
   // 根目录或普通文件夹里的 2.0 任务也应归入对象目录；保护工具和回收站。
    const protectedPrefixes=['工具/','模板/','.trash/','dsh/','nutstore-sync/'];
    if(protectedPrefixes.some(prefix=>file.path.startsWith(prefix)))return;
   const target=TM.statusFolder(type,fm.status,this.p.settings);
   if(target===parent)return;
   await this.folder(target);
   let dest=target+'/'+file.name;
   if(this.app.vault.getAbstractFileByPath(dest)){const name=file.basename+' - 冲突 - '+M.localStamp().replace(/[-:T]/g,'');dest=target+'/'+name+'.md';let i=2;while(this.app.vault.getAbstractFileByPath(dest))dest=target+'/'+name+' - '+i+++'.md';}
   const old=file.path;this.moving.add(old);this.moving.add(dest);
   try{await this.app.fileManager.renameFile(file,dest);this.index.delete(old);this.followPath(old,dest);await this.refreshFile(file);}finally{this.moving.delete(old);this.moving.delete(dest);}
   await this.p.saveData();
  });
 }
 /**
  * 1.1.6 之前任务正文的引导标题是 h2，和标题抢视觉层级；统一降到 h4。
  * 只改插件自己写的那几个小节名，跑一次记 taskHeadingVersion=2。
  */
 async reconcileAdaptedRoutes(){
   if(this.p.settings.vaultMode!=='adapted'||!this.p.settings.autoRoute)return 0;
   await this.rebuildIndex();
   const candidates=this.app.vault.getMarkdownFiles().filter(file=>!this.excluded(file.path));
   let moved=0;
   for(const file of candidates){const before=file.path;await this.routeAdapted(file,'reconcile');if(file.path!==before)moved++;}
   await this.rebuildIndex();
   return moved;
  }
  async migrateTaskHeadings(){
  if(Number(this.p.settings.taskHeadingVersion||0)>=2)return 0;
  let changed=0;
  for(const r of this.files('Task')){
   try{
    const text=await this.app.vault.read(r.file);
    const next=text.replace(/^## (完成标准|执行记录|下一步)[ \t]*$/gm,'#### $1');
    if(next!==text){await this.app.vault.modify(r.file,next);changed++;}
   }catch(_){}
  }
  // 模板文件本身也一起改，免得「编辑默认模板」里还是 h2
  for(const path of [`工具/插件/OpenFlow/模板/默认/Task.md`,`${String(this.p.settings.templatesFolder||'模板').replace(/\/$/,'')}/${M.OBJECTS.Task}.md`]){
   try{
    const f=this.app.vault.getAbstractFileByPath(path);
    if(!(f instanceof TFile))continue;
    const text=await this.app.vault.read(f);
    const next=text.replace(/^## (完成标准|执行记录|下一步)[ \t]*$/gm,'#### $1');
    if(next!==text){await this.app.vault.modify(f,next);changed++;}
   }catch(_){}
  }
  this.p.settings.taskHeadingVersion=2;await this.p.saveSettings();
  if(changed)this.p.notify('任务模板标题层级已更新：'+changed+' 处');
  return changed;
 }
 followPath(old,path){const d=this.p.data;for(const k of ['favorites','recent','openHistory','modifiedHistory','drafts','focusSessions'])for(const x of d[k])if(x.path===old)x.path=path;for(const k of ['goals','reminders'])if(d[k]?.[old]){d[k][path]=d[k][old];delete d[k][old];}if(d.timer?.path===old)d.timer.path=path;if(d.sprint?.path===old)d.sprint.path=path;}
 async createObject(type,title,fields={},body='',templatePath){const reward=type==='Task'?R.points(R.rewardOf(fields)):null;fields={...fields};delete fields[R.POINTS];delete fields[R.LEGACY_POINTS];delete fields[R.RECEIPT];delete fields[R.TASK_ID];delete fields[R.GRANTED];if(this.p.settings.vaultMode==='adapted'&&['Task','Project'].includes(type)){title=M.safeTitle(title);const data=TM.create(type,title,fields,body);if(reward)data.fm[R.POINTS]=reward;if(type==='Task'){data.fm[R.TASK_ID]=R.id();const date=String(data.fm.start_date||data.fm.created||M.dayKey()).slice(0,10).replace(/-/g,'');const base=title.replace(/^\d{8}\s*-\s*/, '');title=M.safeTitle(date+' - '+base);if(!body)data.body=data.body.replace(/^# .*\n/,'# '+title+'\n');}if(!body){const tpl=await this.readObjectTemplate(type,templatePath);if(tpl){data.body=tpl.replace(/\{\{title\}\}/g,title).replace(/\{\{date\}\}/g,M.dayKey());}}const folder=this.p.settings.autoRoute?TM.statusFolder(type,data.fm.status,this.p.settings):M.objectFolder(type,this.p.settings);const f=await this.unique(folder+'/'+title+'.md','---\n'+stringifyYaml(data.fm)+'---\n\n'+data.body);await this.refreshFile(f);this.p.refreshViews();return f;}if(!M.OBJECTS[type])throw Error('未知对象类型');title=M.safeTitle(title);const prefix=type==='Task'?String(fields.start_date||fields['计划开始']||fields.created||fields['创建时间']||M.dayKey()).slice(0,10).replace(/-/g,'')+' - ':this.p.settings.titlePrefix&&type!=='Area'?M.dayKey().replace(/-/g,'')+' - ':'';const name=title.startsWith(prefix)?title:prefix+title;const fm={'FLO.W':[type],...(type==='Note'?{'笔记类型':'Idea'}:{Status:type==='Area'?'Doing':'Todo'}),...fields};let folder=M.routeFor(fm,this.p.settings)||M.OBJECTS[type];if(type==='Area')folder='领域/'+title;if(this.p.settings.vaultMode==='adapted'&&['Task','Project','Area'].includes(type))folder=M.objectFolder(type,this.p.settings);fm['创建时间']??=M.localStamp();
 const tpl=templatePath||`工具/插件/OpenFlow/模板/默认/${type}.md`;const tf=this.app.vault.getAbstractFileByPath(tpl);if(tf instanceof TFile){const parsed=this.split(await this.app.vault.read(tf));body=parsed.body.replace(/\{\{title\}\}/g,title).replace(/\{\{date\}\}/g,M.dayKey())+(body?'\n'+body:'');for(const [k,v]of Object.entries(parsed.fm))if(!(k in fm))fm[k]=v;}
 delete fm[R.POINTS];delete fm[R.LEGACY_POINTS];delete fm[R.RECEIPT];delete fm[R.TASK_ID];delete fm[R.GRANTED];if(type==='Task')fm[R.TASK_ID]=R.id();if(reward)fm[R.POINTS]=reward;
 const f=await this.unique(folder+'/'+name+'.md','---\n'+stringifyYaml(fm)+'---\n\n'+body);await this.refreshFile(f);if(type==='Area'&&this.p.settings.vaultMode!=='adapted')await this.repairArea(f.path);this.p.refreshViews();return f;}
 dashboards(){const dir=String(this.p.settings.dashboardsFolder||'仪表盘').replace(/\/$/,'');return {Task:{path:dir+'/任务总览.base',build:()=>TV.taskDashboard()},Project:{path:dir+'/项目总览.base',build:()=>TV.projectDashboard()},Calendar:{path:dir+'/项目日历.base',build:()=>TV.projectCalendar()}};}
 async readObjectTemplate(type,explicit){const dir=String(this.p.settings.templatesFolder||'模板').replace(/\/$/,'');let f=null;if(explicit){const cand=this.app.vault.getAbstractFileByPath(explicit);if(cand instanceof TFile)f=cand;}if(!f)f=this.app.vault.getAbstractFileByPath(`${dir}/${M.OBJECTS[type]}.md`);if(!(f instanceof TFile))return null;const parsed=this.split(await this.app.vault.read(f));
  const standard=type==='Task'?TV.TASK_TEMPLATE:TV.PROJECT_TEMPLATE;
  const body=standard.split('\n---\n')[1];
  if(!explicit&&body&&parsed.body.trim()===body.replace('{{title}}',M.OBJECTS[type]).trim())return body.trimStart();
  return parsed.body||null;}
 async buildDashboards(kind){const entry=this.dashboards()[kind];if(!entry)throw Error('未知视图');const content=entry.build();const f=this.app.vault.getAbstractFileByPath(entry.path);if(f instanceof TFile){if(await this.app.vault.read(f)!==content)await this.app.vault.modify(f,content);return f;}return this.unique(entry.path,content);}
 async openDashboard(kind){const entry=this.dashboards()[kind];if(!entry)throw Error('未知视图');const f=await this.buildDashboards(kind);await this.app.workspace.getLeaf(false).openFile(f);return f;}
 async ensureTaskSystem(){const dir=String(this.p.settings.templatesFolder||'模板').replace(/\/$/,'');for(const [type,text]of [['Task',TV.TASK_TEMPLATE],['Project',TV.PROJECT_TEMPLATE]]){const path=`${dir}/${M.OBJECTS[type]}.md`;if(!this.app.vault.getAbstractFileByPath(path))await this.unique(path,text);}const diaryTpl=`${dir}/日记.md`;if(!this.app.vault.getAbstractFileByPath(diaryTpl))await this.unique(diaryTpl,D.DIARY_TEMPLATE);const made=[];for(const kind of ['Task','Project','Calendar'])made.push((await this.buildDashboards(kind)).path);await this.rebuildIndex();this.p.refreshViews();return made;}
 noteDate(fm,file){if(fm&&M.isDayKey(M.one(fm.日期)))return M.one(fm.日期);const m=file.basename.match(/^(\d{4})-(\d{2})-(\d{2})/);if(m)return m[1]+'-'+m[2]+'-'+m[3];const m2=file.basename.match(/^(\d{4})(\d{2})(\d{2})/);if(m2)return m2[1]+'-'+m2[2]+'-'+m2[3];return M.dayKey(new Date(file.stat.ctime));}
 async importInlineTasks(paths){
  const tplFile=this.app.vault.getAbstractFileByPath('工具/插件/OpenFlow/模板/默认/Task.md');
  let template=null;
  if(tplFile instanceof TFile){const parsed=this.split(await this.app.vault.read(tplFile));template=parsed.body.replace(/^#\s*\{\{title\}\}.*$/m,'# {{title}}');}
  const all=paths&&paths.length?paths:this.app.vault.getMarkdownFiles().map(f=>f.path);
  const out={files:0,tasks:0,skipped:0};
  for(const path of all){
    if(path.startsWith('工具/')||path.startsWith('任务/')){out.skipped++;continue;}
    const f=this.app.vault.getAbstractFileByPath(path);
    if(!(f instanceof TFile)||f.extension!=='md'){out.skipped++;continue;}
    const text=await this.app.vault.read(f);
    const {fm}=this.split(text);
    const date=this.noteDate(fm,f);
    const lines=text.split('\n');
    let changed=false,inFence=false;
    for(let i=0;i<lines.length;i++){
      if(/^\s*(```|~~~)/.test(lines[i])){inFence=!inFence;continue;}
      if(inFence)continue;
      const parsed=IT.parseTaskLine(lines[i]);
      if(!parsed)continue;
      const name=IT.taskFileName(date,parsed.title);
      const content=IT.buildTaskFile(parsed,{date,sourcePath:f.path,template}).replace(/^---\r?\n/, `---\n${R.TASK_ID}: ${R.id()}\n`);
      const folder=M.routeFor({'FLO.W':['Task'],Status:parsed.status},this.p.settings)||M.OBJECTS.Task;
      const created=await this.unique(folder+'/'+name+'.md',content);
      await this.refreshFile(created);
      lines[i]=IT.linkLine(parsed,created.basename);
      changed=true;out.tasks++;
    }
    if(changed){await this.app.vault.modify(f,lines.join('\n'));await this.refreshFile(f);out.files++;}
  }
  this.p.refreshViews();return out;
 }
 async complete(path){return this.patch(path,{Status:'Done','完成时间':M.localStamp()});}
 async schedule(path,start,end,advanceDays=0){if(start&&isNaN(new Date(start)))throw Error('开始日期无效');if(end&&isNaN(new Date(end)))throw Error('结束日期无效');if(start&&end&&new Date(start)>new Date(end))throw Error('结束不能早于开始');const f=await this.patch(path,{'计划开始':start||null,'计划结束':end||null});this.p.data.reminders[f.path]={basis:start?'计划开始':'计划结束',advanceDays:Number(advanceDays)};await this.p.saveData();}

 /* ---------------------------- 日记（原知识库格式） ---------------------------- */
 diaryPath(key = M.dayKey()) { return D.pathFor(key, this.p.settings); }
 /** 找到/新建某天的日记：日记/年/月/YYYY-MM-DD.md，用原库的标题与三段。 */
 async ensureDiary(key = M.dayKey()) {
  if (!M.isDayKey(key)) throw Error('日期无效');
  const path = this.diaryPath(key);
  const existing = this.app.vault.getAbstractFileByPath(path);
  if (existing instanceof TFile) return { file: existing, fresh: false };
  await this.folder(path.slice(0, path.lastIndexOf('/')));
  const stamp = `${key}T${M.localStamp().slice(11)}`;
  let content = null;
  const tplFolder = String(this.p.settings.templatesFolder || '模板').replace(/\/$/, '');
  const tplFile = this.app.vault.getAbstractFileByPath(tplFolder + '/日记.md');
  if (tplFile instanceof TFile) {
   const raw = await this.app.vault.read(tplFile);
   content = raw.replace(/\{\{date\}\}/g, key).replace(/\{\{title\}\}/g, D.titleLine(key)).replace(/\{\{created\}\}/g, stamp);
   if (!/^---\r?\n/.test(content)) content = `---\nFLO.W: [Note]\n笔记类型: Diary\n创建时间: ${stamp}\n---\n\n` + content;
  }
  if (content === null) content = D.template(key);
  const file = await this.unique(path, content);
  await this.refreshFile(file);
  return { file, fresh: true };
 }
 /** 速记：把一行追加进当天日记的「📖 日记」。 */
 async appendDiaryEntry(text, key = M.dayKey()) {
  const raw = String(text || '').trim();
  if (!raw) throw Error('内容为空');
  if (!M.isDayKey(key)) throw Error('日期无效');
  const { file } = await this.ensureDiary(key);
  await this.process(file, t => D.appendEntry(t, raw));
  await this.refreshFile(file);
  this.p.refreshViews();
  return { text: raw, date: key, path: file.path, time: M.localStamp().slice(11) };
 }
 /** 读最近 N 天的日记条目（📖 日记 段里的 - 行）。 */
 diaryEntries(days = this.p.settings.captureDays) {
  const folder = String(this.p.settings.diaryFolder || D.folderOf(this.p.settings)).replace(/^\/+|\/+$/g, '');
  const min = new Date(); min.setDate(min.getDate() - (Number(days) || 365));
  const floor = M.dayKey(min);
  const out = [];
  for (const r of this.index.values()) {
   const f = r.file;
   if (folder && r.path !== folder && !r.path.startsWith(folder + '/')) continue;
   const key = f.basename;
   if (!M.isDayKey(key) || key < floor) continue;
   // New index records invalidate cached parsing without retaining old bodies.
   let entries = this.diaryEntryCache.get(r);
   if (!entries) { entries = D.parseEntries(r.body); this.diaryEntryCache.set(r, entries); }
   entries.forEach((e, i) => out.push({ id: f.path + '#' + i, diary: true, date: key, text: e.text, path: f.path, time: '' }));
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
 }
 /**
  * 迁移：① 把 FLOW 旧「日笔记」里的快速捕捉搬进原库格式日记，旧文件移到 工具/归档/旧日笔记；
  * ② 给已有日记补齐 `笔记类型: Diary`。只动 frontmatter 和速记条目，不改日记正文。
  */
 async migrateDiaries() {
  const out = { dailyNotes: 0, entries: 0, property: 0, archived: 0 };
  const dailyFolder = String(this.p.settings.dailyFolder || '笔记/Log').replace(/^\/+|\/+$/g, '');
  const archiveDir = '工具/归档/旧日笔记';
  for (const f of [...this.app.vault.getMarkdownFiles()]) {
   if (!dailyFolder || !f.path.startsWith(dailyFolder + '/')) continue;
   const text = await this.app.vault.read(f);
   const { fm } = this.split(text);
   const key = M.isDayKey(M.one(fm['日期'])) ? M.one(fm['日期']) : (f.basename.match(/^(\d{4})(\d{2})(\d{2})/) || []).slice(1).join('-');
   if (!key || !M.isDayKey(key)) continue;
   const looksDaily = /^##\s*快速捕捉/m.test(text) || /^##\s*今日打卡/m.test(text) || M.one(fm['笔记类型']) === 'Log';
   if (!looksDaily) continue;
   const found = [...text.matchAll(/<!-- flow-capture:[\w-]+ -->\n### (\d{2}:\d{2})\n([\s\S]*?)\n<!-- \/flow-capture:[\w-]+ -->/g)];
   if (found.length) {
    const { file } = await this.ensureDiary(key);
    let content = await this.app.vault.read(file);
    for (const m of found) content = D.appendEntry(content, m[2].replace(/\n→ \[\[[^\]]+\]\]/g, '').trim());
    await this.app.vault.modify(file, content);
    await this.refreshFile(file);
    out.entries += found.length;
   }
   await this.folder(archiveDir);
   let dest = archiveDir + '/' + f.name;
   let i = 2;
   while (this.app.vault.getAbstractFileByPath(dest)) dest = archiveDir + '/' + f.basename + ' - ' + (i++) + '.md';
   await this.app.fileManager.renameFile(f, dest);
   out.dailyNotes++; out.archived++;
  }
  out.property = await this.migrateDiaryFlag();
  await this.rebuildIndex();
  this.p.refreshViews();
  return out;
 }
 /** 只给缺少类型的日记补 `笔记类型: Diary`，不动正文。 */
 async migrateDiaryFlag() {
  const folder = String(this.p.settings.diaryFolder || D.folderOf(this.p.settings)).replace(/^\/+|\/+$/g, '');
  let n = 0;
  for (const f of this.app.vault.getMarkdownFiles()) {
   if (!folder || (f.path !== folder && !f.path.startsWith(folder + '/'))) continue;
   if (!M.isDayKey(f.basename)) continue;
   const text = await this.app.vault.read(f);
   const { fm } = this.split(text);
   if (M.one(fm['笔记类型']) === 'Diary') continue;
   await this.app.fileManager.processFrontMatter(f, fm2 => { fm2['笔记类型'] = 'Diary'; });
   n++;
  }
  this.p.refreshViews();
  return n;
 }
 dailyPath(date){return `${this.p.settings.dailyFolder}/${date.replace(/-/g,'')} - 日笔记.md`;}
 async daily(date){if(this.p.settings.vaultMode==='adapted')return (await this.ensureDiary(date)).file;const path=this.dailyPath(date);let f=this.app.vault.getAbstractFileByPath(path);if(!f)f=await this.unique(path,`---\nFLO.W:\n  - Note\n笔记类型: Log\n日期: ${date}\n---\n\n# ${date} 日笔记\n\n## 快速捕捉\n\n## 今日打卡\n`);return f;}
 async capture(text,date=M.dayKey()){if(!text.trim())return;if(!M.isDayKey(date))throw Error('日期无效');if(this.p.settings.vaultMode==='adapted')return this.appendDiaryEntry(text,date);const f=await this.daily(date),id='c'+Date.now().toString(36)+Math.random().toString(36).slice(2,7),time=M.localStamp().slice(11);await this.process(f,t=>this.appendSection(t,'快速捕捉',`<!-- flow-capture:${id} -->\n### ${time}\n${text.trim()}\n<!-- /flow-capture:${id} -->\n`));await this.refreshFile(f);this.p.refreshViews();return {id,text,date,time,path:f.path};}
 appendSection(t,title,block){const re=new RegExp('^## '+title+'\\s*$','m'),m=re.exec(t);if(!m)return t+'\n## '+title+'\n\n'+block;const start=m.index+m[0].length,next=t.slice(start).search(/^## /m),end=next<0?t.length:start+next;return t.slice(0,end).trimEnd()+'\n\n'+block+'\n'+t.slice(end);}
 async getCaptures(days=this.p.settings.captureDays){return this.captureSnapshot(days);}
 captureSnapshot(days=this.p.settings.captureDays){
  const key=JSON.stringify([this.index.revision,M.dayKey(),days,this.p.settings.vaultMode,this.p.settings.diaryFolder,this.p.settings.dailyFolder]);
  if(this.captureCache?.key===key)return this.captureCache.value;
  const value=this.readCaptures(days);this.captureCache={key,value};return value;
 }
 readCaptures(days){if(this.p.settings.vaultMode==='adapted')return this.diaryEntries(days);const out=[],min=new Date();min.setDate(min.getDate()-days);for(const r of this.files()){if(!r.path.startsWith(this.p.settings.dailyFolder+'/'))continue;const date=r.fm.日期?M.dayKey(r.fm.日期):r.name.match(/^(\d{4})(\d{2})(\d{2})/ )?.slice(1).join('-');if(!date||date<M.dayKey(min))continue;const text=r.body;for(const m of text.matchAll(/<!-- flow-capture:([^ ]+) -->\n### (\d{2}:\d{2})\n([\s\S]*?)\n<!-- \/flow-capture:\1 -->/g)){const converted=m[3].match(/\n→ \[\[([^\]]+)\]\]/)?.[1];out.push({id:m[1],time:m[2],text:m[3].replace(/\n→ \[\[[^\]]+\]\]/,''),date,path:r.path,converted});}}return out.sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));}
 async convertCapture(c,type,title){if(c&&c.diary){const f=await this.createObject(type,title||String(c.text||'').split('\n')[0].slice(0,65),{},String(c.text||'')+`\n\n来源：[[${c.path.replace(/\.md$/,'')}]]\n`);this.p.refreshViews();return f;}if(c.converted){const f=this.app.metadataCache.getFirstLinkpathDest(c.converted,c.path);if(f)return f;throw Error('已转化的目标不存在，请检查链接');}const f=await this.createObject(type,title||c.text.split('\n')[0].slice(0,65),{},c.text+`\n\n来源：[[${c.path.replace(/\.md$/,'')}]]\n`);await this.process(c.path,t=>t.replace(`\n<!-- /flow-capture:${c.id} -->`,`\n→ [[${f.path.replace(/\.md$/,'')}]]\n<!-- /flow-capture:${c.id} -->`));await this.refreshFile(this.app.vault.getAbstractFileByPath(c.path));this.p.refreshViews();return f;}
 async deleteCapture(c){if(c&&c.diary){const file=this.app.vault.getAbstractFileByPath(c.path);if(!(file instanceof TFile))throw Error('日记不存在');await this.process(file,t=>{const next=D.removeEntry(t,c.text);if(next===null)throw Error('日记里找不到这条速记，未删除');return next;});await this.refreshFile(file);this.p.refreshViews();return;}await this.process(c.path,t=>{const start=t.indexOf(`<!-- flow-capture:${c.id} -->`),marker=`<!-- /flow-capture:${c.id} -->`,end=t.indexOf(marker,start);if(start<0||end<0)throw Error('速记已变化，未删除');return t.slice(0,start)+t.slice(end+marker.length);});await this.refreshFile(this.app.vault.getAbstractFileByPath(c.path));this.p.refreshViews();}
 relatedBase(type,target){const filter=type?`note["FLO.W"].contains("${type}")`:'true';const link=(target||'').replace(/\.md$/,'');const and=[`'${filter}'`];if(link)and.push(`'file.path != "${link}.md"'`,`or:\n        - 'file.hasLink("${link}")'\n        - 'note["关联领域"].contains(link("${link}"))'`);return `filters:\n  and:\n    - ${and.join('\n    - ')}\nproperties:\n  note.Status:\n    displayName: 状态\n  note.计划开始:\n    displayName: 计划开始\nviews:\n  - type: table\n    name: 关联${M.OBJECTS[type]||'内容'}\n    order:\n      - file.name\n      - note.Status\n      - note.关联领域\n      - note.计划开始\n      - note.计划结束\n`;}
 async insertRelated(type,path){const f=path?this.app.vault.getAbstractFileByPath(path):this.app.workspace.getActiveFile();if(!(f instanceof TFile)||f.extension!=='md')throw Error('请先打开 Markdown 笔记');await this.process(f,t=>t+'\n\n```base\n'+this.relatedBase(type)+'```\n');await this.refreshFile(f);}
 async repairArea(path){const f=this.app.vault.getAbstractFileByPath(path);if(!(f instanceof TFile))throw Error('领域不存在');for(const [type,label]of [['Project','项目'],['Task','任务'],['Note','笔记'],['Info','剪藏']]){const dest=f.parent.path+'/'+f.basename+' - 关联'+label+'.md';if(!this.app.vault.getAbstractFileByPath(dest)){const base=this.relatedBase(type,f.path);await this.unique(dest,`# ${f.basename} · 关联${label}\n\n[[${f.path.replace(/\.md$/,'')}|返回领域]]\n\n\`\`\`base\n${base}\`\`\`\n`);}}}
 async renameArea(path,name){name=M.safeTitle(name);const f=this.app.vault.getAbstractFileByPath(path);if(!(f instanceof TFile))throw Error('领域不存在');const old=f.basename,folder=f.parent;const dest='领域/'+name;if(this.app.vault.getAbstractFileByPath(dest))throw Error('目标领域目录已存在');await this.app.fileManager.renameFile(folder,dest);for(const child of [...folder.children]){if(child instanceof TFile&&child.basename.startsWith(old)){const target=folder.path+'/'+child.name.replace(old,name);if(!this.app.vault.getAbstractFileByPath(target))await this.app.fileManager.renameFile(child,target);}}await this.rebuildIndex();this.p.refreshViews();}
 async addLink(path,target,type){const alias={'关联任务':'Task','关联项目':'Project','关联领域':'Area','关联笔记':'Note','关联':'Info'};type=alias[type]||type;const key=type==='Info'?'关联':'关联'+(M.OBJECTS[type]||'笔记');const r=this.index.get(path);const existing=r?.fm[key]||[];await this.patch(path,{[key]:[...new Set([...(Array.isArray(existing)?existing:[existing]),`[[${target.replace(/\.md$/,'')}]]`])]});}
 async periodic(kind,date=new Date()){date=new Date(date);const d=M.dayKey(date);if(kind==='day'||kind==='日')return this.p.settings.vaultMode==='adapted'?(await this.ensureDiary(d)).file:this.daily(d);const {start,end}=M.periodBounds(kind,date);const label={week:'周',month:'月',quarter:'季',year:'年'}[kind]||kind;const title=kind==='year'?String(date.getFullYear()):kind==='month'?d.slice(0,7):kind==='quarter'?date.getFullYear()+'-Q'+(Math.floor(date.getMonth()/3)+1):M.dayKey(start);const path=`${this.p.settings.dailyFolder}/${title} - ${label}笔记.md`;let f=this.app.vault.getAbstractFileByPath(path);if(!f){const tplPath=`工具/插件/OpenFlow/模板/周期/${label}.md`;const tpl=this.app.vault.getAbstractFileByPath(tplPath);let content=null;if(tpl instanceof TFile){const raw=await this.app.vault.read(tpl);content=raw.replace(/\{\{title\}\}/g,`${title} ${label}笔记`).replace(/\{\{date\}\}/g,M.dayKey()).replace(/\{\{start\}\}/g,M.dayKey(start)).replace(/\{\{end\}\}/g,M.dayKey(end));if(!/^---\r?\n/.test(content))content=`---\nFLO.W: [Note]\n笔记类型: Log\n日期: ${M.dayKey(start)}\n---\n\n`+content;}if(!content)content=`---\nFLO.W: [Note]\n笔记类型: Log\n---\n\n# ${title} ${label}笔记\n\n## 回顾\n\n## 完成记录\n`;f=await this.unique(path,content);}return f;}
 async setHabit(id,date,checked){if(!M.isDayKey(date))throw Error('日期无效');const today=new Date(M.dayKey()+'T12:00:00'),d=new Date(date+'T12:00:00'),diff=Math.round((today-d)/86400000);if(diff<0||diff>7)throw Error('只能补打今天和过去7天');this.p.data.checks[id+'|'+date]={checked:!!checked,updatedAt:Date.now()};await this.p.saveData();if(this.p.settings.vaultMode!=='adapted'&&this.p.settings.writeHabits){const f=await this.daily(date);await this.process(f,t=>{const marker=`<!-- flow-habits -->`,close='<!-- /flow-habits -->';const block=marker+'\n'+this.p.data.habits.filter(h=>!h.archived).map(h=>`- [${this.p.data.checks[h.id+'|'+date]?.checked?'x':' '}] ${h.name.replace(/\n/g,' ')}`).join('\n')+'\n'+close;const a=t.indexOf(marker),b=t.indexOf(close,a);return a>=0&&b>=0?t.slice(0,a)+block+t.slice(b+close.length):this.appendSection(t,'今日打卡',block);});await this.refreshFile(f);}this.p.refreshViews();}
 habitStreak(id){return M.streak(this.p.data.checks,id);}
 async startFocus(path){if(this.p.data.timer)throw Error('已有计时器，请先结束或取消');const durationMs=Math.min(180,Math.max(5,Number(this.p.settings.focusMinutes)||25))*60000;this.p.data.timer={id:'f'+Date.now(),status:'running',startedAt:Date.now(),remainingMs:durationMs,durationMs,path:path||''};await this.p.saveData();this.p.refreshViews();}
 focusRemaining(){const t=this.p.data.timer;return !t?this.p.settings.focusMinutes*60000:Math.max(0,t.remainingMs-(t.status==='running'?Date.now()-t.startedAt:0));}
 async pauseFocus(){const t=this.p.data.timer;if(!t||t.status!=='running')return;t.remainingMs=this.focusRemaining();t.status='paused';await this.p.saveData();this.p.refreshViews();}
 async resumeFocus(){const t=this.p.data.timer;if(!t||t.status!=='paused')return;t.status='running';t.startedAt=Date.now();await this.p.saveData();this.p.refreshViews();}
 async finishFocus(status='completed'){const t=this.p.data.timer;if(!t)return;const remaining=this.focusRemaining();this.p.data.focusSessions.push({id:t.id,start:Date.now()-(t.durationMs-remaining),end:Date.now(),seconds:Math.round((t.durationMs-remaining)/1000),status,path:t.path});this.p.data.timer=null;await this.p.saveData();this.p.refreshViews();}
 async cancelFocus(){this.p.data.timer=null;await this.p.saveData();this.p.refreshViews();}
 async addDraft(path,text){if(!text.trim())return;this.p.data.drafts.push({id:'d'+Date.now(),path,text,created:Date.now()});await this.p.saveData();this.p.refreshViews();}
 async startSprint(path,minutes,target){if(this.p.data.sprint)throw Error('已有冲刺进行中');const r=this.index.get(path);if(!r)throw Error('请打开笔记');const mins=Number(minutes),goal=Number(target);if(!Number.isFinite(mins)||mins<1||mins>720)throw Error('冲刺时长须在 1–720 分钟');if(!Number.isFinite(goal)||goal<1)throw Error('目标字数必须大于 0');this.p.data.sprint={path,start:Date.now(),end:Date.now()+mins*60000,initialWords:r.words,target:goal};await this.p.saveData();this.p.refreshViews();}
 async stopSprint(){const s=this.p.data.sprint;if(s)this.p.notify('冲刺结束，净增 '+((this.index.get(s.path)?.words||0)-s.initialWords)+' 字');this.p.data.sprint=null;await this.p.saveData();this.p.refreshViews();}
 async createTemplate(type,name){return this.unique(`工具/插件/OpenFlow/模板/自定义/${type}/${M.safeTitle(name)}.md`,`---\nFLO.W: [${type}]\n---\n\n# {{title}}\n\n`);}
 async editDefaultTemplate(type){
  if(this.p.settings.vaultMode==='adapted'&&['Task','Project'].includes(type)){
   const dir=String(this.p.settings.templatesFolder||'模板').replace(/\/$/,'');
   const path=`${dir}/${M.OBJECTS[type]}.md`;
   return this.app.vault.getAbstractFileByPath(path)||this.unique(path,type==='Task'?TV.TASK_TEMPLATE:TV.PROJECT_TEMPLATE);
  }
  return this.app.vault.getAbstractFileByPath(`工具/插件/OpenFlow/模板/默认/${type}.md`);}
 async createBase(){const dir=String(this.p.settings.dashboardsFolder||'仪表盘').replace(/\/$/,'');return this.unique(dir+'/新建数据库.base',`filters:\n  and:\n    - 'note["FLO.W"] != null'\nviews:\n  - type: table\n    name: 表格\n    order:\n      - file.name\n      - note.Status\n`);}
 async createCanvas(){return this.unique('工具/附件/新建白板.canvas','{"nodes":[],"edges":[]}');}
 async ensureAiSkills(){await this.folder(AI.SKILLS_DIR);if(!this.app.vault.getAbstractFileByPath(AI.AGENTS_PATH))await this.unique(AI.AGENTS_PATH,AI.agentsMd());for(const s of AI.SKILLS){const path=AI.skillPath(s.name);if(!this.app.vault.getAbstractFileByPath(path))await this.unique(path,AI.skillMd(s));}await this.syncAiContract();}
 async syncAiContract(){const content=AI.contractJson(this.p.settings);const f=this.app.vault.getAbstractFileByPath(AI.CONTRACT_PATH);if(!f){await this.unique(AI.CONTRACT_PATH,content);return;}if((await this.app.vault.read(f))!==content)await this.app.vault.modify(f,content);}
 async initializeVault(){
  if(this.p.settings.vaultMode==='adapted'){await this.rebuildIndex();await this.migrateTaskHeadings();return;}
  for(const folder of ['主页','领域','工具/附件','工具/插件/OpenFlow/模板/默认','工具/插件/OpenFlow/模板/周期','工具/插件/OpenFlow/配置','工具/插件/AI/skills',...M.routes(this.p.settings).map(r=>r.folder)])await this.folder(folder);
  for(const type of Object.keys(M.OBJECTS)){
   const path=`工具/插件/OpenFlow/模板/默认/${type}.md`;
   if(!this.app.vault.getAbstractFileByPath(path))await this.unique(path,`# {{title}}\n\n${type==='Task'?'#### 下一步\n\n- [ ] ':type==='Project'?'## 目的\n\n## 计划\n\n## 创建项目关联任务说明\n\n- [ ] ':''}`);
   const base=`主页/${M.OBJECTS[type]}总览.base`;
   if(!this.app.vault.getAbstractFileByPath(base)){const views=[];views.push(`  - type: table\n    name: 全部\n    order:\n      - file.name\n      - note.Status\n      - note.关联领域\n      - note.计划开始\n      - note.计划结束`);views.push(`  - type: cards\n    name: 卡片\n    order:\n      - file.name\n      - note.Status`);if(type==='Task'||type==='Project'||type==='Info')views.push(`  - type: kanban\n    name: 看板\n    groupBy:\n      property: note.Status\n      direction: ASC`);views.push(`  - type: table\n    name: 正在执行\n    filters: 'note.Status == "Doing"'`,`  - type: table\n    name: 已完成\n    filters: 'note.Status == "Done"'`);await this.unique(base,`filters:\n  or:\n    - 'note["FLO.W"].contains("${type}")'\n    - 'file.inFolder("${M.OBJECTS[type]}")'\nviews:\n${views.join('\n')}\n`);}
  }
  // 周期笔记模板（可在 工具/插件/OpenFlow/模板/周期 下直接改）
  const periodTemplates=[['日','day'],['周','week'],['月','month'],['季','quarter'],['年','year']];
  for(const [label,kind] of periodTemplates){
   const path=`工具/插件/OpenFlow/模板/周期/${label}.md`;
   if(!this.app.vault.getAbstractFileByPath(path))await this.unique(path,`# {{title}} ${label}笔记\n\n## 回顾\n\n\n\n## 完成记录\n\n\`\`\`base\nfilters:\n  and:\n    - 'note.完成时间 >= date("{{start}}")'\n    - 'note.完成时间 <= date("{{end}}")'\nviews:\n  - type: table\n    name: 本期完成\n\`\`\`\n`);
  }
  const intro='主页/开始使用.md';
  if(!this.app.vault.getAbstractFileByPath(intro))await this.unique(intro,'# OpenFlow · 测试版\n\n这是基于公开功能资料独立实现的本地插件，不是原版 FLO.W Core。\n\n从侧栏鲸鱼图标打开六页工作面板；命令面板搜索 OpenFlow。\n\n- [[任务总览]] · [[项目总览]] · [[笔记总览]] · [[领域总览]] · [[信息总览]]\n\n修改属性后自动归位；自建子文件夹视为自由区。启动不会批量移动已有笔记。\n\n手机计时和提醒需要 Obsidian 正在运行，系统杀后台时不能保证通知。\n');
  await this.rebuildIndex();
  await this.ensureAreas();
  await this.ensureAiSkills();
  await this.migrateTaskHeadings();
 }
 async ensureAreas(){if(this.p.settings.vaultMode==='adapted')return;for(const a of this.files('Area')){try{await this.repairArea(a.path);}catch(e){this.p?.notify?.('领域关联页补建失败：'+a.name+' · '+(e.message||e));}}}
 async diagnose(repair=false){if(this.p.settings.vaultMode==='adapted'){if(repair)await this.rebuildIndex();return ['OpenFlow 本地检查（不包含笔记标题、路径或账号）','模式：知识库安全适配','启动不创建系统文件','自动归位：'+(this.p.settings.autoRoute?'开启（按状态进子目录）':'关闭'),'任务 / 项目 / 领域：'+['Task','Project','Area'].map(t=>this.files(t).length).join(' / '),'旧行内任务：未迁移','模板、主页 Base 与 AI 协作文件：可选，不自动补建',repair?'已刷新只读索引，未改写笔记':'索引条目：'+this.index.size];}const lines=['OpenFlow 本地检查（不包含笔记标题、路径或账号）'];for(const t of Object.keys(M.OBJECTS)){const exists=!!this.app.vault.getAbstractFileByPath(M.OBJECTS[t]);lines.push(M.OBJECTS[t]+'目录：'+(exists?'正常':'缺失'));}let tplMissing=0;for(const t of Object.keys(M.OBJECTS)){if(!this.app.vault.getAbstractFileByPath(`工具/插件/OpenFlow/模板/默认/${t}.md`))tplMissing++;}lines.push('默认模板：'+(tplMissing?'缺 '+tplMissing+' 个':'正常'));let periodMissing=0;for(const label of ['日','周','月','季','年']){if(!this.app.vault.getAbstractFileByPath(`工具/插件/OpenFlow/模板/周期/${label}.md`))periodMissing++;}lines.push('周期模板：'+(periodMissing?'缺 '+periodMissing+' 个':'正常'));let aiMissing=0;if(!this.app.vault.getAbstractFileByPath(AI.AGENTS_PATH))aiMissing++;for(const sk of AI.SKILLS)if(!this.app.vault.getAbstractFileByPath(AI.skillPath(sk.name)))aiMissing++;if(!this.app.vault.getAbstractFileByPath(AI.CONTRACT_PATH))aiMissing++;lines.push('AI 协作层：'+(aiMissing?'缺 '+aiMissing+' 个文件':'正常，'+AI.SKILLS.length+' 个 skill'));let baseMissing=0;for(const t of Object.keys(M.OBJECTS)){if(!this.app.vault.getAbstractFileByPath(`主页/${M.OBJECTS[t]}总览.base`))baseMissing++;}lines.push('主页 Base：'+(baseMissing?'缺 '+baseMissing+' 个':'正常'));let areaPages=0,areaMissing=0;for(const a of this.files('Area')){for(const label of ['项目','任务','笔记','剪藏']){areaPages++;if(!this.app.vault.getAbstractFileByPath(a.file.parent.path+'/'+a.name+' - 关联'+label+'.md'))areaMissing++;}}lines.push('领域关联页：'+areaPages+' 个中缺 '+areaMissing+' 个','Markdown 索引：'+this.index.size,'自定义路由：'+(this.p.settings.routes||[]).length,'运行模式：离线，无授权服务','同步：由外部同步工具管理，不能在插件内确认其成功状态');if(repair){await this.initializeVault();for(const a of this.files('Area'))await this.repairArea(a.path);lines.push('已补建缺失系统目录、默认/周期模板、Base 与领域关联页，未改已有笔记正文。');}return lines;}
 async exportPoster(){const rows=this.files().filter(x=>x.type);const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="700"><rect width="1000" height="700" fill="#f5f7f6"/><text x="70" y="100" font-size="36" fill="#243b32">OpenFlow · ${M.dayKey().slice(0,7)} 月报</text>${Object.entries(M.OBJECTS).map(([t,label],i)=>`<text x="80" y="${190+i*80}" font-size="30" fill="#3a6653">${label}：${rows.filter(r=>r.type===t).length}</text>`).join('')}</svg>`;const f=await this.unique(`工具/附件/${new Date().getFullYear()}/${M.dayKey()} - 月报.svg`,svg);this.p.notify('已导出本地 SVG 月报（全库当前快照）');return f;}
}
module.exports={Core};
