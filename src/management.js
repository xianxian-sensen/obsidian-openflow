'use strict';
const {Modal}=require('obsidian');const M=require('./model');const TM=require('./task-model');const {searchSelect}=require('./ui/search');
function el(parent,tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;parent.appendChild(n);return n;}
const LABELS=TM.STATUS_LABELS;
function fieldsFor(type,input){const status=TM.normalizeStatus(type,input.status||TM.defaultStatus(type));const fields={status,priority:input.priority||'Normal',start_date:input.start||null,[type==='Task'?'due_date':'target_date']:input.end||null};if(type==='Task')fields.project=input.project||null;else fields.related_projects=input.related_projects||[];fields.completed_date=status==='done'?input.completed||M.dayKey():null;TM.validate(type,fields);return fields;}
class ManagementModal extends Modal{
 constructor(p,type='Task'){super(p.app);this.p=p;this.type=type==='Project'?'Project':'Task';this.busy=false;}
 onOpen(){this.render();}onClose(){this.contentEl.empty();}
 button(root,label,fn){const b=el(root,'button',label);b.type='button';b.onclick=async()=>{if(this.busy)return;this.busy=true;b.disabled=true;try{await fn();}catch(e){this.p.notify(e.message||String(e));}finally{this.busy=false;b.disabled=false;}};return b;}
 render(){const root=this.contentEl;root.empty();root.classList.add('flow-management');el(root,'h2','任务与项目');el(root,'p','Bases 是主视图；这里提供快速收集和编辑操作，不维护第二套列表。');this.button(root,'任务总览',()=>this.p.core.openDashboard('Task'));this.button(root,'项目总览',()=>this.p.core.openDashboard('Project'));this.button(root,'项目日历',()=>this.p.core.openDashboard('Calendar'));this.button(root,'新建任务',()=>{this.type='Task';this.editor();});this.button(root,'新建项目',()=>{this.type='Project';this.editor();});const current=this.p.core.current();if(current&&TM.kind(current.rawFm||current.fm))this.button(root,'编辑当前对象',()=>this.editor(current));}
 editor(record){const root=this.contentEl;root.empty();const type=record?.type||this.type;this.type=type;const raw=record?.rawFm||{};el(root,'h2',(record?'编辑':'新建')+M.OBJECTS[type]);const field=(label,tag='input',value='')=>{const wrap=el(root,'label',label);wrap.className='flow-management-field';const n=el(wrap,tag);n.setAttribute('aria-label',label);n.value=value;return n;};const title=field('标题','input',record?.name||'');title.disabled=!!record;
 const select=(label,options,value)=>{const input=field(label,'select');for(const [v,text]of options){const o=el(input,'option',text);o.value=v;}input.value=value;return input;};
 const priority=select('优先级',TM.PRIORITIES.map(s=>[s,({Urgent:'紧急',High:'高',Normal:'普通',Low:'低'})[s]]),raw.priority||'Normal');
 let project;if(type==='Task'){
  const wrap=el(root,'div');wrap.className='flow-management-field';
  const label=el(wrap,'span','所属项目');label.className='flow-management-label';
  const options=[{value:'',label:'无所属项目'},
   ...this.p.core.files('Project').filter(r=>TM.kind(r.rawFm||{})==='Project').map(r=>({value:'[['+r.path.replace(/\.md$/,'')+']]',label:r.name,hint:'项目'}))];
  if(raw.project&&!options.some(o=>o.value===raw.project))options.push({value:raw.project,label:raw.project+'（原关联）',hint:'原关联'});
  project=searchSelect(wrap,{options,value:raw.project||'',placeholder:'搜索项目名…',emptyText:'还没有项目，可先新建',showCount:false});
 }
 // A new task needs only title/project/priority. Planning belongs to clarification.
 let status,start,end;if(record||type==='Project'){status=select('状态',TM.states(type).map(s=>[s,LABELS[s]||s]),raw.status||(type==='Project'?'Active':'Inbox'));start=field('开始日期','input',String(raw.start_date||'').slice(0,10));start.type='date';end=field(type==='Task'?'截止日期':'目标日期','input',String(raw.due_date||raw.target_date||'').slice(0,10));end.type='date';}
 if(!record&&type==='Task')el(root,'p','默认进入收集箱 inbox，之后再澄清和排期。');
 this.button(root,'返回',()=>this.render());if(record)this.button(root,'打开文件',async()=>{await this.p.openFile(record.file);this.close();});
 this.button(root,'保存',async()=>{if(!title.value.trim())throw Error('请输入标题');const fields=fieldsFor(type,{status:status?.value,priority:priority.value,project:project?project.getValue():'',start:start?.value,end:end?.value,completed:raw.completed_date,related_projects:raw.related_projects});if(record)await this.p.core.patch(record.path,fields);else await this.p.core.createObject(type,title.value,fields);this.p.refreshViews();this.p.notify('已保存'+M.OBJECTS[type]);this.close();});
 }
}
module.exports={ManagementModal,fieldsFor};
