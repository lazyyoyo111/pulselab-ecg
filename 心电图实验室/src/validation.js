"use strict";

// 直方图累加可在拖动阈值时重算 99 个位置，无需逐拍重新预测。
function foldCurves(records){
  return [2,3,4].map(col=>{
    const pos=new Uint32Array(101), neg=new Uint32Array(101);
    let positives=0, n=0;
    for(const {scores} of records) for(const row of scores){
      (row[1]?pos:neg)[Math.floor(row[col]/10000)]++;
      positives+=row[1]; n++;
    }
    const curve=[];
    let tp=pos[100], fp=neg[100];
    for(let k=99;k>=1;k--){
      tp+=pos[k]; fp+=neg[k];
      const fn=positives-tp;
      curve[k]={n,tp,fp,fn,recall:tp/positives,precision:tp/(tp+fp),f1:2*tp/(2*tp+fp+fn)};
    }
    return curve;
  });
}
if(typeof module!=="undefined") module.exports=foldCurves;
else globalThis.FoldStudy=(()=>{
  const $=id=>document.getElementById(id);
  const data=PulseValidation, select=$("foldRecord"), slider=$("foldCut"), canvas=$("foldPlot");
  const colors=["#7551cc","#165ce1","#008375"];
  const names=["基础逻辑回归","扩展逻辑回归","梯度提升树"];
  const pct=x=>Number.isFinite(x)?(x*100).toFixed(2)+"%":"—";
  const curves=new Map();
  let aggregateKey;
  const metadata=globalThis.PulseValidationMetadata;
  const E=PulseEvaluation;
  if(metadata){
    const link=document.createElement("p");
    link.className="description";link.textContent="预测数据 SHA-256 · "+metadata.sha256;
    link.style.overflowWrap="anywhere";
    $("fold-support").after(link);
  }
  const selected=()=>select.value?data.filter(r=>r.id===select.value):data;
  for(const r of data) select.add(new Option("记录 "+r.id+" · 第 "+r.fold+" 折",r.id));

  function plot(series,k){
    const w=canvas.clientWidth, h=canvas.clientHeight;
    const ratio=Math.min(devicePixelRatio||1,2);
    canvas.width=Math.round(w*ratio); canvas.height=Math.round(h*ratio);
    const c=canvas.getContext("2d");
    c.scale(ratio,ratio);
    const x=i=>40+i/100*(w-58), y=f=>14+(1-f)*(h-46);
    c.font="11px system-ui"; c.fillStyle="#526687";
    c.textAlign="right";
    for(let i=0;i<=4;i++){
      c.fillText(i*25+"%",34,y(i/4)+4);
      c.fillStyle="#e4ebf7";c.fillRect(40,y(i/4),w-58,1);c.fillStyle="#526687";
    }
    c.textAlign="center";
    for(let i=0;i<=100;i+=20) c.fillText((i/100).toFixed(1),x(i),h-8);
    c.setLineDash([4,4]);c.strokeStyle="#97a6bc";c.beginPath();
    c.moveTo(x(k),y(0));c.lineTo(x(k),y(1));c.stroke();c.setLineDash([]);
    if(series.every(s=>s.slice(1).every(r=>!Number.isFinite(r.f1)))){
      c.fillText("当前记录没有参考 V 或预测 V",w/2+10,h/2);
    }
    series.forEach((s,j)=>{
      c.beginPath();c.strokeStyle=colors[j];c.lineWidth=2.3;
      let connected=false;
      for(let i=1;i<=99;i++){
        const v=s[i].f1;
        if(!Number.isFinite(v)){connected=false; continue}
        if(connected)c.lineTo(x(i),y(v)); else c.moveTo(x(i),y(v));
        connected=true;
      }
      c.stroke();
      if(!Number.isFinite(s[k].f1))return;
      c.fillStyle=colors[j];c.strokeStyle="white";c.lineWidth=2;
      c.beginPath();c.arc(x(k),y(s[k].f1),4.5,0,2*Math.PI);c.fill();c.stroke();
    });
    canvas.onclick=e=>{slider.value=Math.round((e.offsetX-40)*100/(w-58));draw()};
  }

  function draw(){
    const k=Number(slider.value), model=$("errorModel").selectedIndex;
    if(!curves.size){
      curves.set("",foldCurves(data));
      for(const r of data) curves.set(r.id,foldCurves([r]));
    }
    const series=curves.get(select.value);
    $("foldLabel").textContent=(k/100).toFixed(2);
    slider.setAttribute("aria-valuetext",$("foldLabel").textContent);
    $("modelCards").innerHTML=series.map((curve,j)=>{
      const r=curve[k];
      return '<article class="card" style="--curve:'+colors[j]+'"><h3><i></i>'+names[j]+'<small>'+(j?7:3)+' 项特征</small></h3>'+
        '<strong>'+pct(r.f1)+'</strong> V 类 F1<p>召回率 '+pct(r.recall)+'　精确率 '+pct(r.precision)+'</p>'+
        '<p>找出 '+r.tp+'　漏报 '+r.fn+'　误报 '+r.fp+'</p></article>';
    }).join("");
    plot(series,k);
    let jump=$("review-jump");
    if(!jump){jump=document.createElement("a");jump.id="review-jump";jump.className="action primary";$("errorBars").after(jump)}
    jump.textContent="逐拍核对错误与模型分歧 →";
    jump.href="#review?id="+(select.value||(model===1?"223":"203"))+"&model="+model+"&cut="+k;
    $("modelCards").querySelectorAll("article").forEach((el,i)=>{
      const open=document.createElement("a");open.textContent="查看误报与漏报 →";
      open.href="#review?id="+(select.value||(i===1?"223":"203"))+"&model="+i+"&cut="+k;el.append(open)
    });
    const {tp,fn,n}=series[0][k];
    $("foldCaption").textContent=(select.value?"记录 "+select.value:"五折合并")+"共 "+n.toLocaleString("en-US")+" 拍，其中 "+(tp+fn)+" 拍标为 V。"+
      (tp+fn===0?"没有参考 V，召回率无定义。":"提高阈值可以减少误报，也可能漏掉更多 V。");
    const records=selected();
    const key=select.value+"/"+k;
    if(aggregateKey!==key){
      aggregateKey=key;
      const series=names.map((_,j)=>records.map(r=>curves.get(r.id)[j][k]));
      const groups=records.map(r=>r.id==="202"?"201":r.id);
      E.comparison($("fold-aggregate"),names,series,groups,records.length>1);
      if(metadata && !select.value){
        const causal=metadata.causal;
        const summaries=[records.map(r=>curves.get(r.id)[0][50]),causal].map(PulseStats.summarize);
        $("fold-causal").textContent="固定阈值 0.50 · 基础离线 LR 按拍 F1 "+E.pct(summaries[0].pooled.f1)+
          " · 因果 LR 按拍 F1 "+E.pct(summaries[1].pooled.f1)+
          " · 差值（因果 − 离线） "+((summaries[1].pooled.f1-summaries[0].pooled.f1)*100).toFixed(2)+
          " 个百分点。因果对照等当前拍后 100 ms 再计算波形，仅用已发生的 RR，仍使用参考峰位。";
      }else $("fold-causal").textContent="";
    }
    E.calibration(records,model);
    const top=data.map(r=>({id:r.id,...curves.get(r.id)[model][k]}))
      .filter(r=>r.fp+r.fn>0).sort((a,b)=>(b.fp+b.fn)-(a.fp+a.fn)).slice(0,5);
    const bars=$("errorBars");
    bars.replaceChildren(...top.map(({id,fp,fn})=>{
      const el=document.createElement("button"), scale=100/(top[0].fp+top[0].fn);
      el.setAttribute("aria-pressed",select.value===id);
      el.setAttribute("aria-label","记录 "+id+"，误报 "+fp+"，漏报 "+fn);
      el.innerHTML='<b>'+id+'</b><span><i style="width:'+fp*scale+'%"></i><i style="width:'+fn*scale+'%"></i></span><em>'+fp+' / '+fn+'</em>';
      el.onclick=()=>{select.value=select.value===id?"":id;draw();select.focus({preventScroll:true})};
      return el;
    }));
    if(!top.length)bars.textContent="当前阈值下无误报或漏报";
  }
  function download(){
    const csv=[["record","fold","sample","reference","threshold","lr3","lr7","gbdt7","pred_lr3","pred_lr7","pred_gbdt7"]];
    const k=Number(slider.value);
    for(const {id,fold,scores} of selected()) for(const [s,y,...values] of scores){
      csv.push([id,fold,s,y?"V":"N",k/100,...values.map(v=>v/1e6),...values.map(v=>v>=10000*k?"V":"N")]);
    }
    PulseAssets.download("PulseLab-folds-"+(select.value||"all")+".csv",csv);
  }
  const supports=data.map(({id,fold,scores})=>{
    const v=scores.reduce((total,row)=>total+row[1],0);
    return [id,fold,scores.length-v,v];
  });
  const folds=[1,2,3,4,5].map(fold=>{
    const test=supports.filter(row=>row[1]===fold);
    const train=metadata?.causal.find(row=>row.fold===fold);
    return ["第 "+fold+" 折",fold,test.reduce((n,row)=>n+row[2],0),test.reduce((n,row)=>n+row[3],0),train?.trainN??"—",train?.trainV??"—"];
  });
  E.table($("fold-support"),"各记录与各折的参考支持数",["记录或折","折号","测试 N","测试 V","训练 N","训练 V"],
    [...folds,...supports.map(row=>[...row,"—","—"])]);
  $("fold-score-detail").addEventListener("toggle",()=>E.calibration(selected(),$("errorModel").selectedIndex));
  select.onchange=slider.oninput=$("errorModel").onchange=draw;
  $("resetFolds").onclick=()=>{slider.value=50;select.value="";$("errorModel").selectedIndex=1;draw()};
  return {draw,download};
})();
