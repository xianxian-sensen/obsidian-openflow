// Extract the FLO.W theme palettes from the demo bundle (chunk 4763).
const fs=require('fs');
const src=fs.readFileSync('/sdcard/嘿嘿/工作目录/可交互demo/21obsidian_sim_可交互版/21obsidian_sim_local/_next/static/chunks/4763-6dbc703d3f1a01c8.js','utf8');
const re=/\{id:"([a-z]+)",label:"([^"]+)",rgb:"([\d,]+)",textRgb:"([\d,]+)",heatmap:\["([^"]+)","([^"]+)","([^"]+)","([^"]+)"\](,darkRgb:"([\d,]+)")?\}/g;
const out=[];let m;
while((m=re.exec(src))){
  out.push({id:m[1],label:m[2],rgb:m[3],textRgb:m[4],heatmap:[m[5],m[6],m[7],m[8]],...(m[10]?{darkRgb:m[10]}:{})});
}
fs.writeFileSync('src/ui/presets.json',JSON.stringify(out,null,0));
console.log('presets',out.length, out[0], out.find(p=>p.id==='mint'));
