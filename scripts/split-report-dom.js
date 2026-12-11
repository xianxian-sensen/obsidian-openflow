// Split the captured report DOM into per-tab files (design/dom/report-<tab>.html).
const fs=require('fs');
const src=fs.readFileSync('design/dom/desktop-report.html','utf8');
const tabs=['overview','tasks','projects','notes','clippings','areas','time'];
for(let i=0;i<tabs.length;i++){
  const startMarker=`flow-report-tab-panel flow-report-tab-panel-${tabs[i]}"`;
  const start=src.indexOf(startMarker);
  if(start<0){console.log('missing',tabs[i]);continue;}
  const bodyStart=src.lastIndexOf('<div',start);
  const nextMarker=i+1<tabs.length?`flow-report-tab-panel flow-report-tab-panel-${tabs[i+1]}"`:'flow-core-report-root';
  const next=src.indexOf(nextMarker,start+10);
  const bodyEnd=next>0?src.lastIndexOf('<div',next):src.length;
  const html=src.slice(bodyStart,bodyEnd);
  fs.writeFileSync(`design/dom/report-${tabs[i]}.html`,html);
  console.log(tabs[i], (html.length/1024).toFixed(0)+'KB');
}
