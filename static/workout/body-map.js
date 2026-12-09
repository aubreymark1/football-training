export function attachBodyMap(root, onBrowse) {
  const groups=JSON.parse(root.dataset.muscles), regions=JSON.parse(root.dataset.regions);
  const parts=JSON.parse(root.dataset.partLabels);
  const abilities=Array.from(root.querySelectorAll('[data-ability]'));
  const menu=root.querySelector('[data-muscle-list]'), list=root.querySelector('[data-movements]');
  const browse=root.querySelector('[data-browse-part]'), field=root.querySelector('[data-pitch-role]');
  let rows=[], ability='', selected='', pinned=false;

  function select(key) {selected=key;pinned=true;draw();}
  for (const [key,group] of Object.entries(groups)) {
    const button=document.createElement('button');button.type='button';button.dataset.muscle=key;
    button.textContent=group.label;button.onclick=()=>select(key);menu.append(button);
  }
  function draw() {
    const stats={};
    for (const row of rows) {
      if (!row.sets || (ability && !row.focus.includes(ability))) continue;
      const muscles=row.muscles || Object.fromEntries(Object.entries(row.parts).map(([k,v])=>[regions[k],v]));
      for (const [key,role] of Object.entries(muscles)) {
        if (!groups[key]) continue;
        const s=stats[key] ??= {primary:0,support:0,rows:[]};
        s[role===2?'primary':'support']+=row.sets;s.rows.push({row,role});
      }
    }
    if (!pinned) selected=Object.keys(stats).sort((a,b)=>stats[b].primary-stats[a].primary || stats[b].support-stats[a].support)[0] || '';
    for (const figure of root.querySelectorAll('[data-figure]')) {
      const zones=Array.from(figure.querySelectorAll('.body-zone'));
      const focus=zones.find(z=>z.dataset.muscle===selected) || zones[0];
      for (const zone of zones) {
        const key=zone.dataset.muscle, s=stats[key];
        zone.dataset.role=s?.primary?'primary':s?.support?'support':'none';
        zone.setAttribute('role','button');zone.setAttribute('aria-pressed',String(key===selected));
        zone.setAttribute('aria-label',groups[key].label+'，主练 '+(s?.primary||0)+' 组，辅助 '+(s?.support||0)+' 组');
        zone.setAttribute('tabindex',zone===focus?'0':'-1');
      }
    }
    for (const b of abilities) b.setAttribute('aria-pressed',String(ability===b.dataset.ability));
    for (const b of menu.children) {
      b.setAttribute('aria-pressed',String(b.dataset.muscle===selected));
      b.dataset.trained=String(!!stats[b.dataset.muscle]);
    }
    const group=groups[selected], s=stats[selected];
    root.querySelector('[data-region-label]').textContent=group?.label || '肌群';
    root.querySelector('[data-tally]').textContent=group?'主练 '+(s?.primary||0)+' 组 · 辅助 '+(s?.support||0)+' 组':
      rows.length?'当前没有对应的肌群记录。':'添加动作后查看训练部位。';
    list.replaceChildren();
    for (const {row,role} of s?.rows || []) {
      const li=document.createElement('li'), name=document.createElement('span'), value=document.createElement('span');
      name.textContent=row.name;value.textContent=(role===2?'主练 ':'辅助 ')+(row.sides?'左 '+row.sides.left+' / 右 '+row.sides.right+' 组':row.sets+' 组');
      li.append(name,value);list.append(li);
    }
    field.hidden=!group?.football;field.textContent=group?.football?'场上作用 · '+group.football:'';
    if (browse) {browse.hidden=!group || !onBrowse;browse.textContent=group?'查看'+parts[group.part]+'动作':'';}
  }
  for (const b of abilities) b.onclick=()=>{ability=b.dataset.ability;pinned=false;draw();};
  if(browse)browse.onclick=()=>onBrowse?.(groups[selected].part);
  root.querySelector('.body-canvas').onclick=event=>{const z=event.target.closest('.body-zone');if(z)select(z.dataset.muscle);};
  root.addEventListener('keydown',event=>{
    const z=event.target.closest('.body-zone');if(!z)return;
    if(['Enter',' '].includes(event.key)){event.preventDefault();select(z.dataset.muscle);return;}
    const direction={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[event.key];if(!direction)return;
    event.preventDefault();
    const zones=Array.from(z.closest('figure').querySelectorAll('.body-zone'));
    const next=zones[(zones.indexOf(z)+direction+zones.length)%zones.length];select(next.dataset.muscle);next.focus();
  });
  for (const img of root.querySelectorAll('.pose-art img')) {
    fetch(img.src).then(r=>{if(!r.ok)throw Error();return r.text();}).then(source=>{
      const svg=new DOMParser().parseFromString(source,'image/svg+xml').documentElement;
      if(svg.localName==='svg'){img.replaceWith(document.importNode(svg,true));draw();}
    }).catch(()=>{});
  }
  draw();
  return {update(next){rows=next;draw();}};
}
for(const script of document.querySelectorAll('script[data-log-body]')){
  const root=script.parentElement.querySelector('[data-body-map]');
  if(root)attachBodyMap(root).update(JSON.parse(script.textContent));
}
