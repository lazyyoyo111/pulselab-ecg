"use strict";
function trainECG(rows,mode) {
  const cols=[[0,1,2],[0],[1,2],[0,1,2,3,4,5,6]][mode];
  const mean=fn=>rows.reduce((s,r)=>s+fn(r),0)/rows.length;
  const mu=cols.map(j=>mean(r=>r.x[j]));
  const sd=cols.map((j,k)=>Math.sqrt(mean(r=>(r.x[j]-mu[k])**2))||1);
  const vector=r=>[1,...cols.map((j,k)=>(r.x[j]-mu[k])/sd[k])];
  const X=rows.map(vector), w=X[0].map(()=>0);
  function prob(x){
    let z=0;
    for(let j=0;j<w.length;j++) z+=w[j]*x[j];
    return 1/(1+Math.exp(-z));
  }
  for(let step=0;step<180;step++){
    const gradient=w.map(()=>0);
    for(let i=0;i<X.length;i++){
      const err=prob(X[i])-rows[i].y;
      for(let j=0;j<w.length;j++) gradient[j]+=err*X[i][j];
    }
    for(let j=0;j<w.length;j++) w[j]-=0.6*gradient[j]/rows.length;
  }
  const infer=r=>{const v=vector(r);return {...r,p:prob(v),terms:v.map((a,i)=>a*w[i]),cols}};
  infer.parameters={mu,sd,w};return infer;
}
if(typeof module!=="undefined") module.exports=trainECG;
else globalThis.PulseAI=(()=>{
  const $=id=>document.getElementById(id);
  const train=PulseBeats.filter(r=>!r.wave), test=PulseBeats.filter(r=>r.wave);
  const referenceRanges = [0,1,2].map(column => {
    const sorted = train.map(row=>row.x[column]).sort((a,b)=>a-b);
    return [.005,.995].map(q=>sorted[Math.round(q*(sorted.length-1))]);
  });
  const cache=[], names=["正确识别 V","漏报 V","误报 V","正确识别 N"];
  let rows,groups,group=2,index=0,cut;
  const pct=v=>Number.isFinite(v)?(100*v).toFixed(1)+"%":"—";
  const label=v=>v?"V":"N";
  function draw(reset=false){
    const folds=new URLSearchParams(location.hash.split("?")[1]).get("study")==="folds";
    if(folds&&!globalThis.FoldStudy)return;
    $("foldStudy").hidden=!folds;
    $("beatStudy").hidden=folds;
    document.querySelectorAll(".study-switch a").forEach((a,i)=>a.setAttribute("aria-current",i===Number(folds)?"page":"false"));
    $("aiTitle").textContent=folds?"换一批记录，模型还准吗？":"这一拍是室性早搏吗？";
    $("aiTitle").nextElementSibling.textContent=folds
      ?"每一拍都来自该轮训练未见过的记录。拖动阈值，比较三个模型识别室性早搏（V）时的误报与漏报。"
      :"室性早搏（V）起源于心室，常来得早、波形较宽。让模型从标注中学习，再与正常搏动（N）区分。";
    if(folds) return FoldStudy.draw();
    const mode=$("feature").selectedIndex;
    cache[mode]??=test.map(trainECG(train,mode));
    rows=cache[mode].filter(r=>!$("cohort").value||r.id===$("cohort").value);
    cut=$("cut").value/100;
    $("cutLabel").textContent=cut.toFixed(2);
    $("cut").setAttribute("aria-valuetext",cut.toFixed(2));
    groups=[[],[],[],[]];
    rows.forEach(r=>groups[(1-r.y)*2+Number(r.p<cut)].push(r));
    const [a,b,c,d]=groups.map(g=>g.length);
    $("sampleCount").textContent="训练 "+train.length+" 拍　/　测试 "+rows.length+" 拍 · 点击方格看原图";
    $("scores").innerHTML=["V 召回率","V 精确率","V 类 F1"].map((n,i)=>'<div>'+n+'<b>'+pct([a/(a+b),a/(a+c),2*a/(2*a+b+c)][i])+'</b></div>').join("");
    $("matrix").replaceChildren(...groups.map((g,i)=>{
      const el=document.createElement("button");
      el.innerHTML=names[i]+"<b>"+g.length+"</b>";
      el.disabled=!g.length;
      el.onclick=()=>{group=i;index=0;review()};
      return el;
    }));
    $("comparison").textContent="实际 "+(a+b)+" 个 V，找出 "+a+" 个。判为 V 的 "+(a+c)+" 拍中，"+c+" 个是误报。提高阈值通常会减少误报，也可能漏掉更多 V。";
    if(!groups[group].length) group=groups.findIndex(g=>g.length);
    if(reset || index>=groups[group].length) index=0; review();
  }
  function review(){
    const list=groups[group],r=list[index];
    [...$("matrix").children].forEach((el,i)=>el.setAttribute("aria-pressed",i===group));
    $("beatInfo").textContent=names[group]+" · "+(index+1)+" / "+list.length+"　记录 "+r.id+" · "+(r.s/360).toFixed(3)+" s · MLII";
    const cv=$("caseWave"), w=cv.clientWidth,h=cv.clientHeight;
    const ratio=Math.min(devicePixelRatio||1,2);
    cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio);
    const ctx=cv.getContext("2d");ctx.scale(ratio,ratio);
    const lo=Math.min(...r.wave),hi=Math.max(...r.wave);
    ctx.fillStyle="#4077fa14";ctx.fillRect(w/3,0,w/3,h);
    ctx.strokeStyle="#8fa9ce";ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(w/2,0);ctx.lineTo(w/2,h);ctx.stroke();
    ctx.setLineDash([]);ctx.strokeStyle="#1764d3";ctx.lineWidth=2;ctx.beginPath();
    r.wave.forEach((v,i)=>ctx.lineTo(i*w/216,18+(hi-v)/(hi-lo||1)*(h-48)));ctx.stroke();
    ctx.fillStyle="#395073";ctx.font="12px system-ui";
    ctx.fillText("−300 ms",6,h-6);ctx.fillText("标注点",w/2-17,h-6);ctx.fillText("+300 ms",w-58,h-6);
    const titles=["前间期占比 "+pct(r.x[0]),"等效宽度 "+r.x[1].toFixed(1)+" ms","峰峰值 "+r.x[2].toFixed(2)+" mV"];
    const strongest=r.terms.slice(1).reduce((best,v,i)=>Math.abs(v)>Math.abs(r.terms[best])?i+1:best,1);
    const factor=["心跳间隔","波形宽度","信号振幅"][r.cols[strongest-1]];
    const outlying = r.x.slice(0,3).flatMap((value,column)=>
      value < referenceRanges[column][0] || value > referenceRanges[column][1] ? [titles[column]] : []);
    $("ood-note").textContent = outlying.length ? "建议复核。超出训练样本中央 99% 区间的特征有 "+outlying.join("、")+"。"
      : "三个特征均在训练样本中央 99% 区间内。这项筛查无法排除分布外心拍。";
    const reason=factor+"对这一拍的影响最大，把判断推向"+(r.terms[strongest]>0?"室性早搏":"正常搏动")+"。";
    $("explain").innerHTML='<strong>参考 '+label(r.y)+'　模型 '+label(r.p>=cut)+'　·　V 分数 '+r.p.toFixed(4)+'</strong><p>'+reason+'</p><p>前 / 后间期 '+Math.round(r.pre/0.36)+' / '+Math.round(r.post/0.36)+' ms　·　阴影为波形特征窗口</p>'+
    r.terms.map((v,i)=>'<div class="term"><span>'+(i?titles[r.cols[i-1]]:"截距")+'</span><i style="--bar:'+Math.min(49,Math.abs(v)*7)+'%;--side:'+(v>0?"left":"right")+';--color:'+(v>0?"#d06445":"#2874c9")+'"></i><b>'+(v>0?"+":"")+v.toFixed(2)+'</b></div>').join("")+'<small>负值偏向 N　←　对数几率贡献　→　正值偏向 V</small>';
  }
  for(const id of ["feature","cohort","cut"]) $(id).oninput=draw;
  $("defaultAI").onclick=()=>{$("feature").selectedIndex=$("cohort").selectedIndex=0;$("cut").value=50;group=2;draw(true)};
  function step(d){index=(index+d+groups[group].length)%groups[group].length;review()}
  $("backBeat").onclick=()=>step(-1);
  $("nextBeat").onclick=()=>step(1);
  $("aiSave").onclick=()=>{
    if(!$("foldStudy").hidden) return FoldStudy.download();
    const csv=[["record","sample","reference","prediction","score","threshold","features","rr_ratio","width_ms","amplitude_mv"],
      ...rows.map(r=>[r.id,r.s,label(r.y),label(r.p>=cut),r.p,cut,["all","rhythm","shape"][$("feature").selectedIndex],...r.x])];
    PulseAssets.download("PulseLab-NV.csv",csv);
  };
  return {draw};
})();

