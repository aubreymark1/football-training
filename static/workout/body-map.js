/* Each set contributes once per involved ability. A primary muscle contributes
   one group to the colour scale and a supporting muscle contributes half. */
export function attachBodyMap(root) {
  const ability=root.querySelector('[data-ability]'), region=root.querySelector('[data-region]');
  const tally=root.querySelector('[data-tally]'), breakdown=root.querySelector('[data-breakdown]');
  const zones=Array.from(root.querySelectorAll('.body-zone'));
  const parts=Array.from(region.options,option=>option.value);
  const abilities=Array.from(ability.options).filter(option=>option.value);
  let rows=[], selected=null, selectedByPlayer=false;
  function entries(part, filter){
    const result={primary:0,support:0,abilities:{}};
    for(const row of rows){
      const role=row.parts?.[part];
      if(!row.sets || !role || (filter && !row.focus.includes(filter)))continue;
      if(role===2)result.primary+=row.sets;else result.support+=row.sets;
      for(const key of row.focus)result.abilities[key]=(result.abilities[key]||0)+row.sets;
    }
    return result;
  }
  function draw(preferActive=false){
    const data=Object.fromEntries(parts.map(part=>[part,entries(part,ability.value)]));
    const weight=part=>data[part].primary+data[part].support/2;
    if(!selected || (preferActive && !selectedByPlayer && !weight(selected))){
      selected=parts.reduce((best,part)=>weight(part)>weight(best)?part:best,parts[0]);
    }
    region.value=selected;
    const tabTarget=zones.find(z=>z.dataset.part===selected);
    for(const z of zones){
      const part=z.dataset.part, amount=weight(part), level=amount===0?0:amount<2?1:amount<4?2:amount<7?3:4;
      z.dataset.level=level;z.setAttribute('aria-pressed',String(part===selected));
      z.setAttribute('tabindex',z===tabTarget?'0':'-1');
    }
    const stats=data[selected];
    tally.textContent='主练 '+stats.primary+' 组 · 辅助 '+stats.support+' 组';
    breakdown.replaceChildren();
    for(const option of abilities){
      const count=stats.abilities[option.value];
      if(!count || (ability.value && ability.value!==option.value))continue;
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=option.textContent;dd.textContent=count+' 组';breakdown.append(dt,dd);
    }
  }
  function choose(part){selectedByPlayer=true;selected=part;draw();}
  for(const z of zones){
    z.setAttribute('role','button');
    z.addEventListener('click',()=>choose(z.dataset.part));
    z.addEventListener('keydown',e=>{
      if(['Enter',' '].includes(e.key)){e.preventDefault();choose(z.dataset.part);return;}
      const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
      if(!step)return;
      e.preventDefault();choose(parts[(parts.indexOf(z.dataset.part)+step+parts.length)%parts.length]);
      root.querySelector('.body-zone[tabindex="0"]').focus();
    });
  }
  ability.onchange=()=>draw(true);
  region.onchange=()=>choose(region.value);
  return {update(next){rows=next;draw(true);}};
}

for(const script of document.querySelectorAll('script[data-log-body]')){
  const root=script.parentElement.querySelector('[data-body-map]');
  if(root)attachBodyMap(root).update(JSON.parse(script.textContent));
}
