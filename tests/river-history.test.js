'use strict';
require('./register');
const {test}=require('node:test');const assert=require('node:assert/strict');
const River=require('../src/river/river');
test('河流新记录路径独立于日记',()=>{
 const river=Object.create(River.prototype);river.settings={recordFolder:'记录/河流',dailyFolder:'日记',dailyFormat:'YYYY/MM/YYYY-MM-DD'};
 assert.equal(river.riverPath('2026-12-20'),'记录/河流/2026/2026-12.md');
 assert.equal(river.datePath('2026-12-20'),'日记/2026/12/2026-12-20.md');
});
test('番茄历史超过100条和90天仍完整保留，追加不改旧记录',()=>{
 const river=Object.create(River.prototype);river.settings={pomoLog:[],pomoDays:{}};
 const start=new Date('2025-01-01T10:00:00');
 for(let i=0;i<400;i++){const d=new Date(start);d.setDate(d.getDate()+i);const day=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;river.countPomo(1500000,'读书'+i,d.getTime(),d.getTime()+1500000,day);}
 assert.equal(river.settings.pomoLog.length,400);assert.equal(Object.keys(river.settings.pomoDays).length,400);
 assert.equal(river.settings.pomoLog[0].task,'读书0');assert.equal(river.settings.pomoDays['2025-01-01'].n,1);
 const first=JSON.stringify(river.settings.pomoLog[0]);river.countPomo(1500000,'补一段',start.getTime()+3600000,start.getTime()+5100000,'2025-01-01');
 assert.equal(river.settings.pomoLog.length,401);assert.equal(river.settings.pomoDays['2025-01-01'].n,2);assert.equal(JSON.stringify(river.settings.pomoLog[0]),first);
 const restored=JSON.parse(JSON.stringify(river.settings));assert.equal(restored.pomoLog.length,401);assert.equal(Object.keys(restored.pomoDays).length,400);
});
