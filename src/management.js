'use strict';
const {Modal,Platform}=require('obsidian');const M=require('./model');const TM=require('./task-model');const {searchSelect}=require('./ui/search');
const usageLog=require('./usage-log');
function el(parent,tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.appendChild(n);return n;}
const {POINTS,receiptOf,points,rewardOf}=require('./rewards');
const LABELS=TM.STATUS_LABELS;
const PRIORITY_LABELS={Urgent:'紧急',High:'高',Normal:'普通',Low:'低'};

function fieldsFor(type,input){
 const status=TM.normalizeStatus(type,input.status||TM.defaultStatus(type));
 const fields={status,priority:input.priority||'Normal',start_date:input.start||null,[type==='Task'?'due_date':'target_date']:input.end||null};
 if(type==='Task')fields.project=input.project||null;else fields.related_projects=input.related_projects||[];
 fields.completed_date=status==='done'?input.completed||M.dayKey():null;
 TM.validate(type,fields);
 return fields;
}

class ManagementModal extends Modal{
 constructor(p,type='Task'){super(p.app);this.p=p;this.type=type==='Project'?'Project':'Task';this.status='';this.busy=false;}
 onOpen(){
  usageLog.track('modal:management');
  if(this.quick)this.editor();else this.render();
 }
 onClose(){this.contentEl.empty();}
 button(root,label,fn){const b=el(root,'button',label);b.type='button';b.onclick=async()=>{if(this.busy)return;this.busy=true;b.disabled=true;try{await fn();}catch(e){this.p.notify(e.message||String(e));}finally{this.busy=false;b.disabled=false;}};return b;}
 render(){
  const root=this.contentEl;root.empty();root.classList.add('flow-management');
  el(root,'h2','任务与项目');
  el(root,'p','Bases 是主视图；这里提供快速收集和编辑操作，不维护第二套列表。');
  this.button(root,'任务总览',()=>this.p.core.openDashboard('Task'));
  this.button(root,'项目总览',()=>this.p.core.openDashboard('Project'));
  this.button(root,'项目日历',()=>this.p.core.openDashboard('Calendar'));
  this.button(root,'新建任务',()=>{this.type='Task';this.editor();});
  this.button(root,'新建项目',()=>{this.type='Project';this.editor();});
  const current=this.p.core.current();
  if(current&&TM.kind(current.rawFm||current.fm))this.button(root,'编辑当前对象',()=>this.editor(current));
 }
 /**
  * 新建/编辑对象。新建时只有标题必填：状态默认收集箱，选了别的状态就会按状态归位；
  * 日期留空也行。保存后直接打开刚建好的笔记（以前保存完只是关窗，什么都没发生）。
  */
 editor(record){
  const root=this.contentEl;root.empty();
  root.classList.add('flow-management');
  const type=record?.type||this.type;this.type=type;
  const raw=record?.rawFm||{};
  el(root,'h2',(record?'编辑':'新建')+(M.OBJECTS[type]||''));
  let group=root;
  const field=(label,tag='input',value='')=>{const wrap=el(group,'label',label);wrap.className='flow-management-field';const n=el(wrap,tag);n.setAttribute('aria-label',label);n.value=value;return n;};
  const title=field('标题','input',record?.name||'');
  title.type='text';
  title.classList.add('flow-management-title-input');
  title.placeholder=type==='Project'?'项目叫什么？':'要做什么？';
  title.disabled=!!record;
  const creating=type==='Task'&&!record;
  if(creating){title.placeholder='要做什么？';title.enterKeyHint='done';title.required=true;}
  const select=(label,options,value)=>{const input=field(label,'select');for(const [v,text]of options){const o=el(input,'option',text);o.value=v;}input.value=value;return input;};
  const wantStatus=TM.normalizeStatus(type,raw.status||record?.status||this.status||(this.p.settings.vaultMode==='full'?'todo':TM.defaultStatus(type)))||TM.defaultStatus(type);
  const status=select('状态',TM.states(type).map(s=>[s,LABELS[s]||s]),wantStatus);
  const reward=type==='Task'&&wantStatus!=='done'&&!receiptOf(raw)?field('完成奖励（积分，可选）','input',rewardOf(raw)??''):null;
  if(reward){reward.inputMode='numeric';reward.placeholder='不填则无奖励';}
  if(creating){
   const path=el(root,'small');path.className='flow-task-path';
   const preview=()=>{path.textContent='保存到：'+(this.p.settings.autoRoute?TM.statusFolder(type,status.value,this.p.settings):M.objectFolder(type,this.p.settings));};
   if(this.p.settings.vaultMode==='adapted'){status.onchange=preview;preview();}
   group=el(root,'details');group.className='flow-task-options';el(group,'summary','排期、优先级和所属项目');
  }
  const priority=select('优先级',TM.PRIORITIES.map(s=>[s,PRIORITY_LABELS[s]||s]),raw.priority||'Normal');
  let project;
  if(type==='Task'){
   const wrap=el(group,'details');wrap.className='flow-management-field flow-project-picker';
   const label=el(wrap,'summary','所属项目');label.className='flow-management-label';
   const options=[{value:'',label:'无所属项目'},
    ...this.p.core.files('Project').filter(r=>TM.kind(r.rawFm||{})==='Project').map(r=>({value:'[['+r.path.replace(/\.md$/,'')+']]',label:r.name,hint:'项目'}))];
   if(raw.project&&!options.some(o=>o.value===raw.project))options.push({value:raw.project,label:raw.project+'（原关联）',hint:'原关联'});
   const showProject=o=>{label.textContent='所属项目：'+(o?.value?o.label:'无');wrap.open=false;};
   showProject(options.find(o=>o.value===raw.project));
   project=searchSelect(wrap,{options,onChange:(_,o)=>showProject(o),value:raw.project||'',placeholder:'搜索项目名…',emptyText:'还没有项目，可先新建',showCount:false});
  }
  const start=field('开始日期','input',String(raw.start_date||'').slice(0,10));
  start.type='date';
  const end=field(type==='Task'?'截止日期':'目标日期','input',String(raw.due_date||raw.target_date||'').slice(0,10));
  end.type='date';
  const footer=el(root,'div');footer.className='flow-management-toolbar';
  this.button(footer,this.quick?'取消':'返回',()=>this.quick?this.close():this.render());
  if(record)this.button(footer,'打开文件',async()=>{await this.p.openFile(record.file);this.close();});
  const saveBtn=this.button(footer,creating?'创建任务':'保存',async()=>{
   if(!title.value.trim())throw Error('请输入标题');
   const fields=fieldsFor(type,{status:status.value,priority:priority.value,project:project?project.getValue():'',start:start.value,end:end.value,completed:raw.completed_date,related_projects:raw.related_projects});
   if(reward)fields[POINTS]=points(reward.value);
   if(this.p.settings.vaultMode!=='adapted'&&!TM.kind(raw)){
    fields.Status={inbox:'Inbox',todo:'Todo',doing:'Doing',done:'Done',abandon:'Cancel'}[fields.status];delete fields.status;
    for(const [modern,legacy] of Object.entries({start_date:'计划开始',due_date:'计划结束',target_date:'计划结束',completed_date:'完成时间',project:'关联项目',priority:'优先级',related_projects:'关联项目'})){
     if(!Object.hasOwn(fields,modern))continue;
     fields[legacy]=fields[modern];delete fields[modern];
    }
   }
   let file=null;
   if(record){await this.p.core.patch(record.path,fields);file=record.file||this.p.app.vault.getAbstractFileByPath(record.path);}
   else file=await this.p.core.createObject(type,title.value.trim(),fields);
   this.p.refreshViews();
   this.close();
   if(creating){
    try{await this.p.openFile(file);}catch(e){this.p.notify('任务已创建，未能打开：'+file.path);return;}
    if(Platform.isMobile||this.p.app.isMobile)this.p.app.workspace.rightSplit?.collapse?.();
    return;
   }
   if(file)await this.p.openFile(file);
   this.p.notify((record?'已保存':'已创建')+(M.OBJECTS[type]||''));
  });
  saveBtn.classList.add('mod-cta');
  if(creating)title.focus();
  for(const input of [title,start,end,reward].filter(Boolean))input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();saveBtn.click();}});
 }
}
module.exports={ManagementModal,fieldsFor};
