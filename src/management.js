'use strict';
const {Modal,Platform}=require('obsidian');const M=require('./model');const TM=require('./task-model');const {searchSelect}=require('./ui/search');
const modalForm=require('./ui/modal-form');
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
 openEditor(record){
  this.type=record?.type||this.type;
  this._initialRecord=record||null;
  this.quick=true;
  this.open();
  return this;
 }
 onOpen(){
  require('./theme').themeModal(this,this.p);
  usageLog.track('modal:management');
  if(this._initialRecord)this.editor(this._initialRecord);
  else if(this.quick)this.editor();else this.render();
 }
 onClose(){this.contentEl.empty();this._initialRecord=null;}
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
  const root=this.contentEl;
  const type=record?.type||this.type;this.type=type;
  const raw=record?.rawFm||{};
  const creating=type==='Task'&&!record;
  const form=modalForm.mount(this,{
   title:(record?'编辑':'新建')+(M.OBJECTS[type]||''),
   subtitle:record?.name||'',
   className:'flow-management-editor',
  });
  const title=form.field(root,{
   label:'标题',
   value:record?.name||'',
   placeholder:type==='Project'?'项目叫什么？':'要做什么？',
   inputClass:'flow-management-title-input',
   ariaLabel:'标题',
  });
  title.input.type='text';
  title.input.disabled=!!record;
  if(creating){title.input.placeholder='要做什么？';title.input.enterKeyHint='done';title.input.required=true;}
  const wantStatus=TM.normalizeStatus(type,raw.status||record?.status||this.status||(this.p.settings.vaultMode==='full'?'todo':TM.defaultStatus(type)))||TM.defaultStatus(type);
  const status=form.select(root,{
   label:'状态',
   options:TM.states(type).map(s=>[s,LABELS[s]||s]),
   value:wantStatus,
   ariaLabel:'状态',
  });
  const reward=type==='Task'&&wantStatus!=='done'&&!receiptOf(raw)?form.field(root,{
   label:'完成奖励',
   value:rewardOf(raw)??'',
   placeholder:'不填则无奖励',
   inputMode:'numeric',
   ariaLabel:'完成奖励（积分，可选）',
  }):null;
  let group=root;
  if(creating){
   const path=el(root,'small');path.className='flow-task-path';
   const preview=()=>{path.textContent='保存到：'+(this.p.settings.autoRoute?TM.statusFolder(type,status.select.value,this.p.settings):M.objectFolder(type,this.p.settings));};
   if(this.p.settings.vaultMode==='adapted'){status.select.onchange=preview;preview();}
   group=el(root,'details');group.className='flow-form-advanced flow-task-options';
   el(group,'summary','排期、优先级和所属项目');
  }
  const priority=form.select(group,{
   label:'优先级',
   options:TM.PRIORITIES.map(s=>[s,PRIORITY_LABELS[s]||s]),
   value:raw.priority||'Normal',
   ariaLabel:'优先级',
  });
  let project;
  if(type==='Task'){
   const projectRow=form.row(group,'所属项目',{className:'flow-form-project-row'});
   const wrap=el(projectRow.control,'details');wrap.className='flow-form-picker flow-project-picker';
   const label=el(wrap,'summary','未选择');label.className='flow-form-picker-summary flow-management-label';
   const options=[{value:'',label:'无所属项目'},
    ...this.p.core.files('Project').filter(r=>TM.kind(r.rawFm||{})==='Project').map(r=>({value:'[['+r.path.replace(/\.md$/,'')+']]',label:r.name,hint:'项目'}))];
   if(raw.project&&!options.some(o=>o.value===raw.project))options.push({value:raw.project,label:raw.project+'（原关联）',hint:'原关联'});
   const showProject=o=>{label.textContent=o?.value?o.label:'无所属项目';wrap.open=false;};
   showProject(options.find(o=>o.value===raw.project));
   project=searchSelect(wrap,{options,onChange:(_,o)=>showProject(o),value:raw.project||'',placeholder:'搜索项目名…',emptyText:'还没有项目，可先新建',showCount:false});
  }
  const parseDateField=(value)=>TM.readWhen(value);
  const canonicalKind=TM.kind(raw);
  const startInit=parseDateField(canonicalKind?raw.start_date:raw['计划开始']);
  const endInit=parseDateField(canonicalKind?(type==='Project'?raw.target_date:raw.due_date):raw['计划结束']);
  const start=form.dateTime(group,{
   label:'开始日期',
   dateAriaLabel:'开始日期',
   date:startInit?.date||'',
   time:startInit?.time||'',
   precision:startInit?.precision||'date',
   defaultTime:'09:00',
  });
  const end=form.dateTime(group,{
   label:type==='Task'?'截止日期':'目标日期',
   dateAriaLabel:type==='Task'?'截止日期':'目标日期',
   date:endInit?.date||'',
   time:endInit?.time||'',
   precision:endInit?.precision||'date',
   defaultTime:'18:00',
  });
  const footer=form.footer();
  const editorButton=(label,fn,variant='neutral')=>{
   const b=modalForm.button(label,{variant,onClick:async()=>{if(this.busy)return;this.busy=true;b.disabled=true;try{await fn();}catch(e){this.p.notify(e.message||String(e));}finally{this.busy=false;b.disabled=false;}}});
   footer.actions.appendChild(b);return b;
  };
  editorButton(this.quick?'取消':'返回',()=>this.quick?this.close():this.render());
  if(record)editorButton('打开文件',async()=>{await this.p.openFile(record.file);this.close();});
  const saveBtn=editorButton(creating?'创建任务':'保存',async()=>{
   if(!title.input.value.trim())throw Error('请输入标题');
   const startPick=start.getValue(),endPick=end.getValue();
   const startValue=startPick.date?TM.formatWhen(startPick.date,startPick.time,start.getPrecision()):null;
   const endValue=endPick.date?TM.formatWhen(endPick.date,endPick.time,end.getPrecision()):null;
   const fields=fieldsFor(type,{status:status.select.value,priority:priority.select.value,project:project?project.getValue():'',start:startValue,end:endValue,completed:raw.completed_date,related_projects:raw.related_projects});
   if(reward)fields[POINTS]=points(reward.input.value);
   if(this.p.settings.vaultMode!=='adapted'&&!TM.kind(raw)){
    fields.Status={inbox:'Inbox',todo:'Todo',doing:'Doing',done:'Done',abandon:'Cancel'}[fields.status];delete fields.status;
    for(const [modern,legacy] of Object.entries({start_date:'计划开始',due_date:'计划结束',target_date:'计划结束',completed_date:'完成时间',project:'关联项目',priority:'优先级',related_projects:'关联项目'})){
     if(!Object.hasOwn(fields,modern))continue;
     fields[legacy]=fields[modern];delete fields[modern];
    }
   }
   let file=null;
   if(record){await this.p.core.patch(record.path,fields);file=record.file||this.p.app.vault.getAbstractFileByPath(record.path);}
   else file=await this.p.core.createObject(type,title.input.value.trim(),fields);
   this.p.refreshViews();
   this.close();
   if(creating){
    try{await this.p.openFile(file);}catch(e){this.p.notify('任务已创建，未能打开：'+file.path);return;}
    if(Platform.isMobile||this.p.app.isMobile)this.p.app.workspace.rightSplit?.collapse?.();
    return;
   }
   if(file)await this.p.openFile(file);
   this.p.notify((record?'已保存':'已创建')+(M.OBJECTS[type]||''));
  },'primary');
  if(creating)title.input.focus();
  for(const input of [title.input,start.dateInput,start.timeInput,end.dateInput,end.timeInput,reward&&reward.input].filter(Boolean))input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();saveBtn.click();}});
 }
}
module.exports={ManagementModal,fieldsFor};
