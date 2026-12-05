import {boards, names} from './field-data.js';
import {drawSpecial, specialIds} from './field-figures.js';

const C={ink:'#263933',paper:'#f5f3eb',white:'#fcfaf0',line:'#9daea0', faint:'#d3dbcf',grass:'#dfe7da',red:'#a33b48',redLight:'#c47d79',warm:'#d1ab8c',short:'#344641',kit:'#a33b48',green:'#708875',blue:'#526c77'};
const round=x=>Math.round(x*100)/100;
const fmt=p=>p.map(round).join(' ');
const esc=s=>String(s).replace(/[<>&"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'})[c]);
const path=(d,stroke=C.ink,w=2,fill='none',extra='')=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" ${extra}/>`;
const circle=(x,y,r,fill,stroke='none',sw=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const ellipse=(x,y,rx,ry,fill,opacity=1)=>`<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" opacity="${opacity}"/>`;
const line=(x,y,X,Y,c=C.line,w=1.7,more='')=>path(`M${x} ${y}L${X} ${Y}`,c,w,'none',more);
const rect=(x,y,w,h,fill,stroke='none',sw=1,rx=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" rx="${rx}"/>`;
const group=(inside,tr='',ex='')=>`<g${tr?' transform="'+tr+'"':''} ${ex}>${inside}</g>`;
const place=(x,y,into,s=1,a=0)=>group(into,`translate(${x} ${y}) rotate(${a}) scale(${s})`);
const keyTimes=frames=>frames.map(f=> +(f[0]/100).toFixed(4)).join(';');
// Each instruction has a short hold on both ends. Poses and ball stay on one timeline.
function close(frames){const a=frames.slice();if(!a.length)return a;if(a[0][0]>0)a.unshift([0,...a[0].slice(1)]);if(a.at(-1)[0]<100)a.push([100,...a.at(-1).slice(1)]);return a;}
function animate(attr,values,times,dur,transform=''){
 if(values.every(v=>v===values[0]))return '';
 const tag=transform?'animateTransform':'animate';return `<${tag} attributeName="${attr}"${transform?' type="'+transform+'"':''} values="${values.join(';')}" keyTimes="${times}" dur="${dur}s" calcMode="linear" repeatCount="indefinite"/>`;
}
function moving(art,frames,animated,dur,staticAt=0){
 const f=close(frames); const used=animated?f[0]:sample(f,staticAt);const body=animated?animate('transform',f.map(q=>fmt(q.slice(1,3))),keyTimes(f),dur,'translate'):'';
 let ink=art;if(f[0].length>3){const r=animated?animate('transform',f.map(q=>String(q[3])),keyTimes(f),dur,'rotate'):'';ink=group(r+ink,`rotate(${used[3]})`);}
 return group(body+ink,`translate(${fmt(used.slice(1,3))})`);
}
function sample(frames,t){if(t<=frames[0][0])return frames[0];for(let i=1;i<frames.length;i++){let a=frames[i-1],b=frames[i];if(t<=b[0]){let p=(t-a[0])/(b[0]-a[0]);return [t,...a.slice(1).map((x,j)=>round(x+(b[j+1]-x)*p))];}}return frames.at(-1);}
function ball(s=1,animated=false,dur=3){
 const hex=path('M-3.4 -1.3L-.6 -4.8L3.6 -3.6L4.7 .4L1 3.1L-2.9 1.8Z','none',0,C.ink)+path('M-7 -4L-4.3 -3.6M5 .6L8 2M1 3L.3 7M-5.5 4.6L-3.4 2M2 -7.7L1 -5',C.ink,1.1);
 return group(circle(0,0,8.8,C.white,C.ink,1.7)+group((animated?`<animateTransform attributeName="transform" type="rotate" from="0 0 0" to="360 0 0" dur="${dur}s" repeatCount="indefinite"/>`:'')+hex),`scale(${s})`);
}
function athlete(angle=0,role='lead',scale=1.16,animated=false){
 const kit=({lead:C.red,mate:C.ink,def:'#e5e8d9',keeper:'#708872',neutral:'#b28752'})[role]||C.red;
 const sleeves=role==='def'?C.green:'#f3e6cf'; const limb=path('M-5 5q-3 8 -2 14h-3',C.ink,4.5)+path('M5 5q4 4 5 10l-1 2',C.ink,4.4);
 const legs=group((animated?'<animateTransform attributeName="transform" type="rotate" values="-9 0 5;12 0 5;-9 0 5" dur=".56s" repeatCount="indefinite"/>':'')+limb);
 const arms=path('M-8 -2Q-16 -3 -17 4L-14 9L-11 8L-12 4L-7 3M9 -2Q16 -1 17 4L16 9L12 9L12 5L7 3',C.ink,1.2,C.warm);
 const top=path('M-12 -4L-7 -7Q0 -9 8 -7L14 -3L16 1L11 5L8 3L8 11Q0 15 -8 11L-8 3L-11 5L-15 2Z',C.ink,1.35,kit)+path('M-11 -3L-13 1M10 -3L13 1',sleeves,1.7)+path('M-5 8l5 1.3 5-1.3',sleeves,1,'none','opacity=".85"');
 const head=circle(0,-4.8,6.1,C.warm,C.ink,1.2)+path('M-5 -8Q-2 -13 3 -10.6Q7 -9 6 -4.7Q2 -7.8 -3.8 -5Z','none',0,C.ink);
 const glove=role==='keeper'?path('M-17 6l-1.5 4 4.5 2.1 3-2.3-.4-3.2ZM12.5 6.5l-.6 4.4 4.6 1.3L19 8Z',C.ink,1,C.white):'';
 return group(legs+arms+top+head+glove,`rotate(${angle}) scale(${round(scale)})`);
}
function cone(x,y,s=1){return place(x,y,path('M-9 2Q-9 5 0 5.8Q11 5 10 2L4 -2H-4Z',C.ink,1.35,'#b47e5a')+path('M-5.6 .7L-1.5 -8.8Q0 -10 2 -8.8L5.6 1Q0 3.2 -5.6 .7Z',C.ink,1.2,'#d6a27e')+path('M-3 -3.2L3 -3.1',C.white,1.3),s);}
function goal(x,y,s=1,a=0){return place(x,y,path('M-40 1L-34 -13H34L40 1Z',C.ink,1.5,'#dce0d2')+path('M-31 -3l4-8m9 8 2-8m10 8v-8m12 8v-8m13 8-2-8m12 8-3-8M-33 -6H33',C.line,1.1)+path('M-39 2V-1H39v3',C.ink,3.2),s,a);}
function ground(y=234){return path(`M36 ${y}H444`,C.line,1.6)+path(`M64 ${y+5}h47m218 0h53`,'#bcc9bb',1);}
function scenery(row){const [t,...v]=row;const [x,y,w,h]=v;
 switch(t){
  case 'area':return path('M30 31H450M102 31V116H378V31M171 31V74H309V31M205 116Q240 150 275 116',C.line,1.65)+goal(240,31,.94);
  case 'right':return path('M430 21V269M430 51H342V235H430M430 103H395V182H430M342 115Q311 143 342 173',C.line,1.6)+goal(430,145,.85,90);
  case 'lines':return path('M28 37H452M28 251H452M49 37V251M431 37V251',C.line,1.65)+line(238,39,238,250,'#c1cabb',1);
  case 'court':{let [x=64,y=45,w=352,h=194]=v;return rect(x,y,w,h,'none',C.line,1.4)+[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(([a,b])=>circle(a,b,3.3,C.paper,C.line,1.1)).join('');}
  case 'rule':return path(x,C.line,1.5);
  case 'line':return line(...v);
  case 'goal':return goal(...v);
  case 'ball':return place(x,y,ball(1.35));
  case 'cone':return cone(...v);
  case 'gate':return cone(...v[0],v[2]||1)+cone(...v[1],v[2]||1);
  case 'zone':return rect(x,y,w,h,'#dce5d9',C.line,1.25,1);
  case 'rect':return rect(...v.map(a=>a==='url(#zone)'?'#dce5d9':a));
  case 'disc':return circle(x,y,(w||1)*4.9,'#c6a582',C.ink,1.15)+circle(x,y,(w||1)*1.7,C.paper);
  case 'ring':return circle(x,y,w||13,'#e2e9de',C.line,1.15)+circle(x,y,(w||13)*.25,'#b6c8b9');
  case 'mark':return path(`M${x-5} ${y}h10M${x} ${y-5}v10`,C.line,1.3);
  case 'dash':return path(x,C.line,1.5,'none','stroke-dasharray="4 5"');
  case 'pole':return place(x,y,ellipse(0,1,8,2.6,'#a4ab96')+path('M0 0v-28',C.ink,3.3)+path('M0 -23v-9',C.red,3.7));
  case 'linebar':return w===0?line(x,y,x,y+64,C.green,3.1):line(x-w/2,y+9,x+w/2,y-9,C.green,3.1);
  case 'wall':return rect(x,y,w,h,'#bac7b9',C.ink,1.25,1)+line(x+2,y+h-1,x+w-2,y+h-1,C.ink,2);
  case 'footprint':return place(x,y,path('M-4 -1Q-8 -13 -2 -17Q8 -20 8 -10L4 -2Q1 4 -4 -1ZM-3 4Q3 2 4 7L3 12Q-3 16 -4 11Z','none',0,v[5]?C.red:'#65796b'),w||1,h||0);
  case 'cleat':return place(x,y,ellipse(0,0,4.1,9,'#c2cec2'),w||1,h||0);
  case 'label':return `<text x="${x}" y="${y}" font-size="${h||13}" font-family="system-ui, sans-serif" text-anchor="middle" fill="${v[4]||C.green}">${esc(w)}</text>`;
  case 'raw':return x.replaceAll('url(#zone)','#dee6d9').replace(/marker-end="[^"]+"/g,'');
  default:return '';
 }
}
function trace(id,d,kind,animated){
 const running=['run','move','guide','option'].includes(kind),col=running?C.green:C.red;
 const dash=kind==='loft'?'10 5 2 5':running?'5 6':kind==='carry'?'4 3':'';
 let trace=path(d,col,kind==='option'?1.5:2.5,'none',`opacity="${kind==='option'?.46:(animated?.59:.82)}"${dash?' stroke-dasharray="'+dash+'"':''} marker-end="url(#${id}-${running?'r':'b'})"`);
 return trace;
}
// Left and right contacts are individually timed for agility-ladder drills.
const footDrills={
 'alternating-sole-taps':[[0,237,137,259,174],[25,211,174,237,137],[50,237,137,259,174],[75,211,174,237,137],[100,237,137,259,174]],
 'ladder-in-out':[[4,88,111,85,190],[12,116,135,85,190],[19,116,135,127,158],[27,160,99,127,158],[34,160,99,170,200],[42,198,134,170,200],[49,198,134,205,160],[57,233,100,205,160],[64,233,100,241,199],[72,273,135,241,199],[79,273,135,286,158],[87,320,101,286,158],[93,320,101,329,196]],
 'ladder-icky-shuffle':[[4,87,100,74,106],[12,110,136,74,106],[20,110,136,121,165],[28,139,198,121,165],[36,139,198,163,160],[44,177,138,163,160],[51,177,138,197,102],[59,221,136,197,102],[66,221,136,239,161],[74,253,196,239,161],[82,253,196,282,159],[89,301,138,282,159],[94,301,138,315,102]],
 'flat-wicket-run':[[4,74,139,55,155],[18,124,138,69,156],[35,140,126,179,154],[52,233,139,187,166],[69,246,128,295,154],[86,351,138,307,165],[94,369,129,410,154]]
};
function stepShoes(id,animated,dur){const f=footDrills[id];const art=dark=>group(path('M-5 9Q-9-1-8-11Q-8-21-2-22Q4-23 7-16Q10-8 7 1L4 12Q-1 17-5 9Z',C.ink,1.45,dark?C.ink:'#e7e6d4')+path('M-4 -13l7 3m-8 2 8 3m-7 2 6 2',dark?C.white:C.ink,1.35),'rotate(82) scale(.82)');let out='';for(const j of [1,3]){const ff=f.map(q=>[q[0],q[j],q[j+1]]);if(!animated){const [x,y]=ff[Math.min(ff.length-1,Math.floor(ff.length*.65))].slice(1);out+=group(place(x,y,art(j===3)),'','opacity=".19"');}out+=moving(art(j===3),ff,animated,dur,42);}return out;}

function board(id,scene,animated,key){const [geometry,people,routes,motion,origin]=scene,dur=4.9;
 const marks=['r','b'].map((t,i)=>`<marker id="${key}-${t}" viewBox="0 0 10 10" markerWidth="3.2" markerHeight="3.2" refX="8.5" refY="5" orient="auto"><path d="M0 .9L9.4 5L0 9.1L2.3 5Z" fill="${i?C.red:C.green}"/></marker>`).join('');
 let output=`<defs>${marks}</defs>`+geometry.map(scenery).join('')+routes.filter(r=>r[1]!=='guide').map(r=>trace(key,r[0],r[1],animated)).join('');
 if(footDrills[id])return output+stepShoes(id,animated,dur);
 people.forEach(([x,y,orientation=0,role='lead',s=1.16],i)=>{
  const mf=motion[i];const art=athlete(orientation,role,s,!!mf&&animated);if(!mf){output+=place(x,y,art);return;}
  const ff=mf.slice();if(ff[0][0]>1&&Math.hypot(ff[0][1]-x,ff[0][2]-y)>2)ff.unshift([0,x,y]);output+=moving(art,ff,animated,dur,5);
 });
 const bf=motion.b||(origin.length?[[0,...origin]]:null);
 if(bf){const glyph=ball(1.08,animated&&bf.length>1,1.27);output+=moving(glyph,bf,animated,dur,8);}
 return output;
}
const toolkit={C,round,fmt,path,circle,ellipse,line,rect,group,place,close,keyTimes,animate,moving,sample,ball,athlete,cone,goal,ground,esc};
const known=new Set([...Object.keys(boards),...specialIds]);
export const fieldIds=Object.freeze(Object.keys(names).filter(k=>known.has(k)));
/** Standalone SVG. Static previews contain no SMIL and require no browser APIs. */
export function fieldMotion(id,animated=false){if(!known.has(id))return '';const key='fld-'+id;const ink=boards[id]?board(id,boards[id],!!animated,key):drawSpecial(id,!!animated,toolkit);return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 288" role="img" aria-label="${esc(names[id])}" preserveAspectRatio="xMidYMid meet"><title>${esc(names[id])}</title><rect width="480" height="288" fill="${C.paper}"/><g stroke-linecap="round" stroke-linejoin="round">${ink}</g></svg>`;}
