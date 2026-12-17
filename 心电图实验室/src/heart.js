(function (root) {
  "use strict";

  const $ = id => document.getElementById(id);
  const tau = 2 * Math.PI;
  const palette = {
    muscle: [194, 46, 52], atrium: [179, 56, 64], artery: [228, 68, 55],
    vein: [63, 110, 162], coronary: [246, 118, 78], venule: [73, 66, 108],
  };
  const materialOf = color => {
    if (color === palette.artery) return 1;
    if (color === palette.vein) return 2;
    if (color === palette.venule) return 3;
    if (color === palette.coronary) return 3;
    if (Array.isArray(color) && (
      color[0] === 223 && color[1] === 156 && color[2] === 107 ||
      color[0] === 84 && color[1] === 78 && color[2] === 122
    )) return 3;
    return 0;
  };
  const phases = [
    { at: 150, end: 193, title: "P 波 · 心房先开始", detail: "窦房结发出信号，电活动在两个心房传播。心电图上常见一个较小的起伏。", color: "#abd8c8" },
    { at: 230, end: 267, title: "PR 段附近 · 暂经房室结", detail: "信号到达房室结，传导在这里放慢。之后信号进入通往心室的传导系统。", color: "#c7b3e9" },
    { at: 310, end: 375, title: "QRS 波群 · 传遍心室", detail: "信号经希氏束、束支和浦肯野纤维迅速传入心室。心电图上通常出现一段又窄又陡的变化。", color: "#f4d78f" },
    { at: 665, end: 801, title: "T 波附近 · 心室电活动恢复", detail: "T 波反映心室肌细胞的电活动逐步恢复。它通常比 QRS 波群更宽，形状随导联而变化。", color: "#e8a79a" },
  ];
  const nodes = [
    { point: [-0.70, 0.91, 0.45], label: "窦房结", phase: 0 },
    { point: [-0.10, 0.28, 0.72], label: "房室结", phase: 1 },
    { point: [0.30, -0.39, 0.62], label: "心室传导", phase: 2 },
  ];
  const paths = [
    { points: [[-.70,.91,.45],[-.80,.70,.63],[-.63,.43,.76],[-.40,.31,.79],[-.10,.28,.72]], phase: 0 },
    { points: [[-.70,.91,.45],[-.40,.78,.46],[.00,.76,.54],[.35,.79,.52],[.58,.63,.60]], phase: 0 },
    { points: [[-.10,.28,.72],[.02,.17,.79],[.15,-.10,.76],[.30,-.39,.62],[.42,-.89,.37]], phase: 2 },
    { points: [[.15,-.10,.76],[.05,-.50,.76],[-.17,-.70,.57],[-.47,-.49,.60],[-.66,-.15,.47]], phase: 2 },
    { points: [[.30,-.39,.62],[.59,-.69,.47],[.81,-.42,.41],[.83,-.08,.39]], phase: 2 },
  ];
  const anatomy = [
    { name: "主动脉弓", point: [.31, 1.58, -.28], yaw: -.36, pitch: .08, detail: "左心室将血液泵入主动脉。弓顶的分支通往头颈和上肢。" },
    { name: "肺动脉干", point: [-.10, 1.04, .52], yaw: -.15, pitch: .10, detail: "血液从右心室经肺动脉干流向肺。模型中的蓝灰色用于区分主要血管。" },
    { name: "右心房", point: [-.77, .63, .46], yaw: -.48, pitch: .09, detail: "右心房接收从全身回流的血液。窦房结在右心房上部附近。" },
    { name: "左心室与心尖", point: [.47, -1.00, .38], yaw: .35, pitch: .10, detail: "左心室推动体循环。心尖主要由左心室形成，位于模型的下端。" },
    { name: "上腔静脉", point: [-.64,1.42,-.26], yaw: -.38, pitch: .44, detail: "来自头颈和上肢的静脉血由此回到右心房。可从上方观察血管开口。" },
    { name: "肺静脉", point: [.8,.81,-.79], yaw: 2.6, pitch: .02, detail: "从后侧观察回到左心房的肺静脉，血液在肺内完成气体交换。" },
    { name: "冠状血管", point: [.33, -.50, .60], yaw: -.20, pitch: .12, detail: "冠状血管位于心脏表面并向心肌分支。模型显示示意走行和部分细分支。" },
  ];
  const chambers = [
    { name: "右心房", point: [-.56, .74, .37], width: .50, height: .43, wall: .080, tilt: -.32, detail: "右心房收集全身回流的血液，再经三尖瓣进入右心室。" },
    { name: "右心室", point: [-.41, -.13, .38], width: .56, height: .63, wall: .10, tilt: -.24, detail: "右心室将血液送往肺。教学剖面显示其肌壁比左心室薄。" },
    { name: "左心房", point: [.55, .69, .19], width: .39, height: .36, wall: .070, tilt: .14, detail: "左心房接收从肺回来的血液，再经二尖瓣进入左心室。" },
    { name: "左心室", point: [.48, -.39, .37], width: .53, height: .80, wall: .18, tilt: -.19, detail: "左心室把血液泵往全身。较厚的肌壁围住心腔，并向下延伸至心尖。" },
  ];
  const bloodRoutes = [
    {
      name: "静脉血回到右心", short: "回流右心", rgb: [84, 177, 255], speed: .105, count: 7,
      detail: "全身利用氧气后形成的静脉血经上、下腔静脉回到右心房，再经三尖瓣流入右心室。右心接收的是氧含量较低的血液。",
      points: [[-.64, 1.66, -.27], [-.66, 1.15, -.24], [-.61, .77, .24], [-.52, .53, .43], [-.42, .18, .55], [-.34, -.13, .61]],
    },
    {
      name: "右心室把血送往肺", short: "右心→肺", rgb: [90, 188, 255], speed: .118, count: 7,
      detail: "右心室收缩，血液冲开肺动脉瓣进入肺动脉干，再分成左右肺动脉前往双肺。在肺泡周围，血液释放二氧化碳并结合氧气。",
      points: [[-.34, -.10, .61], [-.26, .19, .57], [-.11, .56, .49], [-.09, 1.02, .53], [-.15, 1.23, .52], [-.43, 1.20, .39], [-.74, 1.12, .17]],
    },
    {
      name: "氧合血回到左心", short: "肺→左心", rgb: [255, 91, 108], speed: .112, count: 8,
      detail: "完成气体交换的血液经四条肺静脉回到左心房，再经二尖瓣进入左心室。富氧血随后等待下一次心室收缩。",
      points: [[.94, .79, -.86], [.73, .80, -.65], [.55, .68, -.02], [.49, .58, .26], [.48, .16, .43], [.42, -.26, .52], [.32, -.73, .45]],
    },
    {
      name: "左心室把血泵向全身", short: "左心→全身", rgb: [255, 75, 92], speed: .135, count: 9,
      detail: "左心室强力收缩，血液冲开主动脉瓣进入主动脉，经主动脉弓及其分支供应全身。左心室肌壁更厚，以适应体循环较高的压力。",
      points: [[.32, -.72, .45], [.35, -.24, .50], [.30, .16, .39], [.24, .60, -.13], [.16, 1.08, -.20], [.15, 1.51, -.23], [.31, 1.68, -.28], [.53, 1.66, -.39], [.71, 1.25, -.55]],
    },
  ];

  const clamp = (n, low, high) => Math.max(low, Math.min(n, high));
  const dot = (a, b) => a.reduce((total, value, i) => total + value * b[i], 0);
  const subtract = (a, b) => a.map((n, i) => n - b[i]);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = a => {
    const size = Math.hypot(...a) || 1;
    return a.map(value => value / size);
  };
  function routePoint(points, progress) {
    const scaled = clamp(progress, 0, 1) * (points.length - 1);
    const index = Math.min(points.length - 2, Math.floor(scaled));
    const u = scaled - index;
    const p0 = points[Math.max(0, index - 1)];
    const p1 = points[index];
    const p2 = points[index + 1];
    const p3 = points[Math.min(points.length - 1, index + 2)];
    return p1.map((value, axis) => .5 * (
      2 * value + (-p0[axis] + p2[axis]) * u +
      (2 * p0[axis] - 5 * value + 4 * p2[axis] - p3[axis]) * u * u +
      (-p0[axis] + 3 * value - 3 * p2[axis] + p3[axis]) * u * u * u
    ));
  }

  function gridMesh(faces, rows, columns, vertex, color) {
    const rings = Array.from({ length: rows + 1 }, (_, i) =>
      Array.from({ length: columns }, (_, j) => vertex(i / rows, j / columns * tau)));
    const normals = rings.map((ring, i) => ring.map((_, j) => unit(cross(
      subtract(ring[(j + 1) % columns], ring[(j + columns - 1) % columns]),
      subtract(rings[Math.min(i + 1, rows)][j], rings[Math.max(i - 1, 0)][j])
    ))));
    for (let i = 0; i < rows; i++) for (let j = 0; j < columns; j++) {
      const next = (j + 1) % columns;
      const points = [rings[i][j], rings[i][next], rings[i + 1][next], rings[i + 1][j]];
      const normal = unit(cross(subtract(points[2], points[0]), subtract(points[3], points[1])));
      faces.push({ points, normal, normals: [normals[i][j], normals[i][next], normals[i + 1][next], normals[i + 1][j]], color });
    }
  }

  function blob(faces, center, size, color, tilt = 0) {
    gridMesh(faces, 22, 38, (v, a) => {
      const latitude = Math.PI * (.001 + v * .998);
      const dx = Math.cos(a) * Math.sin(latitude) * size[0];
      const dy = Math.cos(latitude) * size[1];
      return [center[0] + dx + tilt * dy, center[1] + dy, center[2] + Math.sin(a) * Math.sin(latitude) * size[2]];
    }, color);
  }

  function tube(faces, points, radius, color) {
    const interpolate = t => {
      const i = Math.min(points.length - 2, Math.floor(t));
      const u = t - i;
      const [p0, p1, p2, p3] = [-1, 0, 1, 2].map(offset => points[clamp(i + offset, 0, points.length - 1)]);
      return p1.map((n, j) => .5 * ((2 * n) + (-p0[j] + p2[j]) * u +
        (2 * p0[j] - 5 * n + 4 * p2[j] - p3[j]) * u * u +
        (-p0[j] + 3 * n - 3 * p2[j] + p3[j]) * u * u * u));
    };
    const max = points.length - 1;
    const thin = (typeof radius === "number" ? radius : radius[0]) < .075;
    let side, edge, center, rad;
    gridMesh(faces, max * (thin ? 3 : 6), thin ? 9 : 28, (v, angle) => {
      if (angle === 0) {
      const index = v * max;
      const i = Math.min(max - 1, Math.floor(index));
      center = interpolate(index);
      const tangent = unit(subtract(interpolate(Math.min(index + .02, max)), interpolate(Math.max(0, index - .02))));
      side = unit(cross(edge || [0, 0, 1], tangent));
      edge = unit(cross(tangent, side));
      rad = typeof radius === "number" ? radius : radius[i] + (radius[i + 1] - radius[i]) * (index - i);
      }
      return center.map((n, j) => n + rad * (side[j] * Math.cos(angle) + edge[j] * Math.sin(angle)));
    }, color);
  }

  function geometry(detail=false) {
    const faces = [];
    // 心肌与冠状分支共享一个参数曲面，沿前后室间沟贴附。
    const seam = t => 1.33 + .22*t + .05*Math.sin(t*5);
    function surface(t,a,d=0){
      const h=Math.cos(t), arc=Math.sin(t);
      const av=Math.exp(-(((t-1.03)/.094)**2));
      const sulcus=Math.exp(-((Math.sin(a-seam(t))/.105)**2));
      const ripple=.012*Math.sin(a*7+t*4)+.006*Math.sin(15*a-8*t);
      const contour=1+arc*(.095*Math.sin(2*a+.4)+.035*Math.cos(3*a+1.2*t)
        -.072*av-.058*sulcus+ripple);
      return [
        .14-h*.37+Math.cos(a)*(arc*(.93+h*.28)*contour+d),
        -.17+h*1.21+.115*arc*Math.cos(a),
        Math.sin(a)*(arc*(.66+.12*h)*contour+d)
      ];
    }
    gridMesh(faces,detail?92:42,detail?144:64,(v,a)=>surface(Math.PI*(.001+.998*v),a),palette.muscle);
    blob(faces, [-.66, .66, .08], [.48, .53, .48], palette.atrium, .22);
    blob(faces, [.52, .72, -.23], [.43, .42, .39], palette.atrium, -.18);
    blob(faces, [.61, .55, .37], [.32, .24, .19], palette.muscle, -.65);
    tube(faces, [[-.62,.61,-.22],[-.67,1.02,-.24],[-.66,1.42,-.27],[-.62,1.66,-.27]], [.24,.22,.21,.20], palette.vein);
    tube(faces, [[-.65,.36,-.32],[-.77,.04,-.38],[-.82,-.23,-.40]], .17, palette.vein);
    tube(faces, [[.24,.53,-.22],[.19,.88,-.19],[.13,1.23,-.18],[.15,1.51,-.23],[.30,1.68,-.28],[.52,1.66,-.38],[.70,1.48,-.49],[.72,1.21,-.55]], [.26,.24,.23,.21,.20,.20,.19,.19], palette.artery);
    tube(faces, [[.17,1.44,-.23],[.00,1.67,-.23],[-.06,1.96,-.26]], [.11,.108,.09], palette.artery);
    tube(faces, [[.31,1.57,-.28],[.32,1.79,-.30],[.34,1.99,-.31]], [.10,.095,.078], palette.artery);
    tube(faces, [[.53,1.60,-.40],[.62,1.79,-.40],[.70,1.93,-.39]], [.106,.09,.075], palette.artery);
    tube(faces, [[-.06,.51,.14],[-.15,.82,.31],[-.13,1.06,.50],[.12,1.23,.52],[.44,1.23,.29],[.81,1.15,.08]], [.25,.22,.216,.20,.181,.15], palette.vein);
    tube(faces, [[-.11,1.08,.44],[-.40,1.16,.38],[-.73,1.10,.16]], [.16,.15,.122], palette.vein);
    for(const side of [-1,1]){
      for(const lower of [0,1]){
        const y=.86-.27*lower;
        tube(faces,[[.31,y,-.33],[.31+side*.18,y,-.64],[.31+side*.51,y-.04,-.83],
          [.31+side*.74,y-.07,-.88]], [.14,.128,.113,.106], palette.artery);
      }
    }
    const gold=[223,156,107], vein=[84,78,122];
    function course(fn,radius,color,count=12){
      const points=[], radii=[];
      for(let i=0;i<count;i++){
        const u=i/(count-1), r=radius*(1-.83*u);
        points.push(surface(...fn(u),r*.52));
        radii.push(r);
      }
      tube(faces,points,radii,color);
    }
    for(const back of [0,Math.PI]){
      course(u=>[.86+1.99*u,seam(.86+1.99*u)+back],.038,palette.coronary,32);
      tube(faces,[[.15,.96,-.16],[.10,.92,back?-.53:.33],
        surface(.80,seam(.80)+back,.018),surface(.90,seam(.90)+back,.02)],
        [.052,.044,.039,.037],palette.coronary);
      course(u=>[1+1.7*u,seam(1+1.7*u)+back+.093+.02*Math.sin(14*u)],.039,vein,26);
      course(u=>[1.03+.04*Math.sin(u*8),seam(1)+back+Math.PI*u],.052,gold,32);
      if(!detail) continue;
      for(let i=0;i<13;i++){
        const t=1.09+i*.103, sign=i%2?1:-1;
        const length=.56+.12*Math.cos(i*4);
        const branch=u=>[t+Math.min(length,2.88-t)*u+.03*Math.sin(u*10+i)*u,
          seam(t)+back+sign*(.68-.17*Math.cos(i*7))*(1-(1-u)**1.7)+.024*Math.sin(u*9)];
        course(branch,.024-.0008*i,i%4===1?vein:palette.coronary);
        for(let j=1;j<4;j++){
          const [t0,a0]=branch(.18*j);
          course(u=>[t0+(.21+.18*Math.sin(j))*u,a0+sign*(.13+.17*Math.cos(j*3))*u+.027*Math.sin(8*u)],
            .009,i%4===1?vein:gold,6);
        }
      }
      for(let i=0;i<5;i++){
        course(u=>[1.03+(.81+.23*Math.sin(i))*u,seam(1)+back+.4+i*.53+.22*u+.035*Math.sin(15*u)],.024,i%2?vein:palette.coronary);
      }
    }
    if(detail){
      // Dark lumina with a light arterial wall at the cut ends.
      for(const [x,y,z,r,blue] of [[-.62,1.66,-.27,.20,true],[-.06,1.96,-.26,.09],[.34,1.99,-.31,.078],[.70,1.93,-.39,.075]]){
        gridMesh(faces,6,26,(v,a)=>[x+r*(1-.25*v)*Math.cos(a),y+.012*Math.sin(v*Math.PI),z+r*(1-.25*v)*Math.sin(a)],blue?[140,164,190]:[218,133,119]);
        gridMesh(faces,5,26,(v,a)=>[x+r*.75*(1-v)*Math.cos(a),y-.06*v,z+r*.75*(1-v)*Math.sin(a)],[59,22,37]);
      }
    }
    return faces.map(face => ({ ...face, material: materialOf(face.color) }));
  }

  function sectionGeometry() {
    const faces = [];
    // 连续的后壁连接心房、心室与室间隔。
    blob(faces,[.02,.10,-.22],[1.02,.96,.22],[126,45,54],-.12);
    tube(faces,[[-.68,.83,-.14],[-.67,1.12,-.17],[-.62,1.56,-.18]], [.18,.18,.16],palette.vein);
    tube(faces,[[.13,.4,-.17],[.11,1.07,-.19],[.21,1.41,-.22],[.54,1.43,-.30],[.76,1.02,-.36]],
      [.22,.20,.17,.16,.14],palette.artery);
    for(const [i, item] of chambers.entries()) {
      const { point, width, height, wall, tilt } = item;
      const make = (a, xRadius, yRadius, z) => {
        const reshape = 1 + .08 * Math.cos(a * 3) + .045 * Math.sin(a * 5 + i);
        const cx = Math.cos(a) * xRadius * reshape;
        const cy = Math.sin(a) * yRadius;
        return [point[0] + cx + tilt * cy, point[1] + cy, z];
      };
      gridMesh(faces, 19, 44, (v, a) => {
        const z = point[2] - .56 * Math.sin(v * Math.PI / 2);
        const shape = Math.max(.01, Math.cos(v * Math.PI / 2));
        return make(a, shape * width, shape * height, z);
      }, [111, 38, 48]);
      gridMesh(faces, 13, 44, (v, a) => {
        const z = point[2] + .055 * Math.sin(Math.PI * v);
        return make(a, width - v * wall, height - v * wall, z);
      }, i % 2 ? [192, 108, 98] : [205, 128, 117]);
      gridMesh(faces, 19, 44, (v, a) => {
        const z = point[2] - .42 * Math.sin(v * Math.PI / 2);
        const folds = 1 + .035 * Math.sin(a * 17 + v * 7) * Math.sin(v * Math.PI);
        const shape = Math.max(.006, Math.cos(v * Math.PI / 2)) * folds;
        return make(a, shape * (width - wall), shape * (height - wall), z);
      }, i < 2 ? [86, 45, 76] : [105, 46, 59]);
    }
    tube(faces, [[.03,.35,.30],[-.008,.06,.30],[.04,-.24,.29],[.12,-.58,.25],[.28,-.98,.17]],
      [.091,.102,.116,.094,.053], [170, 81, 78]);
    // 瓣环固定，游离缘向中央合拢。腱索随相连的瓣叶一起移动。
    for(const [cx,top,base,z] of [[-.44,.30,-.52,.40],[.49,.30,-.83,.36]]){
      for(const dir of [-1,1]){
        const x=cx+dir*.16;
        tube(faces,[[x,base,z-.18],[x,base+.14,z-.09],[x,base+.29,z]],[.08,.065,.028],[172,77,75]);
        const start=faces.length;
        for(let i=-1;i<=1;i++){
          tube(faces,[[x,base+.29,z],[x+dir*.018,(base+top+.13)/2,z+.03],
            [cx+dir*.118+i*.022,top-.195,z+.06]],.007,[245,202,161]);
        }
        gridMesh(faces,14,22,(v,a)=>[cx+dir*(.235-.117*v)+Math.cos(a)*.032,
          top-.195*v+.016*Math.cos(a),z+.06+Math.sin(a)*(.10-.024*v)],[245,176,135]);
        for(let j=start;j<faces.length;j++){
          const face=faces[j];
          face.motion=face.points.map(([px,py])=>{
            const f=clamp((top-py)/.195,0,1)*clamp((py-base-.29)/(top-.195-base-.29),0,1);
            return [-dir*.099*f,.123*f,0];
          });
        }
      }
    }
    return faces;
  }

  function mechanics(t){
    const ease=(start,end)=>{
      const u=clamp((t-start)/(end-start),0,1);
      return u*u*(3-2*u);
    };
    const empty=ease(355,570)-.83*ease(626,785)-.17*ease(110,280)+.17;
    const phase=t<305||t>=626?0:t<355?1:t<570?2:3;
    return {phase,empty,closure:ease(286,305)-ease(610,626)};
  }

  function create(canvas, ecg, record) {
    let mesh = geometry(true);
    const gpu = root.PulseHeartRenderer.create(mesh);
    if (!gpu) mesh = geometry(false);
    let cutMesh;
    let cutGpu;
    const camera = { yaw: -.24, pitch: .12, zoom: 1 };
    const viewport = { first: Math.round(662 - record.fs * .31), duration: .80 };
    const controls = {
      time: 150, mode: "flow", landmark: 0, chamber: 0, running: false, frame: 0,
      last: null, dragging: null, phase: -1,
      showVessels: true, showConduction: true, showLabels: true,
      route: 0, clock: 0, autoRotate: false, ambient: false, ambientFrame: 0, ambientLast: 0,
      physiology: { ejectionFraction: 58.3, heartRate: 72 },
    };

    function tissueDynamics(active) {
      if (controls.mode === "anatomy") {
        return {
          ventricular: 0, atrial: 0, recovery: 0,
          ventricularWave: 10, atrialWave: 10, showVessels: controls.showVessels,
        };
      }
      const time = controls.time;
      const cycle = mechanics(time);
      const contractionScale = clamp(controls.physiology.ejectionFraction / 58.3, .38, 1.28);
      let atrialWave = 10;
      let ventricularWave = 10;
      if (active === 0) {
        const progress = clamp((time - 104) / 89, 0, 1);
        atrialWave = .93 - .70 * progress;
      }
      if (active === 2) {
        const progress = clamp((time - 285) / 92, 0, 1);
        ventricularWave = .54 - 1.62 * progress;
      }
      const recovery = active === 3
        ? Math.sin(clamp((time - 375) / 426, 0, 1) * Math.PI)
        : 0;
      return {
        ventricular: contractionScale * cycle.empty,
        closure: cycle.closure,
        atrial: .78 * Math.exp(-(((time - 163) / 48) ** 2)),
        recovery,
        ventricularWave,
        atrialWave,
        showVessels: controls.showVessels,
      };
    }

    function surface(target) {
      const { width, height } = target.getBoundingClientRect();
      if (!(width && height)) return null;
      const scale = Math.min(root.devicePixelRatio || 1, 2);
      const pixels = [Math.round(width * scale), Math.round(height * scale)];
      if (target.width !== pixels[0] || target.height !== pixels[1]) {
        [target.width, target.height] = pixels;
      }
      const ctx = target.getContext("2d");
      ctx.reset?.();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      ctx.clearRect(0, 0, width, height);
      return { ctx, width, height };
    }

    function drawHeart(active) {
      const panel = surface(canvas);
      if (!panel) return;
      const { ctx, width, height } = panel;
      const size = Math.min(width / 4.1, height / 4.04) * camera.zoom;
      const center = [width * .49, height * .58];
      const cy = Math.cos(camera.yaw), sy = Math.sin(camera.yaw);
      const cp = Math.cos(camera.pitch), sp = Math.sin(camera.pitch);
      const rotate = ([x, y, z]) => {
        const ax = cy * x + sy * z;
        const az = cy * z - sy * x;
        return [ax, cp * y - sp * az, sp * y + cp * az];
      };
      const project = point => {
        const [x, y, z] = rotate(point);
        const magnify = 5.8 / (5.8 - z);
        return [center[0] + x * size * magnify, center[1] - y * size * magnify, z];
      };
      const halo = ctx.createRadialGradient(
        center[0] + size * .18, height * .40, size * .08,
        center[0] + size * .12, height * .45, size * 1.62
      );
      halo.addColorStop(0, "#80caff2c");
      halo.addColorStop(.42, "#4b96dc14");
      halo.addColorStop(1, "#0b244600");
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);
      ctx.strokeStyle = "#9abdb318";
      ctx.lineWidth = 1;
      for (let d = 1; d < 4; d++) {
        ctx.beginPath();
        ctx.arc(center[0], height * .50, Math.min(width, height) * (.17 + d * .077), 0, tau);
        ctx.stroke();
      }
      const shadow = ctx.createRadialGradient(center[0], height * .91, 0, center[0], height * .91, size * 1.04);
      shadow.addColorStop(0, "#070b14b8");
      shadow.addColorStop(1, "#070b1400");
      ctx.save();
      ctx.translate(0, height * .91);
      ctx.scale(1, .20);
      ctx.translate(0, -height * .91);
      ctx.fillStyle = shadow;
      ctx.fillRect(center[0] - size * 1.2, height * .91 - size * 1.15, size * 2.4, size * 2.3);
      ctx.restore();
      const isSection = controls.mode === "section";
      const render = isSection ? cutGpu : gpu;
      const dynamics = tissueDynamics(active);
      if(isSection) {
        const cycle=mechanics(controls.time);
        const {edv,esv}=controls.physiology;
        const volume=edv-(edv-esv)*cycle.empty;
        $("valve-reading").textContent=["充盈","等容收缩","射血","等容舒张"][cycle.phase]+" · 左室约 "+Math.round(volume)+" mL";
        $("valve-state").textContent=cycle.closure>0&&cycle.closure<1?"房室瓣正在运动":
          ["房室瓣开放，血液进入心室。","房室瓣关闭，心室压力上升。","主动脉瓣开放，左室容积下降。","主动脉瓣已关闭，心室压力下降。"][cycle.phase];
        $("volume-dot").setAttribute("cx",controls.time*.40);
        $("volume-dot").setAttribute("cy",80-70*volume/220);
        document.querySelectorAll("[data-cycle]").forEach((b,i)=>b.setAttribute("aria-pressed",i===cycle.phase));
      }
      const rendered = render?.(ctx, width, height, size, camera, dynamics);
      canvas.dataset.renderer = rendered ? "webgl" : "canvas";
      if (!rendered) drawMeshFallback(ctx, project, rotate, active, isSection ? cutMesh : mesh);
      if (controls.mode === "blood") drawCirculation(ctx, project, width, height);
      if (controls.mode === "flow" && controls.showConduction) drawConduction(ctx, project, active, width);
      if (controls.mode === "anatomy" && controls.showLabels) drawLandmark(ctx, project, width, height, anatomy[controls.landmark]);
      if (isSection && controls.showLabels) drawLandmark(ctx, project, width, height, chambers[controls.chamber]);
    }

    function drawMeshFallback(ctx, project, rotate, active, faces) {
      const light = unit([-.48, .72, .86]);
      const visible = [];
      for (const face of faces) {
        if (!controls.showVessels && face.material === 3) continue;
        let normal = rotate(face.normal);
        if (normal[2] < 0) normal = normal.map(value => -value);
        const points = face.points.map((point,i)=>{
          if (!face.motion) return project(point);
          const f=mechanics(controls.time).closure;
          return project(point.map((p,j)=>p+f*face.motion[i][j]));
        });
        const depth = points.reduce((sum, point) => sum + point[2], 0) / points.length;
        const shade = .48 + .61 * Math.max(0, dot(normal, light)) + .08 * depth;
        const recovery = controls.mode === "flow" && active === 3 && face.color === palette.muscle ? 15 : 0;
        const color = face.color.map((value, index) => Math.min(255, Math.round(value * shade + (index === 0 ? 9 + recovery : 6))));
        visible.push({ points, depth, color: "rgb(" + color.join(",") + ")" });
      }
      visible.sort((a, b) => a.depth - b.depth);
      ctx.lineJoin = "round";
      for (const face of visible) {
        ctx.beginPath();
        face.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.closePath();
        ctx.fillStyle = face.color;
        ctx.strokeStyle = face.color;
        ctx.lineWidth = .75;
        ctx.fill();
        ctx.stroke();
      }
    }

    function drawCirculation(ctx, project, width, height) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      bloodRoutes.forEach((route, routeIndex) => {
        const selected = routeIndex === controls.route;
        const rgb = route.rgb.join(",");
        const outline = [];
        for (let i = 0; i <= 54; i++) outline.push(project(routePoint(route.points, i / 54)));
        ctx.beginPath();
        outline.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.setLineDash(selected ? [2, 6] : [2, 9]);
        ctx.lineWidth = selected ? 1.35 : .8;
        ctx.strokeStyle = `rgba(${rgb},${selected ? .56 : .14})`;
        ctx.stroke();
        ctx.setLineDash([]);

        const count = selected ? route.count + 3 : Math.max(3, route.count - 3);
        for (let particle = 0; particle < count; particle++) {
          for (let trail = 2; trail >= 0; trail--) {
            const progress = ((controls.clock * route.speed + particle / count - trail * .018) % 1 + 1) % 1;
            const [x, y, z] = project(routePoint(route.points, progress));
            if (x < -8 || x > width + 8 || y < -8 || y > height + 8) continue;
            const depth = clamp((z + 1.1) / 2.2, 0, 1);
            const base = selected ? 1 : .30;
            const opacity = base * (.42 + .58 * depth) * (trail ? .32 / trail : 1);
            const radius = (selected ? 4.1 : 2.6) * (.72 + .46 * depth) * (trail ? .70 : 1);
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, tau);
            ctx.fillStyle = `rgba(${rgb},${opacity})`;
            ctx.shadowColor = `rgba(${rgb},${selected ? .95 : .44})`;
            ctx.shadowBlur = trail ? 6 : (selected ? 19 : 8);
            ctx.fill();
            if (!trail && selected) {
              ctx.beginPath();
              ctx.arc(x - radius * .22, y - radius * .25, radius * .28, 0, tau);
              ctx.fillStyle = `rgba(255,255,255,${.45 + .35 * depth})`;
              ctx.shadowBlur = 0;
              ctx.fill();
            }
          }
        }
        ctx.shadowBlur = 0;

        if (selected && controls.showLabels) {
          const [x, y] = project(routePoint(route.points, .58));
          const label = route.short;
          ctx.font = '700 11px "Microsoft YaHei UI", sans-serif';
          const labelWidth = ctx.measureText(label).width + 16;
          const left = clamp(x + 9, 8, width - labelWidth - 8);
          const top = clamp(y - 12, 48, height - 32);
          ctx.fillStyle = "rgba(5,20,43,.84)";
          ctx.beginPath();
          ctx.roundRect(left, top, labelWidth, 23, 7);
          ctx.fill();
          ctx.strokeStyle = `rgba(${rgb},.55)`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = `rgb(${rgb})`;
          ctx.textBaseline = "middle";
          ctx.fillText(label, left + 8, top + 11.5);
        }
      });
      ctx.restore();
    }

    function drawLandmark(ctx, project, width, height, item) {
      const [x, y] = project(item.point);
      if (x < 16 || x > width - 16 || y < 15 || y > height - 18) return;
      const labelY = clamp(y, 58, height - 47);
      ctx.font = '600 12px "Microsoft YaHei UI", sans-serif';
      const box = ctx.measureText(item.name).width + 16;
      const left = x + box + 23 < width ? x + 16 : x - box - 16;
      ctx.strokeStyle = "#f2d2a7";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(left < x ? left + box : left, labelY);
      ctx.stroke();
      ctx.fillStyle = "#f2d2a7";
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, tau);
      ctx.fill();
      ctx.fillStyle = "#263038";
      ctx.beginPath();
      ctx.roundRect(left, labelY - 11, box, 22, 5);
      ctx.fill();
      ctx.fillStyle = "#fff0cc";
      ctx.textBaseline = "middle";
      ctx.fillText(item.name, left + 8, labelY);
    }

    function drawConduction(ctx, project, active, width) {
      ctx.lineCap = "round";
      paths.forEach(path => {
        const points = path.points.map(project);
        ctx.beginPath();
        points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
        ctx.strokeStyle = path.phase === active ? phases[active].color : "#edd9cf61";
        ctx.lineWidth = path.phase === active ? 3.2 : 1.15;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = path.phase === active ? 10 : 0;
        ctx.stroke();
        if (path.phase === active) {
          const start = active === 0 ? 90 : phases[active - 1].end;
          const progress = clamp((controls.time - start) / (phases[active].end - start), 0, 1) * (points.length - 1);
          const index = Math.min(points.length - 2, Math.floor(progress));
          const fraction = progress - index;
          const [x, y] = points[index].map((v, i) => v + (points[index + 1][i] - v) * fraction);
          ctx.beginPath();
          ctx.arc(x, y, 3.8, 0, tau);
          ctx.fillStyle = "#fdf8df";
          ctx.fill();
        }
      });
      ctx.shadowBlur = 0;
      nodes.forEach(({ point, phase, label }) => {
        const [x, y] = project(point);
        const selected = phase === active;
        ctx.beginPath();
        ctx.arc(x, y, selected ? 5.8 : 3.3, 0, tau);
        ctx.fillStyle = selected ? phases[phase].color : "#decbc4";
        ctx.fill();
        if (!selected || !controls.showLabels) return;
        ctx.font = '600 12px "Microsoft YaHei UI", sans-serif';
        const labelWidth = ctx.measureText(label).width + 16;
        const left = x + labelWidth + 17 < width ? x + 14 : x - labelWidth - 14;
        ctx.fillStyle = "#17292f";
        ctx.beginPath();
        ctx.roundRect(left, y - 12, labelWidth, 24, 6);
        ctx.fill();
        ctx.fillStyle = phases[phase].color;
        ctx.textBaseline = "middle";
        ctx.fillText(label, left + 8, y);
      });
    }

    function drawEcg(active) {
      const panel = surface(ecg);
      if (!panel) return;
      const { ctx, width, height } = panel;
      const left = 12, right = width - 12, top = 9, bottom = height - 22;
      const x = ms => left + (right - left) * ms / 800;
      const y = value => bottom - (value + .67) / 1.73 * (bottom - top);
      const start = active ? phases[active - 1].end : 0;
      ctx.fillStyle = phases[active].color + "5c";
      ctx.fillRect(x(start), top, x(Math.min(800, phases[active].end)) - x(start), bottom - top);
      for (let ms = 0; ms <= 800; ms += 40) {
        ctx.strokeStyle = ms % 200 === 0 ? "#b6cde8" : "#dfe8f6";
        ctx.beginPath();
        ctx.moveTo(x(ms), top);
        ctx.lineTo(x(ms), bottom);
        ctx.stroke();
      }
      for (let level = -.6; level <= 1; level += .2) {
        ctx.strokeStyle = "#dfe8f6";
        ctx.beginPath();
        ctx.moveTo(left, y(level));
        ctx.lineTo(right, y(level));
        ctx.stroke();
      }
      ctx.beginPath();
      const n = Math.round(viewport.duration * record.fs);
      for (let i = 0; i <= n; i++) {
        const point = [x(i / n * 800), y(record.leads[0][viewport.first + i])];
        if (i) ctx.lineTo(...point); else ctx.moveTo(...point);
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#2359c7";
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x(controls.time), top - 1);
      ctx.lineTo(x(controls.time), bottom + 2);
      ctx.strokeStyle = "#5e455f";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillStyle = "#3c567c";
      ctx.textAlign = "center";
      for (const [label, at] of [["P", 150], ["PR", 230], ["QRS", 310], ["T", 665]]) ctx.fillText(label, x(at), height - 7);
      ecg.onpointerdown = event => {
        const local = event.clientX - ecg.getBoundingClientRect().left;
        seek((local - left) / (right - left) * 800);
      };
    }

    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let inViewport = true;
    if ("IntersectionObserver" in window) new IntersectionObserver(([entry]) => {
      inViewport = entry.isIntersecting;
      if (!inViewport) stop();
      else ensureAmbient();
    }).observe(canvas);
    motion.addEventListener("change", ensureAmbient);

    function ambientTick(timestamp) {
      if (!controls.ambient || document.hidden || !inViewport) {
        ensureAmbient();
        return;
      }
      const elapsed = controls.ambientLast ? Math.min(64, timestamp - controls.ambientLast) : 16;
      controls.ambientLast = timestamp;
      let redrawModel = false;
      if (controls.autoRotate && !controls.dragging) {
        camera.yaw += elapsed * .00021;
        redrawModel = true;
      }
      if (controls.mode === "blood") {
        controls.clock += elapsed / 1000;
        if (!controls.running && !controls.dragging) controls.time = (controls.time + elapsed * 800 * controls.physiology.heartRate / 60000) % 800;
        draw();
      } else if (redrawModel) {
        drawHeart(controls.phase < 0 ? 0 : controls.phase);
      }
      controls.ambientFrame = requestAnimationFrame(ambientTick);
    }

    function ensureAmbient() {
      const needed = !document.hidden && inViewport && stateVisible() &&
        (controls.autoRotate || (controls.mode === "blood" && !motion.matches));
      if (needed && !controls.ambient) {
        controls.ambient = true;
        controls.ambientLast = 0;
        controls.ambientFrame = requestAnimationFrame(ambientTick);
      } else if (!needed && controls.ambient) {
        controls.ambient = false;
        cancelAnimationFrame(controls.ambientFrame);
      }
    }

    function draw() {
      if (!canvas.getBoundingClientRect().width) return;
      const active = phases.findIndex(phase => controls.time < phase.end);
      if (controls.phase !== active) {
        controls.phase = active;
        $("heart-phase-title").textContent = phases[active].title;
        $("heart-phase-text").textContent = phases[active].detail;
        document.querySelectorAll("[data-phase]").forEach(button =>
          button.setAttribute("aria-pressed", String(Number(button.dataset.phase) === active)));
      }
      drawHeart(active);
      drawEcg(active);
      $("heart-progress").value = Math.round(controls.time);
      $("heart-time").textContent = Math.round(controls.time) + " ms";
      $("heart-progress").setAttribute("aria-valuetext", $("heart-time").textContent);
      ensureAmbient();
    }

    function stop() {
      controls.running = false;
      controls.last = null;
      cancelAnimationFrame(controls.frame);
      controls.ambient = false;
      cancelAnimationFrame(controls.ambientFrame);
      $("heart-play").textContent = "▶ 慢放一拍";
      $("heart-play").setAttribute("aria-pressed", "false");
    }

    function seek(time) {
      stop();
      controls.time = clamp(time, 0, 800);
      draw();
    }

    function animate(timestamp) {
      if (!controls.running) return;
      if (controls.last === null) controls.last = timestamp;
      const elapsed = timestamp - controls.last;
      if (elapsed >= 24) {
        controls.time = Math.min(800, controls.time + Math.min(115, elapsed) / 5);
        controls.last = timestamp;
        draw();
      }
      if (controls.time >= 800) { stop(); ensureAmbient(); }
      else controls.frame = requestAnimationFrame(animate);
    }

    canvas.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      controls.dragging = [event.clientX, event.clientY];
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove", event => {
      if (!controls.dragging || !event.isPrimary) return;
      camera.yaw += (event.clientX - controls.dragging[0]) * .012;
      camera.pitch = clamp(camera.pitch - (event.clientY - controls.dragging[1]) * .012, -1.25, 1.25);
      controls.dragging = [event.clientX, event.clientY];
      drawHeart(controls.phase);
    });
    canvas.addEventListener("lostpointercapture", () => { controls.dragging = null; });
    const zoom = change => { camera.zoom = clamp(camera.zoom + change, .65, 1.54); drawHeart(controls.phase); };
    $("heart-zoom-in").addEventListener("click", () => zoom(.14));
    $("heart-zoom-out").addEventListener("click", () => zoom(-.14));
    canvas.addEventListener("wheel", event => { event.preventDefault(); zoom(-Math.sign(event.deltaY) * .09); }, { passive: false });
    canvas.addEventListener("keydown", event => {
      const actions = {
        ArrowLeft: () => { camera.yaw -= .15; }, ArrowRight: () => { camera.yaw += .15; },
        ArrowUp: () => { camera.pitch = clamp(camera.pitch + .12, -1.25, 1.25); },
        ArrowDown: () => { camera.pitch = clamp(camera.pitch - .12, -1.25, 1.25); },
        "+": () => zoom(.12), "=": () => zoom(.12), "-": () => zoom(-.12),
      };
      if (!Object.hasOwn(actions, event.key)) return;
      event.preventDefault();
      actions[event.key]();
      drawHeart(controls.phase);
    });
    $("heart-viewpoint").onchange=e=>{
      const [yaw,pitch]=[[-.24,.12],[Math.PI,.06],[1.55,.1],[-.22,1.05]][e.target.selectedIndex];
      Object.assign(camera,{yaw,pitch,zoom:1});draw();
    };
    $("heart-reset").addEventListener("click", () => {
      $("heart-viewpoint").selectedIndex = 0;
      controls.autoRotate = false;
      $("heart-tour").setAttribute("aria-pressed", "false");
      Object.assign(camera, { yaw: -.24, pitch: .12, zoom: 1 });
      draw();
    });
    $("heart-tour").addEventListener("click", () => {
      controls.autoRotate = !controls.autoRotate;
      $("heart-tour").setAttribute("aria-pressed", String(controls.autoRotate));
      if (controls.autoRotate && !stateVisible()) return;
      ensureAmbient();
    });
    document.querySelectorAll("[data-cycle]").forEach(b=>b.onclick=()=>seek(Number(b.dataset.cycle)));
    $("heart-progress").addEventListener("input", event => seek(Number(event.target.value)));
    $("heart-play").addEventListener("click", () => {
      if (controls.running) { stop(); return; }
      if (controls.time >= 800) controls.time = 0;
      controls.running = true;
      $("heart-play").textContent = "Ⅱ 暂停慢放";
      $("heart-play").setAttribute("aria-pressed", "true");
      controls.frame = requestAnimationFrame(animate);
    });
    document.querySelectorAll("[data-phase]").forEach(button => button.addEventListener("click", () => seek(phases[Number(button.dataset.phase)].at)));
    document.querySelectorAll("[data-heart-mode]").forEach(button => button.addEventListener("click", () => {
      controls.mode = button.dataset.heartMode;
      if (controls.mode === "section" && !cutMesh) {
        cutMesh = sectionGeometry();
        cutGpu = root.PulseHeartRenderer.create(cutMesh);
      }
      $("heart-anatomy").hidden = controls.mode !== "anatomy";
      $("heart-section").hidden = controls.mode !== "section";
      $("heart-circulation").hidden = controls.mode !== "blood";
      document.querySelector('[data-heart-layer="vessels"]').disabled = controls.mode === "section";
      document.querySelector('[data-heart-layer="conduction"]').disabled = controls.mode !== "flow";
      const story = $("heart-phase-title").parentElement;
      story.classList.toggle("structure-mode", controls.mode === "anatomy" || controls.mode === "section");
      story.classList.toggle("circulation-mode", controls.mode === "blood");
      document.querySelectorAll("[data-heart-mode]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      draw();
    }));
    $("heart-landmark").append(...anatomy.map((item, i) => new Option(item.name, i)));
    $("heart-landmark-text").textContent = anatomy[0].detail;
    $("heart-landmark").addEventListener("change", event => {
      controls.landmark = Number(event.target.value);
      const item = anatomy[controls.landmark];
      Object.assign(camera, { yaw: item.yaw, pitch: item.pitch, zoom: 1 });
      $("heart-landmark-text").textContent = item.detail;
      draw();
    });
    $("heart-chamber").append(...chambers.map((item, i) => new Option(item.name, i)));
    $("heart-chamber-text").textContent = chambers[0].detail;
    $("heart-chamber").addEventListener("change", event => {
      controls.chamber = Number(event.target.value);
      $("heart-chamber-text").textContent = chambers[controls.chamber].detail;
      Object.assign(camera, { yaw: -.14, pitch: .09, zoom: 1.09 });
      draw();
    });
    $("heart-route").append(...bloodRoutes.map((route, i) => new Option(route.name, i)));
    $("heart-route-text").textContent = bloodRoutes[0].detail;
    $("heart-route").addEventListener("change", event => {
      controls.route = Number(event.target.value);
      $("heart-route-text").textContent = bloodRoutes[controls.route].detail;
      draw();
    });

    function drawPV(endDiastolic, endSystolic) {
      const panel = surface($("pv-loop"));
      if (!panel) return;
      const { ctx, width, height } = panel;
      ctx.fillStyle = "#f6f8fd";
      ctx.fillRect(0, 0, width, height);
      const left = 40, right = width - 12, top = 16, bottom = height - 35;
      const px = volume => left + volume / 230 * (right - left);
      const py = pressure => bottom - pressure / 140 * (bottom - top);
      ctx.strokeStyle = "#5c7088";
      ctx.beginPath();ctx.moveTo(left,top);ctx.lineTo(left,bottom);ctx.lineTo(right,bottom);ctx.stroke();
      ctx.fillStyle = "#233c5f";
      ctx.font = "11px system-ui";
      [0,50,100,150,200].forEach(volume=>ctx.fillText(String(volume),px(volume)-5,bottom+14));
      [0,40,80,120].forEach(pressure=>ctx.fillText(String(pressure),left-26,py(pressure)+3));
      ctx.fillText("示意压力 mmHg",left+5,12);
      ctx.fillText("容积 mL",right-55,height-5);
      ctx.strokeStyle="#1764d3";ctx.lineWidth=2.2;
      ctx.beginPath();
      ctx.moveTo(px(endSystolic),py(5));
      ctx.quadraticCurveTo(px(endDiastolic-7),py(6),px(endDiastolic),py(12));
      ctx.lineTo(px(endDiastolic),py(80));
      ctx.bezierCurveTo(px(endDiastolic-5),py(116),px(endSystolic+12),py(135),px(endSystolic),py(86));
      ctx.lineTo(px(endSystolic),py(5));
      ctx.stroke();
      $("pv-loop").setAttribute("aria-label","教学压力容积环，EDV "+endDiastolic+" mL，ESV "+endSystolic+" mL。压力为示意值。");
    }

    function updatePump() {
      const heartRate = Number($("pump-heart-rate").value);
      const endDiastolic = Number($("pump-edv").value);
      const esv = $("pump-esv");
      esv.max = Math.min(130, endDiastolic - 5);
      const endSystolic = Number(esv.value);
      $("pump-heart-rate").setAttribute("aria-valuetext", heartRate + " 次/分");
      $("pump-edv").setAttribute("aria-valuetext", endDiastolic + " mL");
      esv.setAttribute("aria-valuetext", endSystolic + " mL");
      const strokeVolume = endDiastolic - endSystolic;
      const ejectionFraction = strokeVolume / endDiastolic * 100;
      const cardiacOutput = strokeVolume * heartRate / 1000;
      const cycleLength = 60000 / heartRate;
      $("pump-hr-output").textContent = heartRate;
      $("pump-edv-output").textContent = endDiastolic;
      $("pump-esv-output").textContent = endSystolic;
      $("pump-sv").textContent = strokeVolume.toFixed(0);
      $("pump-ef").textContent = ejectionFraction.toFixed(0) + "%";
      $("pump-co").textContent = cardiacOutput.toFixed(1);
      $("pump-cycle").textContent = cycleLength.toFixed(0) + " ms";
      $("pump-volume-fill").style.height = (endDiastolic / 220 * 100).toFixed(1) + "%";
      $("pump-volume-remaining").style.height = (endSystolic / endDiastolic * 100).toFixed(1) + "%";
      $("pump-volume-ejected").style.height = (strokeVolume / endDiastolic * 100).toFixed(1) + "%";

      const efStatus = ejectionFraction > 70 ? "高于 70% 教学参考线" : ejectionFraction >= 50
        ? "处于常用静息参考范围"
        : ejectionFraction >= 40 ? "略低于 50% 教学参考线" : "明显低于 50% 教学参考线";
      const coStatus = cardiacOutput >= 4 && cardiacOutput <= 8
        ? "处于静息成人常见范围附近"
        : cardiacOutput < 4 ? "低于静息成人常见范围" : "高于静息成人常见范围";
      $("pump-ef-note").textContent = efStatus;
      $("pump-co-note").textContent = coStatus;
      $("pump-reading").textContent =
        `心室舒张末期约 ${endDiastolic} mL，收缩末期余约 ${endSystolic} mL，因此每次泵出约 ${strokeVolume} mL。` +
        `按每分钟 ${heartRate} 次计算，一分钟约输送 ${cardiacOutput.toFixed(1)} L 血液。`;
      controls.physiology = { ejectionFraction, heartRate, edv:endDiastolic, esv:endSystolic };
      const points=Array.from({length:161},(_,i)=>[2*i,80-70*(endDiastolic-strokeVolume*mechanics(i*5).empty)/220].join(","));
      $("volume-line").setAttribute("points",points.join(" "));
      if (stateVisible()) drawHeart(controls.phase < 0 ? 0 : controls.phase);
      drawPV(endDiastolic, endSystolic);
    }

    function stateVisible() {
      return Boolean(canvas.getBoundingClientRect().width && canvas.getBoundingClientRect().height);
    }

    for (const id of ["pump-heart-rate", "pump-edv", "pump-esv"]) {
      $(id)?.addEventListener("input", updatePump);
    }
    $("pump-reset")?.addEventListener("click", () => {
      $("pump-heart-rate").value = 72;
      $("pump-edv").value = 120;
      $("pump-esv").value = 50;
      updatePump();
    });
    document.querySelectorAll("[data-heart-layer]").forEach(button => {
      button.addEventListener("click", () => {
        const layer = button.dataset.heartLayer;
        const key = layer === "vessels" ? "showVessels" : layer === "conduction" ? "showConduction" : "showLabels";
        controls[key] = !controls[key];
        button.setAttribute("aria-pressed", String(controls[key]));
        draw();
      });
    });
    updatePump();

    return {
      draw() {
        draw();
        drawPV(Number($("pump-edv").value),Number($("pump-esv").value));
      },
      stop,
      renderCover: gpu,
      setPhysiology(value) {
        controls.physiology = { ...controls.physiology, ...value };
        if (stateVisible()) drawHeart(controls.phase < 0 ? 0 : controls.phase);
      },
    };
  }

  root.PulseHeart = { create, geometry, mechanics };
})(globalThis);
