import * as T from '/three.module.js';
let seed=69107;
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
function glowTexture(){
  const c=document.createElement('canvas');c.width=c.height=128;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(64,64,0,64,64,64);
  for(const [p,v] of [[0,'#fff'],[.12,'#fff'],[.26,'#ffe3f4'],[.43,'#ff79c1dd'],[.64,'#ff137a88'],[1,'#ff006000']])g.addColorStop(p,v);
  ctx.fillStyle=g;ctx.fillRect(0,0,128,128);return new T.CanvasTexture(c);
}
function lattice(radius,detail,color,opacity,jitter){
  const raw=new T.IcosahedronGeometry(radius,detail),pos=raw.attributes.position,points=new Map(),edges=new Set(),lines=[],colors=[];
  for(let i=0;i<pos.count;i+=3){
    const tri=[];
    for(let j=i;j<i+3;j++){
      const v=new T.Vector3().fromBufferAttribute(pos,j);
      const k=v.toArray().map(n=>n.toFixed(4).replace('-0.0000','0.0000')).join(',');
      if(!points.has(k))points.set(k,v.add(new T.Vector3(random()-.5,random()-.5,random()-.5).multiplyScalar(jitter)));
      tri.push(k);
    }
    for(let j=0;j<3;j++){
      const a=tri[j],b=tri[(j+1)%3],id=[a,b].sort().join('/');
      if(edges.has(id))continue;edges.add(id);
      lines.push(...points.get(a).toArray(),...points.get(b).toArray());
      const tint=new T.Color(color).multiplyScalar(.12+.88*random()**2);
      colors.push(...tint.toArray(),...tint.toArray());
    }
  }
  raw.dispose();
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(lines,3));geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return new T.LineSegments(geom,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity,depthWrite:false,blending:T.AdditiveBlending}));
}
function makeCore(canvas){
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(28,1,.1,20);
  camera.position.z=5.15;
  const body=new T.Group();scene.add(body);
  const shells=[[.98,7,0xffecfa,.62,.15],[.91,5,0xffffff,.55,.17],[.79,5,0xfa3079,.91,.16],[.55,3,0xfe2381,.84,.11],[.37,5,0xff268a,1,.04],[.23,4,0xffdeef,.77,.048]];
  for(const [r,d,c,o,j] of shells){const mesh=lattice(r,d,c,o,j);mesh.rotation.set(random(),random(),random());body.add(mesh)}
  const plates=new T.Group();plates.rotation.z=.30;scene.add(plates);
  function pane(width,height,az,lat,r){
    const vertices=[],triangles=[];
    for(let i=0;i<=10;i++)for(const y of [-height/2,height/2]){
      const phi=az+(i/10-.5)*width,theta=lat+y;
      vertices.push(r*Math.cos(theta)*Math.sin(phi),r*Math.sin(theta),r*Math.cos(theta)*Math.cos(phi));
      if(i && y<0){const n=i*2;triangles.push(n-2,n,n-1,n-1,n,n+1)}
    }
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(triangles);
    plates.add(new T.Mesh(g,new T.MeshBasicMaterial({color:0xff086a,opacity:.35+random()*.19,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending})));
    plates.add(new T.LineSegments(new T.EdgesGeometry(g,22),new T.LineBasicMaterial({color:0xff679f,opacity:.85,transparent:true})));
  }
  for(let i=0;i<5;i++)pane(i===0?2.6:.65,.091,i*1.24,.012,1.08);
  for(let i=0;i<36;i++)pane(.18+random()*.35,.06+random()*.07,random()*6.28,(random()-.5)*2.65,1.04+random()*.055);
  const inner=new T.Mesh(new T.SphereGeometry(.37,48,32),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec3 n;void main(){n=normalMatrix*normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec3 n;void main(){float rim=pow(1.0-abs(normalize(n).z),1.8);gl_FragColor=vec4(1.0,.008,.18,.17+.73*rim);}'
  }));scene.add(inner);
  const flare=new T.Sprite(new T.SpriteMaterial({map:glowTexture(),transparent:true,blending:T.AdditiveBlending,depthTest:false}));
  flare.scale.setScalar(.72);scene.add(flare);
  let renderer,ctx;
  try{renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2))}catch{const replacement=canvas.cloneNode();canvas.replaceWith(replacement);canvas=replacement;ctx=canvas.getContext('2d')}
  let size=0;
  return (t,level)=>{
    const w=canvas.clientWidth;if(!w)return;
    if(size!==w){size=w;if(renderer)renderer.setSize(w,w,false);else canvas.width=canvas.height=w;}
    body.rotation.set(.12*Math.sin(t*.13),t*.095,.08*Math.sin(t*.12));plates.rotation.y=t*.075;
    body.scale.setScalar(1+.025*level);flare.scale.setScalar(.56+.28*level);
    if(renderer){renderer.render(scene,camera);return}
    // Project the same rotating geometry on machines without WebGL.
    ctx.clearRect(0,0,w,w);scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
    const v=new T.Vector3();
    function point(p,i,obj){v.fromBufferAttribute(p,i).applyMatrix4(obj.matrixWorld).project(camera);return [(1+v.x)*w/2,(1-v.y)*w/2]}
    for(const obj of [...body.children,...plates.children]){
      const p=obj.geometry.attributes.position,idx=obj.geometry.index;
      if(obj.isMesh){ctx.fillStyle='#ff16744d';ctx.beginPath();for(let i=0;i<idx.count;i+=3){ctx.moveTo(...point(p,idx.getX(i),obj));for(let k=1;k<3;k++)ctx.lineTo(...point(p,idx.getX(i+k),obj));ctx.closePath()}ctx.fill();continue}
      ctx.strokeStyle=obj.parent===plates?'#ff74ad99':obj===body.children[0]?'#eaddea70':'#ff5ba174';ctx.lineWidth=.7;ctx.beginPath();
      for(let i=0;i<p.count;i+=2){ctx.moveTo(...point(p,i,obj));ctx.lineTo(...point(p,i+1,obj))}ctx.stroke();
    }
    ctx.drawImage(flare.material.map.image,w*(.5-flare.scale.x*.20),w*(.5-flare.scale.y*.20),w*flare.scale.x*.4,w*flare.scale.y*.4);
  }
}
export function animate(measure){
  const drawCore=makeCore(document.querySelector('#core')),canvas=document.querySelector('#wave'),ctx=canvas.getContext('2d');
  let energy=0;
  function frame(ms){
    const t=ms/1000,raw=measure();energy+=(Math.min(1,raw*6)-energy)*.17;drawCore(t,energy);
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
    if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);ctx.globalCompositeOperation='lighter';
    for(let strand=0;strand<3;strand++)for(let k=0;k<21;k++){
      const s=k/20;ctx.beginPath();
      for(let x=0;x<=w+4;x+=4){
        const u=x/w,a=u*Math.PI*(3.2+strand*.38)+t*(.55+strand*.09)+strand*1.8;
        const y=h*(.59+(Math.sin(a)*.20+Math.cos(a*.61+t*.24)*.10)*(1+energy*.7)+Math.cos(a*1.6+s*1.7)*s*.16+Math.sin(x*.022+strand+t*.7)*s*.022);
        if(!x)ctx.moveTo(x,y);else ctx.lineTo(x,y);
      }
      const pigment=ctx.createLinearGradient(0,0,w,0);
      for(let stop=0;stop<=8;stop++){
        const light=.5+.5*Math.cos(stop*1.8+strand+t*.42);
        const opacity=k===0?.68+.29*light:(.11+.27*(1-s)**2)*(.65+.35*light);
        pigment.addColorStop(stop/8,`rgba(255,${Math.round(18+light*(1-s)*100)},133,${opacity})`);
      }
      ctx.strokeStyle=pigment;ctx.lineWidth=k===0?2.4:2.1;
      ctx.shadowColor='#ff056e';ctx.shadowBlur=k===0?12:0;ctx.stroke();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
