'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const T=require('../src/task-model');
test('2.0 对象默认状态与小写唯一存储属性',()=>{const task=T.create('Task','买笔');assert.equal(task.fm.status,'inbox');assert.equal(task.fm.type,'task');assert.equal(task.fm.priority,'Normal');assert(!('FLO.W'in task.fm));assert(!('Status'in task.fm));const p=T.create('Project','开发');assert.equal(p.fm.status,'todo');assert.match(p.body,/note.project == this.file.asLink/);assert(!('project'in p.fm));});
test('2.0 五任务状态与四项目状态互相独立',()=>{
 assert.deepEqual(T.TASK_STATUSES,['inbox','todo','doing','done','abandon']);
 assert.deepEqual(T.PROJECT_STATUSES,['todo','doing','done','abandon']);
 for(const status of T.TASK_STATUSES)assert.equal(T.create('Task','t',{status}).fm.status,status);
 for(const status of T.PROJECT_STATUSES)assert.equal(T.create('Project','p',{status}).fm.status,status);
 assert.throws(()=>T.create('Project','p',{status:'inbox'}));
 assert.throws(()=>T.create('Task','t',{status:'active'}));
});
test('2.0 旧状态写法统一收口：Waiting/Deferred→todo，Cancel/Cancelled→abandon，Inbox→inbox',()=>{
 const cases=[['Doing','doing'],['Todo','todo'],['Done','done'],['Waiting','todo'],['Deferred','todo'],['Cancel','abandon'],['Cancelled','abandon'],['Inbox','inbox'],['Active','doing'],['On Hold','todo'],['Completed','done']];
 for(const [old,next] of cases) assert.equal(T.normalizeStatus('Task',old),next,old);
 assert.equal(T.normalizeStatus('Project','Active'),'doing');
 assert.equal(T.migrateStatus('Task','Inbox'),'inbox');
 assert.equal(T.migrateStatus('Task','inbox'),null);
});
test('2.0 单项目事实与显示兼容不落盘',()=>{const t=T.create('Task','t',{'关联项目':['[[项目/p]]'],'Status':'Doing'});assert.equal(t.fm.project,'[[项目/p]]');assert(!('关联项目'in t.fm));const view=T.viewFields(t.fm);assert.equal(view.Status,'Doing');assert.equal(view['关联项目'][0],'[[项目/p]]');assert(!('Status'in t.fm));assert.throws(()=>T.create('Task','t',{'关联项目':['[[a]]','[[b]]']}));});
test('2.0 日期及优先级校验',()=>{assert.throws(()=>T.create('Task','t',{due_date:'2026-02-30'}));assert.throws(()=>T.create('Task','t',{priority:'bad'}));assert.throws(()=>T.create('Project','p',{start_date:'2026-12-12',target_date:'2026-12-11'}));});
