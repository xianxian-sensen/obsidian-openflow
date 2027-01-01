'use strict';
require('./register');
const {test}=require('node:test');const assert=require('node:assert/strict');
const vm=require('../src/ui/vm');const {render}=require('../src/views/action');
const now=new Date('2026-12-12T12:00:00');
function rec(name,status='todo',fm={}){return {name,path:name+'.md',type:'Task',status,fm};}
function draw(records,state={},actions={}){const root=document.createElement('div');render(root,{now,state,records,app:{},settings:{},actions,mobile:true});return root;}
function groups(root){const result={};let label;for(const el of root.querySelector('.flow-action-checklist').children){if(el.classList.contains('flow-action-tier')){label=el.querySelector('.flow-action-tier-tag').textContent;result[label]=[];}else if(el.classList.contains('flow-action-trow'))result[label].push(el.querySelector('.flow-action-row-title').textContent);}return result;}
test('日期判断：开始和完成时间都不能冒充截止，非法日历日期拒绝',()=>{
 const r=rec('只有开始','todo',{start_date:'2026-12-01',completed_date:'2026-12-02'});
 assert.equal(vm.planEnd(r),null);assert.equal(vm.isOverdue(r,now),false);
 assert.equal(vm.dateOf('2026-02-30'),null);
 assert.equal(vm.dayKey(vm.planEnd(rec('项目','todo',{target_date:'2026-12-20'}))),'2026-12-20');
});
test('新旧状态及属性数组一致识别终态，不进入逾期或未来规划',()=>{
 for(const status of ['done','Done','Completed','abandon','Cancel','Cancelled','Abandoned','Archived']){const r=rec(status,status,{due_date:'2026-01-01'});assert(vm.isDone(r),status);assert(!vm.isOverdue(r,now),status);}
 assert(vm.isDone(rec('数组',['Done'])));
 assert(vm.isDone({...rec('优先级','Todo'),canonicalStatus:'done'}));
});
test('每项只归一组：无排期、未来开始、已开始、逾期、进行中及历史终态',()=>{
 const records=[rec('无排期'),rec('未来开始','todo',{start_date:'2026-12-14'}),rec('已经开始','todo',{start_date:'2026-12-10'}),rec('逾期','todo',{due_date:'2026-12-11'}),rec('在做','doing'),rec('做完','done',{due_date:'2026-12-01'}),rec('取消','abandon',{start_date:'2026-12-20'})];
 const root=draw(records,{actionStatus:'all'});
 assert.deepEqual(groups(root),{'已逾期任务':['逾期'],'进行中':['在做'],'待处理':['已经开始'],'待开始':['未来开始'],'未排期':['无排期'],'已完成':['做完'],'已放弃':['取消']});
 const open=draw(records);assert.equal(open.querySelectorAll('.flow-action-trow').length,5);assert.match(open.querySelector('[data-status="open"]').textContent,/5/);assert.match(open.querySelector('[data-status="all"]').textContent,/7/);
});
test('逾期不截死六项，超过默认条数提供展开按钮',()=>{const root=draw(Array.from({length:9},(_,i)=>rec('逾期'+i,'todo',{due_date:'2026-12-01'})));assert.equal(root.querySelectorAll('.flow-action-trow').length,5);assert.match(root.querySelector('.flow-action-checklist-more').textContent,/4/);});
test('未来开始项设今天时同时纠正开始日期，避免开始晚于结束',()=>{let args;const root=draw([rec('未来','todo',{start_date:'2099-01-01'})],{}, {schedule(...a){args=a;}});root.querySelector('.flow-action-mini-secondary').click();assert(args);assert.equal(args[1],args[2]);});
test('已完成或放弃项不提供重新排今天按钮，不显示逾期文案',()=>{const root=draw([rec('已完成','done',{due_date:'2020-01-01'}),rec('已取消','abandon')],{actionStatus:'all'});assert.equal(root.querySelectorAll('.flow-action-mini-secondary').length,0);assert.equal(root.querySelectorAll('.flow-action-due').length,0);});
test('五种任务方标都打开状态选择器，不直接完成',()=>{
 const calls=[];const entries=[['待办','Todo','todo'],['收集箱','inbox','inbox'],['进行中','Active','doing'],['已放弃','Cancelled','abandon'],['已完成','Completed','done']];
 const root=draw(entries.map(([name,status])=>rec(name,status)),{actionStatus:'all'},{changeStatus:path=>calls.push(path),complete:()=>calls.push('意外完成')});
 const icons=new Set();
 for(const [label,,status]of entries){const b=root.querySelector(`[data-task-status="${status}"]`);assert(b,label);assert.equal(b.getAttribute('aria-label'),label+' · 更改状态');assert.equal(b.getAttribute('aria-haspopup'),'dialog');icons.add(b.querySelector('.flow-action-status-mark').innerHTML);assert.equal(b.disabled,false);b.click();}
 assert.equal(icons.size,5);assert.deepEqual(calls,entries.map(([name])=>name+'.md'));
});
test('项目清单方标也打开状态选择器，包括已完成项目',()=>{
 const calls=[];const root=draw([{...rec('已完成项目','done'),type:'Project'}],{actionList:'project',actionStatus:'all'},{changeStatus:path=>calls.push(path),complete:()=>calls.push('意外完成')});
 const b=root.querySelector('.flow-action-status-control');assert(b);b.click();assert.deepEqual(calls,['已完成项目.md']);
});

test('编辑铅笔放在任务行最右侧，不再挤在左侧操作区',()=>{
 const root=draw([rec('要编辑的任务')]);
 const trow=root.querySelector('.flow-action-trow');
 const edit=trow.querySelector('.flow-action-edit');
 assert.ok(edit,'任务行应有编辑铅笔');
 assert.equal(trow.lastElementChild,edit,'编辑铅笔应是任务行最后一个元素');
 assert.equal(edit.closest('.flow-action-trow-acts'),null,'编辑铅笔不应留在左侧操作区');
});

test('移动端到期标签保留逾期、剩余和今天方向词',()=>{
 const keyAt=offset=>{const d=new Date();d.setHours(12,0,0,0);d.setDate(d.getDate()+offset);return vm.dayKey(d);};
 const late=draw([rec('逾期','todo',{due_date:keyAt(-1)})],{actionStatus:'all'});
 assert.equal(late.querySelector('.flow-action-due-days').textContent,'逾期1天');
 const today=draw([rec('今天','todo',{due_date:keyAt(0)})],{actionStatus:'all'});
 assert.equal(today.querySelector('.flow-action-due-days').textContent,'今天');
 const soon=draw([rec('剩余','todo',{due_date:keyAt(3)})],{actionStatus:'all'});
 assert.equal(soon.querySelector('.flow-action-due-days').textContent,'剩3天');
});
test('设为今天按钮使用明确文案、图标和无障碍名称',()=>{
 const root=draw([rec('未来','todo',{start_date:'2099-01-01'})],{actionStatus:'all'});
 const btn=root.querySelector('.flow-action-mini-secondary');
 assert.match(btn.textContent,/设为今天/);
 assert(btn.querySelector('.flow-action-mini-date-icon svg'));
 assert.equal(btn.getAttribute('aria-label'),'把计划结束设成今天');
});
test('今天按钮保留原有开始和截止时间，不把时分降成纯日期',()=>{
 let args;const root=draw([rec('带时间','todo',{start_date:'2099-01-01T09:30',due_date:'2099-01-03T18:00'})],{}, {schedule(...a){args=a;}});
 root.querySelector('.flow-action-mini-secondary').click();
 assert(args);assert.match(args[1],/^\d{4}-\d{2}-\d{2}T09:30$/);assert.match(args[2],/^\d{4}-\d{2}-\d{2}T18:00$/);
});

function drawTab(records,state={},actions={}){
 const root=document.createElement('div');
 const ctx={now,state,records,app:{},settings:{},actions,mobile:true};
 ctx.rerender=()=>render(root,ctx);
 render(root,ctx);
 return {root,state,ctx};
}
test('行动总览默认只展开领域层，叶子节点无箭头、空分支计数为 0，打开笔记走独立图标',()=>{
 const area={...rec('领域A'),type:'Area'};
 const emptyArea={...rec('空领域'),type:'Area'};
 const project={...rec('项目甲'),type:'Project',fm:{'关联领域':'领域A'}};
 const task={...rec('任务一'),fm:{'关联项目':'项目甲'}};
 const looseTask=rec('散任务');
 const calls=[];
 const {root}=drawTab([area,emptyArea,project,task,looseTask],{actionTab:'overview'},{openPath:p=>calls.push(p)});
 const details=Array.from(root.querySelectorAll('details.flow-action-map-node'));
 assert.equal(details.length,3,'领域A、项目甲、未归类项目应可折叠');
 assert.equal(details[0].querySelector('summary').textContent.includes('领域A'),true);
 assert.equal(details[0].open,true,'领域层默认展开');
 assert.equal(details[1].open,false,'项目层默认收起');
 assert.equal(details[2].classList.contains('is-unclassified'),true);
 assert.equal(root.querySelectorAll('summary button').length,0,'summary 内不能再嵌 button');
 const emptyRow=Array.from(root.querySelectorAll('.flow-action-map-node.is-leaf')).find(el=>el.textContent.includes('空领域'));
 assert.ok(emptyRow,'空领域应是叶子节点');
 assert.equal(emptyRow.querySelector('summary'),null,'叶子节点不渲染折叠箭头');
 assert.equal(emptyRow.querySelector('.flow-action-map-count').textContent,'0');
 const taskRow=Array.from(root.querySelectorAll('.flow-action-map-node.is-leaf')).find(el=>el.textContent.includes('任务一'));
 assert.ok(taskRow);
 taskRow.querySelector('.flow-action-map-title').click();
 assert.deepEqual(calls,['任务一.md']);
 const openBtn=details[0].querySelector('.flow-action-map-open');
 assert.ok(openBtn,'可折叠节点应有独立打开笔记图标');
 assert.equal(openBtn.getAttribute('aria-label'),'打开「领域A」');
 openBtn.click();
 assert.deepEqual(calls,['任务一.md','领域A.md']);
});
test('行动总览提供树内搜索、全部展开与全部收起',()=>{
 const area={...rec('领域A'),type:'Area'};
 const project={...rec('项目甲'),type:'Project',fm:{'关联领域':'领域A'}};
 const task={...rec('任务一'),fm:{'关联项目':'项目甲'}};
 const other={...rec('领域B'),type:'Area'};
 const {root,state}=drawTab([area,project,task,other],{actionTab:'overview'});
 const input=root.querySelector('.flow-action-map-search');
 input.value='任务一';
 input.dispatchEvent(new Event('input',{bubbles:true}));
 assert.equal(state.actionOverviewQuery,'任务一');
 const nodeByName=name=>Array.from(root.querySelectorAll('.flow-action-map-node')).find(el=>el.getAttribute('data-name')===name.toLowerCase());
 assert.equal(nodeByName('领域A').hidden,false,'命中子任务时祖先应显示');
 assert.equal(nodeByName('项目甲').hidden,false);
 assert.equal(nodeByName('任务一').hidden,false);
 assert.equal(nodeByName('领域B').hidden,true,'不匹配的分支应隐藏');
 input.value='';
 input.dispatchEvent(new Event('input',{bubbles:true}));
 assert.equal(nodeByName('领域B').hidden,false,'清空搜索应恢复显示');
 const btn=label=>Array.from(root.querySelectorAll('.flow-action-map-tools button')).find(b=>b.textContent===label);
 btn('全部收起').click();
 assert.equal(Array.from(root.querySelectorAll('details.flow-action-map-node')).every(el=>!el.open),true);
 btn('全部展开').click();
 assert.equal(Array.from(root.querySelectorAll('details.flow-action-map-node')).every(el=>el.open),true);
});
test('未来规划按开始/截止/持续标注，跨天任务区间内每天都有标识',()=>{
 const records=[
  rec('跨天任务','todo',{start_date:'2026-12-12',due_date:'2026-12-14'}),
  rec('当天任务','todo',{start_date:'2026-12-15',due_date:'2026-12-15'}),
  rec('只写截止','todo',{due_date:'2026-12-16'}),
  rec('只写开始','todo',{start_date:'2026-12-17'}),
  rec('带提醒','todo',{start_date:'2026-12-18',due_date:'2026-12-18',提醒:'09:00'}),
 ];
 const {root}=drawTab(records,{actionTab:'calendar',planOffset:0});
 const tags=document.createElement('div');
 for(const item of root.querySelectorAll('.flow-action-log-tag'))tags.appendChild(document.createTextNode(item.textContent+'|'));
 const text=tags.textContent;
 assert.equal(text.includes('日程'),false,'不再使用日程标签');
 assert.equal(text.includes('待办'),false,'不再使用待办标签');
 const tagOn=key=>root.querySelector(`[data-date="${key}"] .flow-action-log-tag`);
 assert.equal(tagOn('2026-12-12').textContent,'开始');
 assert.equal(tagOn('2026-12-13').textContent,'持续');
 assert.equal(tagOn('2026-12-14').textContent,'截止');
 assert.equal(tagOn('2026-12-15').textContent,'开始 · 截止');
 assert.equal(tagOn('2026-12-16').textContent,'截止');
 assert.equal(tagOn('2026-12-17').textContent,'开始');
 assert.equal(tagOn('2026-12-18').textContent,'开始 · 截止','带提醒的任务仍按计划日期标注');
 assert.equal(tagOn('2026-12-13').classList.contains('is-span'),true);
});
