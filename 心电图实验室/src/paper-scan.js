"use strict";
// Label connected dark traces, then require sparse, repeated sharp excursions.
// Coordinates here are pixels. No time scale is inferred from the image width.
globalThis.PaperScan=(()=>{
  const median=a=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)];
  function extract(cv){
    const scale=Math.min(1,2400/Math.max(cv.width,cv.height));
    const tmp=document.createElement("canvas");
    const w=tmp.width=Math.round(cv.width*scale),h=tmp.height=Math.round(cv.height*scale);
    if(w<240||h<60)return null;
    const ctx=tmp.getContext("2d");
    ctx.fillStyle="white";ctx.fillRect(0,0,w,h);
    ctx.drawImage(cv,0,0,w,h);
    const px=ctx.getImageData(0,0,w,h).data;
    const mask=new Uint8Array(w*h), queue=new Int32Array(w*h);
    for(let i=0;i<mask.length;i++){
      const k=4*i;
      mask[i]=px[k]*.32+px[k+1]*.56+px[k+2]*.12<158?1:0;
    }
    const candidates=[];
    for(let p=0;p<mask.length;p++){
      if(!mask[p])continue;
      let left=w,right=0,top=h,bottom=0,tail=1;
      queue[0]=p;mask[p]=0;
      for(let j=0;j<tail;j++){
        const at=queue[j],x=at%w,y=(at/w)|0;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          const k=at+dy*w+dx;
          if(x+dx>=0&&x+dx<w&&mask[k]){mask[k]=0;queue[tail++]=k}
        }
      }
      const width=right-left+1,height=bottom-top+1;
      if(width<Math.max(200,w*.48)||height<12||width/height<1.7||tail>width*height*.24)continue;
      const lo=new Int32Array(width).fill(h),hi=new Int32Array(width);
      for(let j=0;j<tail;j++){
        const x=queue[j]%w-left,y=(queue[j]/w)|0;
        lo[x]=Math.min(lo[x],y);hi[x]=Math.max(hi[x],y);
      }
      const ys=Array.from(lo,(y,i)=>(y+hi[i])/2);
      const mid=median(ys.slice()), dev=ys.map(v=>Math.abs(mid-v));
      const max=Math.max(...dev),noise=median(dev.slice());
      if(max<8||max<4*noise||dev.filter(v=>v>max*.43).length>width*.20)continue;
      const spikes=[];
      for(let i=1;i<width-1;i++){
        if(dev[i]<Math.max(3.8*noise,max*.4)||dev[i]<dev[i-1]||dev[i]<dev[i+1])continue;
        const last=spikes.at(-1);
        if(last!==undefined&&i-last<Math.max(12,width*.017)){
          if(dev[i]>dev[last])spikes[spikes.length-1]=i;
        }else spikes.push(i);
      }
      if(spikes.length<3||spikes.at(-1)-spikes[0]<width*.43)continue;
      const gaps=spikes.slice(1).map((x,i)=>x-spikes[i]), typical=median(gaps.slice());
      if(typical<18||gaps.filter(x=>Math.abs(x/typical-1)<.4).length<gaps.length*.55)continue;
      const sharp=spikes.filter(x=>{
        const d=Math.max(3,Math.round(typical*.10));
        return dev[Math.max(x-d,0)]<dev[x]*.55&&dev[Math.min(width-1,x+d)]<dev[x]*.55;
      });
      if(sharp.length<spikes.length*.6)continue;
      candidates.push({ys,mid,max,spikes,gaps,typical,width,scale,left,top,bottom});
    }
    return candidates.sort((a,b)=>b.width-a.width||b.spikes.length-a.spikes.length)[0];
  }
  function timed(row,sec){
    const fs=Math.min(500,Math.max(100,Math.round(row.width/sec)));
    const length=Math.round(sec*fs);
    return {fs,image:true,title:"图像重建 · "+sec+" 秒",names:["图像相对幅度"],
      leads:[Float32Array.from({length},(_,i)=>(row.mid-row.ys[Math.floor(i*row.width/length)])/row.max)]};
  }
  function readings(text){
    const keys=["心率|心室率|Heart Rate|Ventricular Rate|HR","PR(?:间期| Interval)?","QRS(?:时限| Duration|宽度)?","QT(?:间期| Interval)?","QTc[Bf]?","QRS(?:电轴| Axis)"];
    const bounds=[[15,350],[30,650],[20,400],[100,950],[100,950],[-180,180]];
    const values=keys.map(key=>{
      const m=text.match(new RegExp("(?:^|\\s)(?:"+key+")\\s*[:：=]?\\s*(-?\\d{1,3})(?![.\\d])","i"));
      return m?+m[1]:null;
    });
    const pair=text.match(/QT\s*\/\s*QTc\s*[:：]?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i);
    if(pair){values[3]=+pair[1];values[4]=+pair[2]}
    return values.map((v,i)=>v!==null&&v>=bounds[i][0]&&v<=bounds[i][1]?v:null);
  }
  return {extract,timed,readings};
})();
