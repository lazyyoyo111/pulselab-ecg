"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const path=require("node:path");
const {folds,features,summarize}=require("../scripts/cross-validation");
const boost=require("../scripts/boost");
const foldCurves=require("../src/validation");
const stats=require("../src/statistics");
const report=require("../results/validation.json");
const {loadRecord}=require("../scripts/wfdb");
require("../data/validation");
const data=globalThis.PulseValidation;
const dir=path.join(__dirname,"../../心电数据备份/原始记录/mitdb");

test("each held-out label matches the original annotation, with 201 and 202 grouped",()=>{
  assert.equal(folds.length,5);
  assert.equal(new Set(folds.flat()).size,28);
  assert.equal(folds.flat().length,28);
  assert.ok(folds.some(group=>group.includes("201")&&group.includes("202")));
  assert.deepEqual(data.map(r=>r.id),folds.flat().sort());
  for(const {id,scores,lead,fold} of data){
    assert.ok(folds[fold-1].includes(id));
    const r=loadRecord(dir,id);
    assert.equal(r.meta[lead-1].name,"MLII");
    assert.deepEqual(scores.map(([s,y])=>[s,y]),r.refs.slice(1,-1)
      .filter(b=>["N","V"].includes(b.symbol)&&b.sample>=108&&b.sample+108<r.length)
      .map(b=>[b.sample,Number(b.symbol==="V")]));
    assert.ok(scores.every(row=>row.length===5&&row.slice(2).every(v=>Number.isInteger(v)&&v>=0&&v<=1e6)));
  }
  assert.deepEqual(summarize(data),report.pooled);
});

test("threshold curves match direct counts including ties and undefined scores",()=>{
  for(const set of [data,[{scores:[[0,1,500000,1000000,0],[1,0,500001,0,10000]]}]]){
    const curves=foldCurves(set);
    for(const k of [1,35,50,99]) for(let j=0;j<3;j++){
      let a=0,b=0,c=0;
      for(const r of set) for(const row of r.scores){
        if(row[j+2]>=k*10000) row[1]?a++:c++; else if(row[1]) b++;
      }
      const {tp,fn,fp,f1}=curves[j][k];
      assert.deepEqual([tp,fn,fp,f1],[a,b,c,2*a/(2*a+b+c)]);
    }
  }
  assert.ok(Number.isNaN(foldCurves(data.filter(r=>r.id==="101"))[0][50].recall));
});
test("local morphology does not use class identities",()=>{
  const r=loadRecord(dir,"114"),a=features(r);
  assert.equal(a.lead,2);
  for(const b of r.refs) if(b.symbol==="V")b.symbol="N";
  const other=features(r);
  assert.deepEqual(a.rows.map(r=>r.x),other.rows.map(r=>r.x));
  assert.ok(a.rows.every(r=>r.x.length===7&&r.x.every(Number.isFinite)));
});
test("boosting learns a split from a separable signal",()=>{
  const rows=Array.from({length:200},(_,i)=>({x:[i,42],y:Number(i>99)}));
  const predict=boost(rows);
  assert.ok(predict({x:[4,42]})<.05);
  assert.ok(predict({x:[192,42]})>.95);
});
test("anatomical geometry fits the WebGL index buffer and has finite normals",()=>{
  require("../src/heart");
  const mesh=PulseHeart.geometry(true);
  assert.ok(new Set(mesh.flatMap(f=>f.points)).size<=65535);
  assert.ok(mesh.every(f=>[...f.normals,...f.points].every(p=>p.every(Number.isFinite))));
});

test("cardiac cycle is continuous at loop boundary and isovolumetric phases conserve volume",()=>{
  require("../src/heart");
  const {mechanics}=PulseHeart;
  assert.ok(Math.abs(mechanics(800).empty-mechanics(0).empty)<1e-9);
  for(let t=0;t<=800;t++){
    const {empty,closure,phase}=mechanics(t);
    assert.ok(empty>=0&&empty<=1&&closure>=0&&closure<=1);
    if(phase===1)assert.equal(empty,0);
    if(phase===3)assert.equal(empty,1);
  }
});

test("record macro averaging weights records equally and leaves undefined ratios out",()=>{
  const rows=[{tp:1,fp:0,fn:0},{tp:0,fp:90,fn:9},{tp:0,fp:0,fn:0}];
  const {pooled,macro}=stats.summarize(rows);
  assert.equal(pooled.f1,2/101);
  assert.deepEqual(macro,{precision:.5,recall:.5,f1:.5});
  const pair=stats.bootstrap([rows,rows],["first","shared","shared"],{repeats:40});
  assert.deepEqual(pair.paired,[0,0]);
  assert.equal(stats.bootstrap([rows],["one","one","one"],{repeats:4}).models[0].macro.f1,null);
});

test("precision-recall and calibration group tied scores",()=>{
  const {ap,brier,ece,calibration}=stats.scoring([[0,1,500000],[1,0,500000],[2,0,0]],2);
  assert.equal(ap,.5);
  assert.equal(brier,1/6);
  assert.equal(ece,0);
  assert.deepEqual(calibration[5],{n:2,predicted:.5,observed:.5});
});

test("causal validation results cover exactly the same labeled samples",()=>{
  assert.match(report.sha256,/^[0-9a-f]{64}$/);
  assert.equal(report.causal.length,28);
  for(const {id,tp,fp,fn,tn} of report.causal){
    const {scores}=data.find(record=>record.id===id);
    assert.equal(tp+fn,scores.filter(row=>row[1]).length);
    assert.equal(fp+tn,scores.filter(row=>!row[1]).length);
  }
});

test("CSV export escapes spreadsheet formula prefixes and preserves numeric negatives",()=>{
  require("../src/assets");
  assert.equal(PulseAssets.csvCell("  =123"),"'  =123");
  assert.equal(PulseAssets.csvCell("\tordinary"),"'\tordinary");
  assert.equal(PulseAssets.csvCell(-1),"-1");
  assert.equal(PulseAssets.csvCell('a,b"c'),'"a,b""c"');
});
