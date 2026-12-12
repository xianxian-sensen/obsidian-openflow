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
test('完成写入失败不伪装成功，恢复按钮并提示',async()=>{const notices=[];const root=draw([rec('失败')],{}, {complete:async()=>{throw Error('写入失败');},notify:m=>notices.push(m)});const b=root.querySelector('.flow-action-mini');b.click();await new Promise(r=>setImmediate(r));assert.equal(b.disabled,false);assert.deepEqual(notices,['写入失败']);assert(!root.querySelector('.flow-action-trow').classList.contains('is-done'));});
