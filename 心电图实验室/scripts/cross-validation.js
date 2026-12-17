"use strict";
const path=require("node:path");
const fs=require("node:fs");
const {loadRecord}=require("./wfdb");
const {createHash}=require("node:crypto");
const fitBoost=require("./boost");
const fitLinear=require("../src/classify");
const folds=[
  ["100","106","109","113","121","201","202"],
  ["101","108","111","115","124","200"],
  ["103","114","117","119","203"],
  ["105","112","118","122","208"],
  ["116","123","205","209","223"]
];
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];
function features(record){
  const {refs,fs}=record;
  const channel=record.meta.findIndex(m=>m.name==="MLII");
  if(channel<0 || fs!==360) throw Error("Expected MIT-BIH MLII, 360 Hz");
  const x=record.lead(channel), rows=[];
  // 构造局部模板时纳入所有相邻标注位置，不使用邻拍类别。
  const shapes=refs.map(({sample:s})=>{
    const w=x.slice(Math.max(0,s-36),s+37);
    const base=(w[0]+w.at(-1))/2;
    const height=Math.max(...w)-Math.min(...w);
    const area=w.reduce((a,v)=>a+Math.abs(v-base),0);
    const width=area/(height||1)/fs*1000;
    const norm=Math.sqrt(w.reduce((a,v)=>a+(v-base)**2,0))||1;
    return {width,height,vector:w.map(v=>(v-base)/norm)};
  });
  for(let i=1;i<refs.length-1;i++){
    const {symbol,sample:s}=refs[i];
    if(!["N","V"].includes(symbol)||s<108||s+108>=x.length) continue;
    const pre=s-refs[i-1].sample,post=refs[i+1].sample-s;
    const {height,width,vector}=shapes[i];
    const intervals=[],similarities=[],widths=[];
    for(let j=Math.max(1,i-8);j<=Math.min(refs.length-1,i+8);j++){
      if(j===i || shapes[j].vector.length!==73) continue;
      intervals.push(refs[j].sample-refs[j-1].sample);
      widths.push(shapes[j].width);
      similarities.push(vector.reduce((sum,v,k)=>sum+v*shapes[j].vector[k],0));
    }
    const refRR=median(intervals)||1;
    const values=[pre/(pre+post),width,height,pre/refRR,post/refRR,
      width/Math.max(1,median(widths)),median(similarities)];
    const pastIntervals=[];
    for(let j=Math.max(1,i-8);j<i;j++){
      if(shapes[j].vector.length!==73)continue;
      pastIntervals.push(refs[j].sample-refs[j-1].sample);
    }
    const causal=[pre/(median(pastIntervals)||pre),width,height];
    rows.push({id:record.id,s,y:+(symbol==="V"),x:values.map(v=>+v.toFixed(5)),causal});
  }
  return {rows,lead:channel+1};
}

function summarize(groups){
  return [2,3,4].map(col=>{
    let tp=0,fn=0,fp=0,tn=0;
    for(const g of groups) for(const row of g.scores){
      const v=row[col]>=500000;
      if(row[1]) v?tp++:fn++;
      else v?fp++:tn++;
    }
    return {tp,fn,fp,tn,f1:require("../src/statistics").ratios({tp,fp,fn}).f1};
  });
}
function run(){
  const dir=path.resolve(__dirname,"../../心电数据备份/原始记录/mitdb");
  const records=folds.flatMap((ids,f)=>ids.map(id=>({id,fold:f+1,...features(loadRecord(dir,id))})));
  const output=[], causalRows=[], params=[];
  for(let fold=1;fold<=folds.length;fold++){
    const train=records.filter(r=>r.fold!==fold).flatMap(r=>r.rows);
    const linear=fitLinear(train,0), extended=fitLinear(train,3), tree=fitBoost(train);
    params.push([linear.parameters,extended.parameters]);
    const online=fitLinear(train.map(r=>({...r,x:r.causal})),0);
    const trainN=train.filter(r=>!r.y).length;
    for(const {id,lead,rows} of records.filter(r=>r.fold===fold)){
      // 向下取整至百万分位，保证百分位阈值的判定不受四舍五入影响。
      const scores=rows.map(r=>[r.s,r.y,...[linear(r).p,extended(r).p,tree(r)].map(v=>Math.floor(v*1e6))]);
      output.push({id,lead,fold,scores});
      const counts={tp:0,fp:0,fn:0,tn:0};
      rows.forEach(r=>{
        const predicted=online({...r,x:r.causal}).p>=.5;
        counts[r.y?(predicted?"tp":"fn"):(predicted?"fp":"tn")]++;
      });
      causalRows.push({id,fold,trainN,trainV:train.length-trainN,...counts});
    }
    console.log("fold",fold,"train",train.length);
  }
  output.sort((a,b)=>+a.id-b.id);
  const report={folds,models:["LR-3","LR-7","GBDT-7"],threshold:.5,pooled:summarize(output),
    records:output.map(({id,fold,lead,scores})=>({id,fold,lead,n:scores.length,metrics:summarize([{scores}])}))};
  fs.writeFileSync(path.resolve(__dirname,"../data/weights.js"),"globalThis.FoldWeights="+JSON.stringify(params)+";");
  const predictions=JSON.stringify(output);
  const metadata={causal:causalRows,sha256:createHash("sha256").update(predictions).digest("hex"),protocol:"nv-5fold-v1"};
  fs.writeFileSync(path.resolve(__dirname,"../data/validation.js"),
    "globalThis.PulseValidation="+predictions+";\nglobalThis.PulseValidationMetadata="+JSON.stringify(metadata)+";\n");
  fs.writeFileSync(path.resolve(__dirname,"../results/validation.json"),JSON.stringify({...report,...metadata},null,2)+"\n");
  console.table(report.pooled);
}
if(require.main===module) run();
module.exports={features,folds,summarize};
