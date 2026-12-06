import * as T from '/three.module.js';

const additive = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
let seed = 69107;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}

function radialTexture(stops) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [position, color] of stops) gradient.addColorStop(position, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new T.CanvasTexture(canvas);
}

// Give connected triangles shared junctions. Coherent patches of silver catch the
// light while the darker rear edges keep the centre of the sphere transparent.
function shell(radius, detail, tint, jitter, strength, nodeTexture) {
  const raw = new T.IcosahedronGeometry(radius, detail);
  const position = raw.attributes.position;
  const vertices = new Map(), edges = new Set(), lines = [], colors = [];
  const nodes = [], nodeColors = [];
  const base = new T.Color(tint);
  for (let face = 0; face < position.count; face += 3) {
    const corners = [];
    for (let i = face; i < face + 3; i++) {
      const v = new T.Vector3().fromBufferAttribute(position, i);
      const key = v.toArray().map(value => Math.round(value * 10000)).join(',');
      if (!vertices.has(key)) {
        v.add(new T.Vector3(random()-.5, random()-.5, random()-.5).multiplyScalar(jitter));
        const patch = .5 + .5 * Math.sin(5*v.x + 3*v.y + Math.cos(7*v.z));
        const light = (.035 + .965 * patch * patch) * (.22 + .78 * random());
        vertices.set(key, { v, light });
        nodes.push(...v.toArray());
        nodeColors.push(...base.clone().lerp(new T.Color(0xffffff), .15).multiplyScalar(light).toArray());
      }
      corners.push(key);
    }
    for (let side = 0; side < 3; side++) {
      const a = corners[side], b = corners[(side + 1) % 3];
      const edge = [a,b].sort().join('/');
      if (edges.has(edge)) continue;
      edges.add(edge);
      const highlight = .3 + .7 * random();
      for (const key of [a,b]) {
        const {v, light} = vertices.get(key);
        lines.push(...v.toArray());
        colors.push(...base.clone().multiplyScalar(highlight * light).toArray());
      }
    }
  }
  raw.dispose();
  function geometry(points, rgb) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    return g;
  }
  const layer = new T.Group();
  const filament = new T.ShaderMaterial({
    ...additive, vertexColors: true, uniforms: { strength: {value:strength} },
    vertexShader: `varying vec3 tint; varying float depth;
      void main(){
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        depth=smoothstep(-.65,.35,p.z);
        tint=color;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 tint; varying float depth; uniform float strength;
      void main(){gl_FragColor=vec4(sqrt(tint),strength*(.15+.85*depth));}`
  });
  layer.add(new T.LineSegments(geometry(lines, colors),filament));
  layer.add(new T.Points(geometry(nodes, nodeColors), new T.PointsMaterial({
    ...additive, map: nodeTexture, vertexColors: true, size: .071, opacity: .95
  })));
  return layer;
}

function plateTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 64;
  const ctx = c.getContext('2d');
  const gradient = ctx.createLinearGradient(0,0,0,64);
  for (const [stop,color] of [[0,'#ffb4d4'],[.05,'#f73383'],[.22,'#a91052'],[.52,'#e41b70'],[.87,'#ff4389'],[1,'#ffaccc']]) {
    gradient.addColorStop(stop,color);
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,512,64);
  for (let i=0; i<180; i++) {
    const x=random()*520, y=random()*64;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x+random()*27,y-12); ctx.lineTo(x+random()*18,y+10);
    ctx.fillStyle = 'rgba(255,200,227,' + random()*.25 + ')'; ctx.fill();
  }
  return new T.CanvasTexture(c);
}

function addPane(group, map, x, y, z, width, height, tilt, twist, opacity) {
  const g = new T.BoxGeometry(width,height,.018);
  const pos = g.attributes.position;
  for(let i=0; i<pos.count; i++) pos.setX(i,pos.getX(i)+pos.getY(i)*(.5+twist*.65));
  const pane = new T.Group();
  pane.position.set(x,y,z);
  pane.rotation.set(.32,twist,tilt,'ZXY');
  const glass = new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{grain:{value:map}, alpha:{value:opacity}},
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord; uniform sampler2D grain; uniform float alpha;
      void main(){
        vec3 tex=texture2D(grain,coord).rgb;
        float bevel=1.-smoothstep(.0,.055,min(coord.y,1.-coord.y));
        float folds=.5+.5*sin(coord.x*24.+3.*coord.y+sin(coord.x*37.));
        float facet=pow(max(0.,1.-abs(fract(coord.x*4.7+coord.y*.86)-.5)*2.),12.);
        vec3 tint=vec3(.93+.07*folds,.012+.18*tex.g+.22*bevel+.17*facet,.30+.15*folds+.10*facet);
        gl_FragColor=vec4(tint,alpha*(.42+.43*tex.r+.23*folds+.2*bevel));
      }`
  });
  pane.add(new T.Mesh(g,glass));
  pane.add(new T.LineSegments(new T.EdgesGeometry(g),new T.LineBasicMaterial({
    transparent:true, depthWrite:false, color: 0xff5f99, opacity: .82
  })));
  group.add(pane);
}

// Lower capability browsers project the scene's own geometry into a 2D canvas.
function drawProjected(ctx, scene, camera, size, flare) {
  ctx.clearRect(0,0,size,size);
  scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
  const v = new T.Vector3();
  scene.traverse(obj => {
    if (!(obj.isLineSegments || obj.isMesh && obj.geometry.type === 'BoxGeometry')) return;
    const p = obj.geometry.attributes.position;
    const index = obj.geometry.index;
    const count = index?.count ?? p.count;
    const step = obj.isMesh ? 3 : 2;
    ctx.beginPath();
    for (let i=0; i<count; i++) {
      v.fromBufferAttribute(p,index ? index.getX(i) : i).applyMatrix4(obj.matrixWorld).project(camera);
      const x=(1+v.x)*size/2, y=(1-v.y)*size/2;
      if (i%step === 0) ctx.moveTo(x,y); else ctx.lineTo(x,y);
    }
    if (obj.isMesh) { ctx.fillStyle='#ff226a60'; ctx.fill(); }
    else {
      ctx.lineWidth=.65;
      ctx.strokeStyle=obj.geometry.attributes.color ? '#d69dbb62' : '#ff7dafbb';
      ctx.stroke();
    }
  });
  const extent = size * flare.scale.x * .42;
  ctx.drawImage(flare.material.map.image, (size-extent)/2, (size-extent)/2, extent, extent);
}

function makeCore(canvas) {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(28,1,.1,20);
  camera.position.z = 5.15;
  const body = new T.Group(), plates = new T.Group();
  scene.add(body,plates);
  const nodeMap = radialTexture([[0,'#fff'],[.16,'#fff'],[.28,'#fff7'],[1,'#fff0']]);
  const layers = [
    [.98,8,0xdf296a,.083,.64], [.91,7,0xffecf4,.105,.97],
    [.83,6,0xffe7ef,.13,.82], [.64,7,0xff1f68,.135,1.],
    [.47,5,0xff3077,.09,.74], [.26,4,0xffdae8,.055,1]
  ];
  for (const [radius,detail,tint,jitter,strength] of layers) {
    const layer = shell(radius,detail,tint,jitter,strength,nodeMap);
    layer.rotation.set(random()*2,random()*2,random()*2);
    body.add(layer);
  }
  const hot = new T.Mesh(new T.SphereGeometry(.375,64,40),new T.ShaderMaterial({
    ...additive, uniforms: { energy: {value:0} },
    vertexShader: `varying vec3 n; varying vec3 p;
      void main(){n=normalMatrix*normal;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 n; varying vec3 p; uniform float energy;
      void main(){
        float z=abs(normalize(n).z);
        float edge=pow(1.-z,2.2);
        float cloud=.5+.5*sin(p.x*38.+sin(p.y*25.))*sin(p.z*37.+p.y*24.);
        gl_FragColor=vec4(.91+.09*cloud,.008+edge*.30,.27+edge*.19,.48+.17*cloud+.42*edge+.1*energy);
      }`
  }));
  hot.material.blending=T.NormalBlending;
  hot.renderOrder=2;
  scene.add(hot);
  body.children.at(-1).traverse(obj => { obj.renderOrder=3; });
  const membrane=shell(.37,6,0xff4b91,.029,.65,nodeMap);
  body.add(membrane);
  membrane.traverse(obj => {obj.renderOrder=3;});
  const aura = new T.Sprite(new T.SpriteMaterial({
    ...additive, map:radialTexture([[0,'#ff166c6a'],[.32,'#ff135b48'],[.61,'#ff00631e'],[1,'#ff005000']]), depthTest:false
  }));
  aura.scale.setScalar(1.56);
  scene.add(aura);
  const nucleus = radialTexture([[0,'#fff'],[.10,'#fff'],[.18,'#fff8fa'],[.30,'#ffd1e4e8'],[.46,'#ff317f96'],[.7,'#ff005b47'],[1,'#ff005500']]);
  const flare = new T.Sprite(new T.SpriteMaterial({ ...additive, map:nucleus,depthTest:false }));
  flare.renderOrder=5; scene.add(flare);

  const map = plateTexture();
  // The two long blades remain legible as the lattice turns behind them.
  addPane(plates,map,-.055,-.04,.48,2.05,.099,.279,.07,.66);
  addPane(plates,map,.02,.05,-.02,2.16,.055,-.165,-.06,.53);
  const fragments = [
    [-.59,.95,.22,.23,.074,.42,-.48],[-.29,1.005,.14,.26,.055,.15,-.55],
    [0,1.0,-.06,.24,.03,-.07,.16],[.38,.93,.40,.2,.092,-.18,-.55],
    [-.18,.77,.64,.28,.14,-.06,.07],[.66,.51,.57,.33,.11,.12,.44],
    [-.85,.77,-.05,.19,.058,.64,.45],[-1.02,.35,.22,.19,.065,-.4,-.65],
    [-.99,.24,.13,.14,.11,-.38,1.03],[-.97,.13,.14,.17,.054,-.39,.9],
    [.94,.39,.04,.24,.058,-.34,.52],[1.01,.23,-.06,.14,.067,-.72,.88],
    [.89,-.39,.24,.19,.075,.76,.72],[.60,-.78,.27,.30,.063,.44,.65],
    [.43,-.78,.29,.48,.094,.41,.34],[-.035,-.83,.38,.37,.094,.09,.14],
    [-.55,-.67,.36,.36,.10,-.34,-.42],[-.77,-.03,.38,.17,.038,-.06,.12]
  ];
  for (const args of fragments) addPane(plates,map,...args,.59);

  let renderer, ctx;
  try {
    renderer = new T.WebGLRenderer({canvas, alpha:true, antialias:true});
    renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  } catch {
    const replacement = canvas.cloneNode();
    canvas.replaceWith(replacement); canvas=replacement;
    ctx=canvas.getContext('2d');
  }
  let size=0;
  return (time,energy) => {
    const width=canvas.clientWidth;
    if (!width) return;
    if (width!==size) {
      size=width;
      if(renderer) renderer.setSize(size,size,false);
      else canvas.width=canvas.height=size;
    }
    body.rotation.set(.12*Math.sin(time*.09),time*.082,.04*Math.sin(time*.12));
    body.scale.setScalar(1+.021*energy);
    plates.rotation.y=.105*Math.sin(time*.18);
    plates.rotation.z=.018*Math.sin(time*.12);
    hot.material.uniforms.energy.value=energy;
    flare.scale.setScalar(.68+.27*energy);
    if(renderer) renderer.render(scene,camera);
    else drawProjected(ctx,scene,camera,size,flare);
  };
}

// A translucent ribbon has a broad body and a narrow, broken caustic along a fold.
// Bake its light distribution once; only the projected strip shape moves per frame.
function ribbonTexture(phase) {
  const strip=document.createElement('canvas');
  strip.width=1200; strip.height=64;
  const ctx=strip.getContext('2d'), image=ctx.createImageData(strip.width,strip.height);
  for(let x=0;x<strip.width;x++) {
    const u=x/strip.width, fold=.28+.18*Math.sin(u*21+phase);
    const glint=(.5+.5*Math.sin(u*32+phase+.65*Math.sin(u*57)))**2;
    const flicker=.5+.5*Math.sin(x*.21+Math.sin(x*.09+phase)*2);
    for(let y=0;y<64;y++) {
      const v=y/63, delta=(v-fold), broad=Math.exp(-7*delta*delta);
      const crest=Math.exp(-210*delta*delta), hot=Math.exp(-1100*delta*delta)*glint;
      const texture=.90+.10*Math.sin(39*v+x*.05+Math.sin(x*.09));
      const i=(y*strip.width+x)*4;
      image.data[i]=230+25*crest;
      image.data[i+1]=7+48*crest+167*hot*(.76+.24*flicker);
      image.data[i+2]=86+45*crest+98*hot;
      const taper=Math.min(1,v*10,(1-v)*7);
      image.data[i+3]=255*taper*(.16*broad+.44*crest+.36*hot)*texture;
    }
  }
  ctx.putImageData(image,0,0);
  return strip;
}

function canvasWave(canvas) {
  const ctx=canvas.getContext('2d');
  const textures=[0,2.4,4.3].map(ribbonTexture);
  return (time,energy) => {
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)) {
      canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    }
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    ctx.globalCompositeOperation='lighter';
    const step=Math.max(2,w/420);
    for(let band=0;band<3;band++) {
      const texture=textures[band];
      function centre(u) {
        const angle=u*(band===0?14.8:band===1?12.7:16.3)+time*(.35+band*.08);
        const phase=[-.35,1.72,.46][band];
        return h*(.52+(1+.55*energy)*(-.225*Math.sin(angle+phase)-.09*Math.sin(angle*.54+phase*2))+.055*band);
      }
      for(let x=0;x<w;x+=step) {
        const u=x/w, width=Math.min(step,w-x), y=centre(u);
        const slope=(centre((x+width)/w)-y)/width;
        const depth=.5+.5*Math.sin(u*19+band*2+time*.45);
        const thickness=h*(.13+.19*depth+.05*energy);
        ctx.setTransform(dpr,slope*dpr,0,dpr,x*dpr,(y-thickness*.4)*dpr);
        ctx.drawImage(texture,u*texture.width,0,width/w*texture.width,64,0,0,width+.25,thickness);
      }
    }
  };
}

function makeWave(canvas) {
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: false });
  } catch {
    const replacement=canvas.cloneNode();
    canvas.replaceWith(replacement);
    return canvasWave(replacement);
  }
  const scene=new T.Scene(), camera=new T.Camera();
  const uniforms={time:{value:0}, energy:{value:0}};
  const material=new T.ShaderMaterial({
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`varying vec2 coord; uniform float time; uniform float energy;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float u=coord.x, y=1.-coord.y;
        vec3 color=vec3(0.);
        for(int i=0;i<3;i++){
          float k=float(i);
          float a=u*(i==0?14.3:i==1?10.5:16.9)+time*(.39+k*.08);
          float phase=i==0?.03:i==1?1.97:-.5;
          float centre=.50+.046*k-(1.+energy*.59)*(.225*sin(a+phase)+.085*sin(a*.58+k*2.));
          float width=.09+.14*(.5+.5*cos(a*1.13+phase))+.05*energy;
          float v=(y-centre)/width;
          float mist=noise(vec2(42.*u+time*.24,v*2.+k*3.));
          float fold=.27*sin(a*1.21+k)+.07*(mist-.5);
          float dist=abs(v-fold);
          float body=exp(-v*v*1.8)*(.12+.47*mist);
          float gloss=.35+.65*pow(.5+.5*sin(a*1.65+phase+mist*1.2),2.);
          float ridge=exp(-dist*4.3)*gloss;
          float hot=exp(-dist*9.5)*pow(gloss,2.)*(.45+.8*mist);
          float underside=exp(-abs(v-.75-fold*.4)*8.)*.25;
          color+=vec3(.72,.009,.29)*body+vec3(1.,.105,.46)*(ridge+underside)+vec3(1.,.83,.87)*hot;
        }
        float alpha=min(1.,max(color.r,max(color.g,color.b)));
        gl_FragColor=vec4(min(color,vec3(1.)),alpha);
      }`
  });
  scene.add(new T.Mesh(new T.PlaneGeometry(2,2),material));
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  let previousWidth=0,previousHeight=0;
  return (time,energy) => {
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if (w!==previousWidth || h!==previousHeight) {
      renderer.setSize(w,h,false);
      previousWidth=w;previousHeight=h;
    }
    uniforms.time.value=time;uniforms.energy.value=energy;
    renderer.render(scene,camera);
  };
}

export function animate(measure) {
  const core=makeCore(document.querySelector('#core')), wave=makeWave(document.querySelector('#wave'));
  let energy=0, origin;
  function frame(ms) {
    origin ??= ms;
    const t=(ms-origin)/1000;
    energy+=(Math.min(1,measure()*6)-energy)*.17;
    core(t,energy); wave(t,energy);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
