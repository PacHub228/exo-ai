import * as T from './vendor/three.js';
import {rng,clamp,createCrowd} from './people.js';
const {sin,cos,PI}=Math, TAU=2*PI;
const rand=rng(508);
const vertex='varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
function texture(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d'), tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;return [ctx,tex];
}
function glowTex(){
  const [g,t]=texture(128,128);
  const a=g.createRadialGradient(64,64,0,64,64,63);
  for(const [x,col] of [[0,'#fff'],[.065,'#ffffffe5'],[.19,'#ffffff60'],[.46,'#ffffff22'],[1,'#ffffff00']])a.addColorStop(x,col);
  g.fillStyle=a;g.fillRect(0,0,128,128);return t;
}
export function createClub(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',alpha:false});
  renderer.setClearColor(0x080614);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(60,1,.05,79);
  scene.fog=new T.FogExp2(0x160f28,.048);
  const boxGeo=new T.BoxGeometry(), cylGeo=new T.CylinderGeometry(.5,.5,1,32);
  const mats=new Map(),fixed=[],tubes=[],points=[],cones=[],labels=[];
  const wash=new T.Color(), flareTexture=glowTex();
  const zones=[
    [0x23dbff,0xff2071,0x885cff,0x36234e],
    [0xffb335,0xff422b,0xff6968,0x4a222a],
    [0x0ff7bc,0x3c8bff,0x416aff,0x132d40],
    [0xff6cee,0x916dff,0xf64da8,0x3c1b4e],
  ];
  const palette=zones[0].map(c=>new T.Color(c)), target=new T.Color();
  const neon=palette.map(c=>new T.MeshBasicMaterial({color:c}));
  const gloss=(color)=>new T.MeshStandardMaterial({color,roughness:.36,metalness:.6});
  const plain=(color)=>{
    if(typeof color==='object')return color;
    if(!mats.has(color))mats.set(color,new T.MeshStandardMaterial({color,roughness:.63,metalness:.22}));
    return mats.get(color)
  };
  function mesh(geo,material,x,y,z,rx=0,ry=0,rz=0){
    const o=new T.Mesh(geo,plain(material));o.position.set(x,y,z);o.rotation.set(rx,ry,rz);
    scene.add(o);return o;
  }
  function block(x,y,z,w,h,d,m,rx=0,ry=0,rz=0,geo=boxGeo){
    const b=mesh(geo,m,x,y,z,rx,ry,rz);b.scale.set(w,h,d);fixed.push(b);return b;
  }
  const drum=(x,y,z,w,h,m)=>block(x,y,z,w,h,w,m,0,0,0,cylGeo);
  const beam=(a,b,r,m)=>{
    const start=new T.Vector3(...a),end=new T.Vector3(...b),dir=end.clone().sub(start);
    const mid=start.lerp(end,.5), o=block(mid.x,mid.y,mid.z,r,dir.length(),r,m);
    o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return o;
  };
  function flare(x,y,z,size,channel,power=1){
    const m=new T.SpriteMaterial({map:flareTexture,transparent:true,opacity:.6,depthWrite:false,blending:T.AdditiveBlending});
    const o=new T.Sprite(m);o.position.set(x,y,z);o.scale.setScalar(size);
    scene.add(o);points.push({o,channel,power});return o;
  }
  const black=0x141321,slate=0x26263a,metal=gloss(0x474859),cold=0x394252;
  const white=new T.MeshBasicMaterial({color:0xf8f8ff});
  const pitch=0x090916;
  const [floorCtx,floorTex]=texture(512,512);
  floorCtx.fillStyle='#242330';floorCtx.fillRect(0,0,512,512);
  floorCtx.strokeStyle='#0a0a13';floorCtx.lineWidth=7;floorCtx.strokeRect(0,0,512,512);
  for(let i=0;i<5000;i++){
    floorCtx.fillStyle=rand()<.5?'#b4acc310':'#00000026';
    floorCtx.fillRect(rand()*512,rand()*512,rand()*6,rand()*3);
  }
  floorTex.wrapS=floorTex.wrapT=T.RepeatWrapping;floorTex.repeat.set(16,18);
  const floor=mesh(new T.PlaneGeometry(19,24),new T.MeshStandardMaterial({map:floorTex,roughness:.36,metalness:.22}),0,0,-8,-PI/2);
  block(0,8.65,-7,21,.25,28,pitch);
  block(0,4.2,-19.05,19.5,8.6,.6,black);
  for(let i=0;i<6;i++){
    const z=1.3-i*3.65;
    for(const dy of [0,.38])block(0,7.23+dy,z,17.4,.09,.13,metal);
    for(let k=0;k<32;k++){
      const x=-8.5+k*.53;beam([x,7.25,z],[x+.26,7.6,z],.05,slate);beam([x+.26,7.6,z],[x+.53,7.25,z],.05,slate);
    }
    for(const side of [-1,1]){
      block(side*4.8,7.105,z,5.25,.042,.08,neon[(i+1)%2]);
      block(side*7.08,6.85,z,.58,.54,.52,black);
      block(side*7.08,6.58,z,.35,.08,.32,neon[i%2]);
      if(i%2===0)flare(side*7.08,6.6,z,3.8,i%2);
    }
  }
  for(const side of [-1,1]){
    const x=side*7.06;
    block(side*9.39,4.3,-7,.42,8.6,25,black);
    block(side*8.15,3.01,-7.9,2.4,.32,20.8,slate);
    block(x,3,-7.9,.11,.08,20.88,neon[side>0?0:1]);
    block(x,2.84,-7.9,.125,.032,20.88,neon[2]);
    for(const h of [3.38,3.73,4.11])block(x,h,-7.9,.064,.053,20.8,metal);
    for(let i=0;i<19;i++){
      const z=1.4-i*1.1;
      block(x,3.6,z,.055,1,.062,metal);
      if(i%3===0){
        block(side*7.83,1.45,z,.32,2.91,.37,black);
        block(side*7.65,1.45,z,.04,2.6,.072,neon[(i+1)%2]);
        block(side*8.28,5.7,z,.3,5.2,.38,slate);
        block(side*8.115,5.94,z,.05,3.24,.08,neon[i%2]);
        flare(side*7.52,2.65,z,2.45,i%2);
      }
    }
    for(let i=0;i<9;i++){
      const z=.5-2*i;
      block(side*8.9,1.45,z,.25,2.55,1.9,0x302440);
      block(side*8.64,2.25,z,.16,.09,1.53,neon[2]);
    }
    // Suspended line arrays with an inset grille and steel trim.
    for(const z of [-3.35,-11.9]){
      for(let j=0;j<4;j++){
        const sx=side*(6.36-j*.028), y=5.81-j*.476;
        block(sx,y,z,1.07,.445,.74,pitch,.07*j,-side*.27);
        block(sx-side*.123,y,z+.38,.954,.31,.043,slate,.07*j,-side*.27);
        block(sx-side*.129,y,z+.414,.743,.032,.017,black,0,-side*.27);
      }
      for(const u of [-.35,.35])block(side*6.36+u,6.6,z,.032,1.43,.032,metal);
    }
  }
  block(0,3,-17,17.8,.33,3.05,slate);block(0,3,-15.45,17.8,.063,.12,neon[1]);
  for(const h of [3.44,3.78,4.12])block(0,h,-15.53,15.2,.052,.064,metal);
  for(let i=-8;i<=8;i++)block(i,3.6,-15.53,.06,1.05,.062,metal);
  for(let k=-4;k<=4;k++){
    block(k*1.81,1.38,-17.5,1.17,2.45,.38,k%2?0x22233a:0x100e19);
    block(k*1.81,2.32,-17.2,1.17,.064,.14,neon[k%2?0:1]);
  }
  // LED wall. All graphics are drawn from the running track analysis.
  const [led,textureLED]=texture(1536,376);
  textureLED.minFilter=T.LinearFilter;
  const panel=new T.MeshBasicMaterial({map:textureLED});
  mesh(new T.PlaneGeometry(13.45,3.23),panel,0,6.055,-17.74);
  const [deckCtx,deckTex]=texture(1024,256);
  const deckScreen=new T.MeshBasicMaterial({map:deckTex});
  const [loopCtx,loopTex]=texture(512,512);
  const discScreen=new T.MeshBasicMaterial({map:loopTex});
  for(let j=0;j<60;j++){
    const a=TAU*j/60;
    loopCtx.fillStyle=j%5?'#749ab2':'#a2fff5';
    loopCtx.fillRect(255+228*cos(a),255+228*sin(a),4,4);
  }
  loopCtx.beginPath();loopCtx.arc(256,256,140,0,TAU);loopCtx.fillStyle='#152636';loopCtx.fill();
  loopCtx.font='900 74px Arial';loopCtx.fillStyle='#ebffff';loopCtx.textAlign='center';loopCtx.fillText('ЭХО',256,281);
  for(let i=0;i<3;i++)loopCtx.fillRect(252+i*6,27,3,111);
  loopTex.needsUpdate=true;
  const deckDiscs=[];
  block(0,1.03,1.93,4.04,.38,1.99,black);
  block(0,1.218,1.85,3.84,.045,1.65,metal);
  block(0,1.26,1.66,1.03,.095,1.223,black);
  const knob=0x161b23;
  for(const side of [-1,1]){
    const x=side*1.092;
    block(x,1.26,1.66,1.112,.10,1.223,0x0d111b);
    block(side*1.866,1.257,1.74,.026,.067,1.4,neon[side>0?1:0]);
    block(side*1.093,1.335,1.202,.83,.105,.305,pitch,.26);
    mesh(new T.PlaneGeometry(.767,.244),deckScreen,x,1.395,1.20,-PI/2+.26);
    for(const [d,h,mat] of [[.704,1.324,metal],[.669,1.344,neon[side>0?1:0]],[.646,1.36,knob],[.582,1.378,metal],[.539,1.39,black]]){
      drum(x,h,1.781,d,.023,mat);
    }
    deckDiscs.push(mesh(new T.CircleGeometry(.261,56),discScreen,x,1.405,1.78,-PI/2));
    for(let j=0;j<9;j++){
      const z=1.286+j*.105;
      block(side*1.525,1.313,z,.037,.009,.062,j%2?metal:neon[0]);
    }
    for(let i=0;i<2;i++)for(let j=0;j<4;j++){
      block(x-.24+j*.16,1.32,2.143+i*.073,.124,.021,.048,neon[(j+i)%3]);
    }
    for(let i=0;i<2;i++){
      const xx=side*(.097+i*.179);
      for(let k=0;k<5;k++){
        const z=1.16+.124*k;
        drum(xx,1.326,z,.092,.032,k===0?neon[side>0?1:0]:metal);
        drum(xx,1.367,z,.076,.067,knob);
        block(xx,1.403,z-.016,.008,.004,.03,white);
      }
      block(xx,1.316,1.91,.026,.012,.345,pitch);
      block(xx,1.355,1.754+rand()*.215,.115,.038,.057,cold);
      for(let k=0;k<10;k++){
        block(xx+side*.065,1.311,2.061-k*.036,.025,.009,.011,k>7?neon[1]:k>5?white:neon[0]);
      }
    }
    for(let j=0;j<8;j++){
      block(side*.434,1.328,1.19+j*.117,.069,.036,.048,j%3===0?neon[1]:metal);
      drum(side*.628,1.349,1.401+j*.091,.052,.064,j%4?knob:neon[0]);
    }
  }
  block(0,1.318,2.166,.484,.033,.026,pitch);
  block(.021,1.341,2.166,.063,.046,.128,metal);
  // One draw per geometry/material for all of the fixed construction.
  const sets=new Map();
  for(const obj of fixed){
    const key=obj.material.uuid+obj.geometry.uuid;
    if(!sets.has(key))sets.set(key,[]);
    sets.get(key).push(obj);
  }
  for(const arr of sets.values()){
    const b=new T.InstancedMesh(arr[0].geometry,arr[0].material,arr.length);
    arr.forEach((o,i)=>{o.updateMatrix();b.setMatrixAt(i,o.matrix);scene.remove(o)});
    scene.add(b);
  }
  const ambient=new T.HemisphereLight(0xffedfc,0x906baf,.86);scene.add(ambient);
  const fill=new T.DirectionalLight(0xffe6d9,1.45);fill.position.set(-1.6,4,4);scene.add(fill);
  const backLight=new T.DirectionalLight(0x99ccff,2.2);backLight.position.set(1,2,-4);scene.add(backLight);
  for(let i=0;i<6;i++){
    const l=new T.PointLight(0xffffff,30,12,1.65);
    l.position.set(i%2?4:-4,3.1,-Math.floor(i/2)*5.85);
    scene.add(l);tubes.push(l);
  }
  for(const side of [-1,1])for(let i=0;i<6;i++){
    const o=new T.Vector3(side*(i%2?6.72:5.82),i%2?6.42:6.96,.14-i*3.27);
    const geo=new T.CylinderGeometry(1.36,.06,1,32,1,true);
    geo.translate(0,.5,0);
    const m=new T.ShaderMaterial({uniforms:{tint:{value:new T.Color()},intensity:{value:.3}},vertexShader:vertex,
      fragmentShader:'varying vec2 v;uniform vec3 tint;uniform float intensity;void main(){float a=pow(1.-v.y,1.9);gl_FragColor=vec4(tint,intensity*a*(.7+.3*abs(sin(v.x*6.283))));}',
      blending:T.AdditiveBlending,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true});
    const b=mesh(geo,m,...o.toArray());b.renderOrder=1;
    flare(o.x,o.y,o.z,2.77,(i+(side>0?1:0))%2);
    cones.push({b,i,side});
  }
  const lines=[];
  for(const side of [-1,1])for(let j=0;j<8;j++){
    const geo=new T.BufferGeometry().setFromPoints([new T.Vector3(side*5.82,5.18,-15.3),new T.Vector3(0,3,2)]);
    const line=new T.Line(geo,new T.LineBasicMaterial({color:0x22ffee,transparent:true,opacity:.35,depthWrite:false,blending:T.AdditiveBlending}));
    line.frustumCulled=false;scene.add(line);lines.push({line,side,j});
  }
  const particleGeo=new T.BufferGeometry();
  particleGeo.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:1900},()=>[(rand()-.5)*16,rand()*7,2-rand()*19]).flat(),3));
  const dust=new T.Points(particleGeo,new T.PointsMaterial({color:0xe9ceff,transparent:true,size:.025,opacity:.49,depthWrite:false,blending:T.AdditiveBlending}));
  scene.add(dust);
  const burst=new T.InstancedMesh(new T.PlaneGeometry(.047,.112),new T.MeshBasicMaterial({side:T.DoubleSide}),650);
  burst.frustumCulled=false;scene.add(burst);
  const obj=new T.Object3D();
  const pieces=Array.from({length:650},(_,i)=>{
    burst.setColorAt(i,new T.Color([0xffdb55,0xee3a87,0x56f7ff,0xffffff,0x995cff][i%5]));
    return [rand()-.5,rand()*.65,rand(),rand()*TAU,rand()];
  });
  const crowd=createCrowd(scene);
  const worldUp=new T.Vector3(0,1,0),dir=new T.Vector3();
  const viewPos=new T.Vector3(0,2.31,3.78),viewLook=new T.Vector3(0,1.14,-6),goal=new T.Vector3(),aim=new T.Vector3();
  let lastDraw=-10, px=1, night=0;
  function size(){
    const w=innerWidth,h=innerHeight;
    camera.aspect=w/h;
    camera.fov=w/h<1.38?68:59;
    camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(1.4,devicePixelRatio)*px);
    renderer.setSize(w,h,false);
  }
  function screens(s){
    const t=s.time,w=1536,h=376;
    const c1='#'+palette[0].getHexString(),c2='#'+palette[1].getHexString();
    const ctx=led;ctx.fillStyle='#09091b';ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(w*.5,h*.5);
    for(let j=0;j<16;j++){
      const p=((j+t*(.49+s.drive*.8))%16)/16;
      ctx.strokeStyle=j%2?c2:c1;ctx.lineWidth=3+p*8;
      ctx.globalAlpha=p*.84;
      ctx.beginPath();
      for(let i=0;i<7;i++){
        const a=i/6*TAU+TAU/12;
        ctx.lineTo(cos(a)*(316+p*730),sin(a)*(114+p*567));
      }ctx.stroke();
    }
    ctx.globalAlpha=1;
    for(let i=0;i<46;i++){
      const value=s.spectrum[i%24]||0;
      const rise=15+value*185+15*sin(i*.41+t*3);
      ctx.fillStyle=i%2?c1:c2;ctx.fillRect(i*33-750,188-rise,15,rise);
    }
    ctx.font='italic 1000 185px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillStyle='#ffffff';ctx.shadowColor=c2;ctx.shadowBlur=23;
    let title=s.shout||s.callText||'ЭХО';
    ctx.fillText(title,0,14,730);
    ctx.restore();ctx.fillStyle='#08082344';
    for(let i=0;i<h;i+=5)ctx.fillRect(0,i,w,1.7);
    textureLED.needsUpdate=true;
    const g=deckCtx;
    g.fillStyle='#061521';g.fillRect(0,0,1024,256);
    g.font='bold 46px Arial';g.fillStyle='white';g.fillText((s.title||'ЭХО').slice(0,28),32,61,721);
    g.fillStyle=c1;g.fillText(s.bpm.toFixed(0)+' BPM',794,62,204);
    for(let i=0;i<110;i++){
      const val=(s.spectrum[(i+Math.floor(t*4))%24]||.01)*62;
      const rr=6+val*(.6+.44*sin(18.1*i));
      g.fillStyle=i<53?c2:c1;g.fillRect(28+i*8.8,156-rr,6.4,2*rr);
    }
    g.fillStyle='white';g.fillRect(504,81,4,159);deckTex.needsUpdate=true;
  }
  size();window.addEventListener('resize',size);
  function frame(s,dt){
    const t=s.time,pulse=s.pulse;
    const fade=t-s.trigger.time;
    const blackout=s.trigger.kind==='light'&&fade<7.4?clamp((7.4-fade)*1.3):0;
    night+=(blackout-night)*clamp(dt*3.4);
    const house=1-night*.84;
    let zid=s.scene>=0?s.scene:Math.floor(s.signature*4)%4;
    if(s.title==='Световая репетиция'&&s.scene<0)zid=0;
    const z=zones[zid];const intensity=s.drive;
    for(let i=0;i<4;i++){
      palette[i].lerp(target.set(z[i]),dt*1.75);
      neon[i].color.copy(palette[i]).multiplyScalar((1.16+.74*pulse)*house);
    }
    if(t-lastDraw>.056){screens(s);lastDraw=t;}
    deckDiscs.forEach((o,i)=>{o.rotation.z+=(s.playing?.84:0)*dt;});
    scene.fog.color.copy(palette[3]).multiplyScalar(.35+intensity*.15);
    ambient.intensity=.74*house;
    backLight.color.copy(palette[0]);backLight.intensity=(1.95+pulse*1.75)*house;
    fill.intensity=(1.15+pulse*.44+s.mic*.45)*house;
    tubes.forEach((l,i)=>{
      l.color.copy(palette[i%2]);l.intensity=(24+15*intensity+11*sin(t*1.6+i)+19*pulse)*house;
      l.position.x=(i%2?1:-1)*(3.66+1.6*cos(i+t*.62));
      l.position.z=-Math.floor(i/2)*5.85+1.42*sin(t*.71+i);
    });
    points.forEach(({o,channel,power})=>{
      o.material.color.copy(palette[channel]);o.material.opacity=(.54+.34*pulse)*power;
    });
    cones.forEach(({b,i,side})=>{
      const w=.43*(s.phase*.55+t*.65)+i*.83;
      dir.set(side*(-6+4.8*sin(w)), -3.64-2.85*cos(w*.82),-1+5*sin(w*.84+side));
      const len=dir.length()+3.4;b.scale.set(.71,len,.71);
      b.quaternion.setFromUnitVectors(worldUp,dir.normalize());
      const u=b.material.uniforms;
      u.tint.value.copy(palette[(i+(side>0?1:0))%2]);
      u.intensity.value=(.135+.088*intensity+.108*pulse+.18*s.drop)*(.8+.22*cos(t*2+i))*house;
    });
    for(const {line,side,j} of lines){
      const a=line.geometry.attributes.position;
      a.setXYZ(1,side*(-7+j*2.35),3.12+sin(t*.72+j*.18)*1.48+(.43+j*.16)*cos(.44*t),3);
      a.needsUpdate=true;
      line.material.color.copy(palette[side>0?0:1]);
      line.material.opacity=(.18+.33*intensity+.24*pulse)*house;
    }
    dust.position.y=.36*sin(.48*t);dust.rotation.y=.024*sin(.28*t);
    const blast=t-s.blast;
    burst.visible=blast<8;
    if(burst.visible) {
      pieces.forEach(([a,b,c,d,e],i)=>{
        const age=Math.max(0,blast-b*.44);
        const y=age<.84?1.38+(3.05+c*3)*sin(age*1.87):4.43+c*3-(age-.84)*(1.08+e*.53);
        obj.position.set((i%2?1:-1)*2.1+a*(1+6*Math.min(age,2.85))+.28*sin(age*4+d),Math.max(-2,y),.6-(.3+b)*Math.min(age*6,17));
        obj.rotation.set(age*6+d,d+age*7,d+age*3);obj.updateMatrix();burst.setMatrixAt(i,obj.matrix);
      });burst.instanceMatrix.needsUpdate=true;
    }
    const look=s.look, drift=s.drift?1:0;
    if(s.camera===0){
      goal.set(.052*drift*sin(.6*t),2.29+.016*drift*sin(1.58*t),3.79);aim.set(0,1.06,-6.2);
    }else if(s.camera===1){
      goal.set(.62*sin(t*.29)*drift,1.69+.07*drift*cos(1.8*t),1.63);aim.set(0,1.52,-2.61);
    }else if(s.camera===2){
      goal.set(5.83,4.84+.18*sin(t*.3)*drift,2.4);aim.set(-.3,1.62,-6.3);
    }else{
      goal.set(-4.42+sin(t*.3)*drift,2.21,.68);aim.set(1.15,1.4,-5.7);
    }
    aim.x+=look.x*2.68;aim.y+=look.y*1.52;
    viewPos.lerp(goal,clamp(dt*4.8));viewLook.lerp(aim,clamp(dt*4.9));
    camera.position.copy(viewPos);camera.lookAt(viewLook);
    if(Math.abs(camera.zoom-s.zoom)>.002){camera.zoom+=(s.zoom-camera.zoom)*clamp(dt*6);camera.updateProjectionMatrix();}
    const stats=crowd.tick(s,dt);
    renderer.render(scene,camera);
    return stats;
  }
  return {frame,quality(q){px=q;size();},renderer};
}
