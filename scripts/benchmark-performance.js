'use strict';
// Synthetic, deterministic VM workload; not a real-device UI benchmark.
const {performance}=require('node:perf_hooks');
const vm=require('../src/ui/vm');
const records=Array.from({length:1500},(_,i)=>({path:`笔记/n${i}.md`,type:'Note',fm:{},links:[]}));
const areas=Array.from({length:12},(_,i)=>({path:`领域/a${i}.md`,type:'Area',fm:{},links:[]}));
for(let i=0;i<1200;i++) records[i].links=[`a${i%12}`];
records.push(...areas);
const legacy=process.argv.includes('--legacy');
function workload(){
 const graph=legacy?null:vm.createLinkGraph(records);
 const isolated=records.filter(r=>r.type==='Note'&&!vm.linkTargets(r).length&&!(legacy?records.some(other=>other!==r&&vm.linksTo(other,r.path,records)):graph.hasIncoming(r))).length;
 const counts=areas.map(a=>legacy?records.filter(r=>r.type!=='Area'&&vm.linksTo(r,a.path,records)).length:graph.incoming(a.path).filter(r=>r.type!=='Area').length);
 return {isolated,counts};
}
const samples=[];let result;
for(let i=0;i<3;i++){const start=performance.now();result=workload();samples.push(performance.now()-start);}
console.log(JSON.stringify({workload:'1500 notes + 12 areas, 1200 short links; isolation and area membership',samplesMs:samples,result},null,2));
