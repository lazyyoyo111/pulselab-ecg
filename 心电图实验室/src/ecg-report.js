"use strict";
// Offline A4 export. Draw with system CJK fonts and embed high-resolution page images.
globalThis.EcgReport=async function({title,sections,conclusion,original,source,selected,peaks,parameters,sourceMeta}){
  const pages=[],w=1654,h=2339;
  let cv,g,y;
  function page(name){
    cv=document.createElement("canvas");cv.width=w;cv.height=h;
    g=cv.getContext("2d");g.fillStyle="white";g.fillRect(0,0,w,h);
    g.fillStyle="#1a51cb";g.fillRect(96,90,12,50);
    text("PulseLab   /   心电图实验室",127,128,34,true,"#174bba");
    text(new Date().toLocaleDateString("zh-CN"),1280,128,32);
    text(name,96,248,64,true);
    text("仅供教学与复核，不能替代医生诊断。",96,h-74,29);
    text("P. "+String(pages.length+1).padStart(2,"0"),1450,h-74,29);
    y=335;
  }
  function text(s,x,y,size,bold=false,color="#172d4d"){
    g.fillStyle=color;g.font=(bold?"bold ":"")+size+'px "Microsoft YaHei UI",sans-serif';g.fillText(s,x,y);
  }
  function finish(){
    pages.push(Uint8Array.from(atob(cv.toDataURL("image/jpeg",.96).split(",")[1]),v=>v.charCodeAt(0)));
  }
  function block(label,content){
    const lines=[];let line="";
    g.font='36px "Microsoft YaHei UI",sans-serif';
    for(const c of content){
      if(c==="\n"||g.measureText(line+c).width>w-220){lines.push(line);line=""}
      if(c!=="\n")line+=c;
    }
    if(line)lines.push(line);
    if(y+125+lines.length*55>h-145){finish();page("心电图分析报告 · 续")}
    text(label,100,y,39,true,"#195bc3");y+=62;
    for(const l of lines){text(l,100,y,36);y+=55}
    y+=48;
  }
  page("心电图分析报告");
  block("资料与分析范围",title);
  sections.forEach(([k,v])=>block(k,v));
  block("结果摘要",conclusion);
  block("分析条件", "PulseLab 3.0.0 · "+new Date().toISOString()+" · "+parameters+"。自动结果需人工复核。");
  block("数据来源与许可",sourceMeta || "资料由用户在本机提供，许可由资料持有人确定。");
  finish();
  let combined=false;
  if(original){
    page("原始心电图影像");
    const s=Math.min((w-180)/original.width,(h-580)/original.height);
    g.drawImage(original,90,335,original.width*s,original.height*s);
    y=395+original.height*s;
    text("保留原始比例 · 不含复核框与标记",96,y,31);
    combined=source?.image&&y<980&&source.leads[0].length<=source.fs*10;
    if(!combined)finish();
    else {y+=120;text("重建波形 · 相对幅度",96,y,46,true);y+=82}
  }
  if(source){
    const {fs,leads,names,image}=source;
    const duration=leads[0].length/fs;
    const segments=Math.ceil(duration/10);
    const rows=leads.length*segments;
    for(let k=0;k<rows;k++){
      if(k%6===0&&!combined)page(image?"重建波形 · 相对幅度":"原始数字波形 · mV");
      const n=Math.floor(k/segments),i=k%segments,x=leads[n];
      const a=i*fs*10,b=Math.min(a+10*fs,x.length);
      const series=x.subarray(a,b);
      const lo=Math.min(...series),hi=Math.max(...series);
      text(names[n]+"     "+a/fs+" – "+(b/fs).toFixed(2)+" s"+(n===selected?"    /    橙点为候选心拍":""),100,y,29,true);
      y+=22;
      g.fillStyle="#f4f8fe";g.fillRect(100,y,1450,204);
      g.fillStyle="#d6e4f8";
      for(let j=0;j<=10;j++)g.fillRect(100+j*145,y,1,204);
      const px=j=>100+(j-a)*145/fs;
      g.strokeStyle="#135193";g.lineWidth=2.6;g.beginPath();
      for(let j=a;j<b;j++)g.lineTo(px(j),y+20+168*(hi-x[j])/(hi-lo||1));
      g.stroke();
      if(n===selected)for(const j of peaks)if(j>=a&&j<b){
        g.beginPath();g.arc(px(j),y+10,6,0,2*Math.PI);g.fillStyle="#df621e";g.fill();
      }
      text("范围 "+lo.toFixed(2)+" 至 "+hi.toFixed(2)+(image?"（相对单位）":" mV"),100,y+239,26);
      y+=290;
      if(k===rows-1&&source.image&&peaks.length>1&&y<1840){
        y+=25;text("逐拍复核 · 峰位置与前一间期",100,y,38,true,"#1a51cb");y+=70;
        const limit=Math.min(peaks.length,Math.floor((2110-y)/55)*3);
        for(let i=0;i<limit;i++){
          const x0=100+(i%3)*490, y0=y+Math.floor(i/3)*55;
          text((i+1)+"    "+(peaks[i]/fs).toFixed(3)+" s    "+(i?Math.round((peaks[i]-peaks[i-1])*1000/fs)+" ms":"—"),x0,y0,32);
        }
        if(limit<peaks.length)text("此处列出前 "+limit+" 拍，全部数据可在页面导出。",100,2160,28);
      }
      if(k%6===5||k===rows-1)finish();
    }
  }
  const parts=[],offsets=[0],bytes=new TextEncoder();
  let offset=0;
  function push(v){const b=typeof v==="string"?bytes.encode(v):v;parts.push(b);offset+=b.length}
  function obj(id,s){offsets[id]=offset;push(id+" 0 obj\n"+s+"\nendobj\n")}
  push("%PDF-1.4\n");
  obj(1,"<< /Type /Catalog /Pages 2 0 R >>");
  obj(2,"<< /Type /Pages /Count "+pages.length+" /Kids ["+pages.map((_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  pages.forEach((img,i)=>{
    const id=3+i*3;
    obj(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im "+(id+2)+" 0 R >> >> /Contents "+(id+1)+" 0 R >>");
    const cmd="q 595 0 0 842 0 0 cm /Im Do Q\n";
    obj(id+1,"<< /Length "+cmd.length+" >>\nstream\n"+cmd+"endstream");
    offsets[id+2]=offset;
    push((id+2)+" 0 obj\n<< /Type /XObject /Subtype /Image /Width "+w+" /Height "+h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+img.length+" >>\nstream\n");
    push(img);push("\nendstream\nendobj\n");
  });
  const start=offset;
  push("xref\n0 "+offsets.length+"\n0000000000 65535 f \n");
  offsets.slice(1).forEach(n=>push(String(n).padStart(10,"0")+" 00000 n \n"));
  push("trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n");
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob(parts,{type:"application/pdf"}));
  link.download="PulseLab-心电分析报告.pdf";link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
};
