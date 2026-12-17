"use strict";
const path = require("node:path");
const {loadRecord} = require("./wfdb");
const rows = [];
for (const id of ["106","116","200","223","119","208"]) {
  const {refs,lead,fs} = loadRecord(path.resolve(__dirname,"../../心电数据备份/原始记录/mitdb"), id);
  const x = lead(0);
  for(let i=1;i<refs.length-1;i++){
    const {symbol,sample:s} = refs[i];
    if(!["N","V"].includes(symbol)||s<108||s+108>=x.length) continue;
    const pre=s-refs[i-1].sample, post=refs[i+1].sample-s;
    const wave=x.slice(s-36,s+37);
    const base=(wave[0]+wave[72])/2;
    const height=Math.max(...wave)-Math.min(...wave);
    const area=wave.reduce((a,v)=>a+Math.abs(v-base),0);
    const features=[pre/(pre+post),area/(height||1)/fs*1000,height];
    rows.push({id,s,y:+(symbol==="V"),pre,post,x:features.map(n=>+n.toFixed(5)),
      wave:["119","208"].includes(id)?Array.from(x.slice(s-108,s+109),v=>Math.round(v*1000)):undefined});
  }
}
require("node:fs").writeFileSync(path.resolve(__dirname,"../data/beats.js"),"globalThis.PulseBeats="+JSON.stringify(rows)+";\n");
console.log(rows.length);
