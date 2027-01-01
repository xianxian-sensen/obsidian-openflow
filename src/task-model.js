'use strict';
// Task Management 2.0: disk schema is canonical; legacy fields are view-only.
const M=require('./model');
const TASK_STATUSES=['inbox','todo','doing','done','abandon'];
const PROJECT_STATUSES=['todo','doing','done','abandon'];
const PRIORITIES=['Urgent','High','Normal','Low'];
const STATUS_LABELS={inbox:'收集箱',todo:'待办',doing:'进行中',done:'已完成',abandon:'已放弃'};
const LEGACY_TO_NEW={Status:'status',创建时间:'created',计划开始:'start_date',计划结束:'due_date',完成时间:'completed_date',优先级:'priority',关联项目:'project',关联领域:'area'};
// 旧写法（含 1.0 的 Doing/Todo/Waiting/Cancel 与上一版的 Inbox/Deferred/Active）统一收口到新状态。
const STATUS_ALIASES={
 inbox:'inbox',todo:'todo',doing:'doing',done:'done',abandon:'abandon',
 Inbox:'inbox',Todo:'todo',Doing:'doing',Done:'done',Abandon:'abandon',Abandoned:'abandon',
 Deferred:'todo',Waiting:'todo',Active:'doing','On Hold':'todo',Completed:'done',
 Cancelled:'abandon',Cancel:'abandon',Archived:'done',Paused:'todo',
};
function kind(fm){return fm&&fm.type==='task'?'Task':fm&&fm.type==='project'?'Project':null;}
function states(type){return type==='Project'?PROJECT_STATUSES:TASK_STATUSES;}
function defaultStatus(type){return type==='Project'?'todo':'inbox';}
// 适配模式的对象目录：收集箱留在对象根目录，其它状态各一个子目录（沿用 1.0 的中文目录名）。
const STATUS_FOLDERS={todo:'待处理',doing:'进行中',done:'已完成',abandon:'已取消'};
function statusFolder(type,status,settings={}){
 const base=M.objectFolder(type,settings);
 const sub=STATUS_FOLDERS[normalizeStatus(type,status)||defaultStatus(type)];
 return sub?base+'/'+sub:base;
}
/** 把任意历史写法收成小写规范状态；空值返回 ''。 */
function normalizeStatus(type,value){
 if(value===undefined||value===null||value==='')return '';
 const raw=String(value).trim();
 const hit=STATUS_ALIASES[raw]||STATUS_ALIASES[raw.toLowerCase()];
 if(hit)return hit;
 if(states(type).includes(raw))return raw;
 return raw;
}
function statusFor(type,status){return normalizeStatus(type,status);}
const MINUTE_RE=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
/** 解析日期属性：纯日期保留 date 精度，带 T 时分识别为 minute 精度。 */
function parseWhen(value){
 if(!value)return null;
 const s=String(value);
 if(M.isDayKey(s))return {date:s,time:'',precision:'date'};
 const m=s.match(/^(\d{4}-\d{2}-\d{2})T((?:[01]\d|2[0-3]):[0-5]\d)$/);
 if(m&&M.isDayKey(m[1]))return {date:m[1],time:m[2],precision:'minute'};
 throw Error('日期无效');
}
function isMinuteTime(time){return typeof time==='string'&&MINUTE_RE.test(time);}
/** 按精度组装属性值；minute 精度必须给出合法时分。 */
function formatWhen(dateKey,time='',precision='date'){
 if(!M.isDayKey(dateKey))throw Error('日期无效');
 if(precision==='date')return dateKey;
 if(precision!=='minute')throw Error('日期无效');
 if(!isMinuteTime(time))throw Error('时间无效');
 return dateKey+'T'+time;
}
/** 宽容读取旧数据：空格分隔、带秒的日期时间归一到分钟精度；只用于读，不用于落盘校验。 */
function readWhen(value){
 if(value===undefined||value===null||value==='')return null;
 const s=String(value).trim();
 const m=s.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2})?)?$/);
 if(!m)return null;
 try{return parseWhen(m[2]!==undefined?`${m[1]}T${m[2]}:${m[3]}`:m[1]);}catch{return null;}
}
/** 把日期属性换算成本地时间戳：纯日期按当天 00:00，时分精度按具体分钟。 */
function localTimestamp(value){
 if(typeof value==='number')return Number.isFinite(value)?value:NaN;
 if(value instanceof Date)return Number.isNaN(value.getTime())?NaN:value.getTime();
 const parsed=readWhen(value);if(!parsed)return NaN;
 const [y,m,d]=parsed.date.split('-').map(Number);
 const [hh,mm]=parsed.precision==='minute'?parsed.time.split(':').map(Number):[0,0];
 return new Date(y,m-1,d,hh,mm).getTime();
}
/** 仅切精度：保留日期；切到 minute 优先复用旧时间，否则用调用方给的默认时间。 */
function changePrecision(value,precision,fallbackTime='00:00'){
 const parsed=parseWhen(value);
 if(!parsed)return '';
 if(precision==='date')return parsed.date;
 if(precision!=='minute')throw Error('日期精度无效');
 return formatWhen(parsed.date,parsed.time||fallbackTime,'minute');
}
/** 比较两个日期属性是否越过先后：混合精度同日按允许处理，纯日期覆盖整天。 */
function compareWhen(start,end){
 const a=parseWhen(start),b=parseWhen(end);
 if(!a||!b)return 0;
 if(a.date!==b.date)return a.date<b.date?-1:1;
 if(a.precision==='minute'&&b.precision==='minute'&&a.time!==b.time)return a.time<b.time?-1:1;
 return 0;
}
function date(value){const parsed=parseWhen(value);return parsed?String(value):'';}
function canonicalFields(type,fields){const out={};for(const [key,value]of Object.entries(fields)){let k=LEGACY_TO_NEW[key]||key;if(type==='Project'&&k==='due_date')k='target_date';let v=value;if(k==='status')v=normalizeStatus(type,v);if(k==='project'){if(Array.isArray(v)){if(v.length>1)throw Error('一个任务只能有一个所属项目');v=v[0]||null;}}if(k==='FLO.W')continue;out[k]=v;}return out;}
function validate(type,fields){if(fields.status&&!states(type).includes(fields.status))throw Error('状态不适用于此对象');if(fields.priority&&!PRIORITIES.includes(fields.priority))throw Error('优先级无效');for(const k of ['created','start_date','due_date','target_date','completed_date'])if(fields[k])date(fields[k]);const end=fields.due_date||fields.target_date;if(fields.start_date&&end&&compareWhen(fields.start_date,end)>0)throw Error('结束日期不能早于开始日期');if(fields.project&&typeof fields.project!=='string')throw Error('所属项目必须是单个内链');}
function create(type,title,fields={},body=''){
 const fm={type:type.toLowerCase(),status:defaultStatus(type),created:M.dayKey(),start_date:null,...(type==='Task'?{due_date:null,project:null}:{target_date:null,related_projects:[]}),completed_date:null,priority:'Normal',area:null,...canonicalFields(type,fields)};
 validate(type,fm);if(fm.status==='done'&&!fm.completed_date)fm.completed_date=M.dayKey();
 const content=body|| (type==='Task'?`# ${title}\n\n#### 完成标准\n\n#### 执行记录\n`:`# ${title}\n\n## 1. 目标\n\n## 2. 预期成果\n\n## 3. 项目任务\n\n\`\`\`base\nfilters:\n  and:\n    - 'note.type == "task"'\n    - 'note.project == this.file.asLink()'\nviews:\n  - type: table\n    name: 关联任务\n    order:\n      - file.name\n      - status\n      - priority\n      - start_date\n      - due_date\n\`\`\`\n\n## 4. 下一步行动\n\n## 5. 项目资料\n\n## 6. 项目复盘\n\n### 成果\n\n### 问题\n\n### 经验\n`);
 return {fm,body:content};
}
/** 旧报表只看懂 1.0 的 Status 文案，这里按映射给出显示值，不改盘上数据。 */
function viewFields(fm){const type=kind(fm);if(!type)return fm;
 const status=normalizeStatus(type,fm.status);
 const map=type==='Project'?{todo:'Todo',doing:'Doing',done:'Done',abandon:'Cancel'}:{inbox:'Todo',todo:'Todo',doing:'Doing',done:'Done',abandon:'Cancel'};
 return {...fm,'FLO.W':[type],Status:map[status]||status,'创建时间':fm.created,'计划开始':fm.start_date,'计划结束':fm.due_date||fm.target_date,'完成时间':fm.completed_date,'优先级':fm.priority,'关联领域':fm.area??fm['关联领域']??[],'关联项目':fm.project?[fm.project]:[]};}
/** 迁移：把盘上旧状态写法换成新状态，返回需要写入的值（没变化时返回 null）。 */
function migrateStatus(type,value){const next=normalizeStatus(type,value);if(!next||next===value)return null;return states(type).includes(next)?next:defaultStatus(type);}
module.exports={TASK_STATUSES,PROJECT_STATUSES,PRIORITIES,STATUS_LABELS,STATUS_FOLDERS,kind,states,defaultStatus,normalizeStatus,statusFor,statusFolder,canonicalFields,validate,create,viewFields,parseWhen,readWhen,formatWhen,changePrecision,compareWhen,localTimestamp,date,migrateStatus};
