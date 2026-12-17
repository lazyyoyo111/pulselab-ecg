"use strict";

// 二分类对数损失的二阶梯度提升。每列只用训练样本计算分位点。
function fitBoost(rows, {rounds=60, depth=3, rate=.12, minLeaf=24, lambda=2}={}) {
  const n=rows.length, indices=Uint32Array.from({length:n}, (_,i)=>i);
  const thresholds=rows[0].x.map((_,j)=>{
    const sorted=Float64Array.from(rows,r=>r.x[j]).sort();
    return [...new Set(Array.from({length:63},(_,i)=>sorted[Math.floor(n*(i+1)/64)]))];
  });
  const bins=thresholds.map((cuts,j)=>Uint8Array.from(rows,r=>{
    let bin=0;
    while(bin<cuts.length && r.x[j]>cuts[bin]) bin++;
    return bin;
  }));
  const prior=(rows.reduce((s,r)=>s+r.y,0)+1)/(n+2);
  const intercept=Math.log(prior/(1-prior));
  const logits=new Float64Array(n).fill(intercept);
  const g=new Float64Array(n), h=new Float64Array(n);
  const sigmoid=z=>1/(1+Math.exp(-z));
  const gain=(sum,weight)=>sum*sum/(weight+lambda);

  function grow(ids, remaining) {
    let G=0,H=0;
    for(const i of ids){ G+=g[i]; H+=h[i]; }
    let best=0, col=-1, split;
    if(remaining && ids.length>=2*minLeaf){
      for(let j=0;j<bins.length;j++){
        const binsJ=bins[j], grad=new Float64Array(64), weight=new Float64Array(64), counts=new Uint32Array(64);
        for(const i of ids){
          const b=binsJ[i];
          grad[b]+=g[i]; weight[b]+=h[i]; counts[b]++;
        }
        let left=0, gl=0, hl=0;
        for(let k=0;k<thresholds[j].length;k++){
          left+=counts[k]; gl+=grad[k]; hl+=weight[k];
          if(left<minLeaf || ids.length-left<minLeaf) continue;
          const delta=gain(gl,hl)+gain(G-gl,H-hl)-gain(G,H);
          if(delta>best){ best=delta; col=j; split=k; }
        }
      }
    }
    if(col<0){
      const value=rate*Math.max(-3,Math.min(3,G/(H+lambda)));
      for(const i of ids) logits[i]+=value;
      return {value};
    }
    const left=[],right=[];
    for(const i of ids) (bins[col][i]<=split?left:right).push(i);
    return {col,cut:thresholds[col][split],left:grow(left,remaining-1),right:grow(right,remaining-1)};
  }

  const forest=[];
  for(let step=0;step<rounds;step++){
    for(let i=0;i<n;i++){
      const p=sigmoid(logits[i]);
      g[i]=rows[i].y-p; h[i]=p*(1-p);
    }
    forest.push(grow(indices,depth));
  }
  return row=>{
    let z=intercept;
    for(let node of forest){
      while(node.col!==undefined) node=row.x[node.col]<=node.cut?node.left:node.right;
      z+=node.value;
    }
    return sigmoid(z);
  };
}
module.exports=fitBoost;
