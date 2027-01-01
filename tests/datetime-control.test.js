'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('./register');
const modalForm=require('../src/ui/modal-form');

function mountForm(){
 const contentEl=document.createElement('div');
 const modalEl=document.createElement('div');
 const titleEl=document.createElement('div');
 return modalForm.mount({contentEl,modalEl,titleEl},{title:'测试'});
}

test('日期控件：精确到分钟开关切换日期/时分，时间位置随之显示或隐藏',()=>{
 const form=mountForm();
 const seen=[];
 const dt=form.dateTime(form.section(),{label:'计划开始',date:'2027-01-02',time:'09:30',defaultTime:'18:00',onChange:(v,p)=>seen.push([v,p])});
 const toggle=dt.precisionToggle;
 assert(toggle,'应渲染开关键');
 assert.equal(toggle.getAttribute('role'),'switch');
 assert.equal(toggle.getAttribute('aria-label'),'精确到分钟');
 assert.equal(dt.control.querySelector('.flow-form-precision-text').textContent,'精确到分钟');
 assert.equal(toggle.checked,true);
 assert.equal(dt.getPrecision(),'minute');
 assert.equal(dt.timePill.hidden,false);
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:'09:30'});

 toggle.click();
 assert.equal(toggle.checked,false);
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:''});
 assert.equal(dt.timeInput.value,'09:30','切回日期时记住原时间但不参与取值');
 assert.deepEqual(seen.at(-1),[{date:'2027-01-02',time:''},'date']);

 toggle.click();
 assert.equal(toggle.checked,true);
 assert.equal(dt.timePill.hidden,false);
 assert.equal(dt.timeInput.value,'09:30');
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:'09:30'});
 assert.deepEqual(seen.at(-1),[{date:'2027-01-02',time:'09:30'},'minute']);

 dt.timeClear.click();
 toggle.click();
 toggle.click();
 assert.equal(dt.timeInput.value,'18:00','没有旧时间时切到时分用默认值');
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:'18:00'});
});

test('日期控件：按已有精度回显，setValue/setPrecision 联动并触发变更',()=>{
 const form=mountForm();
 const seen=[];
 const dt=form.dateTime(form.section(),{label:'计划结束',date:'2027-01-03',precision:'date',defaultTime:'18:00',onChange:(v,p)=>seen.push([v,p])});
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.precisionToggle.checked,false);
 assert.equal(dt.timePill.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-03',time:''});

 dt.setValue({date:'2027-01-04',time:'08:15',precision:'minute'});
 assert.equal(dt.getPrecision(),'minute');
 assert.equal(dt.precisionToggle.checked,true);
 assert.equal(dt.timePill.hidden,false);
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:'08:15'});

 dt.setPrecision('date');
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:''});
 assert.deepEqual(seen.at(-1),[{date:'2027-01-04',time:''},'date']);

 dt.setPrecision('minute');
 assert.equal(dt.timeInput.value,'08:15');
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:'08:15'});

 dt.setValue({date:'2027-01-05',precision:'date',time:''});
 dt.todayButton.click();
 assert.equal(dt.date,modalForm.localDateKey());
 assert.equal(dt.timeInput.value,'','纯日期模式今天按钮不填时间');
 toggleOn(dt);
 function toggleOn(control){control.precisionToggle.click();assert.equal(control.getPrecision(),'minute');assert.equal(control.timeInput.value,'18:00');}
});

test('日期控件：withTime:false 保持旧行为，不显示开关与时间',()=>{
 const form=mountForm();
 const dt=form.dateTime(form.section(),{label:'开始',withTime:false,date:'2027-01-02',time:'09:30'});
 assert.equal(dt.precisionToggle,null);
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:''});
 dt.setValue({date:'2027-01-03',time:'10:00'});
 assert.equal(dt.getPrecision(),'date');
 assert.deepEqual(dt.getValue(),{date:'2027-01-03',time:''});
});
