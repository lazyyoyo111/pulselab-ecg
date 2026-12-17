"use strict";
globalThis.Intake=(()=>{
  const $=id=>document.getElementById(id), E=PulseEngine;
  let source,results,activeCsv,pageDoc,pdfTask,pdfWorker,pdfWorkerProxy,pdfRender,original,rect,trace,version=0,drag;
  const labels=["心率 HR","PR 间期","QRS 时限","QT 间期","校正 QTc","QRS 电轴"];
  const units=["bpm","ms","ms","ms","ms","°"];
  const notes=["每分钟的心跳次数。活动、情绪和用药都能影响读数。","从心房开始激动到心室开始激动，反映房室传导。","反映心室电激动传播时间。较宽时需核对形态、导联和起搏情况。","从心室开始激动到复极结束，受心率影响。","按心率校正的 QT。不同校正公式、年龄和性别会影响解释。","表示心室激动在额面的平均方向，需结合多导联和电极位置解读。"];
  const ranges=[[60,100],[120,200],[null,120],null,null,[-30,90]];
  const boxes=labels.map((s,i)=>{
    const el=document.createElement("label");el.textContent=s+" · "+units[i];
    const input=document.createElement("input");input.type="number";input.placeholder="未提供";input.step="any";input.inputMode="decimal";
    input.oninput=()=>{readingMode="";refresh();$("readingResult").replaceChildren();$("confirmValues").checked=false};
    el.append(input);$("values").append(el);return input;
  });
  let automatic,scanNote="",readingMode="",pending=false;
  function reject(msg){
    $("inStatus").classList.add("invalid");
    status(msg+" 请重新上传清晰的心电图或仪器导出的原始文件。");
    $("retry").hidden=false;
    enableExport(false);
    $("inStatus").scrollIntoView({block:"center"});
  }
  for(const id of ["pickECG","retry"]){
    $(id).addEventListener("click",()=>$("uploadECG").click());
  }
  function enableExport(enabled){
    $("savePDF").disabled=$("savePDFInline").disabled=!enabled;
  }
  function cancelPDF(){
    pdfRender?.cancel();
    pdfRender=null;
    const task=pdfTask;
    pdfTask=null;
    const worker=pdfWorker;
    pdfWorker=null;
    if(task) void task.destroy().catch(()=>{});
    worker?.terminate();
    pdfWorkerProxy?.destroy();
    pdfWorkerProxy=null;
    pageDoc=null;
  }
  function refresh(){
    const n=$("leadPick").selectedIndex, r=results?.[n];
    const sections=[];
    const notes=[];
    if(scanNote)sections.push(["影像识别",scanNote]);
    if(automatic&&!source){
      const {spikes,gaps,typical}=automatic;
      const changes=gaps.filter(v=>Math.abs(v/typical-1)>.25).length;
      sections.push(["相对节律","最长连续曲线上识别出 "+spikes.length+" 个候选尖峰。"+gaps.length+" 个相邻间距中，"+changes+" 个偏离中位数超过 25%。倾斜、重叠和断线会影响结果。"]);
      notes.push("可观察相对间距。缺少可靠时标，暂不估算心率与实际间期。");
    }
    if(r){
      sections.push(["节律与信号质量",$("summaryText").textContent]);
      if(!r.bad){
        sections.push(["间期分析","共 "+r.peaks.length+" 个候选心拍。中位 RR "+val(r.median)+" ms，RR 标准差 "+val(r.spread)+" ms，相邻差均方根 "+val(r.rmssd)+" ms。未剔除异位搏动与伪差，短时波动不用于判断自主神经功能。"]);
        if(r.flags.length)sections.push(["建议复核的位置",r.flags.slice(0,8).map(({v,i})=>(r.peaks[i+1]/source.fs).toFixed(2)+" s（"+val(v)+" ms）").join("、")+"。优先核对原始曲线与峰位。"]);
        const bpm=val(r.bpm);
        notes.push("当前导联估计心率 "+bpm+" 次/分，"+(bpm<60?"低于":bpm>100?"高于":"位于")+"成人静息教学参考范围（60–100 次/分）。"+(r.flags.length?"存在明显间期偏差，建议结合原图复核。":"本段未发现超过所设阈值的间期偏差。"));
      }else notes.push("当前导联不足以可靠估计心率，建议更换导联或重新采集。");
      if(results.length>1)sections.push(["各导联估计心率（次/分）",results.map((row,i)=>source.names[i]+" "+(row.bad?"需复核":val(row.bpm))).join("　")]);
    }
    if(readingMode){
      const rows=[...$("readingResult").children];
      for(const row of rows)sections.push([row.querySelector("strong")?.textContent||"QT 校正",row.lastChild===row.firstChild?row.textContent:[...row.childNodes].slice(1).map(c=>c.textContent).join("")]);
      const flagged=rows.filter(p=>/低于范围|高于或达到/.test(p.textContent)).map(p=>p.firstChild.textContent.trim());
      notes.push(readingMode+"。"+(flagged.length?"建议重点核对 "+flagged.join("、")+"。":"仅解释可读取的项目，未提供的指标无法判断。"));
    }
    if(r&&r.history.length)sections.push(["人工复核","当前导联已调整 "+r.history.length+" 次。导出基于调整后的候选位置。"]);
    const title=[original?(pageDoc?"上传 PDF · 第 "+$("pdfPages").value+" 页 / 共 "+pageDoc.numPages+" 页":"上传心电图影像"):"",r?$("sourceLabel").textContent:"",readingMode].filter(Boolean).join(" · ");
    const conclusion=notes.join(" ")+" 以上仅描述当前资料，无法据此确定或排除心律失常、缺血等疾病。";
    $("outcome").hidden=!notes.length;
    enableExport(Boolean(notes.length) && !pending);
    $("analysisRows").replaceChildren();
    for(const [name,body] of sections){
      const p=document.createElement("p"),b=document.createElement("b");b.textContent=name;
      p.append(b,document.createTextNode(body));$("analysisRows").append(p);
    }
    $("finalNote").textContent=conclusion;
    Files.progress({r,source,original,readingMode});
    return {title,sections,conclusion,original,source,selected:n,peaks:r?.peaks};
  }
  let exporting=false;
  let redactions=[], redacting=false;
  async function exportPdf(){
    if(pending || exporting)return;
    const details=refresh();
    if($("savePDF").disabled)return;
    if(original&&$("includeImage").checked&&!window.confirm("导出的 PDF 会包含当前原图。如果图中有姓名、条码等个人信息，分享前请先遮盖并核对。继续导出？"))return;
    exporting=true;
    enableExport(false);
    const id=version;
    try{
      await EcgReport({...details, original:$("includeImage").checked?(redactions.length?redactedCopy():details.original):null, sourceMeta:source?.publicDataset, parameters:source ?
        "采样率 "+source.fs+" Hz · "+source.names.length+" 导联 · 自适应斜率法（检出倾向 50）" : "报告影像或手工读数"});
      if(id===version){status("报告已生成。");document.querySelector(".steps span:last-child").classList.add("done")}
    }catch{
      if(id===version)status("报告生成失败，请缩短记录或换用较小的图片后重试。");
    }finally{
      exporting=false;
      if(id===version)refresh();
    }
  }
  for(const id of ["savePDF","savePDFInline"]) $(id).addEventListener("click",exportPdf);
  function inspect(img,values=[],duration=null){
    put(img);Files.picture(img);
    automatic=PaperScan.extract(paper);
    const readable=values.filter(v=>v!==null).length>=2&&values.slice(1,5).some(v=>v!==null);
    if(!automatic&&!readable){
      $("picture").hidden=false;
      $("measureReport").hidden=true;
      reject("未能可靠识别连续心电波形或成组仪器读数。请检查方向、清晰度、反光和页面内容。");
      return;
    }
    if(automatic){
      const {left,top,bottom,width,scale}=automatic;
      ctx.strokeStyle="#2162dc";ctx.lineWidth=Math.max(1,paper.width/800);
      ctx.strokeRect(left/scale,top/scale-5,width/scale,(bottom-top)/scale+10);
      scanNote="自动定位一行连续曲线，覆盖图像宽度的 "+Math.round(width/scale/paper.width*100)+"%。"+(duration?"已按原始示例标尺校准 10 秒。":"蓝框标示识别范围。可补充该段的真实时长，或另选区域复核。");
      $("autoTiming").hidden=!!duration;
      if(duration)load(PaperScan.timed(automatic,duration));
    }else scanNote="读取本页仪器文字。未能独立提取连续波形，无法用原始信号验证读数。";
    if(readable){
      values.forEach((v,i)=>boxes[i].value=v??"");
      interpret(true);
    }
    status("已完成本地分析。请核对原图、导联和单位。");
    refresh();
    $("outcome").scrollIntoView({block:"start"});
  }
  $("timeApply").onclick=()=>{
    const sec=Number($("timeValue").value);
    if(!automatic||sec<2||sec>30||automatic.width/sec<80){
      $("timeHelp").textContent="请核对时长，应为 2–30 秒，图像每秒至少 80 像素。";return;
    }
    try{
      load(PaperScan.timed(automatic,sec));
      scanNote="按用户提供的蓝框时长 "+sec+" 秒重建相对波形。";
      $("timeHelp").textContent="已按输入时长更新。";
      refresh();
    }catch(e){$("timeHelp").textContent=e.message}
  };
  function status(msg){$("inStatus").textContent=msg}
  function clear({ keepPDF=false }={}){
    Files.reset();automatic=null;scanNote=readingMode="";pending=false;
    $("cancelIntake").hidden=true;
    activeCsv?.abort();
    activeCsv=null;
    if(!keepPDF)cancelPDF();
    else{pdfRender?.cancel();pdfRender=null}
    enableExport(false);
    $("timeValue").value="";$("timeHelp").textContent="";
    $("inStatus").classList.remove("invalid");
    for(const id of ["retry","outcome","autoTiming"])$(id).hidden=true;
    $("analysisRows").replaceChildren();$("finalNote").textContent="";
    original?.close?.();
    $("traceNote").textContent="";$("eventsTitle").textContent="";version++;
    source=results=original=rect=trace=drag=null;
    redactions=[];redacting=false;
    $("undo-redaction").disabled=true;
    $("redact-image").setAttribute("aria-pressed","false");
    $("redact-note").textContent="";
    for(const id of ["picture","waveReport","measureReport","verifyTrace","pdfPages"]) $(id).hidden=true;
    $("paper").width=0;$("previewTrace").width=0;
    for(const id of ["readingResult","summaryText","leadRows","summaryStats","eventsList","sourceLabel","leadPick","pdfPages"]) $(id).replaceChildren();
    for(const id of ["importWave","trend"]) $(id).width=0;
    $("uploadECG").value=$("seconds").value="";$("confirmValues").checked=false;
    boxes.forEach(b=>b.value="");status("");
  }
  function parse(text){
    const lines=text.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
    const head=lines.shift().split(/[,;\t]/).map(k=>k.trim().replace(/^"|"$/g,""));
    if(!/^(time_s|time_ms|时间\(秒\)|时间\(毫秒\))$/i.test(head[0])||head.length<2||head.length>13)throw Error("首列使用 time_s 或 time_ms，其后 1–12 列导联。请参照示例文件。");
    if(lines.length>120000||lines.length<200)throw Error("请导入 2–120 秒、100–1000 Hz 的短时心电图。");
    const names=head.slice(1);
    if(names.some(n=>!n||n.length>40)||new Set(names).size!==names.length)throw Error("请使用不同的导联名称。");
    const leads=names.map(()=>new Float32Array(lines.length));
    const times=[], scale=names.map(n=>/(?:μ|µ|u)v\)?$/i.test(n)?.001:1);
    lines.forEach((line,i)=>{
      const a=line.split(/[,;\t]/).map(v=>v.trim().replace(/^"|"$/g,""));
      if(a.length!==head.length||a.some(v=>!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v)||!Number.isFinite(+v)))throw Error("第 "+(i+2)+" 行有缺失或非数字，请检查文件。");
      times.push(+a[0]/(/ms|毫秒/i.test(head[0])?1000:1));
      leads.forEach((x,j)=>{const v=a[j+1]*scale[j];if(Math.abs(v)>20)throw Error("第 "+(i+2)+" 行电压超出 ±20 mV，请核对单位。");x[i]=v});
    });
    const fs=Math.round((times.length-1)/(times.at(-1)-times[0]));
    if(!(fs>=100&&fs<=1000&&times.length>=fs*2&&times.length<=fs*120)||times.some((t,i)=>Math.abs((t-times[0])*fs-i)>.15)) throw Error("需等间隔采样，100–1000 Hz、2–120 秒，时间建议保留六位小数。");
    return {fs,names,leads,title:"本地数字心电图"};
  }
  function parseLocalFile(file, signal){
    const body = "self.onmessage = async ({data}) => { try { const parsed = (" + parse.toString() +
      ")(await data.text()); self.postMessage({parsed}, parsed.leads.map(lead => lead.buffer)); }" +
      " catch (error) { self.postMessage({message: error.message}); } };";
    const url = URL.createObjectURL(new Blob([body], {type:"text/javascript"}));
    return new Promise((resolve,rejectFile)=>{
      const worker = new Worker(url);
      const finish = (error, data) => {
        worker.terminate();
        signal.removeEventListener("abort", abort);
        if(error)rejectFile(error);
        else resolve(data);
      };
      const abort = () => finish(new DOMException("已取消","AbortError"));
      signal.addEventListener("abort",abort,{once:true});
      worker.addEventListener("message",({data})=>finish(data.message ? Error(data.message) : null,data.parsed),{once:true});
      worker.addEventListener("error",()=>finish(Error("无法启动数字文件后台解析。请使用支持 Web Worker 的浏览器。")),{once:true});
      worker.postMessage(file);
    }).finally(()=>URL.revokeObjectURL(url));
  }
  function analyze(x,fs,manual){
    let min=Infinity,max=-Infinity,same=0,longest=0;
    x.forEach((v,i)=>{min=Math.min(min,v);max=Math.max(max,v);same=v===x[i-1]?same+1:0;longest=Math.max(same,longest)});
    const peaks=manual??E.detect(E.prepare(x,fs),fs,"adaptive",50);
    const rr=peaks.slice(1).map((v,i)=>(v-peaks[i])*1000/fs);
    const median=E.median(rr),mean=rr.reduce((a,b)=>a+b,0)/rr.length;
    const flags=rr.map((v,i)=>({v,i})).filter(a=>Math.abs(a.v/median-1)>.25);
    const rmssd=Math.sqrt(rr.slice(1).reduce((s,v,i)=>s+(v-rr[i])**2,0)/(rr.length-1));
    const spread=Math.sqrt(rr.reduce((s,v)=>s+(v-mean)**2,0)/(rr.length-1));
    const bad=max-min<.025||longest>=fs||rr.length<3||60000/mean<20||60000/mean>300;
    return {peaks,rr,median,flags,rmssd,spread,bpm:60000/mean,bad,range:max-min,flat:longest/fs};
  }
  const val=v=>Number.isFinite(v)?Math.round(v):"—";
  function load(data){
    const rows=data.leads.map(x=>{
      const row=analyze(x,data.fs);
      if(!data.image&&data.title==="本地数字心电图"){
        const q=E.quality(x,data.fs);
        row.bad ||= q.noiseRatio>.16||q.clipRatio>.15;
      }
      return {...row,history:[]};
    });
    if(rows.every(r=>r.bad||r.bpm<20||r.bpm>300))
      throw Error("没有足够的可用心拍，可能是平直信号、干扰或时长不足。请使用包含至少 4 拍的清晰片段。");
    source=data;results=rows;Files.instruments(data);
    $("waveReport").hidden=false;
    $("leadPick").replaceChildren(...data.names.map((name,i)=>new Option(name,i)));
    $("leadPick").selectedIndex=Math.max(0,results.findIndex(r=>!r.bad));
    $("sourceLabel").textContent=data.title+" · "+data.names.length+" 导联 · "+data.fs+" Hz · "+(data.leads[0].length/data.fs).toFixed(2)+" s";
    $("leadRows").replaceChildren(...results.map((r,i)=>{
      const btn=document.createElement("button");
      btn.textContent=data.names[i]+"　"+(r.bad?"请复核":val(r.bpm)+" bpm")+"　·　"+r.peaks.length+" 拍";
      btn.onclick=()=>{$("leadPick").selectedIndex=i;selectLead()};return btn;
    }));
    selectLead();status("已生成分析。请先检查波形与橙色检测线是否对齐。");
    $("waveReport").scrollIntoView({block:"start"});
  }
  function revise(kind,e){
    const n=$("leadPick").selectedIndex,{leads,fs}=source;
    const {peaks,history}=results[n];
    let next;
    if(kind==="undo")next=history.pop();
    else if(kind==="reset")history.length=0;
    else{
      if(!$("editPeak").checked)return;
      const s=PulseCharts.pointer($("importWave"),e.clientX);
      const near=peaks.findIndex(v=>Math.abs(v-s)<=.10*fs);
      if(near<0&&peaks.some(v=>Math.abs(v-s)<.20*fs)){
        $("editTip").textContent="距离已有标记太近，请放大后核对。";return;
      }
      next=near<0?[...peaks,s].sort((a,b)=>a-b):peaks.filter((v,i)=>i!==near);
      history.push(peaks);
    }
    results[n]={...analyze(leads[n],fs,next),history};
    selectLead(true);
  }
  $("importWave").onclick=e=>revise("edit",e);
  $("undoPeak").onclick=()=>revise("undo");
  $("resetPeak").onclick=()=>revise("reset");
  function selectLead(keep=false){
    const n=$("leadPick").selectedIndex,r=results[n],x=source.leads[n];
    [...$("leadRows").children].forEach((b,i)=>b.setAttribute("aria-pressed",i===n));
    $("summaryStats").replaceChildren(...["估计心率 · bpm","候选心拍 · 个","中位 RR · ms","相邻差均方根 · ms","RR 标准差 · ms"].map((label,i)=>{
      const node=document.createElement("div"),v=document.createElement("strong");
      v.textContent=r.bad&&i!==1?"—":val([r.bpm,r.peaks.length,r.median,r.rmssd,r.spread][i]);node.append(label,v);return node;
    }));
    const note=r.bad?"可用间期不足、振幅过小或出现连续平直段。已隐藏节律统计，请换导联或检查原始数据。":
      "按首末候选心拍之间的时间计算，平均约 "+val(r.bpm)+" 次/分。相邻心跳间隔为 "+val(Math.min(...r.rr))+"–"+val(Math.max(...r.rr))+" ms。共 "+r.flags.length+" 个间隔偏离本段中位数超过 25%。这个阈值只用于定位复核，漏检、多检和真实节律变化都可能造成偏差。";
    $("summaryText").textContent=source.names[n]+" · "+(r.history.length?"手工校正 "+r.history.length+" 次。":"自动检测。")+note+" "+(source.image?"图片重建仅供粗略观察，纵轴为相对幅度。":"峰峰值 "+r.range.toFixed(2)+" mV。")+" 最长连续相同读数 "+r.flat.toFixed(2)+" s。";
    $("eventsList").replaceChildren(...(r.bad?[]:r.flags).slice(0,24).map(({v,i})=>{
      const btn=document.createElement("button");btn.textContent=(r.peaks[i+1]/source.fs).toFixed(2)+" s · "+val(v)+" ms";
      btn.onclick=()=>{$("scrollWave").value=Math.round(1000*(r.peaks[i]/source.fs-1));paint()};return btn;
    }));
    $("eventsTitle").textContent=r.bad?"信号需复核":r.flags.length?"点击定位间期偏差（最多列出前 24 项）":"当前导联未发现超过阈值的间期偏差";
    $("undoPeak").disabled=$("resetPeak").disabled=!r.history.length;
    $("editTip").textContent="点击波形补标，点击已有标记 ±100 ms 内删除。";
    if(keep!==true){$("scrollWave").value=0;$("editPeak").checked=false}
    [...$("leadRows").children].forEach((btn,i)=>{
      const item=results[i];
      btn.textContent=source.names[i]+"　"+(item.bad?"请复核":val(item.bpm)+" bpm")+"　·　"+item.peaks.length+" 拍";
    });
    refresh();paint();if($("rrImport")?.parentElement.open)Intake.showRR();
  }
  function paint(){
    if(!source||$("view-import").hidden)return;
    const n=$("leadPick").selectedIndex,r=results[n],signal=source.leads[n],fs=source.fs;
    const duration=Math.min(+$("spanWave").value,signal.length/fs);
    $("scrollWave").max=Math.floor((signal.length/fs-duration)*1000);
    const start=$("scrollWave").value/1000;
    PulseCharts.wave($("importWave"),{signal,fs,start,duration,detections:r.peaks});
    const cv=$("trend"),w=cv.clientWidth,h=100;
    const ratio=Math.min(devicePixelRatio||1,2);
    cv.width=Math.round(w*ratio);cv.height=Math.round(h*ratio);const g=cv.getContext("2d");g.scale(ratio,ratio);
    $("scrollWave").setAttribute("aria-valuetext",start.toFixed(2)+" 秒至 "+(start+duration).toFixed(2)+" 秒");
    if(r.bad){g.fillText("有效数据不足",10,50);return}
    const high=Math.max(...r.rr),low=Math.min(...r.rr),dif=high-low||1;
    g.fillStyle="#e0eeff";g.fillRect(w*start*fs/signal.length,0,w*duration*fs/signal.length,h);
    const points=r.rr.map((v,i)=>[r.peaks[i+1]*w/signal.length,82-(v-low)/dif*62]);
    g.strokeStyle="#2068cb";g.lineWidth=1.6;g.beginPath();points.forEach(p=>g.lineTo(...p));g.stroke();
    points.forEach(([a,b],i)=>{g.fillStyle=Math.abs(r.rr[i]/r.median-1)>.25?"#df6429":"#2068cb";g.beginPath();g.arc(a,b,3,0,7);g.fill()});
    g.fillStyle="#193d67";g.fillText(val(high)+" ms",3,13);g.fillText(val(low)+" ms",3,97);
  }
  $("leadPick").onchange=selectLead;
  $("scrollWave").oninput=$("spanWave").onchange=paint;
  $("trend").onclick=e=>{if(source){$("scrollWave").value=1000*(e.offsetX/e.target.clientWidth*source.leads[0].length/source.fs-$("spanWave").value/2);paint()}};
  $("saveRR").onclick=()=>{
    const n=$("leadPick").selectedIndex,r=results[n];
    PulseAssets.download("PulseLab-RR.csv",[["lead_index","time_s","RR_ms","review","source","quality","manual_edits"],
      ...r.peaks.map((p,i)=>[n+1,p/source.fs,r.rr[i-1]??"",i&&!r.bad?+!!(Math.abs(r.rr[i-1]/r.median-1)>.25):"",source.image?"image":"signal",r.bad?"check":"unverified",r.history.length])]);
  };
  $("sampleCSV").onclick=()=>{
    const clip=PulseIntakeDemo("100");
    PulseAssets.download("MIT100.csv",[["time_s","MLII_mV","V5_mV"],
      ...Array.from(clip.leads[0],(v,i)=>[(i/clip.fs).toFixed(6),v.toFixed(5),clip.leads[1][i].toFixed(5)])]);
  };
  $("runDemo").onclick=()=>{clear();const id=$("samplePick").value,d=PulseIntakeDemo(id);load({...d,names:d.meta.map(m=>m.name),title:"公开示例 MIT-BIH "+id,publicDataset:"MIT-BIH Arrhythmia Database 1.0.0 · PhysioNet · ODC-BY-1.0"})};
  $("erase").addEventListener("click",()=>{
    if(!window.confirm("清除导入页内存中的文件、读数和手工标记？上传资料没有写入 localStorage 或 IndexedDB。学习进度仍可从首页单独清除。此操作也会取消正在读取的文件。"))return;
    clear();status("本页导入内容已清除。");
  });
  $("cancelIntake").addEventListener("click",()=>{clear();status("已取消读取。")});
  $("redact-image").addEventListener("click",()=>{
    redacting=!redacting;
    $("redact-image").setAttribute("aria-pressed",String(redacting));
    $("redact-note").textContent=redacting ? "在图上拖动矩形覆盖姓名、条码等区域。导出只使用遮盖后的影像。" : "";
  });
  $("undo-redaction").addEventListener("click",()=>{
    redactions.pop();$('photoTools').rebuild?.();
    drawPaper();
  });
  $("manualRead").onclick=()=>{clear();$("measureReport").hidden=false};
  $("readValues").onclick=()=>interpret(false);
  function interpret(auto){
    readingMode="";refresh();
    const out=$("readingResult");out.replaceChildren();
    if(!auto&&!$("confirmValues").checked){out.textContent="请先对照原报告逐项核实并勾选确认。";return}
    const values=boxes.map(b=>b.value===""?null:+b.value);
    if(values.every(v=>v===null)||boxes.some((b,i)=>b.validity.badInput||values[i]!==null&&(i===5?Math.abs(values[i])>180:values[i]<=0||values[i]>2000))){out.textContent="请检查单位并至少填写一项有效读数。";return}
    values.forEach((v,i)=>{
      if(v===null)return;
      const row=document.createElement("p"),strong=document.createElement("strong"),ref=ranges[i];
      strong.textContent=labels[i]+"　"+v+" "+units[i]+"　";
      const flag=ref?(ref[0]!==null&&v<ref[0]?"低于范围":(i===2?v>=120:v>ref[1])?"高于或达到上界，需复核":"在范围内"):"结合心率及个人情况复核";
      row.append(strong,ref?"成人静息教学参考 "+(i===2?"<120":ref.join("–"))+" "+units[i]+"（"+flag+"）。":"",notes[i]);out.append(row);
    });
    if(values[0]&&values[3]){
      const p=document.createElement("p"),rr=60/values[0];
      p.textContent="以平均心率估算 RR 为 "+val(rr*1000)+" ms。用同一 QT 粗算，Bazett 校正 "+val(values[3]/Math.sqrt(rr))+" ms，Fridericia 校正 "+val(values[3]/Math.cbrt(rr))+" ms。节律不齐时平均间期可能失真，需核实原始测量。";out.append(p);
    }
    readingMode=auto?"PDF 自动提取，尚未人工核实":"用户核对的仪器读数";
    refresh();
  }
  const paper=$("paper"),ctx=paper.getContext("2d",{willReadFrequently:true});
  function drawPaper(){
    if(!original)return;
    ctx.drawImage(original,0,0);
    ctx.fillStyle="black";
    for(const box of redactions)ctx.fillRect(...box);
    $("undo-redaction").disabled=!redactions.length;
  }
  function redactedCopy(){
    const copy=document.createElement("canvas");
    copy.width=original.width;copy.height=original.height;
    const g=copy.getContext("2d");
    g.fillStyle="white";g.fillRect(0,0,copy.width,copy.height);
    g.drawImage(original,0,0);
    g.fillStyle="black";
    for(const box of redactions)g.fillRect(...box);
    return copy;
  }
  function put(img){
    original=img;paper.width=img.width;paper.height=img.height;
    ctx.fillStyle="white";ctx.fillRect(0,0,img.width,img.height);ctx.drawImage(img,0,0);
    $("picture").hidden=$("measureReport").hidden=false;
    status("请核对报告测量值，或在原图上框选一段清晰的单导联。");
  }
  async function renderPDF(id){
    const doc=pageDoc, page=await doc.getPage(+$("pdfPages").value);
    if(id!==version)return;
    try{
      const unit=page.getViewport({scale:1});
      const scale=Math.min(2600/Math.max(unit.width,unit.height),Math.sqrt(6_000_000/(unit.width*unit.height)));
      if(!Number.isFinite(scale)||scale<=0)throw Error("PDF 页面尺寸无效。");
      const viewport=page.getViewport({scale});
      const cv=document.createElement("canvas");cv.width=Math.max(1,Math.floor(viewport.width));cv.height=Math.max(1,Math.floor(viewport.height));
      const render=page.render({canvasContext:cv.getContext("2d"),viewport,annotationMode:0});
      pdfRender=render;
      try{await render.promise}finally{if(pdfRender===render)pdfRender=null}
      if(id!==version)return;
      const content=(await page.getTextContent()).items.map(t=>t.str).join(" ");
      if(id!==version)return;
      const values=PaperScan.readings(content);
      inspect(cv,values);
      if(doc.numPages>1&&$("retry").hidden===false){
        values.forEach((v,i)=>boxes[i].value=v??"");
        $("measureReport").hidden=!values.some(v=>v!==null);
      }
    }finally{page.cleanup()}
  }

  let pdfLibrary;
  function pdfModuleUrl(name){
    let bytes=Uint8Array.from(atob(globalThis[name]),c=>c.charCodeAt(0));
    if(name==="pdf.worker"){
      // Chromium rejects module workers started from a file page's opaque origin.
      // Keep PDF.js in a dedicated classic worker. Its global handler is already installed by the vendor code.
      const code=new TextDecoder().decode(bytes)
        .replaceAll("import.meta.url","self.location.href")
        .replace(/export\{WorkerMessageHandler\};\s*$/,"");
      bytes=new TextEncoder().encode(code);
    }
    return URL.createObjectURL(new Blob([bytes],{type:"text/javascript"}));
  }
  function loadPdf(){
    pdfLibrary??=Promise.all([PulseAssets.script("vendor/pdf.js"),PulseAssets.script("vendor/pdf.worker.js")])
      .then(async()=>{
        const moduleUrl=pdfModuleUrl("pdf");
        const workerUrl=pdfModuleUrl("pdf.worker");
        try{
          const lib=await import(moduleUrl);
          lib.GlobalWorkerOptions.workerSrc=workerUrl;
          return lib;
        }catch(error){
          URL.revokeObjectURL(workerUrl);
          throw error;
        }finally{URL.revokeObjectURL(moduleUrl)}
      }).catch(error=>{pdfLibrary=null;throw error});
    return pdfLibrary;
  }

  const maxPdfPages=40;
  async function open(file){
    clear();if(!file)return;
    const id=version;
    status("正在本机检查文件与信号质量…");
    pending=true;
    $("cancelIntake").hidden=false;
    try{
      if(!file.size)throw Error("文件为空。");
      if(file.size>25*1024*1024)throw Error("文件超过 25 MB，请截取需要分析的片段。");
      if(/\.(csv|tsv|txt)$/i.test(file.name)){
        const job=new AbortController();
        activeCsv=job;
        try{
          const parsed=await parseLocalFile(file,job.signal);
          if(id===version){load(parsed);$("outcome").scrollIntoView({block:"start"})}
        }finally{if(activeCsv===job)activeCsv=null}
        return;
      }
      if(/\.pdf$/i.test(file.name)){
        const [lib,bytes]=await Promise.all([loadPdf(),file.arrayBuffer()]);
        if(id!==version)return;
        const worker = new Worker(lib.GlobalWorkerOptions.workerSrc);
        pdfWorker=worker;
        const workerProxy = new lib.PDFWorker({port:worker});
        pdfWorkerProxy=workerProxy;
        const failed = new Promise((_,rejectWorker)=>worker.addEventListener("error",
          event=>rejectWorker(Error(event.message || "无法启动 PDF 后台线程。")), {once:true}));
        const task=lib.getDocument({data:bytes,worker:workerProxy,isEvalSupported:false,useSystemFonts:true,
          enableXfa:false,maxImageSize:20000000,isOffscreenCanvasSupported:false});
        pdfTask=task;
        const doc=await Promise.race([task.promise,failed]);
        if(id!==version)return;
        if(doc.numPages>maxPdfPages)throw Error("PDF 最多支持 "+maxPdfPages+" 页，请截取需要分析的页。");
        pageDoc=doc;
        $("pdfPages").replaceChildren(...Array.from({length:doc.numPages},(_,i)=>new Option("第 "+(i+1)+" 页",i+1)));
        $("pdfPages").hidden=doc.numPages===1;
        await renderPDF(id);return;
      }
      if(!/\.(png|jpg|jpeg|webp)$/i.test(file.name))throw Error("请上传 CSV、TSV、文本、PDF、PNG、JPG 或 WebP。");
      const sig=new Uint8Array(await file.slice(0,12).arrayBuffer());
      const magic=String.fromCharCode(...sig);
      if(!((/\.png$/i.test(file.name)&&magic.startsWith("\x89PNG\r\n\x1a\n"))||
        (/\.jpe?g$/i.test(file.name)&&sig[0]===255&&sig[1]===216&&sig[2]===255)||
        (/\.webp$/i.test(file.name)&&magic.startsWith("RIFF")&&magic.endsWith("WEBP"))))
        throw Error("图片内容与文件格式不一致。");
      const img=await createImageBitmap(file);
      if(img.width*img.height>24000000){img.close();throw Error("图片过大，请裁剪至 2400 万像素以内。")}
      const hash=globalThis.crypto?.subtle?await crypto.subtle.digest("SHA-256",await file.arrayBuffer()):new ArrayBuffer(0);
      const known=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("")==="d21282aa630d18dbc74ea18d1bcfc3210629e98da7da92fb6bb00d28145866c1";
      if(id===version)inspect(img,[],known?10:null);
      else img.close();
    }catch(e){
      if(id!==version)return;
      cancelPDF();
      if (/\.pdf$/i.test(file.name)) console.warn("PDF 本地读取失败",e.message);
      reject(e.message?.startsWith("PDF 最多") ? e.message :
        /\.pdf$/i.test(file.name)?"无法解析本页 PDF，请使用无密码的文件或上传页面截图。":
        e.name==="InvalidStateError"?"图片内容损坏或格式与后缀不符。":e.message);
    }finally{
      if(id===version){pending=false;$("cancelIntake").hidden=true;refresh()}
    }
  }
  $("pdfPages").onchange=async()=>{
    const select=$("pdfPages"),opts=[...select.options],n=select.value;
    clear({keepPDF:true});select.replaceChildren(...opts);select.value=n;select.hidden=false;
    $("picture").hidden=false;
    pending=true;
    $("cancelIntake").hidden=false;
    const id=version;
    try{await renderPDF(id)}catch{if(id===version)reject("该页读取失败，请换页或上传截图。")}
    finally{if(id===version){pending=false;$("cancelIntake").hidden=true;refresh()}}
  };
  $("uploadECG").onchange=e=>open(e.target.files[0]);
  $("dropArea").ondragover=e=>e.preventDefault();
  $("dropArea").ondrop=e=>{e.preventDefault();open(e.dataTransfer.files[0])};
  const pos=e=>[Math.round(Math.min(paper.width,Math.max(0,e.offsetX*paper.width/paper.clientWidth))),Math.round(Math.min(paper.height,Math.max(0,e.offsetY*paper.height/paper.clientHeight)))];
  function resetTrace(){
    trace=null;$("verifyTrace").hidden=true;
  }
  let draft=null;
  paper.onpointerdown=e=>{
    if(!original||!e.isPrimary||e.button!==0)return;
    resetTrace();paper.setPointerCapture(e.pointerId);drag=pos(e);draft=null;
  };
  paper.onpointermove=e=>{
    if(!drag)return;
    const [a,b]=drag,[x,y]=pos(e);
    draft=[Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)];
    drawPaper();
    ctx.fillStyle=redacting?"black":"#3a88f426";ctx.fillRect(...draft);
    if(!redacting){ctx.strokeStyle="#0671ed";ctx.lineWidth=paper.width/450;ctx.strokeRect(...draft)}
  };
  paper.onpointercancel=()=>{drag=draft=null;drawPaper()};
  paper.onpointerup=()=>{
    if(!drag)return;
    if(redacting&&draft&&draft[2]>1&&draft[3]>1){
      redactions.push(draft);$('photoTools').rebuild?.();
      $("redact-note").textContent="已遮盖 "+redactions.length+" 个区域。多页 PDF 每次导出当前页。";
      drawPaper();
    }else if(!redacting)rect=draft;
    drag=draft=null;
  };
  $("seconds").oninput=resetTrace;
  $("extractTrace").onclick=()=>{
    resetTrace();
    const sec=+$("seconds").value;
    if(!Number.isFinite(sec)||!rect||rect[2]<200||rect[3]<24||sec<2||sec>30||rect[2]/sec<80){$("traceNote").textContent="请框选单行波形，宽度至少 200 像素、每秒至少 80 像素，填写 2–30 秒的实际时长。";return}
    const [x,y,w,h]=rect;
    drawPaper();
    const pixels=ctx.getImageData(...rect).data,ys=[];
    let missing=0,ambiguous=0;
    for(let i=0;i<w;i++){
      let total=0,n=0,runs=0,on=false;
      for(let j=0;j<h;j++){
        const k=4*(j*w+i),ink=Math.max(pixels[k],pixels[k+1],pixels[k+2])<145;
        if(ink){if(!on)runs++;total+=j;n++}on=ink;
      }
      if(!n)missing++;
      if(runs>1)ambiguous++;
      ys.push(n?total/n:ys.at(-1)??h/2);
    }
    if(missing>w*.06||ambiguous>w*.24||Math.max(...ys)-Math.min(...ys)<9){$("traceNote").textContent="波形不连续、对比度不足或有多条曲线。请避开文字、网格和校准标记重新框选。";return}
    const cv=$("previewTrace");cv.width=w;cv.height=h;const g=cv.getContext("2d");g.drawImage(paper,x,y,w,h,0,0,w,h);g.strokeStyle="#1476ff";g.lineWidth=Math.max(1,w/700);g.beginPath();ys.forEach((v,i)=>g.lineTo(i,v));g.stroke();
    const fs=Math.min(500,Math.max(100,Math.round(w/sec)));
    trace={fs,names:["图像相对幅度"],title:"单导联图片估计 · 手动定时 "+sec+" s",image:true,leads:[Float32Array.from({length:Math.round(sec*fs)},(_,i)=>(h/2-ys[Math.floor(i*w/Math.round(sec*fs))])/h*2)]};
    $("verifyTrace").hidden=false;$("traceNote").textContent="检查蓝线是否全程贴合原曲线。如有错位，请重新框选。";
  };
  $("acceptTrace").onclick=()=>{if(trace)try{
    load(trace);scanNote="按用户框选区域与指定时长重建，纵轴为相对幅度。";refresh();
    $("retry").hidden=true;$("inStatus").classList.remove("invalid");
  }catch(e){$("traceNote").textContent=e.message}};
  function example(d){
    if(source||original||boxes.some(b=>b.value)){
      status("当前分析仍保留。要载入图谱示例，请先清除数据，再从图谱重新进入。");return;
    }
    clear();try{load(d.names?d:{...d,names:d.meta.map(m=>m.name),title:"MIT-BIH "+d.record+" · 原始起点 "+d.start+" s",publicDataset:"MIT-BIH Arrhythmia Database 1.0.0 · PhysioNet · ODC-BY-1.0"})}catch(e){reject(e.message)}
  }
  return {paint,parse,analyze,example,open,clear,load,
      showRR(){const r=results?.[$("leadPick").selectedIndex];const el=$("rrImport");el.replaceChildren();if(!r||r.bad){el.textContent="信号不足";return}Instruments.variability(el,r.rr)},
      photo:()=>original?redactedCopy():null,width:()=>automatic?automatic.width/automatic.scale:0,
      scan(img){clear();inspect(img)},
      fill(values){values.forEach((v,i)=>{if(v!=null){boxes[i].value=v;boxes[i].dispatchEvent(new Event("input"))}});$("measureReport").hidden=false},
      region(y,h){rect=[0,y,paper.width,h];drawPaper();$("seconds").focus()}
    };
})();
