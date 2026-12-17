(function (root) {
  "use strict";
  const $ = id => document.getElementById(id);
  const key = "pulselab.learning.v1";
  const order = ["learn","lab","noise","ai","report"];
  const lessons = {
    learn: ["认波形","5 分钟 · 入门","从同一拍找到 P、QRS 与 T。","P 波对应什么？",["心房去极化","心室复极化"],0,"P 波是左右心房去极化的综合。"],
    lab: ["数心跳","10 分钟 · 入门 · 先认波形","比较检测与参考标注。","增大匹配容差可能发生什么？",["更多时间偏差被接受","原始采样率提高"],0,"容差改变配对条件，采样数据保持原状。"],
    noise: ["噪声对照","10 分钟 · 进阶 · 先做波形工作台","比较同一参考心拍在不同噪声下的可检出性。","叠加电极运动噪声后，参考心拍有何变化？",["参考时点相同","参考时点全部后移"],0,"配对噪声实验用同一记录和同一时间轴。"],
    ai: ["AI 分类","10 分钟 · 进阶 · 先做噪声对照","从逐拍错误、阈值和跨记录结果理解模型。","V 分数 0.8 应怎样解释？",["模型对这拍的分类分数","个人患病概率 80%"],0,"这里是在参考峰位上运行的 N/V 教学模型，分数需要按训练和评估条件解读。"],
    report: ["验证报告","8 分钟 · 进阶 · 先看 AI 分类","比较合并结果、记录宏平均和置信区间。","宏平均如何处理长短不一的记录？",["每条有定义的记录权重相同","记录越长权重越高"],0,"单独算每条记录的指标，然后取平均。"],
    heart: ["电传导与泵血","8 分钟 · 入门","把波形阶段与容积变化对照。","每搏输出量怎样计算？",["EDV 减 ESV","EDV 加 ESV"],0,"每搏输出量是舒张末容积减去收缩末容积。"],
    import: ["导入心电图","5 分钟 · 入门","核对信号、时标和读数。","没有可靠时标的照片能估计什么？",["相对间距","绝对心率"],0,"像素距离先要校准为时间，才能计算绝对 RR 和心率。"],
    atlas: ["病例图谱","5 分钟 · 入门","从不同导联观察同一次搏动。","同一拍在不同导联一定同形吗？",["随电极观察方向变化","必须同形"],0,"各导联观察心脏电活动的方向不同。"],
    research: ["研究分析","8 分钟 · 进阶 · 先数心跳","比较检测设置对漏检和多报的影响。","在留出记录挑出最高 F1 后，怎样验证这一设置？",["用另一批独立数据","直接把最高分当确认性结果"],0,"用过的数据承担了选参作用，独立验证可检查这个选择能否推广。"],
  };
  const terms = {
    "F1 · F1 score":"精确率与召回率的调和平均。",
    "精确率 · Precision":"检出为正的事件中真正为正的比例。",
    "召回率 · Recall / Sensitivity":"参考正例中检出的比例，也称医学灵敏度。",
    "RMSSD":"相邻 RR 差值的均方根。短片段、异位搏动和伪差都会改变估计。",
    "EDV / ESV":"左心室舒张末期与收缩末期的容积。其差为 SV。",
    "EF / CO":"射血分数 EF 等于 SV 除以 EDV。心输出量 CO 等于 SV 乘以心率。",
    "PR 间期":"从 P 波起点到 QRS 起点的时间。",
    "QTc":"按心率校正的 QT；Bazett 与 Fridericia 是不同公式。",
    "SNR":"信噪比。按功率定义为 10 log₁₀(信号功率/噪声功率)。",
    "OOD":"分布外。输入超出训练时所见的数据范围。",
    "CI · Confidence interval":"置信区间。本项目按记录重采样估计统计波动。",
    "PVC / PAC":"室性期前收缩与房性期前收缩。",
    "AAMI 映射":"把不同的原始心拍符号合并为 N、S、V、F、Q 类；本项目 N/V 任务读取字面原始符号。",
  };
  let progress={};
  try{ progress=JSON.parse(localStorage.getItem(key))||{}; }catch{}
  const make=(tag,value)=>{const el=document.createElement(tag);el.textContent=value;return el;};
  const routeLink=id=>id==="learn"?"#parts":"#"+id;

  function update(){
    const done=order.filter(id=>progress[id]===true).length;
    $("learning-progress").textContent="已完成 "+done+" / "+order.length+" 步";
    const next = order.find(id=>progress[id]!==true);
    $("learning-next").href = next ? routeLink(next) : "#report";
    $("learning-next").textContent = next ? "下一步 · "+lessons[next][0] : "回看验证报告";
    $("learning-steps").replaceChildren(...order.map(id=>{
      const item=make("li","");
      const link=make("a",lessons[id][0]);
      link.href=routeLink(id);
      item.append(link, make("small",progress[id]===true?"已完成":"待完成"));
      return item;
    }));
    const missed=Object.keys(progress).filter(id=>progress[id]===false && lessons[id]);
    $("learning-mistakes").replaceChildren(...(missed.length?
      missed.map(id=>{
        const item=make("li","");
        const link=make("a",lessons[id][3]);link.href=routeLink(id);
        item.append(link);return item;
      }):[make("li","目前没有待复核的错题。")]));
  }

  function record(id,correct){
    progress[id]=correct;
    try{localStorage.setItem(key,JSON.stringify(progress));}catch{}
    update();
  }

  for(const [id,[title,time,goal,question,answers,correct,explanation]] of Object.entries(lessons)){
    const view=$("view-"+id);
    if(id!=="learn")view.firstElementChild.after(make("p","你将学到 · "+goal+" "+time+"。"));
    if(id==="learn")continue;
    const card=make("section","");
    card.className="card checkpoint";
    const result=make("p","");
    result.setAttribute("role","status");
    const buttons=make("div","");
    buttons.className="row";
    const indices=answers.map((_,i)=>i);
    for(let j=indices.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[indices[k],indices[j]]=[indices[j],indices[k]]}
    indices.forEach(index=>{const answer=answers[index];
      const option=make("button",answer);
      option.type="button";option.className="action secondary small";
      option.addEventListener("click",()=>{
        record(id,index===correct);
        result.textContent=(index===correct?"答对了。":"再想一想。")+explanation;
      });
      buttons.append(option);
    });
    card.append(make("h2","检查点"),make("p",question),buttons,result);
    view.append(card);
  }
  $("learning-reset").addEventListener("click",()=>{
    if(!confirm("清除本机的学习完成度与错题记录？"))return;
    progress={};
    try{localStorage.removeItem(key);}catch{}
    document.querySelectorAll(".checkpoint [role=status]").forEach(node=>{node.textContent=""});
    update();
  });
  function search(){
    const query=$("glossary-query").value.trim().toLowerCase();
    const pairs=Object.entries(terms).filter(pair=>pair.join(" ").toLowerCase().includes(query));
    $("glossary-terms").replaceChildren(...pairs.flatMap(([term,description])=>[make("dt",term),make("dd",description)]));
    if(!pairs.length)$("glossary-terms").append(make("dt","没有找到相符的术语。"));
  }
  $("glossary-query").addEventListener("input",search);
  search();
  update();
  root.PulseLearning={record};
})(globalThis);
