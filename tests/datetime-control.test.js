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

test('日期控件：指定时间开关切换日期/时分，关闭时清掉时间',()=>{
 const form=mountForm();
 const seen=[];
 const dt=form.dateTime(form.section(),{label:'计划开始',date:'2027-01-02',time:'09:30',defaultTime:'18:00',onChange:(v,p)=>seen.push([v,p])});
 const toggle=dt.precisionToggle;
 assert(toggle,'应渲染开关键');
 assert.equal(toggle.getAttribute('role'),'switch');
 assert.equal(toggle.getAttribute('aria-label'),'指定时间');
 assert.equal(dt.control.querySelector('.flow-form-precision-text').textContent,'指定时间');
 assert.equal(toggle.checked,true);
 assert.equal(dt.getPrecision(),'minute');
 assert.equal(dt.timePill.hidden,false);
 assert.equal(dt.nowButton.textContent,'现在');
 assert.equal(dt.nowButton.hidden,false);
 assert.equal(dt.control.querySelectorAll('.flow-form-pill-clear').length,1,'只保留日期清除按钮');
 assert.equal(dt.timePill.querySelector('.flow-form-pill-clear'),null,'时间框不再有第二个 ×');
 assert.equal(dt.control.querySelector('.flow-form-datetime-date-line .flow-form-pill-clear'),dt.dateClear);
 const timeLine=dt.control.querySelector('.flow-form-datetime-time-line');
 assert.equal(timeLine.querySelector('.flow-form-precision-toggle'),toggle.closest('.flow-form-precision-toggle'));
 assert.equal(timeLine.lastElementChild,dt.nowButton);
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:'09:30'});

 toggle.click();
 assert.equal(toggle.checked,false);
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.equal(dt.nowButton.hidden,true);
 assert.equal(dt.timeInput.value,'','关闭指定时间会清掉时间');
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:''});
 assert.deepEqual(seen.at(-1),[{date:'2027-01-02',time:''},'date']);

 toggle.click();
 assert.equal(toggle.checked,true);
 assert.equal(dt.timePill.hidden,false);
 assert.equal(dt.nowButton.hidden,false);
 assert.equal(dt.timeInput.value,'18:00','重新打开且没有旧时间时用默认值');
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:'18:00'});
 assert.deepEqual(seen.at(-1),[{date:'2027-01-02',time:'18:00'},'minute']);
});

test('日期控件：按已有精度回显，setValue/setPrecision 联动并触发变更',()=>{
 const form=mountForm();
 const seen=[];
 const dt=form.dateTime(form.section(),{label:'计划结束',date:'2027-01-03',precision:'date',defaultTime:'18:00',onChange:(v,p)=>seen.push([v,p])});
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.precisionToggle.checked,false);
 assert.equal(dt.timePill.hidden,true);
 assert.equal(dt.nowButton.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-03',time:''});

 dt.setValue({date:'2027-01-04',time:'08:15',precision:'minute'});
 assert.equal(dt.getPrecision(),'minute');
 assert.equal(dt.precisionToggle.checked,true);
 assert.equal(dt.timePill.hidden,false);
 assert.equal(dt.nowButton.hidden,false);
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:'08:15'});

 dt.setPrecision('date');
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.equal(dt.nowButton.hidden,true);
 assert.equal(dt.timeInput.value,'');
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:''});
 assert.deepEqual(seen.at(-1),[{date:'2027-01-04',time:''},'date']);

 dt.setPrecision('minute');
 assert.equal(dt.timeInput.value,'18:00','切回指定时间使用默认值');
 assert.deepEqual(dt.getValue(),{date:'2027-01-04',time:'18:00'});

 dt.setValue({date:'2027-01-05',precision:'date',time:''});
 assert.equal(dt.timeInput.value,'');
 dt.precisionToggle.click();
 assert.equal(dt.getPrecision(),'minute');
 assert.equal(dt.timeInput.value,'18:00');
 dt.nowButton.click();
 assert.equal(dt.date,modalForm.localDateKey());
 assert.match(dt.timeInput.value,/^(?:[01]\d|2[0-3]):[0-5]\d$/,'现在按钮同时填入当前时分');
});

test('日期控件：withTime:false 保持旧行为，不显示开关与时间',()=>{
 const form=mountForm();
 const dt=form.dateTime(form.section(),{label:'开始',withTime:false,date:'2027-01-02',time:'09:30'});
 assert.equal(dt.precisionToggle,null);
 assert.equal(dt.nowButton.hidden,true);
 assert.equal(dt.getPrecision(),'date');
 assert.equal(dt.timePill.hidden,true);
 assert.equal(dt.timeLine.hidden,true);
 assert.deepEqual(dt.getValue(),{date:'2027-01-02',time:''});
 dt.setValue({date:'2027-01-03',time:'10:00'});
 assert.equal(dt.getPrecision(),'date');
 assert.deepEqual(dt.getValue(),{date:'2027-01-03',time:''});
});
