'use strict';
const {TFile,TFolder}=require('obsidian');
const AI=require('./ai-skills');
const R=require('./rewards');
const labels={ok:'正常',warn:'需处理',off:'未启用',unknown:'未能检查'};
function inventory(core){
 const specs=core.systemFilePlan();
 const add=(path,content)=>specs.push({path,content,group:'AI 协作文件'});
 add(AI.AGENTS_PATH,AI.agentsMd());
 for(const skill of AI.SKILLS)add(AI.skillPath(skill.name),AI.skillMd(skill));
 add(AI.CONTRACT_PATH,AI.contractJson(core.p.settings));
 if(core.indexHealth==='ready')for(const area of core.files('Area'))specs.push(...core.areaPageSpecs(area.file));
 const unique=new Map();
 for(const spec of specs){if(typeof spec.path!=='string')continue;const parts=spec.path.split('/');if(parts.some(p=>!p||p==='.'||p==='..'||p.startsWith('.')||p.includes('\\'))||core.excluded(spec.path))continue;unique.set(spec.path,spec);}
 return [...unique.values()];
}
function status(core,spec){
 const get=p=>core.app.vault.getAbstractFileByPath(p);
 const item=get(spec.path);
 if(item)return item instanceof (spec.folder?TFolder:TFile)?'ok':'blocked';
 const parts=spec.path.split('/');parts.pop();
 while(parts.length){const parent=get(parts.join('/'));if(parent&&!(parent instanceof TFolder))return 'blocked';parts.pop();}
 return 'missing';
}
function preview(core){
 const counts={};
 if(core.p.settings.vaultMode==='adapted')return counts;
 for(const spec of inventory(core)){const row=counts[spec.group]??={missing:0,blocked:0};const state=status(core,spec);if(state!=='ok')row[state]++;}
 return counts;
}
async function repair(core){
 const result={created:0,failed:0,blocked:0};
 if(core.p.settings.vaultMode==='adapted')return result;
 for(const spec of inventory(core)){
  const state=status(core,spec);if(state==='ok')continue;if(state==='blocked'){result.blocked++;continue;}
  try{
   if(spec.folder)await core.folder(spec.path);
   else{
     await core.folder(spec.path.slice(0,spec.path.lastIndexOf('/')));
     const current=status(core,spec);
     if(current==='blocked'){result.blocked++;continue;}
     if(current==='ok')continue;
     await core.app.vault.create(spec.path,spec.content);
    }
   result.created++;
  }catch(_){result.failed++;}
 }
 return result;
}
function report(core){
 const groups={};const adapted=core.p.settings.vaultMode==='adapted';const ready=core.indexHealth==='ready';
 const add=(group,title,state,detail)=> (groups[group]??=[]).push({title,state,detail});
 const index='索引与任务', files='模板与系统文件', shop='商店';
 add(index,'Markdown 索引',ready?'ok':'unknown',ready?String(core.index.size):({running:'正在重建',failed:'上次重建失败，可重试'}[core.indexHealth]||'尚未完成初次索引'));
 const ledger=core.p.data?.rewards?.ledger??[];const seen=new Set(),taskKeys=new Set();let bad=0,balance=0;
 if(!Array.isArray(ledger))bad++;
 else for(const row of ledger){
  if(!row||typeof row.id!=='string'||!row.id.trim()||seen.has(row.id)||!['task','redeem','draw','deduct'].includes(row.kind)||!Number.isSafeInteger(row.delta)||(row.kind==='task'?row.delta<=0:row.delta>=0)||!Number.isFinite(row.at)){bad++;continue;}
  seen.add(row.id);balance+=row.delta;
  if(row.kind==='task'){const key=row.taskId||row.id;if(taskKeys.has(key))bad++;taskKeys.add(key);}
 }
 if(ready){
  const all=core.files();const tasks=all.filter(r=>r.type==='Task');const ids=new Set();let duplicate=0,missing=0,invalid=0,pending=0;
  for(const rec of tasks){const fm=rec.rawFm||{};const id=fm[R.TASK_ID];if(typeof id!=='string'||!id.trim())missing++;else if(ids.has(id))duplicate++;else ids.add(id);const reward=R.rewardOf(fm);if(reward!=null&&reward!==0&&!R.validPoints(reward))invalid++;const receipt=R.receiptOf(fm);if(receipt&&!seen.has(receipt.id)&&!taskKeys.has(receipt.taskId))pending++;}
  add(index,'任务 / 项目 / 领域','ok',[tasks.length,...['Project','Area'].map(type=>all.filter(r=>r.type===type).length)].join(' / '));
  add(index,'重复任务 ID',duplicate?'warn':'ok',`${duplicate} 条重复；不会自动改写`);
  add(index,'缺少任务 ID',missing?'warn':'ok',`${missing} 条；旧任务可在 OpenFlow 保存时补齐`);
  add(index,'无效奖励值',invalid?'warn':'ok',`${invalid} 条；奖励应为正整数或留空`);
  add(shop,'发奖待补记',bad?'unknown':pending?'warn':'ok',bad?'先检查流水结构':`${pending} 条；自检不修改账本`);
 }else{add(index,'任务属性','unknown','等待索引完成');add(shop,'发奖待补记','unknown','等待索引完成');}
 if(adapted)add(files,'模板、Base 与 AI 协作文件','off','安全适配模式下为可选项，不自动补建');
 else {for(const [title,{missing,blocked}] of Object.entries(preview(core)))add(files,title,missing||blocked?'warn':'ok',`缺失 ${missing} 项，类型冲突 ${blocked} 项`);if(!ready)add(files,'领域关联页','unknown','等待索引完成');}
 add(shop,'积分流水',bad||balance<0||!Number.isSafeInteger(balance)?'warn':'ok',`${bad} 条结构异常${balance<0?'；余额小于零':''}；包含隐藏流水`);
 add('本地环境','外部同步','unknown','插件无法确认同步是否成功');
 const needs=Object.values(groups).flat().filter(row=>row.state==='warn').length;
 return {mode:adapted?'知识库安全适配':'完整模式',checkedAt:new Date().toISOString(),needs,groups};
}
function format(report){return ['OpenFlow 本地检查（脱敏）',`模式：${report.mode}`,`检查时间：${report.checkedAt}`,`需处理：${report.needs} 项`,...Object.entries(report.groups).flatMap(([group,rows])=>['',`【${group}】`,...rows.map(row=>`${row.title}：${row.detail}（${labels[row.state]}）`)])].join('\n');}
function repairText(result){return `已补建缺失系统目录与文件：${result.created} 项；失败 ${result.failed} 项，类型冲突 ${result.blocked} 项。未覆盖已有文件。`;}
module.exports={labels,report,preview,repair,format,repairText};
