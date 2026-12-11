'use strict';
const OBJECTS={Note:'笔记',Task:'任务',Project:'项目',Area:'领域',Info:'信息'};
const NOTE_TYPES=['Log','Ask','Exp','How','Idea','Ref'];
const DEFAULT_SETTINGS={accent:'#86c5a8',autoRoute:true,dailyFolder:'笔记/Log',captureDays:365,focusMinutes:25,writeHabits:true,titlePrefix:true,recentLimit:50,wordExclude:['工具/'],birthday:'',lifeExpectancy:90,retirementAge:65,startupPanel:true,routes:[],quickActions:['complete','theme','copy-path','unfold','fold','schedule','clean-properties','accent','copy-link']};
const DEFAULT_DATA={captures:[],habits:[],checks:{},focusSessions:[],timer:null,favorites:[],favoriteGroups:['默认'],recent:[],drafts:[],goals:{},sprint:null,wordDaily:{},countdowns:[],activity:{},reminders:{},notified:{}};
const pad=n=>String(n).padStart(2,'0');
function dayKey(d=new Date()){if(typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d))return d; d=new Date(d);return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
function localStamp(d=new Date()){d=new Date(d);return `${dayKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;}
function countWords(text=''){text=text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/,'');return (text.match(/[\u3400-\u9fff\uf900-\ufaff]/g)||[]).length+(text.replace(/[\u3400-\u9fff\uf900-\ufaff]/g,' ').match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)||[]).length;}
const one=v=>Array.isArray(v)?v[0]:v;
function defaultRoutes(){const r=[];for(const t of ['Task','Project','Info'])for(const [value,sub] of [['Doing',''],['Todo','待处理'],['Done','已完成'],['Waiting','等待中'],['Cancel','已取消']])r.push({type:t,field:'Status',value,folder:OBJECTS[t]+(sub?'/'+sub:'')});for(const value of NOTE_TYPES)r.push({type:'Note',field:'笔记类型',value,folder:'笔记/'+value});return r;}
function routes(settings={}){return [...(settings.routes||[]),...defaultRoutes()].filter((r,i,a)=>a.findIndex(x=>x.type===r.type&&x.value===r.value)===i);}
function routeFor(fm,settings={}){const type=one(fm['FLO.W']);if(type==='Area')return null;const field=type==='Note'?'笔记类型':'Status';return routes(settings).find(r=>r.type===type&&r.value===one(fm[field]))?.folder||null;}
function inferRoute(path,settings={}){const folder=path.slice(0,path.lastIndexOf('/'));const r=routes(settings).find(r=>r.folder===folder);if(!r)return null;return {'FLO.W':[r.type],[r.field]:r.value};}
function streak(checks,id,today=dayKey()){const d=new Date(today+'T12:00:00');if(!checks[id+'|'+dayKey(d)]?.checked)d.setDate(d.getDate()-1);let n=0;while(checks[id+'|'+dayKey(d)]?.checked){n++;d.setDate(d.getDate()-1);}return n;}
function countdownDays(item,today=dayKey()){const d=new Date(today+'T12:00:00'),target=new Date(item.date+'T12:00:00');if(item.yearly){target.setFullYear(d.getFullYear());if(target<d)target.setFullYear(d.getFullYear()+1);}return Math.round((target-d)/86400000);}
function periodBounds(kind,date=new Date()){const d=new Date(date),start=new Date(d),end=new Date(d);start.setHours(0,0,0,0);end.setHours(23,59,59,999);if(kind==='week'){start.setDate(d.getDate()-((d.getDay()+6)%7));end.setTime(start.getTime());end.setDate(start.getDate()+6);end.setHours(23,59,59,999);}if(kind==='month'){start.setDate(1);end.setMonth(d.getMonth()+1,0);}if(kind==='quarter'){start.setMonth(Math.floor(d.getMonth()/3)*3,1);end.setMonth(start.getMonth()+3,0);}if(kind==='year'){start.setMonth(0,1);end.setMonth(11,31);}return {start,end};}
function safeTitle(s){s=String(s||'未命名').trim().replace(/[\\/:*?"<>|\[\]#^\r\n]/g,'-').replace(/\.+$/,'').slice(0,150);if(!s||s==='.'||s==='..')throw Error('请输入有效标题');return s;}
module.exports={OBJECTS,NOTE_TYPES,DEFAULT_SETTINGS,DEFAULT_DATA,dayKey,localStamp,countWords,routeFor,inferRoute,streak,countdownDays,periodBounds,defaultRoutes,routes,safeTitle,one};
