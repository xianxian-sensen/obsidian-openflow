'use strict';
const { resolveDark, styleRoot } = require('../theme');
const {ItemView, Modal, moment}=require('obsidian');
const modalForm=require('../ui/modal-form');
const TYPE='openflow-timeline';
const taskPlanCache=new WeakMap();
const dayKey=()=>moment().format('YYYY-MM-DD');
const shift=(day,n)=>{const d=new Date(day+'T12:00:00');d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const hm=min=>`${String(Math.floor(min/60)).padStart(2,'0')}:${String(Math.floor(min%60)).padStart(2,'0')}`;
const {themeVars}=require('../ui/color');
function color(category){let hash=0;for(const ch of category||'未分类')hash=(hash*31+ch.charCodeAt(0))>>>0;return `var(--flow-report-tone-${hash%6+1}, var(--interactive-accent))`;}
function taskPlans(core,day){
 const revision=core?.index?.revision;
 if(core && revision!==undefined){const hit=taskPlanCache.get(core);if(hit?.day===day&&hit.revision===revision)return hit.value;}
 const base=new Date(day+'T00:00:00').getTime(),next=new Date(shift(day,1)+'T00:00:00').getTime();
 const out=[];
 for(const r of core?.files('Task')||[]){
  const fm=r.fm||{},raw=r.rawFm||fm;
  if((r.canonicalStatus||raw.status)==='abandon')continue;
  const s=raw.start_date||fm['计划开始'],e=raw.due_date||fm['计划结束'];
  const readPlan=(v)=>{const m=String(v==null?'':v).trim().match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?)?$/);if(!m)return null;const timed=!!m[2];const t=new Date(m[1]+'T'+(m[2]||'00:00')+':00').getTime();return Number.isFinite(t)?{t,timed}:null;};
  const ps=readPlan(s),pe=readPlan(e);
  if(!ps||!pe||(!ps.timed&&!pe.timed))continue;
  const start=ps.t,end=pe.t+(pe.timed?0:86400000);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end<=base||start>=next)continue;
  const minute=t=>{const d=new Date(t);return d.getHours()*60+d.getMinutes();};
  const clipStart=start<=base?0:minute(start),clipEnd=end>=next?1440:minute(end);
  out.push({kind:'plan',planned:true,taskPath:r.path,text:r.name,category:'任务',sourceDay:day,start:clipStart,end:clipEnd,startMin:clipStart,endMin:clipEnd});
 }
 if(core && revision!==undefined)taskPlanCache.set(core,{day,revision,value:out});
 return out;
}
/** Calendar positions use wall-clock minutes. Actual recorded duration stays separate. */
function eventsForDay(day,sources,run,now=Date.now()){
 const events=[];
 for(const source of sources){
  const offset=source.day===day?0:source.day===shift(day,-1)?-1440:null;if(offset===null)continue;
  for(const entry of source.entries||[]){
   if(entry.kind==='point'||entry.kind==='plan-point') {if(offset===0)events.push({...entry,planned:entry.kind==='plan-point',start:entry.startMin,end:entry.startMin,sourceDay:source.day,point:true});continue;}
   if(entry.kind!=='time'&&entry.kind!=='plan')continue;
   const start=entry.startMin+offset,end=entry.endMin+offset;
   if(end<=0||start>=1440||end<=start)continue;
   events.push({...entry,planned:entry.kind==='plan',start:Math.max(0,start),end:Math.min(1440,end),sourceDay:source.day,clipped:start<0||end>1440});
  }
 }
 const runEnd=Math.min(now,run?.pausedAt || now);
 if(run?.start&&runEnd>run.start){
  const base=moment(day,'YYYY-MM-DD').startOf('day').valueOf(),next=moment(shift(day,1),'YYYY-MM-DD').startOf('day').valueOf();
  if(run.start<next&&runEnd>base){
   const at=ms=>{const m=new Date(ms);return m.getHours()*60+m.getMinutes()+m.getSeconds()/60;};
   const start=run.start<=base?0:at(run.start),end=runEnd>=next?1440:at(runEnd);
   events.push({start,end:Math.max(start+0.1,end),text:run.name,category:run.category||'',sourceDay:moment(run.start).format('YYYY-MM-DD'),running:true});
  }
 }
 return events.sort((a,b)=>a.start-b.start||b.end-a.end);
}
/** Connected overlap groups share a stable column count; short blocks reserve a tap target. */
function layoutEvents(events,scale=1.5){
 const result=[];let group=[],until=-1;
 const flush=()=>{if(!group.length)return;const ends=[];for(const item of group){let col=ends.findIndex(end=>end<=item.start);if(col<0)col=ends.length;ends[col]=item.visualEnd;item.column=col;}for(const item of group)result.push({...item,columns:ends.length});group=[];};
 for(const event of events.slice().sort((a,b)=>a.start-b.start||b.end-a.end)){const item={...event,visualEnd:Math.max(event.end,event.start+32/scale)};if(group.length&&item.start>=until){flush();until=-1;}group.push(item);until=Math.max(until,item.visualEnd);}
 flush();return result;
}
class TimelineView extends ItemView{
 constructor(leaf,river){super(leaf);this.river=river;this.day=dayKey();this.scale=1.5;this.seq=0;this.closed=false;}
 getViewType(){return TYPE;}getDisplayText(){return 'OpenFlow 时间轴';}getIcon(){return 'calendar-clock';}
 async onOpen(){this.closed=false;this.timer=window.setInterval(()=>{if(document.visibilityState!=='hidden'&&(!this.containerEl.isShown||this.containerEl.isShown()))this.render(false).catch(e=>console.error('[OpenFlow timeline]',e));},60000);this.registerInterval(this.timer);await this.render(true);}
 async onClose(){this.closed=true;this.seq++;if(this.timer)window.clearInterval(this.timer);this.timer=null;this.contentEl.empty();}
 async render(scrollToEvent=false){
  const seq=++this.seq,day=this.day,river=this.river;
  const sources=await Promise.all([shift(day,-1),day].map(async key=>({day:key,...await river.readDay(key)})));
  if(this.closed||seq!==this.seq)return;
  const tasks=taskPlans(river.p?.core,day);
  const themeId=river.p?.settings?.themeId||'mint',dark=resolveDark(river.p);
  const run=river.settings.running;
   const themeDay=river.settings.themeDays?.[day] || null;
  const activeDay=day===dayKey();
  const minute=activeDay||run?Math.floor(Date.now()/60000):0;
  const same=this.snapshot && this.snapshot.day===day && this.snapshot.scale===this.scale && this.snapshot.compare===!!river.settings.timelineCompare && this.snapshot.themeDay===themeDay && this.snapshot.themeId===themeId && this.snapshot.dark===dark && this.snapshot.minute===minute && this.snapshot.tasks===tasks && this.snapshot.run===run && sources.every((s,i)=>s.entries===this.snapshot.entries[i]);
  if(same && this.contentEl.firstChild && !scrollToEvent)return;
  const snapshot={day,scale:this.scale,compare:!!river.settings.timelineCompare,themeDay,themeId,dark,minute,tasks,run,entries:sources.map(s=>s.entries)};
  const all=[...eventsForDay(day,sources,run),...tasks];
  const compare=!!river.settings.timelineCompare;
  const actual=all.filter(e=>!e.planned),plans=all.filter(e=>e.planned);
  const events=compare?all:actual;
  const layout=(compare?[...layoutEvents(plans,this.scale),...layoutEvents(actual,this.scale)]:layoutEvents(actual,this.scale));
  const oldScroll=this.contentEl.querySelector('.flow-timeline-scroll')?.scrollTop||0;
  this.contentEl.empty();this.contentEl.addClass('flow-timeline');styleRoot(this.contentEl,river.p,{dark});
  const vars=themeVars(river.p?.settings?.themeId||'mint',{dark,document}).vars;
  for(const [key,value]of Object.entries(vars))this.contentEl.style.setProperty(key,value);
  const header=this.contentEl.createDiv({cls:'flow-timeline-header'});
  const top=header.createDiv({cls:'flow-timeline-nav'});
  const button=(text,label,fn)=>{const b=top.createEl('button',{text,attr:{'aria-label':label}});b.onclick=fn;return b;};
  button('‹','前一天',()=>this.navigate(shift(this.day,-1)));
  const date=top.createEl('input',{type:'date',attr:{'aria-label':'时间轴日期'}});date.value=day;
  date.onchange=()=>{if(/^\d{4}-\d{2}-\d{2}$/.test(date.value)&&moment(date.value,'YYYY-MM-DD',true).isValid())this.navigate(date.value);};
  button('›','后一天',()=>this.navigate(shift(this.day,1)));
  button('今天','回到今天',()=>this.navigate(dayKey()));
  button('日记','打开所选日期日记',()=>river.openDayNote(day,river.app));
  const comparison=button(compare?'计划｜实际 ✓':'计划｜实际','切换双列对比',async()=>{river.settings.timelineCompare=!compare;await river.saveSettings();await this.render(false);});comparison.setAttribute('aria-pressed',String(compare));
  button('＋计划','添加计划',()=>this.addPlan());
  const zoom=top.createEl('select',{attr:{'aria-label':'时间轴缩放'}});
  for(const [value,label]of [[1,'紧凑'],[1.5,'标准'],[2.5,'放大']])zoom.createEl('option',{value:String(value),text:label});zoom.value=String(this.scale);zoom.onchange=()=>{this.scale=Number(zoom.value);this.render(true);};
  const week=header.createDiv({cls:'flow-timeline-week'});
  const weekday=(new Date(day+'T12:00:00').getDay()+6)%7;
  for(let i=0;i<7;i++){
   const key=shift(day,i-weekday),b=week.createEl('button',{cls:(key===day?'is-selected ':'')+(key===dayKey()?'is-today':''),attr:{'aria-label':key}});
   b.createSpan({text:['一','二','三','四','五','六','日'][i]});b.createEl('strong',{text:String(Number(key.slice(-2)))});b.onclick=()=>this.navigate(key);
  }
  const summary=header.createDiv({cls:'flow-timeline-summary',text:`${moment(day,'YYYY-MM-DD').format('dddd')} · ${events.filter(e=>!e.point).length} 个时间块 · ${events.filter(e=>e.point).length} 个时间点`});
   const themeButton=top.createEl('button',{text:themeDay?'编辑主题日':'设置主题日',attr:{'aria-label':'设置主题日'}});themeButton.onclick=()=>this.editThemeDay(themeDay);
  if(themeDay){const banner=this.contentEl.createDiv({cls:'flow-timeline-theme-day',attr:{role:'button',tabindex:'0','aria-label':'编辑主题日'}});banner.createSpan({cls:'flow-timeline-theme-icon',text:'✦'});const copy=banner.createDiv({cls:'flow-timeline-theme-copy'});copy.createEl('strong',{text:themeDay.title||'主题日'});if(themeDay.note)copy.createEl('span',{text:themeDay.note});banner.onclick=()=>this.editThemeDay(themeDay);banner.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.editThemeDay(themeDay);}};}
   if(compare){const labels=this.contentEl.createDiv({cls:'flow-timeline-lanes'});labels.createSpan({text:'计划 · 日记 / 任务'});labels.createSpan({text:'实际 · 河流记录'});}
  const scroll=this.contentEl.createDiv({cls:'flow-timeline-scroll'});
  const canvas=scroll.createDiv({cls:'flow-timeline-canvas'});canvas.style.height=`${1440*this.scale+40}px`;
  for(let hour=0;hour<=24;hour++){
   const row=canvas.createDiv({cls:'flow-timeline-hour'});row.style.top=`${hour*60*this.scale}px`;row.createSpan({text:`${String(hour).padStart(2,'0')}:00`});
   if(hour<24){const half=canvas.createDiv({cls:'flow-timeline-half'});half.style.top=`${(hour*60+30)*this.scale}px`;}
  }
  if(compare){const divider=canvas.createDiv({cls:'flow-timeline-divider'});divider.style.height=`${1440*this.scale}px`;}
  for(const event of layout){
   const b=canvas.createEl('button',{cls:'flow-timeline-event'+(event.point?' is-point':'')+(event.running?' is-running':'')+(event.planned?' is-plan':'')});
   b.style.top=`${event.start*this.scale}px`;b.style.height=`${Math.max(32,(event.end-event.start)*this.scale)}px`;
   const lanes=compare?2:1,lane=compare&&!event.planned?1:0;
   b.style.left=`calc(54px + (100% - 62px) * ${(lane+event.column/event.columns)/lanes})`;
   b.style.width=`calc((100% - 62px) / ${event.columns*lanes} - 4px)`;b.style.setProperty('--timeline-event-color',color(event.category));
   b.createDiv({cls:'flow-timeline-event-name',text:(event.point?'◆ ':'')+event.text});
   b.createDiv({cls:'flow-timeline-event-meta',text:`${hm(event.start)}${event.point?'':`–${hm(event.end)}`} · ${event.taskPath?'任务':event.planned?'日记计划':event.category||'未分类'}${event.running?' · 计时中':''}`});
   b.setAttribute('aria-label',`${event.text} ${hm(event.start)} ${event.category||'未分类'}`);
   b.onclick=()=>this.showEvent(event);
  }
  if(day===dayKey()){
   const now=new Date(),minute=now.getHours()*60+now.getMinutes();
   const line=canvas.createDiv({cls:'flow-timeline-now'});line.style.top=`${minute*this.scale}px`;line.createSpan({text:hm(minute)});
  }
  if(!events.length)header.createDiv({cls:'flow-timeline-empty',text:'这天还没有河流记录，可以打开日记查看，或切换日期。'});
  const target=day===dayKey()?new Date().getHours()*60+new Date().getMinutes():events[0]?.start||480;
  scroll.scrollTop=scrollToEvent?Math.max(0,target*this.scale-100):oldScroll;
  this.snapshot=snapshot;
 }
 navigate(day){this.day=day;return this.render(true);}
  editThemeDay(existing){
   const modal=new Modal(this.river.app);
   const form=modalForm.mount(modal,{title:existing?'编辑主题日':'设置主题日',modalClass:'flow-form-compact-host'});
   const title=form.field(form.root,{label:'主题日名称',placeholder:'例如：厦门旅行日',ariaLabel:'主题日名称',value:existing?.title||''}).input;
   const noteRow=form.row(form.root,'备注');
   const note=document.createElement('textarea');note.className='flow-form-input flow-form-textarea';note.setAttribute('aria-label','主题日备注');note.placeholder='可选：今天想记住什么';note.value=existing?.note||'';noteRow.control.appendChild(note);
   const footer=form.footer();
   if(existing)footer.addButton('清除',{variant:'danger',onClick:async()=>{delete this.river.settings.themeDays[this.day];await this.river.saveSettings();modal.close();await this.render(false);}});
   footer.addButton('取消',{variant:'neutral',onClick:()=>modal.close()});
   footer.addButton('保存主题日',{variant:'primary',onClick:async()=>{const value=title.value.trim();if(!value){title.focus();return;}this.river.settings.themeDays=this.river.settings.themeDays||{};this.river.settings.themeDays[this.day]={title:value,note:note.value.trim()};await this.river.saveSettings();modal.close();await this.render(false);}});
   modal.open();
  }
  addPlan(){
   const modal=new Modal(this.river.app);
   const form=modalForm.mount(modal,{title:'添加日记计划',modalClass:'flow-form-compact-host'});
   const date=form.field(form.root,{label:'日期',type:'date',value:this.day,ariaLabel:'计划日期'}).input;
   const start=form.field(form.root,{label:'开始时间',type:'time',value:'09:00',ariaLabel:'计划开始'}).input;
   const end=form.field(form.root,{label:'结束时间',type:'time',value:'10:00',ariaLabel:'计划结束'}).input;
   const text=form.field(form.root,{label:'计划内容',placeholder:'计划做什么',ariaLabel:'计划内容'}).input;
   const category=form.select(form.root,{label:'分类',ariaLabel:'计划分类',options:[['','未分类'],...(this.river.settings.categories||[]).map(c=>[c,c])],value:''}).select;
   form.hint(form.root,'写入所选日期日记的河流小节，不带 @，不会算作实际记录。');
   const message=form.error(form.root);
   const footer=form.footer();
   footer.addButton('取消',{variant:'neutral',onClick:()=>modal.close()});
   const save=footer.addButton('保存计划',{variant:'primary',onClick:async()=>{
    if(save.disabled)return;save.disabled=true;
    try{await this.river.addPlan(date.value,start.value,end.value,text.value,category.value);modal.close();await this.render(false);}
    catch(e){message.setText(e.message||String(e));}finally{save.disabled=false;}
   }});
   modal.open();
  }
  showEvent(event){
   const modal=new Modal(this.river.app);
   const form=modalForm.mount(modal,{title:event.planned?'计划':event.point?'时间点':'河流时间块',subtitle:`${event.sourceDay} · ${event.category||'未分类'}`,modalClass:'flow-form-compact-host'});
   form.root.createDiv({cls:'flow-form-static flow-timeline-event-summary',text:event.text});
   form.root.createEl('p',{cls:'flow-form-hint',text:event.running?'正在计时':event.point?hm(event.startMin):`${hm(event.startMin)}–${hm(event.endMin%1440)}${event.durMin!=null?` · 记录时长 ${event.durMin} 分钟`:''}`});
   const footer=form.footer();
   footer.addButton('关闭',{variant:'neutral',onClick:()=>modal.close()});
   footer.addButton(event.running?'打开河流计时':'打开来源日记',{variant:'primary',onClick:()=>{modal.close();if(event.running)this.river.openPanel();else if(event.taskPath)this.river.app.workspace.openLinkText(event.taskPath,'',false);else this.river.openDayNote(event.sourceDay,this.river.app);}});
   modal.open();
  }
}
async function openTimeline(river){let leaf=river.app.workspace.getLeavesOfType(TYPE)[0];if(!leaf){leaf=river.app.workspace.getLeaf('tab');await leaf.setViewState({type:TYPE,active:true});}await river.app.workspace.revealLeaf(leaf);return leaf;}
module.exports={TYPE,TimelineView,openTimeline,eventsForDay,layoutEvents,color,taskPlans};
