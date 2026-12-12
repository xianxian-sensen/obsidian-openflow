'use strict';
// Synthetic DOM benchmark: forced full rebuild versus unchanged snapshot reuse.
const env=require('../tests/register');const {performance}=require('node:perf_hooks');
const {TimelineView}=require('../src/river/timeline');
(async()=>{
 const app=env.createApp(),leaf=env.createLeaf(app);
 const entries=Array.from({length:100},(_,i)=>({kind:'time',startMin:i*12,endMin:i*12+10,text:'记录'+i,category:'课业学习'})),empty=[];
 const river={app,p:{settings:{themeId:'mint'},core:{index:{revision:1},files:()=>[]}},settings:{},readDay:async day=>({entries:day==='2025-01-01'?entries:empty})};
 const v=new TimelineView(leaf,river);v.day='2025-01-01';await v.onOpen();
 const n=100;let t=performance.now();for(let i=0;i<n;i++){v.snapshot=null;await v.render(false);}const rebuild=performance.now()-t;
 t=performance.now();for(let i=0;i<n;i++)await v.render(false);const cached=performance.now()-t;
 console.log(JSON.stringify({environment:'jsdom synthetic; not device frame time',events:entries.length,refreshes:n,forcedRebuildMs:rebuild,unchangedSnapshotMs:cached,ratio:rebuild/cached},null,2));await v.onClose();
})().catch(e=>{console.error(e);process.exitCode=1;});
