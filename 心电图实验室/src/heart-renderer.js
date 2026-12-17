(function (root) {
  "use strict";

  const vertex = `
    attribute vec3 position;
    attribute vec3 normal;
    attribute vec3 motion;
    uniform float closure;
    attribute vec3 color;
    attribute float material;
    uniform vec2 angles;
    uniform vec2 scale;
    uniform float lift;
    uniform vec2 dynamics;
    varying vec3 surface;
    varying vec3 restPosition;
    varying vec3 shadeNormal;
    varying vec3 baseColor;
    varying float vesselMaterial;

    vec3 rotateY(vec3 p, float a) {
      float c = cos(a), s = sin(a);
      return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
    }

    vec3 rotate(vec3 p) {
      float cy = cos(angles.x), sy = sin(angles.x);
      float cp = cos(angles.y), sp = sin(angles.y);
      float x = cy * p.x + sy * p.z;
      float z = cy * p.z - sy * p.x;
      return vec3(x, cp * p.y - sp * z, sp * p.y + cp * z);
    }

    void main() {
      vec3 p = position + motion * closure;

      // 心室收缩：径向收紧、长轴缩短并伴随心尖扭转，幅度由射血分数驱动。
      float ventricle = (1.0 - smoothstep(.05, .63, p.y)) * dynamics.x;
      vec3 ventricular = p - vec3(.10, -.18, 0.0);
      ventricular.xz *= 1.0 - ventricle * .115;
      ventricular = rotateY(ventricular, ventricle * (.090 + .022 * (1.0 - smoothstep(-1.1, .4, p.y))));
      ventricular.y += ventricle * (.092 + .030 * (1.0 - smoothstep(-1.35, -.55, p.y)));
      p = ventricular + vec3(.10, -.18, 0.0);

      // 心房先于心室收缩，范围集中在心房肌，不牵动主动脉等大血管。
      float atrialMask = smoothstep(.31, .56, p.y) * (1.0 - smoothstep(.91, 1.08, p.y));
      float atrial = atrialMask * dynamics.y;
      p.xz *= 1.0 - atrial * .065;
      p.y -= atrial * .046;

      restPosition = position;
      surface = rotate(p);
      shadeNormal = rotate(rotateY(normal,ventricle*.10));
      baseColor = color;
      vesselMaterial = material;
      float w = (5.8 - surface.z) / 5.8;
      gl_Position = vec4(surface.x * scale.x - .02 * w, surface.y * scale.y - lift * w, -.28 * surface.z, w);
    }`;

  const fragment = `
    precision highp float;
    varying vec3 surface;
    varying vec3 restPosition;
    varying vec3 shadeNormal;
    varying vec3 baseColor;
    varying float vesselMaterial;
    uniform float recovery;
    uniform float showVessels;
    uniform float ventricularWave;
    uniform float atrialWave;

    void main() {
      if (vesselMaterial > 2.5 && showVessels < .5) discard;

      vec3 p = restPosition;
      vec3 view = normalize(vec3(0., 0., 5.8) - surface);
      vec3 n = normalize(shadeNormal);
      if (dot(n, view) < 0.0) n = -n;

      vec3 key = normalize(vec3(-.63, .69, .71));
      vec3 fill = normalize(vec3(.92, -.06, .42));
      vec3 rimLight = normalize(vec3(.42, .28, -.86));
      vec3 halfVector = normalize(key + view);

      float muscle = 1.0 - step(.5, vesselMaterial);
      float vein = step(1.5, vesselMaterial) * (1.0 - step(2.5, vesselMaterial));
      float surfaceNoise =
        sin(p.x * 83.0 + sin(p.y * 37.0 + p.z * 23.0) * 1.8) *
        sin(p.z * 79.0 - p.y * 31.0 + .7 * sin(p.x * 19.0));
      float fineGrain = sin(p.x * 67.0 + p.z * 29.0) * sin(p.y * 59.0 - p.x * 23.0);
      float fibers = sin(
        p.y * 106.0 + p.x * 23.0 + 3.3 * sin(p.z * 13.0 + p.x * 8.0) +
        1.4 * surfaceNoise
      );
      float tissueVariation =
        .024 * surfaceNoise + .018 * fibers + .009 * fineGrain +
        .020 * sin(p.x * 15.0 + p.y * 11.0 + p.z * 9.0);

      float streak = 0.5 + 0.5*sin(31.*p.y+9.*p.x+11.*p.z+1.4*surfaceNoise);
      n=normalize(n+vec3(fibers,fineGrain,surfaceNoise)*(.004+.014*muscle));
      float diffuse = max(0., dot(n, key));
      float wrapped = pow(max(0., dot(n, key) * .52 + .48), 1.55);
      float fillAmount = max(0., dot(n, fill));
      float rim = pow(1.0 - max(0., dot(n, view)), 2.7);
      float backRim = max(0., dot(n, rimLight));

      float specTight = pow(max(0., dot(n, halfVector)), muscle > .5 ? 42.0 : 76.0);
      float specBroad = pow(max(0., dot(n, halfVector)), 12.0);
      float wetness = muscle * (.56 + .13 * surfaceNoise) + (1.0 - muscle) * .82;
      float pore = .5 + .5 * sin(p.x * 43.0 + p.y * 17.0) * sin(p.z * 37.0 - p.y * 13.0);

      // 心肌的双向散射和血液的暖色透光，避免塑料球式高光。
      float subsurfaceAmount = muscle * wrapped * (1.0 - diffuse * .45);
      vec3 base = baseColor * (1.0 + tissueVariation);
      vec3 hemisphere = mix(vec3(.25, .32, .40), vec3(.84, .88, .94), n.y * .5 + .5);
      vec3 lit = base * (.135 + .91 * diffuse + .19 * fillAmount + .18 * hemisphere);
      lit += base * vec3(1.04, .40, .30) * subsurfaceAmount * .29;
      lit += vec3(1., .85, .81) * specTight * wetness * (.64 + .25 * pore + .21 * streak);
      lit += vec3(.62, .32, .27) * specBroad * muscle * .32;

      // 表面环境反射：顶部偏冷、底部偏暗，统一各组织的空间感。
      vec3 reflected = reflect(-view, n);
      vec3 environment = mix(vec3(.035, .060, .090), vec3(.32, .42, .52), smoothstep(-.75, .72, reflected.y));
      lit += environment * (.055 + .30 * rim) * (1.0 - muscle * .28);
      lit += vec3(.42,.65,1.)*pow(backRim,2.)*rim*1.8;
      lit += vec3(.78,.15,.13)*muscle*pow(max(0.,dot(n,normalize(vec3(.95,-.35,-.32)))),3.)*.68;
      lit += vec3(.19,.45,.83)*vein*pow(fillAmount,3.)*.58;

      // 电活动沿心肌传播：窄的激动波前 + T 波阶段的缓慢复极暖色。
      float ventricleRegion = muscle * (1.0 - smoothstep(.06, .52, p.y));
      float atriumRegion = muscle * smoothstep(.28, .52, p.y) * (1.0 - smoothstep(.86, 1.04, p.y));
      float ventDelta = (p.y - ventricularWave) / .125;
      float atrialDelta = (p.y - atrialWave) / .105;
      float ventFront = exp(-ventDelta * ventDelta) * ventricleRegion;
      float atrialFront = exp(-atrialDelta * atrialDelta) * atriumRegion;
      float recoveryGlow = ventricleRegion * recovery * (.34 + .66 * smoothstep(-1.05, .35, -p.y));
      lit += vec3(1.0, .57, .28) * ventFront * .25;
      lit += vec3(.48, .84, .80) * atrialFront * .20;
      lit += vec3(1.0, .47, .34) * recoveryGlow * .13;

      // 轻微软组织轮廓光与景深，前后层次更清楚。
      lit += vec3(.32, .16, .13) * rim * muscle * .20;
      float depth = 1.0 - smoothstep(-1.35, .55, surface.z);
      lit = mix(lit, vec3(.055, .083, .125), depth * .24);
      float contact = smoothstep(-1.42, -1.12, p.y);
      lit *= .88 + contact * .12;

      // 软肩色调映射，保留湿润高光而不过曝。
      lit = max(vec3(0.0), lit * 1.22);
      vec3 mapped = 1.0 - exp(-lit * 1.22);
      mapped = pow(mapped, vec3(.94));
      float luminance = dot(mapped, vec3(.2126, .7152, .0722));
      mapped = mix(vec3(luminance), mapped, 1.07);
      float dither = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.0;
      gl_FragColor = vec4(clamp(mapped + dither, 0.0, 1.0), 1.0);
    }`;

  // 从均匀球面方向投影顶点，测量室间沟、心耳和血管交接处的遮蔽。
  // 法线可能朝内，使用双面可见度，并沿真实三角形边平滑。
  function bakeOcclusion(data,indices){
    const n=data.length/10, side=160, samples=32;
    const depth=new Float32Array(side*side), bins=new Uint32Array(n), z=new Float32Array(n);
    let light=new Float32Array(n);
    for(let d=0;d<samples;d++){
      const a=d*2.399963, c=Math.cos(a), s=Math.sin(a);
      const y=(d+.5)*2/samples-1, r=Math.sqrt(1-y*y);
      depth.fill(-10);
      for(let i=0,k=0;i<n;i++,k+=10){
        const u=c*data[k]+s*data[k+2], v=data[k+1]-.28, w=c*data[k+2]-s*data[k];
        const j=Math.floor(80+u*40)+side*Math.floor(80+(v*r-w*y)*40);
        bins[i]=j;
        z[i]=w*r+v*y;
        if(z[i]>depth[j]) depth[j]=z[i];
      }
      for(let i=0;i<n;i++){
        const j=bins[i], delta=Math.max(depth[j],depth[j+1],depth[j-1],depth[j+side],depth[j-side])-z[i];
        light[i]+=Math.max(0,Math.min(1,1.45-delta*10))*2/samples;
      }
    }
    for(let pass=0;pass<3;pass++){
      const next=new Float32Array(n), counts=new Uint16Array(n);
      for(let i=0;i<indices.length;i+=3){
        const a=indices[i],b=indices[i+1],c=indices[i+2],sum=light[a]+light[b]+light[c];
        next[a]+=sum;next[b]+=sum;next[c]+=sum;
        counts[a]+=3;counts[b]+=3;counts[c]+=3;
      }
      for(let i=0;i<n;i++) light[i]=next[i]/counts[i];
    }
    for(let i=0;i<n;i++){
      const scale=.33+.72*Math.min(1,light[i]);
      for(let j=6;j<9;j++) data[i*10+j]*=scale;
    }
  }

  function create(mesh) {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
      preserveDrawingBuffer: true,
    });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null;
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;

    // 网格顶点共享法线、颜色与遮蔽值，避免重复执行顶点变换。
    const vertices=new Map(), coordinates=[], indices=[];
    const motion=[];
    for (const face of mesh) {
      const quad=face.points.map((point,i)=>{
        if(!vertices.has(point)){
          vertices.set(point,vertices.size);
          motion.push(...(face.motion?.[i] || [0,0,0]));
          coordinates.push(...point,...face.normals[i],...face.color.map(v=>v/255),face.material||0);
        }
        return vertices.get(point);
      });
      indices.push(quad[0],quad[1],quad[2],quad[0],quad[2],quad[3]);
    }
    if(vertices.size>65535) return null;
    bakeOcclusion(coordinates,indices);
    const count=indices.length;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(coordinates), gl.STATIC_DRAW);
    const attributes = [
      ["position", 3, 0],
      ["normal", 3, 12],
      ["color", 3, 24],
      ["material", 1, 36],
    ];
    for (const [name, size, offset] of attributes) {
      const index = gl.getAttribLocation(program, name);
      if (index < 0) continue;
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index, size, gl.FLOAT, false, 40, offset);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(motion),gl.STATIC_DRAW);
    const movement=gl.getAttribLocation(program,"motion");
    gl.enableVertexAttribArray(movement);
    gl.vertexAttribPointer(movement,3,gl.FLOAT,false,12,0);
    const uniform = name => gl.getUniformLocation(program, name);
    const locations = {
      closure:uniform("closure"),
      angles: uniform("angles"),
      scale: uniform("scale"),
      lift: uniform("lift"),
      dynamics: uniform("dynamics"),
      recovery: uniform("recovery"),
      showVessels: uniform("showVessels"),
      ventricularWave: uniform("ventricularWave"),
      atrialWave: uniform("atrialWave"),
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.disable(gl.CULL_FACE);

    return (ctx, width, height, size, camera, state, contraction) => {
      if (gl.isContextLost()) return false;
      const dynamics = typeof state === "object" && state !== null
        ? state
        : {
            ventricular: Number(contraction) || 0,
            atrial: 0,
            recovery: Number(state) || 0,
            ventricularWave: 10,
            atrialWave: 10,
            showVessels: true,
          };
      const ratio = Math.min(root.devicePixelRatio || 1, 2);
      const w = Math.round(width * ratio), h = Math.round(height * ratio);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(locations.closure,dynamics.closure||0);
      gl.uniform2f(locations.angles, camera.yaw, camera.pitch);
      gl.uniform2f(locations.scale, size * 2 / width, size * 2 / height);
      gl.uniform1f(locations.lift, .16);
      gl.uniform2f(locations.dynamics, dynamics.ventricular || 0, dynamics.atrial || 0);
      gl.uniform1f(locations.recovery, dynamics.recovery || 0);
      gl.uniform1f(locations.showVessels, dynamics.showVessels === false ? 0 : 1);
      gl.uniform1f(locations.ventricularWave, dynamics.ventricularWave ?? 10);
      gl.uniform1f(locations.atrialWave, dynamics.atrialWave ?? 10);
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);
      ctx.drawImage(canvas, 0, 0, width, height);
      return true;
    };
  }

  root.PulseHeartRenderer = { create };
})(globalThis);
