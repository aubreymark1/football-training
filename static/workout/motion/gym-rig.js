/* Movable paper-cut athlete and vector apparatus. All points are in a 240 × 154 stage. */
const ink = '#292b2b', kit = '#a32d45', kitShade = '#7a293a', skin = '#db9c76', skinLight = '#e8b591', backSkin = '#be8266', shorts = '#353a40', steel = '#687479', steelDark = '#37464b', marker = '#bd7656';
const add = (a,b) => [a[0]+b[0],a[1]+b[1]];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
const mul = (a,k) => [a[0]*k,a[1]*k];
const mix = (a,b,k) => add(a,mul(sub(b,a),k));
const unit = v => mul(v, 1/(Math.hypot(...v)||1));
const cross = v => [-v[1],v[0]];
const point = a => a.map(v => Math.round(v*10)/10).join(' ');
const command = (op,a) => op+point(a);
const path = (points,close=false) => points.map((p,i)=>command(i?'L':'M',p)).join('')+(close?'Z':'');
const n = v => Math.round(v*10)/10;
function ellipse(c,rx,ry,angle=0) {
  const u = [Math.cos(angle)*rx,Math.sin(angle)*rx], v = [-Math.sin(angle)*ry,Math.cos(angle)*ry], k=.5523;
  const at = (x,y) => point(add(c,add(mul(u,x),mul(v,y))));
  return `M${at(1,0)}C${at(1,k)} ${at(k,1)} ${at(0,1)}C${at(-k,1)} ${at(-1,k)} ${at(-1,0)}C${at(-1,-k)} ${at(-k,-1)} ${at(0,-1)}C${at(k,-1)} ${at(1,-k)} ${at(1,0)}Z`;
}
function limb(a,b,upper,lower,bulge=.18) {
  const d=sub(b,a),r=cross(unit(d));
  const t=(v,w) => point(add(mix(a,b,v),mul(r,w)));
  return `M${t(0,upper)}Q${t(.40,upper*(1+bulge))} ${t(.78,lower*1.13)}Q${t(1,.96*lower)} ${t(1.035,0)}Q${t(1,-lower)} ${t(.78,-lower*1.15)}Q${t(.35,-upper*(1+bulge))} ${t(0,-upper)}Q${t(-.11,0)} ${t(0,upper)}Z`;
}
function smooth(points) {
  if(points.length<3)return path(points);
  let d=command('M',points[0]);
  for(let i=1;i<points.length-1;i++)d+=`Q${point(points[i])} ${point(mix(points[i],points[i+1],.5))}`;
  return d+command('L',points.at(-1));
}
function attr(t){return String(t).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');}
function animator(states,animated,duration){
  const i = states.length===2 ? [0,0,1,1,0] : states.length===3 ? [0,0,1,2,2,1,0] : [0,1,2,3,2,1,0];
  const times = states.length===2?'0;.10;.47;.62;1':states.length===3?'0;.07;.28;.51;.61;.80;1':'0;.16;.34;.52;.68;.84;1';
  const spline=Array(i.length-1).fill('.38 0 .36 1').join(';');
  return function draw(f,fill,stroke='none',width=0,extra='') {
    const d=states.map(f);
    const animate = animated && d.some(v=>v!==d[0]) ? `<animate attributeName="d" dur="${duration}s" repeatCount="indefinite" calcMode="spline" keyTimes="${times}" keySplines="${spline}" values="${i.map(k=>d[k]).join(';')}"/>`:'';
    return `<path d="${d[0]}" fill="${fill}" stroke="${stroke}"${width?` stroke-width="${width}"`:''}${extra?' '+extra:''}${animate?'>'+animate+'</path>':'/>'}`;
  };
}
function frame(p,style){
  const [sh,hip,en,wn,ef,wf,kn,an,kf,af]=p.v;
  const up=unit(sub(sh,hip)), right=cross(up), frontal=style.front??p.front??false;
  const shoulderSpread=frontal?10.2:2.5, hipSpread=frontal?6.8:2.2;
  const per=(c,x,y)=>add(c,add(mul(right,x),mul(up,y)));
  const body={sh,hip,en,wn,ef,wf,kn,an,kf,af,up,right,frontal,per,p,style};
  body.sn=per(sh,shoulderSpread,0);body.sf=per(sh,-shoulderSpread,0);
  body.hn=per(hip,hipSpread,.3);body.hf=per(hip,-hipSpread,.3);
  body.head=p.head||per(sh,style.face===-1?-1.2:1.2,13.1);
  body.jaw=add(body.head,mul(up,-4.5));body.hand=mix(wn,wf,.5);body.knees=mix(kn,kf,.5);body.feet=mix(an,af,.5);
  return body;
}
function garment(b){
  const {sh,hip,per,frontal}=b;const w=frontal?12.4:9.1, h=frontal?8.5:7.2;
  const T=(c,x,y)=>point(per(c,x,y));const mid=mix(sh,hip,.59),curve=b.p.curve||0;
  return `M${T(sh,-w,0)}Q${T(sh,-w-1,-4)} ${T(sh,-w*.85,-9)}Q${T(mid,-h+curve,0)} ${T(hip,-h,0)}Q${T(hip,0,-3)} ${T(hip,h,0)}Q${T(mid,h+curve,0)} ${T(sh,w*.76,-11)}Q${T(sh,w+2,-5)} ${T(sh,w,0)}Q${T(sh,w*.7,4)} ${T(sh,3.7,3.1)}Q${T(sh,0,-.4)} ${T(sh,-3.7,3.1)}Q${T(sh,-w*.75,4)} ${T(sh,-w,0)}Z`;
}
function face(b){
  const {head,up,right,style}=b;
  const gaze=style.face===-1?-1:1;
  const at=(x,y)=>point(add(head,add(mul(right,x*gaze),mul(up,y))));
  if(style.frontFace)return `M${at(-5.2,2.7)}Q${at(-5.6,9)} ${at(.3,9)}Q${at(5.7,9)} ${at(5.5,2.9)}L${at(5.6,.2)}Q${at(5.5,-.5)} ${at(5,-.6)}Q${at(4.9,-3.8)} ${at(1.3,-5.3)}Q${at(0,-5.9)} ${at(-1.5,-5.2)}L${at(-4.5,-2.3)}Z`;
  return `M${at(-5,3)}Q${at(-4.3,10)} ${at(1,8.8)}Q${at(6.1,8)} ${at(5.6,3.1)}L${at(7.1,.7)}Q${at(7.2,0)} ${at(5.6,-.2)}Q${at(5.7,-3.3)} ${at(3.4,-5.2)}Q${at(1.8,-6.2)} ${at(-1,-5.4)}L${at(-4.7,-2)}Z`;
}
function hair(b){
  const gaze=b.style.face===-1?-1:1;const at=(x,y)=>point(add(b.head,add(mul(b.right,x*gaze),mul(b.up,y))));
  if(b.style.back)return `M${at(-5,-2)}Q${at(-6.4,1)} ${at(-6,5)}L${at(-6.3,6)}Q${at(-4.6,9.7)} ${at(-1,10)}Q${at(3.8,10)} ${at(5.4,7.5)}L${at(5.8,6.1)}Q${at(6,4)} ${at(5.1,1)}Q${at(4,-3.0)} ${at(1.4,-4)}L${at(-1,-3.5)}Q${at(-3,-3.7)} ${at(-4,-2)}L${at(-4.5,-2.7)}Z`;
  if(b.style.frontFace)return `M${at(-5.1,-1.1)}Q${at(-6.7,2)} ${at(-6.1,5.3)}L${at(-6.7,6.2)}Q${at(-4.8,9.5)} ${at(-2.2,9.7)}Q${at(2.1,10.8)} ${at(4.8,8.2)}L${at(6,8.4)}Q${at(6.4,5.5)} ${at(5.3,2.2)}Q${at(3.8,3.9)} ${at(3.0,5.2)}L${at(.5,4)}Q${at(-1,5)} ${at(-3.4,3.7)}L${at(-4.4,-.7)}Z`;
  return `M${at(-5.1,-2)}Q${at(-7.7,1.6)} ${at(-6.2,5.4)}L${at(-7.2,6)}Q${at(-4.8,9)} ${at(-2.5,9.7)}Q${at(1.2,11)} ${at(4.6,8.9)}L${at(6.8,8.6)}Q${at(6,5.6)} ${at(3.5,5.1)}Q${at(.6,5)} ${at(-.4,3)}L${at(-2,1.8)}Q${at(-3.4,3.1)} ${at(-3.8,.3)}L${at(-3.6,-2.4)}Z`;
}
function foot(b,s){
  const a=b['a'+s],k=b['k'+s];let angle=b.p['shoe'+s]??b.style['shoe'+s]??b.style.shoe;
  if(angle===undefined)angle=.08;
  if(angle==='shin')angle=Math.atan2(a[1]-k[1],a[0]-k[0])-Math.PI/2;
  const u=[Math.cos(angle),Math.sin(angle)],v=[-u[1],u[0]];const at=(x,y)=>point(add(a,add(mul(u,x),mul(v,y))));
  return `M${at(-3.9,-1.3)}Q${at(-1,-2.2)} ${at(.6,-1)}L${at(2.7,.5)}Q${at(6,.9)} ${at(8,2.5)}Q${at(9,4.5)} ${at(6.8,5)}L${at(-3.4,5)}Q${at(-5,4.7)} ${at(-4.7,3)}Z`;
}
function hand(b,s){
  const o=b['w'+s],d=unit(sub(o,b['e'+s])),r=cross(d);
  const at=(x,y)=>point(add(o,add(mul(d,x),mul(r,y))));
  return `M${at(-1.7,-1.4)}Q${at(.4,-2.1)} ${at(1.7,-2.1)}Q${at(2.6,-3)} ${at(3,-2.1)}L${at(2.7,-1.2)}Q${at(4.5,-1.8)} ${at(5,-.7)}Q${at(5.2,.2)} ${at(4.2,.5)}Q${at(4.8,1.5)} ${at(3.4,1.7)}Q${at(1.3,2.6)} ${at(-1.1,1.6)}Z`;
}
function sole(b,s){
  const a=b['a'+s],k=b['k'+s];let ang=b.p['shoe'+s]??b.style['shoe'+s]??b.style.shoe??.08;
  if(ang==='shin')ang=Math.atan2(a[1]-k[1],a[0]-k[0])-Math.PI/2;
  const u=[Math.cos(ang),Math.sin(ang)],v=cross(u),at=(x,y)=>add(a,add(mul(u,x),mul(v,y)));
  return smooth([at(-3.8,4.3),at(2.7,4.4),at(7.3,3.9)]);
}
function athlete(draw,style){
  let out='';
  function leg(s,far){const end='a'+s, mid='k'+s, start='h'+s;
    out+=draw(b=>limb(b[mid],b[end],3.6,2.35,.33),far?backSkin:skin,ink,.45);
    out+=draw(b=>limb(b[start],b[mid],5.3,3.75,.22),far?backSkin:skinLight,ink,.42);
    out+=draw(b=>limb(b[start],mix(b[start],b[mid],.57),6.3,5.1,.10),far?'#34363a':shorts,ink,.55);
    if(!far)out+=draw(b=>{const a=mix(b[start],b[mid],.22),z=mix(b[start],b[mid],.55),per=cross(unit(sub(b[mid],b[start])));return path([add(a,mul(per,-4.7)),add(z,mul(per,-4.3))]);},'none','#aaa596',.75);
    out+=draw(b=>limb(mix(b[mid],b[end],.83),b[end],2.65,2.35,0),far?'#d2c6ad':'#f0e7d3');
    out+=draw(b=>foot(b,s),far?'#34383a':'#495056',ink,.7);
    if(!far)out+=draw(b=>sole(b,s),'none','#c3bba4',.8);
  }
  function arm(s,far){const st='s'+s,mid='e'+s,end='w'+s;
    out+=draw(b=>limb(b[st],b[mid],3.4,2.7,.24),far?backSkin:skinLight,ink,.48);
    out+=draw(b=>limb(b[mid],b[end],2.65,1.65,.17),far?backSkin:skinLight,ink,.45);
    out+=draw(b=>hand(b,s),far?backSkin:skinLight,ink,.5);
    out+=draw(b=>limb(b[st],mix(b[st],b[mid],.38),4.55,3.9,.09),far?kitShade:kit,ink,.6);
    if(!far)out+=draw(b=>{const cut=mix(b[st],b[mid],.36),side=cross(unit(sub(b[mid],b[st])));return path([add(cut,mul(side,-3.2)),add(cut,mul(side,3.2))]);},'none','#dfa781',.8);
  }
  if(!style.topLeg)leg('f',true);
  if(!style.topArm)arm('f',true);
  leg('n',false);
  out+=draw(b=>limb(b.sh,b.jaw,3.6,2.8,.01),skin,ink,.5);
  out+=draw(garment,kit,ink,.74);
  out+=draw(b=>{const w=b.frontal?9.8:7.1;return path([b.per(b.sh,-w,-5),b.per(mix(b.sh,b.hip,.54),-w*.82+(b.p.curve||0)*.5,-.3),b.per(b.hip,-5.8,.3),b.per(b.hip,-2.6,.6),b.per(mix(b.sh,b.hip,.42),-w*.49,-.5)],true);},'#872b3e');
  out+=draw(b=>smooth([b.per(b.sh,-(b.frontal?10:7),.2),b.per(b.sh,-5,.3),b.per(b.sh,-3.5,2.6)]),'none','#e2b197',.75);
  out+=draw(b=>smooth([b.per(b.sh,-(b.frontal?7.8:5.8),-7), b.per(mix(b.sh,b.hip,.6),-5.2,.3),b.per(b.hip,-4.3,1)]),'none',kitShade,1.15);
  out+=draw(b=>smooth([b.per(b.sh,-3.5,2.6),b.per(b.sh,0,-.8),b.per(b.sh,3.5,2.6)]),'none','#f5dace',.9);
  if(style.back!==true)out+=draw(b=>path([b.per(b.sh,b.frontal?5:3.5,-2.7),b.per(b.sh,b.frontal?7.2:5.5,-3.2),b.per(b.sh,b.frontal?7:5.2,-5.1),b.per(b.sh,b.frontal?5.7:4.1,-5.6)],true),'#f2d2ac');
  out+=draw(face,skinLight,ink,.7)+draw(hair,'#302d30');
  if(!style.back){
    out+=draw(b=>ellipse(b.per(b.head,b.style.frontFace?2.2:(b.style.face===-1?-4:4),2.1),.48,.42),'#483734');
    if(style.frontFace)out+=draw(b=>ellipse(b.per(b.head,-2.2,2.1),.48,.42),'#483734');
    out+=draw(b=>smooth([b.per(b.head,b.style.frontFace?-.8:2.8,-2.1),b.per(b.head,b.style.frontFace?.4:3.4,-2.25),b.per(b.head,b.style.frontFace?1.4:4.1,-2.0)]),'none','#ad775e',.4);
  }
  if(style.topLeg)leg('f',true);
  if(style.topArm)arm('f',true);
  arm('n',false);return out;
}
function ref(b,x){
  if(Array.isArray(x))return x;
  if(typeof x==='string'){const [key,dx,dy]=x.split(':');const base=b[key]||[0,0];return [base[0]+Number(dx||0),base[1]+Number(dy||0)];}
  return [0,0];
}
function gear(draw,items){
  let out='';
  const segment=(a,b,color,width=2)=>{out+=draw(f=>path([ref(f,a),ref(f,b)]),'none',color,width);};
  const circle=(a,rx,ry,fill,stroke='none',width=0)=>{out+=draw(f=>ellipse(ref(f,a),rx,ry),fill,stroke,width);};
  const rect=(x,y,w,h,c,r=0)=>{out+=`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${r}" fill="${c}"/>`;};
  const freeLine=(arr,col,w=2)=>{out+=draw(f=>path(arr.map(a=>ref(f,a))),'none',col,w);};
  const painted=(arr,c,s='none',w=0)=>{out+=draw(f=>path(arr.map(a=>ref(f,a)),true),c,s,w);};
  for(const item of items||[]){const [type,a,c,d,e,g,h]=item;
    if(type==='mat'){rect(a??44,135,c??154,3.5,'#c1b2aa',1.7);continue;}
    if(type==='bench'||type==='step'){const x=a,y=c,w=d,ht=e??(136-y);if(type==='bench'){rect(x+4,y+3,3,ht-3,steel);rect(x+w-8,y+3,3,ht-3,steel);rect(x-2,y,w+4,5,steelDark,1.8);rect(x-1,y,w+2,1.5,'#8c9996',.6);}else{painted([[x,y],[x+w,y],[x+w+3,135],[x-3,135]],'#a9aaa0',steel,.75);rect(x-2,y,w+4,4,steelDark,1.3);rect(x+4,y+7,w-8,2.2,'#c8c7b5');}continue;}
    if(type==='incline'){const [x1,y1]=a,[x2,y2]=c;segment([x1+7,y1],[x1+4,135],steel,3);segment([x2-2,y2],[x2+11,135],steel,3);segment([x1-6,135],[x1+8,135],steelDark,2.4);segment([x1,y1],[x2,y2],steelDark,6);segment([x1,y1-2],[x2,y2-2],'#a5a8a0',1.15);continue;}
    if(type==='wall'){rect(a,c??17,3.6,135-(c??17),'#c0b9a8',1);for(let y=(c??17)+6;y<135;y+=14)segment([a+4,y],[a+8,y-4],'#c8c2b3',.7);continue;}
    if(type==='rack'||type==='pullbar'){const x=a,y=c,w=d;segment([x,134],[x,y],steel,3);segment([x+w,134],[x+w,y],steel,3);segment([x,y],[x+w,y],steelDark,3.7);segment([x-5,135],[x+7,135],steelDark,2.3);segment([x+w-5,135],[x+w+7,135],steelDark,2.3);if(type==='rack'){for(let row=y+13;row<127;row+=10){circle([x,row],.65,.65,'#efe7d7');circle([x+w,row],.65,.65,'#efe7d7');}segment([x,e??91],[x+11,e??91],steel,2.7);segment([x+w-11,e??91],[x+w,e??91],steel,2.7);}continue;}
    if(type==='tower'){const x=a,y=c??18;rect(x-7,y,14,134-y,'#b2b6ab',1.6);rect(x-4,y+5,8,120-y,steelDark,1);for(let r=104;r<=121;r+=4.1)rect(x-4.5,r,9,2,'#778181',.5);rect(x-10,132,20,3.7,steelDark,1);circle([x+1,d??y+5],3.7,3.7,steel,steelDark,.8);circle([x+1,d??y+5],1,1,'#d1c9ad');continue;}
    if(type==='line'||type==='cable'||type==='band'){segment(a,c,type==='line'?(d||steel):type==='band'?'#66938b':steelDark,type==='band'?(d||2.1):type==='cable'?.95:(e||2));continue;}
    if(type==='wave'){out+=draw(f=>{const aa=ref(f,a),bb=ref(f,c),points=[];const phase=(aa[1]-(d||70))*.10;for(let j=0;j<=16;j++){const t=j/16,pt=mix(aa,bb,t);pt[1]+=Math.sin(t*Math.PI*6+phase)*Math.sin(t*Math.PI)*7;points.push(pt);}return smooth(points);},'none',steelDark,2.5);continue;}
    if(type==='bandloop'){out+=draw(b=>{const u=ref(b,a),v=ref(b,c);return smooth([add(u,[0,-1.7]),mix(u,v,.5),add(v,[0,-1.7])])+smooth([add(u,[0,1.7]),add(mix(u,v,.5),[0,2]),add(v,[0,1.7])]);},'none','#648f81',1.5);continue;}
    if(type==='db'||type==='bar'||type==='stick'){const len=type==='db'?(c||14):type==='bar'?(c||49):(c||29);const dy=d??-2.2;out+=draw(b=>{const o=ref(b,a);return path([add(o,[-len/2,-dy]),add(o,[len/2,dy])]);},'none',type==='stick'?'#b48c67':steelDark,type==='db'?2.1:2.5);if(type!=='stick'){for(const sign of [-1,1]){out+=draw(b=>{const o=ref(b,a);return ellipse(add(o,[sign*(len/2-2),sign*dy]),type==='bar'?3.1:2.45,type==='bar'?8:4.1,-.10);},steelDark,ink,.52);if(type==='bar')out+=draw(b=>ellipse(add(ref(b,a),[sign*(len/2-4),sign*dy]),1.05,7),steel);}}continue;}
    if(type==='ball'||type==='plate'||type==='roller'||type==='wheel'){const r=Number(c)||7;circle(a,type==='roller'?r*1.3:r,r,type==='ball'?'#bc795b':steelDark,ink,.8);if(type==='ball')out+=draw(b=>{const o=ref(b,a);return smooth([add(o,[-r*.8,-r*.45]),add(o,[0,-r*.15]),add(o,[r*.76,r*.53])]);},'none','#e4b38a',1);else{circle(a,r*.53,r*.55,type==='roller'?'#788783':steel,ink,.6);circle(a,r*.16,r*.16,'#d4cdb9');}continue;}
    if(type==='flight'){const r=Number(c)||7;const position=b=>add(ref(b,a),b.p.flight||[0,0]);out+=draw(b=>ellipse(position(b),r,r),'#b57755',ink,.8);out+=draw(b=>{const o=position(b);return smooth([add(o,[-r*.75,-r*.4]),o,add(o,[r*.75,r*.4])]);},'none','#e6bb90',1.1);continue;}
    if(type==='kbUp'){out+=draw(b=>{const o=ref(b,a);return `M${point(add(o,[-4,-7]))}Q${point(add(o,[-6,2]))} ${point(o)}Q${point(add(o,[6,2]))} ${point(add(o,[4,-7]))}`;},'none',steelDark,2.3);out+=draw(b=>ellipse(add(ref(b,a),[0,-9]),6.2,6),steelDark,ink,.6);continue;}
    if(type==='sandbag'){out+=draw(b=>{const o=ref(b,a),at=(x,y)=>point(add(o,[x,y]));return `M${at(-8,-6)}Q${at(-8,-9)} ${at(-3,-10)}Q${at(3,-11)} ${at(7,-5)}L${at(12,6)}Q${at(13,10)} ${at(8,12)}Q${at(3,14)} ${at(0,10)}Z`;},'#938164',ink,.8);out+=draw(b=>{const o=ref(b,a);return path([add(o,[-5,-5]),add(o,[6,10])]);},'none','#d8c19b',1);continue;}
    if(type==='holdAnkles'){const [x,y]=a;freeLine([[x-24,y-23],[x-13,y-12],[x-3,y-2]],'#81685a',4.3);freeLine([[x-30,y-16],[x-18,y-7],[x-8,y-1]],'#b98268',4.3);for(const [dx,dy] of [[-3,-1],[-8,0]]){circle([x+dx,y+dy],4.6,2.3,skinLight,ink,.45);segment([x+dx-2,y+dy],[x+dx+2,y+dy+1],backSkin,.5);}continue;}
    if(type==='kb'){out+=draw(b=>{const o=ref(b,a);return `M${point(add(o,[-4.4,7]))}Q${point(add(o,[-7,-4]))} ${point(o)}Q${point(add(o,[7,-4]))} ${point(add(o,[4.4,7]))}`;},'none',steelDark,2.4);out+=draw(b=>ellipse(add(ref(b,a),[0,8.5]),6.2,6),steelDark,ink,.6);continue;}
    if(type==='pinch'){out+=draw(b=>ellipse(add(ref(b,a),[0,5]),5.9,8.3),steelDark,ink,.7);out+=draw(b=>ellipse(add(ref(b,a),[0,5]),1.3,1.8),'#c6bea7');continue;}
    if(type==='pad'){circle(a,c??4,d??4,steelDark,steel,.8);continue;}
    if(type==='triangle'){painted([a,c,d],e||'#a2a69c',steel,1);continue;}
    if(type==='sled'){const x=a,y=c??129;freeLine([[x-12,y-25],[x-9,y],[x+23,y],[x+29,y-4]],steelDark,3);segment([x-6,y-25],[x-4,y],steel,2);segment([x+7,y],[x+7,y-15],steelDark,2);for(let k=0;k<3;k++)rect(x-2,y-2-k*3,19,2.9,k%2?steel:steelDark,1);continue;}
    if(type==='crossbar'){const y=c;segment([a,y],[d,y],steelDark,4);segment([a,y+2],[a,134],steel,2.5);segment([d,y+2],[d,134],steel,2.5);continue;}
    if(type==='ropehandle'){out+=draw(b=>smooth([ref(b,a),ref(b,c),ref(b,d)]),'none',steelDark,2.4);continue;}
    if(type==='arrow'){const dx=d??4,dy=e??0;out+=draw(b=>{const p=ref(b,a),q=ref(b,c);return path([p,q])+path([[q[0]-dx-dy*.55,q[1]-dy+dx*.55],q,[q[0]-dx+dy*.55,q[1]-dy-dx*.55]]);},'none',marker,1.3);}
  }
  return out;
}
function safeLabel(v){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}
function jointMidpoint(a,b,style){
  const p={...a.p,v:a.p.v.map((v,i)=>mix(v,b.p.v[i],.5))};
  const distance=(x,y)=>Math.hypot(...sub(x,y));
  // A stationary elbow or knee describes an arc. A planted foot/hand instead
  // constrains both bone lengths as the shoulder or hip travels.
  for(const [root,mid,tip,im,it] of [['sn','en','wn',2,3],['sf','ef','wf',4,5],['hn','kn','an',6,7],['hf','kf','af',8,9]]){
    const r=mix(a[root],b[root],.5),m=p.v[im],t=p.v[it];
    if(distance(a[mid],b[mid])<4.2&&distance(a[root],b[root])<6&&distance(a[tip],b[tip])>5){
      const x=sub(a[tip],a[mid]),y=sub(b[tip],b[mid]),start=Math.atan2(x[1],x[0]);
      const angle=Math.atan2(Math.sin(Math.atan2(y[1],y[0])-start),Math.cos(Math.atan2(y[1],y[0])-start));
      const length=(Math.hypot(...x)+Math.hypot(...y))/2;p.v[it]=add(m,[Math.cos(start+angle/2)*length,Math.sin(start+angle/2)*length]);
    } else if(distance(a[tip],b[tip])<3&&distance(a[root],b[root])>5){
      const upper=(distance(a[mid],a[root])+distance(b[mid],b[root]))/2,lower=(distance(a[mid],a[tip])+distance(b[mid],b[tip]))/2,d=distance(r,t);
      if(d>1&&d<upper+lower&&d>Math.abs(upper-lower)){
        const direction=unit(sub(t,r)),per=cross(direction),along=(upper*upper-lower*lower+d*d)/(2*d),height=Math.sqrt(Math.max(0,upper*upper-along*along));const center=add(r,mul(direction,along));
        const first=add(center,mul(per,height)),second=add(center,mul(per,-height));p.v[im]=distance(first,m)<distance(second,m)?first:second;
      }
    }
  }
  if(a.p.head||b.p.head)p.head=mix(a.head,b.head,.5);
  p.curve=((a.p.curve||0)+(b.p.curve||0))*.5;
  if(a.p.flight||b.p.flight)p.flight=mix(a.p.flight||[0,0],b.p.flight||[0,0],.5);
  for(const side of ['n','f']){const key='shoe'+side,v=a.p[key]??style[key]??style.shoe??.08,w=b.p[key]??style[key]??style.shoe??.08;if(typeof v==='number'&&typeof w==='number')p[key]=v+Math.atan2(Math.sin(w-v),Math.cos(w-v))/2;}
  return frame(p,style);
}
function camera(frames,options){
  if(options.view)return options.view;
  const pts=[];
  for(const f of frames){
    for(const k of ['wn','wf','kn','kf','an','af','sh','hip'])pts.push(f[k]);
    pts.push(add(f.head,[-6,-10]),add(f.head,[7,7]));
    for(const [type,a,b,c,d] of [...(options.scene||[]),...(options.props||[])]){
      if(type==='mat')continue;
      if(type==='bench'||type==='step'){pts.push([a-3,b-2],[a+c+3,136]);continue;}
      if(type==='rack'||type==='pullbar'||type==='crossbar'){pts.push([a-5,b-2],[type==='crossbar'?c+5:a+c+5,136]);continue;}
      if(type==='tower'){pts.push([a-10,b-1],[a+9,136]);continue;}
      if(type==='wall'){pts.push([a,b+3],[a+5,135]);continue;}
      if(type==='sled'){pts.push([a-12,b-25],[a+27,134]);continue;}
      if(type==='db'||type==='bar'||type==='stick'){const p=ref(f,a),r=(b||16)/2;pts.push(add(p,[-r,-8]),add(p,[r,8]));continue;}
      if(type==='flight'){const p=add(ref(f,a),f.p.flight||[0,0]);pts.push(add(p,[-8,-8]),add(p,[8,8]));continue;}
      for(const v of [a,b,c])if(Array.isArray(v)||typeof v==='string'&&!v.startsWith('#'))pts.push(ref(f,v));
    }
  }
  const x1=Math.min(...pts.map(q=>q[0]))-8,x2=Math.max(...pts.map(q=>q[0]))+8,y1=Math.min(...pts.map(q=>q[1]))-7,y2=Math.max(138,...pts.map(q=>q[1]+6));
  const w=Math.max(x2-x1,1.52*(y2-y1),107),h=w/1.52;
  return [n((x1+x2-w)/2),n((y1+y2-h)/2),n(w),n(h)].join(' ');
}
export function renderAthlete(poses,options,animated){
  const hero=Math.max(0,Math.min(poses.length-1,options.hero??1));
  const style={...options,frontFace:poses.every(p=>p.front===true)||options.front===true};
  const allFrames=poses.map(p=>frame(p,style));
  const states=animated?(allFrames.length===2?[allFrames[0],jointMidpoint(allFrames[0],allFrames[1],style),allFrames[1]]:allFrames):[allFrames[hero]];const view=camera(allFrames,options);
  const draw=animator(states,animated,options.duration||3.2);
  const x=options.groundX||121;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" role="img" overflow="hidden" aria-label="${attr(options.title)}" focusable="false"><title>${safeLabel(options.title)}</title><rect x="-60" y="-36" width="360" height="225" fill="#f7f2e8"/><g stroke-linecap="round" stroke-linejoin="round"><ellipse cx="${x}" cy="136" rx="${options.groundWidth||57}" ry="2.4" fill="#d4cbb9" opacity=".54"/>${gear(draw,options.scene)}${athlete(draw,style)}${gear(draw,options.props)}</g></svg>`;
}
export const vectorTools={animator,ellipse,path,point,add,mul,mix,smooth,limb,ink,kit,skin,skinLight,steelDark,steel,marker,attr};
/* Foot and hand close-ups. Skin and equipment use the same line weight and palette
   as the full figure; isolated joints can be read without having to zoom a whole body. */
function footSide(draw,o){
  let art=''; const ankle=b=>[104+(b.slide||0),86];
  function footP(b,x,y){const shift=b.slide||0,t=b.tilt||0,ang=Math.max(0,(x-88)/70)*t;const cx=89,cy=111;
    return [cx+Math.cos(ang)*(x-cx)-Math.sin(ang)*(y-cy)+shift,cy+Math.sin(ang)*(x-cx)+Math.cos(ang)*(y-cy)];}
  const p=(b,x,y)=>point(footP(b,x,y));
  if(o.chair)art+='<path d="M41 65h37v5H45v48h-4z" fill="#a4aba2"/>';
  if(o.towel)art+=draw(b=>{const k=b.curl||0;let list=[[79,121],[109,121]];for(let j=0;j<8;j++)list.push([121+j*(6-k*.28),121+(j%2?-1.2-k*.24:.5)]);return path(list)+`L${point([165-k*1.7,125])}L79 125Z`;},'#91a59d',steel,.65);
  if(o.ball)art+=draw(b=>ellipse([125-(b.slide||0)*.36,121],6.7,6.7),'#a77257',ink,.75);
  if(o.band){art+='<path d="M192 102v20m-5 1h10" fill="none" stroke="#6b7775" stroke-width="3"/>';art+=draw(b=>smooth([[192,112],footP(b,155,113),footP(b,147,105)]),'none','#578d81',2.4);}
  art+=draw(b=>{const short=b.short||0,arch=b.arch||0,curl=b.curl||0,slide=b.slide||0; const at=(x,y)=>p(b,x,y);
    return `M${point([85+slide,43])}Q${point([97+slide,60])} ${at(90,88)}Q${at(88,98)} ${at(84,106)}Q${at(77,120)} ${at(89,120)}Q${at(99,120)} ${at(106,116-arch*.5)}Q${at(117,115-arch)} ${at(128,119)}Q${at(136,121)} ${at(145-short,119)}Q${at(159-short,124-curl*.5)} ${at(164-short-curl,116-curl*.1)}Q${at(162-short,111-curl)} ${at(154-short,111-curl)}Q${at(143,109)} ${at(135,106)}Q${at(125,104)} ${at(117,96)}Q${at(108,88)} ${at(111,77)}L${point([116+slide,43])}Z`;},skinLight,ink,1.05);
  art+=draw(b=>smooth([footP(b,94,99),footP(b,100,96),footP(b,103,99),footP(b,101,103)]),'none','#ad765d',1.15);
  art+=draw(b=>smooth([footP(b,109,91),footP(b,117,103),footP(b,135,108)]),'none','#c38e70',.75);
  art+=draw(b=>smooth([footP(b,145-(b.short||0),112-(b.curl||0)),footP(b,149-(b.short||0),115-(b.curl||0)),footP(b,150-(b.short||0),118)]),'none','#c69277',.8);
  art+=draw(b=>{const x=85+(b.slide||0);return `M${x} 43h31l-1.6 8h-25z`;},'#ece4d1');
  if(o.band)art+=draw(b=>smooth([footP(b,146,109),footP(b,149,114),footP(b,153,119)]),'none','#659889',2.7);
  return art;
}
function footTop(draw,o){
  let art='';const base=(b,x,y)=>[x+(b.swing||0)*Math.max(0,(y-64)/54), y+(b.press||0)*Math.max(0,(y-64)/54)+(b.roll||0)*(x-119)];
  const toes=[{x:132,len:15,w:5.7},{x:122,len:13.1,w:4.7},{x:114,len:11.3,w:4.15},{x:107.8,len:9.6,w:3.6},{x:102.5,len:8,w:3.1}];
  const tip=(b,i)=>{const toe=toes[i],s=b.spread||0;return base(b,toe.x+(toe.x-118)*s*.51,108+toe.len-(i===0?(b.big||0):(b.small||0)));};
  if(o.band){const x=o.band==='medial'?180:64;art+=`<path d="M${x} 94v29m-6 1h12" fill="none" stroke="#7c8580" stroke-width="3"/>`;art+=draw(b=>smooth([[x,111],base(b,120,107),base(b,106,104)]),'none','#659889',2.3);}
  art+=draw(b=>{const q=(x,y)=>point(base(b,x,y));return `M${q(104,35)}L${q(130,35)}Q${q(126,60)} ${q(131,72)}Q${q(134,84)} ${q(140,100)}Q${q(142,114)} ${q(131,115)}Q${q(117,116)} ${q(100,114)}Q${q(93,111)} ${q(96,99)}Q${q(101,85)} ${q(105,75)}Q${q(109,64)} ${q(104,35)}Z`;},skinLight,ink,1.1);
  art+=draw(b=>smooth([base(b,108,59),base(b,106,72),base(b,110,80)]),'none','#bc8569',1.05);
  art+=draw(b=>smooth([base(b,127,61),base(b,128,80),base(b,133,94)]),'none','#bb876e',.92);
  for(let i=4;i>=0;i--){const toe=toes[i];
    if(!o.suspended)art+=draw(b=>{const tipPos=tip({...b,big:0,small:0},i);return ellipse(add(tipPos,[.9,3]),toe.w*.95,1.45);},'#d8ccba');
    art+=draw(b=>{const root=base(b,toe.x,105.6),end=tip(b,i),w=toe.w; const ax=root[0],ay=root[1],ex=end[0],ey=end[1];return `M${point([ax-w*.80,ay])}Q${point([ax-w*1.08,ay+6])} ${point([ex-w*.81,ey])}Q${point([ex,ey+4.0])} ${point([ex+w*.8,ey])}Q${point([ex+w,ey-3])} ${point([ax+w*.78,ay])}`;},skinLight,ink,.77);
    art+=draw(b=>ellipse(add(tip(b,i),[0,-.3]),toe.w*.52,1.75),'#e9b99f','#c6937c',.36);
  }
  if(o.toeLift){
    for(const i of [0,2])art+=draw(b=>{const lift=i===0?(b.big||0):(b.small||0),r=tip(b,i);const x=r[0]+(i===0?8:-4),y=base(b,toes[i].x,110+toes[i].len)[1];const d=lift*.8;return path([[x,y],[x,y-d]])+path([[x-1.7*d/9,y-d+2.5*d/9],[x,y-d],[x+1.7*d/9,y-d+2.5*d/9]]);},'none','#9b644a',1.05);
  }
  if(o.band)art+=draw(b=>smooth([base(b,96,102),base(b,115,107),base(b,139,102)]),'none','#659889',3.2);
  if(o.assist){art+=draw(b=>{const t=tip(b,0);return `M182 78Q167 78 157 84L${point(add(t,[2,-4]))}Q${point(add(t,[-3,-2]))} ${point(add(t,[1,0]))}L158 94L175 93Z`;},'#dba17f',ink,.8);art+=draw(b=>{const t=tip(b,0);return `M174 96Q162 97 ${point(add(t,[3,3]))}Q${point(add(t,[-1,4]))} ${point(add(t,[0,1]))}L160 91Z`;},skinLight,ink,.75);}
  return art;
}
function handSide(draw,o){
  let art=''; const wrist=[121,84];
  const at=(b,x,y)=>{const angle=b.angle||0,turn=b.turn||0;return [wrist[0]+Math.cos(angle)*x-Math.sin(angle)*y,wrist[1]+Math.sin(angle)*x+Math.cos(angle)*(y*(1-.24*Math.abs(turn))+turn*x*.10)];};
  if(o.supported)art+='<path d="M48 98h74v6H48zM52 104h4v15h-4zm60 0h4v15h-4z" fill="#83918a"/>';
  art+='<path d="M49 68q24-2 42 5l30 6 5 6-6 6q-32-1-59 4l-12 2z" fill="#dc9d78" stroke="#292b2b" stroke-width="1"/><path d="M44 65q8-1 14 2l2 30-14 3z" fill="#a32d45" stroke="#292b2b" stroke-width=".8"/>';
  const down=o.palm==='down',fingers=o.weight||o.hammer?13:23;
  art+=draw(b=>{const p=(x,y)=>point(at(b,x,y)),sign=down?-1:o.palm==='rotate'?(b.turn||0):1; return `M${p(-3,-5)}Q${p(4,-9)} ${p(12,-8)}Q${p(21,-7)} ${p(24,-2)}L${p(23,4)}Q${p(16,9)} ${p(9,7)}L${p(-4,5)}Q${p(-2,0)} ${p(-3,-5)}Z`;},skinLight,ink,.95);
  for(let i=3;i>=0;i--){const z=i-1.5;art+=draw(b=>{const len=fingers-(i===0?2:Math.abs(z)*1.1),base=at(b,17,z*2.0),tip=at(b,17+len,z*2.3+(o.weight?3.2:0));return limb(base,tip,2,1.6,.04);},i%2?skinLight:'#dea785',ink,.44);}
  art+=draw(b=>{const side=down?-1:o.palm==='rotate'?(b.turn||0):1;return limb(at(b,6,side*2),at(b,15,side*(o.weight?9:12)),3.3,2.0,.04);},skinLight,ink,.65);
  art+=draw(b=>{const s=down?-1:o.palm==='rotate'?(b.turn||0):1;return smooth([at(b,4,s*2),at(b,10,s*4),at(b,16,s*2)]);},'none','#bd866c',.8);
  if(o.palm==='up'){
    art+=draw(b=>smooth([at(b,7,-3),at(b,12,-1),at(b,15,3)]),'none','#ba8368',.83);
    art+=draw(b=>smooth([at(b,13,-5),at(b,17,-2),at(b,19,2)]),'none','#c48d73',.75);
  } else if(o.palm==='down'){
    for(const i of [0,1,2])art+=draw(b=>{const z=i-1.5;return ellipse(at(b,16+fingers-Math.abs(z)*1.2,z*2.25+.2),1.65,.7,b.angle||0);},'#ecd0b7','#bf9279',.3);
    art+=draw(b=>smooth([at(b,5,-2),at(b,12,-3),at(b,19,-2)]),'none','#c18c73',.8);
  }
  if(o.weight||o.hammer){
    const ends=(b,side,l)=>{const c=at(b,22,1),ang=o.hammer?(-1.6+(b.turn||0)*.9):(-1.15+(b.angle||0)*.5);return add(c,[Math.cos(ang)*side*l,Math.sin(ang)*side*l]);};
    art+=draw(b=>path([ends(b,-1,12),ends(b,1,o.hammer?31:14)]),'none',steelDark,o.hammer?3:3.5);
    if(o.hammer)art+=draw(b=>{const p=ends(b,1,29);return path([add(p,[-7.4,-.5]),add(p,[7.4,.5])]);},'none',steelDark,6.1);
    else for(const side of [-1,1])art+=draw(b=>ellipse(ends(b,side,12),6.4,3.8,.15+(b.angle||0)),steelDark,ink,.7);
    art+=draw(b=>ellipse(at(b,22,1),3.5,3.3),skinLight,ink,.6);
  }
  if(o.assist)art+=draw(b=>{const q=at(b,36,1);return `M188 79Q180 77 174 80L${point(add(q,[1,-4]))}Q${point(add(q,[-3,-3]))} ${point(add(q,[0,0]))}L173 91Q179 97 188 96Z`;},'#dca280',ink,.85);
  return art;
}
function handFront(draw,o){
  let art='<path d="M105 132l4-32q5-15 16-12l6 12-4 32z" fill="#d79976" stroke="#292b2b" stroke-width="1"/><path d="M104 128h24v7h-25z" fill="#a32d45"/>';
  const roots=[[104,92],[110,82],[117,78],[124,79],[131,83]], length=[13,19,22,20,16], angles=[-1.04,-.22,-.03,.12,.30];
  function joints(b,i){const r=roots[i],s=b.spread||0,c=b.curl||0,h=b.hook||0;const ang=angles[i]+s*(i-2)*.22-(i===0?s*.2:0);const l=length[i];const dir=(a,k)=>[Math.sin(a)*k,-Math.cos(a)*k]; const a=add(r,dir(ang,l*(.62-c*.22)));const q=add(a,dir(ang+((i<2)?1:-1)*c*1.65,l*(.39-c*.06)));const z=add(q,dir(ang+((i<2)?1:-1)*(c*2.28+h*1.3),l*(.25+c*.02)));return [r,a,q,z];}
  const palm=(b)=>{const q=b.curl||0;return `M104 99Q98 91 103 84Q107 75 116 74Q126 72 133 81Q139 88 133 100L127 110Q117 ${111+q*2} 107 104Z`;};
  art+=draw(palm,skinLight,ink,1);if(o.ball)art+=draw(b=>ellipse([119,86],11-(b.curl||0)*2,10+(b.curl||0)*.5),'#779c8d',steelDark,.8);
  for(let i=4;i>=0;i--){const w= i===0?3.65:3.1;for(let j=0;j<3;j++){art+=draw(b=>{const pts=joints(b,i);return limb(pts[j],pts[j+1],w-j*.53,w-(j+1)*.52,.01);},i===4?'#d8a184':skinLight,ink,.56);}art+=draw(b=>{const p=joints(b,i).at(-1);return ellipse(p,1.4,.8);},'#eac4aa');}
  art+=draw(b=>smooth([[110,95],[113,90],[121,91],[127,87]]),'none','#b88068',.85);
  if(o.band)art+=draw(b=>{const end=[0,1,2,3,4].map(i=>joints(b,i)[2]);return smooth([...end,end[0],end[1]]);},'none','#578a7f',2.3);
  return art;
}
function roller(draw){
  let out='<path d="M47 64l36 9 19-4 2 10-23 8-34-3zM191 65l-34 7-19-3-2 9 25 8 30-4z" fill="#e3ad87" stroke="#292b2b" stroke-width="1"/><path d="M45 62l10 1-3 22-8 1zm149 1-10 1 3 22 8-1z" fill="#a32d45"/>';
  out+=draw(b=>path([[95,76],[144,76]]),'none',steelDark,7);
  out+=draw(b=>path([[119,77],[119,116-(b.wind||0)*24]]),'none','#8a7760',1.6);
  out+=draw(b=>ellipse([119,118-(b.wind||0)*24],7,3.8),steelDark,ink,.7);
  for(const sign of [-1,1])out+=draw(b=>{const x=120+sign*16,y=76+sign*(b.turn||0)*2.4;return ellipse([x,y],6.2,4.3,sign*(b.turn||0)*.5);},skinLight,ink,.8);
  out+=draw(b=>{const k=b.wind||0;return smooth([[113,74],[116,73-k*2],[119,80+k*1.5],[122,71-k*2],[126,78]]);},'none','#cead7b',1.3);return out;
}
export function renderDetail(o,animated){
  const stages=animated?o.stages:[o.stages[o.hero??(o.stages.length>2?o.stages.length-1:1)]];
  const draw=animator(stages,animated,o.duration||3.5);
  const art=o.view==='foot-side'?footSide(draw,o):o.view==='foot-top'?footTop(draw,o):o.view==='hand-side'?handSide(draw,o):o.view==='hand-front'?handFront(draw,o):roller(draw);
  const vb=o.view==='foot-top'?'42 24 151 113':o.view==='hand-front'?'62 29 119 111':o.view==='foot-side'?'41 37 156 97':'31 35 178 100';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" overflow="hidden" aria-label="${attr(o.title)}" focusable="false"><title>${safeLabel(o.title)}</title><rect width="240" height="154" fill="#f7f2e8"/><g stroke-linecap="round" stroke-linejoin="round">${art}</g></svg>`;
}
