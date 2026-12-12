'use strict';
// Synthetic event bursts, not Obsidian UI or battery measurements.
const {performance}=require('node:perf_hooks');
const env=require('../tests/register');const M=require('../src/model');const Plugin=require('../src/main');const {Core}=require('../src/core');const {SaveQueue}=require('../src/performance');
(async()=>{
 const p=new Plugin(env.createApp());p.ready=true;p.settings=M.DEFAULT_SETTINGS;p.data=structuredClone(M.DEFAULT_DATA);p.core=new Core(p);
 const file={path:'long.md'};const text='中文写作 hello world '.repeat(5000);p.core.index.set(file.path,{words:M.countWords(text)});
 let start=performance.now();for(let i=0;i<100;i++)M.countWords(text);const legacyMs=performance.now()-start;
 start=performance.now();for(let i=0;i<100;i++)p.queueWords({getValue:()=>text},{file});p.flushWords();const batchedMs=performance.now()-start;
 // Use a stable Editor identity, as a real typing burst does.
 const editor={getValue:()=>text};start=performance.now();for(let i=0;i<100;i++)p.queueWords(editor,{file});p.flushWords();const stableEditorMs=performance.now()-start;
 let writes=0;const queue=new SaveQueue(async()=>{writes++;});await Promise.all(Array.from({length:100},()=>queue.request()));
 clearTimeout(p.wordSaveTimer);
 console.log(JSON.stringify({fixture:`100 events, ${text.length}-character unchanged buffer; no disk IO`,legacyWordCountMs:legacyMs,distinctEditorsMs:batchedMs,stableEditorMs,burstWrites:writes},null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
