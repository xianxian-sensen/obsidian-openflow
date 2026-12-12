'use strict';
require('./register');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {render}=require('../src/views/panel');
function draw({habits=[],checks={},state={},actions={},settings={vaultMode:'adapted'}}={}){
 const root=document.createElement('div');
 render(root,{now:new Date('2026-12-12T12:00:00'),state:{tab:'checkin',...state},app:{habits,checks},settings,records:[],mobile:true,actions});
 return root;
}
const habit={id:'read',name:'读书',created:'2026-12-01'};
test('打卡空状态不展示空周格、零统计或日记按钮，提供可用入口',()=>{
 let opened=0;const root=draw({actions:{openSettings(){opened++;}}});
 assert(root.querySelector('.flow-checkin-empty'));
 assert.equal(root.querySelector('.flow-checkin-grid-head'),null);
 assert.equal(root.querySelector('.flow-checkin-stats'),null);
 assert.equal(root.querySelector('.flow-checkin-journal-write'),null);
 root.querySelector('.flow-checkin-empty button').click();assert.equal(opened,1);
});
test('已归档的目标不被空状态隐藏，可以打开管理恢复',()=>{
 const root=draw({habits:[{...habit,archived:true}]});
 assert.match(root.textContent,/1 个已归档/);
 root.querySelector('.flow-checkin-empty button').click();
 assert(root.querySelector('.flow-checkin-manage-row'));
});
test('默认清单使用独立两列布局，不套八列周格，保留已完成状态',()=>{
 const root=draw({habits:[habit],state:{checkinMode:'list'},checks:{'read|2026-12-12':{checked:true}}});
 assert(root.querySelector('.flow-checkin-list-row'));
 assert.equal(root.querySelector('.flow-checkin-grid-row'),null);
 assert.equal(root.querySelector('.flow-checkin-list .flow-checkin-cell').getAttribute('aria-pressed'),'true');
 assert.equal(root.querySelector('.flow-checkin-journal-write'),null);
});
test('周格保留模式，过去七天之外与未来不可打卡',()=>{
 const root=draw({habits:[habit],state:{checkinMode:'grid',checkinWeek:-1}});
 const cells=[...root.querySelectorAll('.flow-checkin-grid-row button')];
 assert.equal(cells.length,7);assert.equal(cells[0].disabled,true);assert.equal(cells[5].disabled,false);
 const future=draw({habits:[habit],state:{checkinMode:'grid',checkinWeek:1}});
 assert([...future.querySelectorAll('.flow-checkin-grid-row button')].every(b=>b.disabled));
});
test('写日记由真实 action 反馈，不因 Promise 正常返回重复谎报成功',async()=>{
 const notices=[];let writes=0;
 const root=draw({habits:[habit],settings:{vaultMode:'original',writeHabits:true},actions:{writeHabitsToDaily(){writes++;},notify(t){notices.push(t);}}});
 root.querySelector('.flow-checkin-journal-write').click();await Promise.resolve();
 assert.equal(writes,1);assert.deepEqual(notices,[]);
});

test('周格默认选中；本周完成率不计未来天数，最长连续取历史最佳',()=>{
 const checks={};for(const d of ['2026-12-01','2026-12-02','2026-12-03','2026-12-07'])checks['read|'+d]={checked:true};
 const root=draw({habits:[habit],checks});
 assert(root.querySelector('.flow-checkin-grid-head'));
 assert.equal(root.querySelector('.flow-checkin-seg-button.is-active').textContent,'周格');
 const stats=[...root.querySelectorAll('.flow-stat-cell')].map(c=>c.textContent);
 assert(stats.some(s=>s.includes('本周完成率17%')));
 assert(stats.some(s=>s.includes('最长连续3 天')));
});
test('翻到历史周后显示所选周口径，新目标不追算创建前天数',()=>{
 const root=draw({habits:[{...habit,created:'2026-12-06'}],state:{checkinMode:'grid',checkinWeek:-1},checks:{'read|2026-12-06':{checked:true}}});
 assert.equal(root.querySelector('.flow-checkin-stats-scope').textContent,'所选周');
 assert([...root.querySelectorAll('.flow-stat-cell')].some(c=>c.textContent.includes('所选周完成率100%')));
});
