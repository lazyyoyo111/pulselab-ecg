"use strict";
globalThis.PulseStudio=(()=>{
  const $=id=>document.getElementById(id), cv=$("scan"), c=cv.getContext("2d");
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  let paused=motion.matches,visible=false,frame,last=0,time=4,record,mesh,angle=0,render,onscreen=true;
  const layer=document.createElement("canvas");
  function paintHeart(){
    mesh??=PulseHeart.geometry();
    layer.width=880;layer.height=880;
    const g=layer.getContext("2d"),a=angle-.24;
    const project=([x,y,z])=>[440+230*(x*Math.cos(a)+z*Math.sin(a)),505-y*230,z*Math.cos(a)-x*Math.sin(a)];
    const faces=mesh.map(f=>{
      const pts=f.points.map(project);
      return {pts,z:pts.reduce((n,p)=>n+p[2],0)/4,vessel:f.material!==0};
    }).sort((u,v)=>u.z-v.z);
    for(const {pts,z,vessel} of faces){
      const depth=Math.max(0,Math.min(1,(z+.8)/1.6));
      g.beginPath();
      for(const p of pts) g.lineTo(...p.slice(0,2));
      g.closePath();
      g.fillStyle="rgba(9,"+(35+depth*50)+","+(105+depth*70)+",.39)";
      g.fill();
      g.strokeStyle=vessel?"rgba(127,248,255,"+(.22+depth*.42)+")":"rgba(77,198,255,"+(.14+depth*.5)+")";
      g.lineWidth=vessel?1.25:1.1;g.stroke();
      g.fillStyle="#cdffffcc";g.fillRect(pts[0][0]-1,pts[0][1]-1,2.4,2.4);
    }
  }
  function tick(t){
    if(!visible||!onscreen||document.hidden)return;
    if(!paused) frame=requestAnimationFrame(tick);
    if(t && t-last<33)return;
    if(t&&!paused)time+=Math.min((t-last)/1000,.1);
    last=t||performance.now();
    if(time>=record.duration) time=4;
    const w=cv.clientWidth,h=cv.clientHeight,small=innerWidth<=720;
    if(!w)return;
    const scale=Math.min(devicePixelRatio || 1,2);
    if(cv.width!==Math.round(w*scale)||cv.height!==Math.round(h*scale)){
      cv.width=Math.round(w*scale);cv.height=Math.round(h*scale);
    }
    c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,w,h);
    const x=w*(small?.47:.695),y=small?h-137:h*.5,size=small?252:Math.min(h*.99,w*.46);
    const i=record.refs.findLastIndex(r=>r.sample<=time*record.fs);
    const beat=record.refs[i].sample;
    $("rate").textContent=Math.round(60*record.fs/(beat-record.refs[i-1].sample));
    const pulse=Math.exp(-(((time-beat/record.fs-.14)/.105)**2));
    const atrial=Math.exp(-(((time-(record.refs[i+1]?.sample??Infinity)/record.fs+.15)/.055)**2));
    c.save();c.translate(x,y);
    for(let j=0;j<3;j++){
      c.beginPath();c.arc(0,0,size*(.454+j*.058),0,Math.PI*2);
      c.setLineDash(j===1?[1,6]:[]);c.lineWidth=j===1?4:1;
      c.strokeStyle=j===1?"#7acfff59":"#7acfff2f";c.stroke();
    }
    for(let j=0;j<72;j++){
      c.rotate(Math.PI/36);
      c.fillStyle=j%6?"#b4d8ff50":"#e2efffb0";
      c.fillRect(-.6,-size*.513,1.2,j%6?3:9);
    }
    c.restore();
    const start=small?0:w*.39,span=small?2.5:3.9, grad=c.createLinearGradient(start,0,w,0);
    grad.addColorStop(0,"#59edf900");grad.addColorStop(.2,"#56e5ff");grad.addColorStop(.9,"#65f4ff");grad.addColorStop(1,"#56e5ff50");
    c.beginPath();
    for(let k=0;k<span*record.fs;k++){
      const v=record.leads[0][Math.floor(time*record.fs)-k];
      c.lineTo(w-(w-start)*k/(span*record.fs),y+size*.08-(v+.32)*size*.215);
    }
    c.strokeStyle=grad;c.shadowColor="#2ee5ff";c.shadowBlur=8;c.lineWidth=1.6;c.stroke();c.shadowBlur=0;
    c.save();
    c.translate(x,y+size*.448);
    c.scale(1,.13);
    const shade=c.createRadialGradient(0,0,0,0,0,size*.35);
    shade.addColorStop(0,"#00051599");shade.addColorStop(1,"#00051500");
    c.fillStyle=shade;c.fillRect(-size/2,-size/2,size,size);
    c.restore();
    c.save();
    c.translate(x-size/2,y-size/2);
    const rendered=render?.(c,size,size,size*.254,{yaw:-.31+.15*Math.sin(time*.59),pitch:.16},
      {ventricular:pulse,atrial,showVessels:true});
    c.restore();
    if(!rendered){
      if(!mesh) paintHeart();
      const s=size*(1-.044*pulse);
      c.drawImage(layer,x-s/2,y-s/2,s,s);
    }
    c.globalCompositeOperation="source-over";c.globalAlpha=1;
  }
  function show(on){visible=on;cancelAnimationFrame(frame);if(on)frame=requestAnimationFrame(()=>tick(0))}
  function init(r,renderer){
    record=r;render=renderer;
    if("IntersectionObserver" in window) new IntersectionObserver(([entry])=>{
      onscreen=entry.isIntersecting;
      show(visible);
    }).observe(cv);
    const btn=$("freeze");
    function update(){btn.textContent=paused?"继续回放":"暂停回放";btn.setAttribute("aria-pressed",String(paused))}
    update();btn.disabled=false;btn.addEventListener("click",()=>{paused=!paused;update();show(visible)});
    motion.addEventListener("change",()=>{paused=motion.matches;update();show(visible)});
    document.addEventListener("visibilitychange",()=>show(visible));
    $("hero-wave").onclick=e=>{
      const x=(e.offsetX-14)/(e.target.clientWidth-28);
      document.querySelectorAll("[data-part]")[x<.288?0:x<.61?1:2].click();
    };
    if ("ResizeObserver" in window) new ResizeObserver(()=>{if(visible&&paused)show(visible)}).observe(cv);
  }
  return {init,show};
})();
