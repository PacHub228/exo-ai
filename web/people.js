import * as T from './vendor/three.js';

export const clamp = (x,l=0,h=1)=>Math.max(l,Math.min(h,x));
export function rng(seed) {
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
}
const {sin,cos,PI,pow,abs}=Math, TAU=2*PI;
const v=new T.Vector3(), q=new T.Quaternion(), eu=new T.Euler(), unit=new T.Vector3(1,1,1);
const up=new T.Vector3(0,1,0), bone=new T.Vector3();
const mat=new T.Matrix4(), pos=new T.Vector3(), size=new T.Vector3();
const color=new T.Color(), palette=new Map();
function paint(hex) {
  if(!palette.has(hex))palette.set(hex,new T.Color(hex));
  return palette.get(hex);
}
function softBox() {
  const geo=new T.BoxGeometry(1,1,1,3,3,3), p=geo.attributes.position;
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i); const h=v.clone().clampScalar(-.29,.29);
    v.sub(h).normalize().multiplyScalar(.21).add(h);p.setXYZ(i,v.x,v.y,v.z);
  }
  geo.computeVertexNormals();return geo;
}
function createBatches(scene,n) {
  const matte=new T.MeshStandardMaterial({roughness:.78,metalness:.02});
  const lit=new T.MeshBasicMaterial({toneMapped:false});
  const ball=new T.SphereGeometry(.5,12,9), box=softBox();
  const shapes={
    round:[ball,30],box:[box,17],limb:[new T.CylinderGeometry(.54,.44,1,9),15],
    cap:[new T.SphereGeometry(.5,14,7,0,TAU,0,PI*.49),3],
    skirt:[new T.CylinderGeometry(.36,.58,1,12),2],
    glow:[new T.BoxGeometry(),4,lit],
    ring:[new T.TorusGeometry(.45,.055,5,14),4],
  };
  const batches={};
  for(const [key,[geo,count,material]] of Object.entries(shapes)){
    const mesh=new T.InstancedMesh(geo,material||matte,count*n);
    mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.setColorAt(0,color.setHex(0xffffff));
    mesh.instanceColor.setUsage(T.DynamicDrawUsage);mesh.count=0;
    batches[key]=mesh;scene.add(mesh);
  }
  return batches;
}

const roots=Array.from({length:24},()=>new T.Matrix4());
let ptr=0,batches;
function pivot(parent,x,y,z,rx=0,ry=0,rz=0,s=1){
  const m=roots[ptr++];
  q.setFromEuler(eu.set(rx,ry,rz,'YXZ'));
  m.compose(v.set(x,y,z),q,unit.setScalar(s));
  if(parent)m.premultiply(parent);return m;
}
function put(type,parent,x,y,z,w,h,d,c,rotX=0,rotZ=0,rotY=0){
  q.setFromEuler(eu.set(rotX,rotY,rotZ,'YXZ'));
  mat.compose(pos.set(x,y,z),q,size.set(w,h,d)).premultiply(parent);
  const b=batches[type], i=b.count++;
  b.setMatrixAt(i,mat);b.setColorAt(i,paint(c));
}
function segment(parent,x,y,z,X,Y,Z,r,c,taper=1){
  bone.set(x-X,y-Y,z-Z);
  const len=bone.length();
  q.setFromUnitVectors(up,bone.normalize());
  mat.compose(pos.set((x+X)/2,(y+Y)/2,(z+Z)/2),q,size.set(r,len+.035,r*taper)).premultiply(parent);
  const b=batches.limb,i=b.count++;
  b.setMatrixAt(i,mat);b.setColorAt(i,paint(c));
}
const skin=[0xffceac,0xe29d75,0x965139,0xbb6c48,0xffdbbc,0xc38262,0x76432e,0xf2bc93];
const hair=[0x20161a,0x1e1522,0x351e1c,0x321f18,0x8e4524,0xc39761,0xe0b476,0x301b20,0x15141a,0x211c23,0xda3462,0x453566];
const tops=[0x161b2c,0x282435,0x151520,0x2a181e,0x1d1525,0xe8e5da,0xe9d9cc,0x7094a1,0xb63c23,0x186c76,0xd53564,0x422380,0x8c89f0,0x96a935,0xc4a492,0x131320,0x232938];
const trousers=[0x1b1b2c,0x30374c,0x1f1a26,0x11151c,0x1c2442,0x4c5869,0x252731,0x3c3942];
const inks=[0x82fbff,0xfbfbdd,0xff6fa4,0xff9749,0xbafa82];
export function createCrowd(scene){
  const rand=rng(9641), pick=items=>items[Math.floor(rand()*items.length)];
  const people=[];
  function add(x,z,y,row,corner=0,balcony=false) {
    const woman=rand()<.48;
    const back=balcony||row>9||Math.abs(x)>6.35;
    const score=rand();
    let role=back?(score<.66?'watch':'groove'):
      score<.13?'phone':score<.34?'fan':score<.64?'groove':'dance';
    const id=people.length;
    if(row===0) role=['groove','dance','fan','groove','phone','dance','fan','groove'][id%8];
    const style=Math.floor(rand()*7),outfit=Math.floor(rand()*6);
    people.push({id,x,z,y,row,corner,role,back,woman,style,outfit,skin:pick(skin),
      hair:pick(hair),top:pick(tops),ink:pick(inks),pants:pick(trousers),
      scale:(woman?.91:.985)+rand()*.10,width:.91+rand()*.22,
      offset:rand()*TAU,phase:rand()*.24-.12,seed:rand(),taste:rand(),move:Math.floor(rand()*6),
      excited:rand()*.3, lift:0,cycle:0,pace:1,sing:0,phone:0,call:0,hop:0});
  }
  for(let row=0;row<14;row++){
    const n=row===0?8:row===1?11:row===2?13:15;
    for(let i=0;i<n;i++){
      if(row>2&&rand()<(row>10?.37:.095))continue;
      let x=(i-(n-1)*.5)*.98+(row%2?.2:-.12)+rand()*.25-.12;
      let z=.13-row*1.10-rand()*.35;
      add(x,z,0,row);
    }
  }
  for(const side of [-1,1]) for(let i=0;i<11;i++) add(side*7.42,-1.2-i*1.48,3.16,15,-side*.99,true);
  for(let i=0;i<13;i++)add((i-6)*1.12,-16.2,3.16,16,0,true);
  const meshes=createBatches(scene,people.length);
  const flares=new T.BufferGeometry();
  const lamps=new T.BufferAttribute(new Float32Array(people.length*3),3);
  flares.setAttribute('position',lamps);
  const dots=new T.Points(flares,new T.ShaderMaterial({
    uniforms:{height:{value:innerHeight}},
    vertexShader:'uniform float height;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(height*.51/(-p.z),10.,148.);}',
    fragmentShader:'void main(){vec2 v=(gl_PointCoord-.5)*2.;float a=max(.0,1.-length(v));float star=pow(max(0.,1.-min(abs(v.x),abs(v.y))),50.);gl_FragColor=vec4(.63,.82,1.,pow(a,5.)+.35*star*a);}',
    transparent:true,blending:T.AdditiveBlending,depthWrite:false
  }));
  dots.frustumCulled=false;scene.add(dots);
  const shadows=new T.InstancedMesh(new T.CircleGeometry(.5,12),new T.MeshBasicMaterial({
    color:0x03010a, transparent:true,opacity:.6,depthWrite:false}),people.length);
  const dummy=new T.Object3D();
  people.forEach((p,i)=>{
    dummy.position.set(p.x,p.y+.012,p.z);dummy.rotation.x=-PI/2;dummy.scale.set(.85,.51,1);dummy.updateMatrix();
    shadows.setMatrixAt(i,dummy.matrix);
  });
  scene.add(shadows);
  let prevPhase=0;
  function tick(s,dt){
    batches=meshes;
    for (const b of Object.values(meshes)) b.count=0;
    let singing=0,dancing=0,watching=0,phones=0,high=0;
    const pulse=1-Math.exp(-dt*5.7), time=s.time;
    const advance=Math.max(0,s.phase-prevPhase);
    prevPhase=s.phase;
    const fast=1-Math.exp(-dt*17);
    let lights=0;
    for(const p of people){
      const quiet=p.role==='watch', fan=p.role==='fan', active=p.role==='dance';
      const profile=(p.taste+s.signature)%1;
      const fav=profile<.24;
      const call=profile<.935?s.chant:0;
      p.call+=(call-p.call)*fast;
      const like=.45+.45*profile+(fav?.34:0);
      const delay=.06+p.seed*.62+Math.max(0,-p.z)*.044;
      const age=time-s.trigger.time-delay;
      const kind=age>=0&&age<6.9?s.trigger.kind:'';
      const command=kind&&(!quiet||p.seed<.14);
      const ev=command?clamp(age*4)*clamp((6.9-age)*1.2):0;
      const enthusiasm=quiet?.065:active?.93:fan?.78:p.role==='phone'?.37:.48;
      const mood=clamp(s.drive*enthusiasm*like*(1.12+.51*s.rhythm)+ev*(quiet?.16:.68)+s.mic*.23+p.call*.8);
      p.excited+=(mood-p.excited)*pulse*.64;
      const chorus=s.chorus||s.lyric;
      const sings=call>.08||(!quiet&&((fan&&s.playing&&s.vocal>.13)||(fav&&s.playing&&chorus)||
            (s.playing&&profile<s.group)||(kind==='sing'&&ev>.1)));
      const holds=((p.role==='phone'||p.style===5&&quiet)&&s.playing&&sin(time*.45+p.offset)>-.69)
          ||kind==='light'&&ev>.08;
      p.phone+=((holds?1:0)-p.phone)*pulse;
      p.sing+=((sings?1:0)-p.sing)*(call?fast:pulse);
      const groove=sin(time*.68+p.offset*2+p.x*.15);
      const autoLift=!quiet&&s.playing&&((active&&groove>-.08)||(fav&&chorus)||fan&&groove>.52);
      const raised=kind==='hands'||kind==='cheer'||kind==='jump'||kind==='sing';
      const wave=kind==='wave'?clamp(1-abs(((age+2.55-p.x*.104)%2.65)-1.12)*2,0,1):0;
      p.lift+=((Math.max(p.call*(.75+.25*p.seed),autoLift?clamp(p.excited*1.7):0,raised?ev:wave*ev))-p.lift)*pulse;
      p.hop+=((Math.max(kind==='jump'?ev:0,active&&s.drop>.1&&!quiet?s.drop:0,
          active&&s.rhythm>.7&&groove>.52?s.rhythm*.5:0))-p.hop)*pulse;
      const style=(p.move+Math.floor(s.signature*6))%6;
      const targetPace=(quiet||style===2)&&!command?.5:1;
      p.pace+=(targetPace-p.pace)*pulse*.36;
      p.cycle+=advance*p.pace;
      const step=p.cycle+p.phase*1.55;
      const theta=step*TAU, sway=sin(step*PI+p.offset);
      const onbeat=cos(theta), bob=sin(theta-.6);
      const strength=p.excited;
      const jump=p.hop*pow(Math.max(0,-onbeat),1.25)*(.16+.18*p.seed);
      const bounce=clamp(strength*1.15+.04);
      const dip=(onbeat+1)*(.025+.023*p.seed+.019*s.rhythm)*bounce;
      const lean=sway*(.015+.072*strength)+.013*sin(time*1.44+p.offset);
      const yaw=p.corner||-Math.atan2(p.x,4-p.z)*.86;
      const talk=quiet&&p.row<15?clamp(sin(time*.4+p.row)*2):0;
      let turn=sin(.59*time+p.offset)*.18+(quiet?.4:.13)*sin(time*.93+p.seed*15);
      if(!quiet) turn+=(style===4?.49:.22)*sway*strength;
      else turn+=talk*(p.id%2===0?1:-1)*.81;
      const stretch=p.width,hip=.89-dip;
      ptr=0;
      const root=pivot(null,p.x+lean,p.y+jump,p.z,0,yaw+turn,0,p.scale);
      const skin=p.skin, tee=p.top, pants=p.pants, lady=p.woman;
      const waist=.32*stretch;
      const loose=p.outfit===3||p.outfit===1;
      const wide=(lady?.375:.44)*stretch*(loose?1.12:1);
      const upper=pivot(root,lean*.34,hip,0,-.045+bob*bounce*(style===1?.218:.098)+(quiet?.04:0),
                        .18*sway*bounce, -lean*(style===2?1.86:.98)+.04*sin(.5*time+p.offset));
      const near=p.row<6, detail=p.row<9;
      const dress=lady&&p.outfit===2;
      put('box',upper,0,.005,0,waist+.04,.2,.24,dress?tee:pants);
      for(const side of [-1,1]){
        const spread=.165+.046*stretch;
        const foot=side*spread-lean+.042*sway*strength;
        const stepUp=clamp(sway*side-.55)*bounce*.17;
        const knee=foot*.74+side*.017;
        const kz=.072+dip*1.04+stepUp*1.45;
        segment(root,side*.098,hip-.01,0,knee,.49,kz,.18*stretch,dress?skin:pants);
        segment(root,knee,.49,kz,foot,.119+stepUp,0,.138*stretch,dress?skin:pants);
        put('box',root,foot,.067+stepUp,.04,.173,.129,.288,p.style%3?0xe5e1dc:0x141522,0,0,.11*side);
      }
      if(dress)put('skirt',upper,0,-.051,0,.399,.36,.291,tee);
      put('round',upper,0,.231,0,wide*.76,.45,.216,tee);
      put('box',upper,0,.305,0,wide,.39,.255,tee);
      put('round',upper,0,.443,0,wide*1.04,.179,.245,tee);
      if(!lady||loose||dress)put('box',upper,0,.129,0,wide*.97,.26,.267,tee);
      if(detail){
        if(p.outfit===1||p.outfit===5){
          put('box',upper,0,.26,.134,wide*.48,.428,.021,p.outfit===5?0x201823:0xe6e1d6);
          for(const sg of [-1,1])put('box',upper,sg*wide*.265,.308,.148, .032,.325,.025,tee,0,sg*.1);
        } else if(p.outfit===0){
          for(let j=0;j<3;j++)put('box',upper,0,.29+j*.038,.13,.185-j*.044,.018,.012,p.ink);
        } else if(p.outfit===3){
          put('ring',upper,0,.347,.129,.149,.143,.092,p.ink);
          put('box',upper,0,.356,.137,.025,.114,.01,p.ink,0,-.58);
        }
        if(p.style%2===0)put('ring',upper,0,.447,.116,.178,.177,.088,0xd6b17f,-.41);
      }
      put('round',upper,0,.533,0,.137,.205,.157,skin);
      const look=sin(time*.86+p.offset)*.26-turn*.49;
      const face=pivot(upper,0,.682,.016,-.105+bob*(style===3?.24:.103)*bounce-.101*p.sing-.09*p.lift+sin(time*.73+p.seed*6)*.044,
                         look,.085*sway+.034*sin(time*2.7+p.offset));
      put('round',face,0,.014,0,.308,.38,.311,skin);
      put('round',face,0,-.058,.014,.265,.252,.263,skin);
      const blink=(time+p.offset*3)%(3+p.seed*2)<.095;
      const shade=p.style===2||p.style===6&&p.seed>.5;
      for(const sg of [-1,1]){
        if(near){
          put('round',face,sg*.149,-.005,0,.044,.084,.049,skin);
          if(lady&&p.style%2===0)put('ring',face,sg*.155,-.061,.014,.042,.062,.032,0xf4c184);
          put('box',face,sg*.066,.048,.142,.061,.011,.013,p.hair,0,sg*.105,sg*.34);
        }
        if(shade)put('box',face,sg*.069,.013,.149,.125,.076,.042,0x11101c,0,sg*.03,sg*.36);
        else {
          put('round',face,sg*.061,.012,.147,.033,blink?.005:.033,.019,0x26181a);
          if(near&&!blink)put('round',face,sg*.06,.018,.156,.009,.009,.005,0xedece4);
        }
      }
      if(shade)put('box',face,0,.025,.16,.049,.015,.017,0x1a161a);
      if(near)put('round',face,0,-.028,.154,.038,.057,.032,skin);
      let syllable=clamp(s.vocal*1.34+.20*sin(2.4*theta+p.seed))*(s.lyric?1.1:.89);
      if(kind==='sing'||kind==='cheer')syllable=Math.max(syllable,ev*.8);
      const mouth=clamp(p.sing*syllable+ev*.63+strength*.118+p.call*.66);
      {
        put('round',face,0,-.083,.144,.079+mouth*.009,.011+mouth*.052,.016,0x481e2a,0,0);
        if(mouth>.22)put('round',face,0,-.078+mouth*.01,.151,.054,.01,.012,0xf1dfd2);
      }
      const hair=p.hair;
      put('cap',face,0,.046,-.016,.345,.359,.354,hair);
      if(p.style===1){
        put('cap',face,0,.084,-.014,.365,.316,.376,p.pants);
        put('round',face,0,.088,.131,.335,.04,.27,p.pants);
      }else if(p.style===4||p.style===6){
        put('round',face,.016,.155,-.011,.362,.206,.325,hair);
        put('round',face,-.075,.111,.094,.203,.119,.133,hair,.05,-.36);
        if(lady)put('round',face,.035,.23,-.114,.176,.187,.173,hair);
      }else{
        put('round',face,.028,.116,.07,.265,.123,.155,hair,0,-.24);
      }
      if(lady){
        put('round',face,0,-.061,-.099,.345,.47,.216,hair);
        for(const sg of [-1,1])put('round',face,sg*.144,-.07,0,.078,.36+(p.style%3)*.07,.152,hair,-.09,sg*.086);
      } else if(p.style===5&&near){
        put('round',face,0,-.127,.054,.225,.134,.165,hair);
      }
      const lift=p.lift, freq=sin(theta*.5+p.offset);
      for(const sg of [-1,1]){
        const hasPhone=sg===1?p.phone:0;
        const pump=cos(theta*.5+p.offset+sg*PI*.5);
        const solo=style===1||style===4||style===3;
        const highArm=(solo&&sg===(p.seed>.5?1:-1)&&ev<.1?.14:1)*lift;
        const raised=Math.max(highArm,hasPhone*.84);
        const grooveArm=clamp(strength*(p.move===3?1.3:1.04))*(1-raised);
        const shoulder=wide*.493*sg;
        // Fixed-length upper arms and forearms. Each style has its own bend and swing.
        const rest=.185+.065*p.seed+.036*freq;
        const a=rest+raised*(2.45+.22*pump+.115*onbeat-.29*hasPhone)
                    +grooveArm*(.67+.34*pump+(style===4?.34:0));
        const spread=1.17+.28*freq*sg-.56*hasPhone;
        const ex=shoulder+sg*.307*sin(a)*sin(spread);
        const ey=.451-.307*cos(a);
        const ez=.307*sin(a)*cos(spread);
        const elbow=.29+raised*(2.72+.35*sway*sg+.12*pump)+grooveArm*(1.44+.51*pump+style*.085)
                        +talk*.68+(!s.playing&&style===3?.64:0);
        const sweep=-.24-.84*grooveArm+.42*raised*sin(theta*.5+p.offset);
        const wristX=ex+sg*.28*sin(elbow)*sin(sweep);
        const wristY=ey-.28*cos(elbow);
        const wristZ=ez+.28*sin(elbow)*cos(sweep);
        const cloth=loose||p.outfit===5;
        segment(upper,shoulder,.451,0,ex,ey,ez,.116,cloth?tee:skin);
        put('round',upper,shoulder,.449,0,.164,.158,.17,tee);
        if(!cloth)segment(upper,shoulder,.455,0,(shoulder+ex)/2,(.455+ey)/2,ez*.5,.158,tee);
        segment(upper,ex,ey,ez,wristX,wristY,wristZ,.103,cloth?tee:skin);
        put('round',upper,ex,ey,ez,.111,.115,.111,cloth?tee:skin);
        put('round',upper,wristX,wristY,wristZ,.103,.155,.099,skin,0,-sg*.21);
        if(near){
          put('round',upper,wristX-sg*.042,wristY+.012,wristZ+.027,.042,.078,.046,skin);
          if(raised>.71&&hasPhone<.1&&style%2===1){
            put('round',upper,wristX-sg*.019,wristY+.081,wristZ,.031,.111,.032,skin,0,-sg*.11);
          }
          if(p.seed>.5)put('glow',upper,wristX*.88+ex*.12,wristY*.85+ey*.15,wristZ*.85+ez*.15,.105,.021,.107,p.ink);
        }
        if(hasPhone>.19){
          put('box',upper,wristX,wristY+.071,wristZ+.024,.106,.184,.028,0x111322,-.1,-.12);
          put('glow',upper,wristX-.027,wristY+.139,wristZ+.041,.031,.03,.01,0xffffee);
          if(hasPhone>.52){
            v.set(wristX-.027,wristY+.139,wristZ+.065).applyMatrix4(upper);
            lamps.setXYZ(lights++,v.x,v.y,v.z);
          }
          put('glow',upper,wristX,wristY+.066,wristZ+.004,.093,.149,.009,0x86bdff,-.1,-.12);
        }
      }
      if(p.call>.2)singing++;
      else if(p.phone>.52)phones++;
      else if(p.sing>.42)singing++;
      else if(quiet||p.excited<.14)watching++;
      else dancing++;
      if(p.lift>.58)high++;
    }
    lamps.needsUpdate=true;
    flares.setDrawRange(0,lights);
    dots.material.uniforms.height.value=innerHeight;
    for(const b of Object.values(meshes)){
      b.instanceMatrix.needsUpdate=true;b.instanceColor.needsUpdate=true;
    }
    return {singing,dancing,watching,phones,high,total:people.length};
  }
  return {tick,people};
}
