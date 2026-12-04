import {$, el, catalog, moves, defaults, spec, units, prescription, familyOf, searchRanker} from './moves.js';
import {sideSummary} from './set-sides.js';
import {thumbnail} from './move-media.js';

const groupLabels = {strength:'力量训练', ball:'有球技术', field:'无球体能', hybrid:'场上配合', outdoor:'户外运动', mobility:'热身与活动度'};
const common = ['squat','pull-up','machine-assisted-pull-up','push-up','wall-pass','acceleration'];
const PAGE_SIZE = 32;

function button(text, className, onClick) {
  const element = el('button',text,className);
  element.type = 'button';
  element.onclick = onClick;
  return element;
}

export function setupLibrary({planItems, commit, showInfo, goToPlan}) {
  const search = $('exercise-search'), list = $('library-list'), choices = $('library-choices');
  const filterPanel = $('library-filters'), more = $('library-more');
  const footer = $('back-to-plan'), review = $('review-picks'), status = $('library-status');
  const pending = [], filters = {equipment:'',part:''};
  let group = '', family = '', reviewing = false, results = [], shown = 0, suggestedTitle = '';
  const ordered = [...familyOf.keys()].map(id=>moves[id]);

  function setFilterPanel(open) {
    filterPanel.hidden = !open;
    $('toggle-filters').setAttribute('aria-expanded',String(open));
  }
  $('toggle-filters').onclick = () => setFilterPanel(filterPanel.hidden);
  $('close-filters').onclick = () => { setFilterPanel(false); $('toggle-filters').focus(); };

  function setFilter(key,value) {
    filters[key] = value;
    for (const b of $(key+'-filter').querySelectorAll('button')) {
      b.setAttribute('aria-pressed',String(b.dataset.value===value));
    }
  }
  for (const key of Object.keys(filters)) {
    $(key+'-filter').onclick = event => {
      const b = event.target.closest('button[data-value]');
      if (b) { setFilter(key,b.dataset.value); render(); }
    };
  }
  function renderFilters() {
    const tags = $('active-filters');
    tags.replaceChildren();
    for (const [key,value] of Object.entries(filters)) {
      if (!value) continue;
      const label = key==='part' ? catalog.bodyParts[value] : catalog.equipment[value].label;
      const remove = button(label+' ×','filter-tag',()=>{
        setFilter(key,''); render(); $('toggle-filters').focus();
      });
      remove.setAttribute('aria-label','清除筛选：'+label);
      tags.append(remove);
    }
    $('toggle-filters').textContent = tags.childElementCount ? '筛选（'+tags.childElementCount+'）' : '筛选';
  }
  function navigate(nextGroup='',nextFamily='') {
    group = nextGroup; family = nextFamily; reviewing = false; search.value = '';
    render(); focusHeading();
  }
  function focusHeading() {
    $('library-heading').focus({preventScroll:true});
    $('library-path').scrollIntoView({block:'nearest'});
  }
  function renderPath(query) {
    const path = $('library-path');
    path.replaceChildren();
    if (reviewing) {
      path.append(button('继续选动作','text-action',()=>{ reviewing=false; render(); focusHeading(); }));
      return;
    }
    if (query || group) {
      path.append(button('全部类型','text-action',()=>navigate()));
      if (!query && family) {
        const divider=el('span','/'); divider.setAttribute('aria-hidden','true');
        path.append(divider,button(groupLabels[group],'text-action',()=>navigate(group)));
      }
    }
  }
  function selectedCount(id) { return pending.filter(row=>row.id===id).length; }
  function updateFooter() {
    review.hidden = !pending.length || reviewing;
    review.textContent = '查看已选（'+pending.length+'）';
    footer.textContent = pending.length ? '加入计划（'+pending.length+'）' : '返回计划';
  }
  function updateSelection(id) {
    const count = selectedCount(id);
    for (const select of list.querySelectorAll('button[data-pick]')) {
      if (select.dataset.pick !== id) continue;
      select.setAttribute('aria-pressed',String(count>0));
      select.setAttribute('aria-label',(count?'取消选择':'选择')+moves[id].name);
      select.querySelector('.pick-mark').textContent = count?'✓':'';
    }
    updateFooter();
  }
  function stage(rows,title='') {
    if (planItems().length + pending.length + rows.length > 40) {
      status.textContent = '每次计划最多 40 个动作，已选 '+pending.length+' 个。';
      return false;
    }
    suggestedTitle=pending.length?'':title;
    pending.push(...rows); status.textContent=''; updateFooter(); return true;
  }
  function toggle(id) {
    const index = pending.findIndex(row=>row.id===id);
    if (index<0) {
      if (!stage([defaults(id)])) return false;
    } else {
      pending.splice(index,1); suggestedTitle=''; status.textContent='';
    }
    updateSelection(id); return true;
  }

  function createRow(row, selectedIndex=null) {
    const info = spec(row), line = el('div',undefined,'catalog-line');
    const inReview = selectedIndex!==null;
    const select = button('', 'catalog-item', ()=>{
      if (inReview) {
        pending.splice(selectedIndex,1); suggestedTitle=''; status.textContent='';
        if (!pending.length) reviewing=false;
        render(); (list.querySelectorAll('.catalog-item')[Math.max(0,selectedIndex-1)] || $('library-heading')).focus();
      } else toggle(row.id);
    });
    const mark = el('span',inReview?'−':selectedCount(row.id)?'✓':'','pick-mark');
    mark.setAttribute('aria-hidden','true');
    if (inReview) {
      select.setAttribute('aria-label','移除已选：'+info.name);
    } else {
      select.dataset.pick = row.id;
      select.setAttribute('aria-label',(selectedCount(row.id)?'取消选择':'选择')+info.name);
      select.setAttribute('aria-pressed',String(selectedCount(row.id)>0));
    }
    select.append(mark);
    const thumb = thumbnail(row.id);
    if (thumb) select.append(thumb);
    const words = el('span'), planned = planItems().filter(item=>item.id===row.id).length;
    const detail = inReview ? prescription(row) : (info.gear+' · '+sideSummary(row)+' × '+row.target+units[info.unit]+(info.sideMode==='alternating'?' · 交替合计':''));
    words.append(el('strong',info.name),el('small',detail+(planned && row.id!=='custom'?' · 计划中已有 '+planned+' 项':'')));
    select.append(words); line.append(select);
    if (row.id!=='custom') {
      const details = button('图解','move-detail',()=>showInfo(row,!inReview));
      details.setAttribute('aria-label',info.name+' 图解与要领'); line.append(details);
    }
    return line;
  }
  function appendPage() {
    const end = Math.min(shown+PAGE_SIZE,results.length), fragment = document.createDocumentFragment();
    const groupResults=!search.value.trim() && !family;
    for (let index=shown; index<end; index++) {
      const move=results[index], familyName=familyOf.get(move.id);
      if (groupResults && familyOf.get(results[index-1]?.id)!==familyName) {
        fragment.append(el('h3',groupLabels[move.group]+' · '+familyName,'catalog-group'));
      }
      fragment.append(createRow(defaults(move.id)));
    }
    list.append(fragment); shown=end; more.hidden=shown>=results.length;
  }
  more.onclick = () => {
    const previous=shown; appendPage();
    list.querySelectorAll('.catalog-item')[previous]?.focus();
  };
  function categoryCard(label, sample, count, action) {
    const card = button('','category-card',action);
    const text = el('span'); text.append(el('strong',label),el('small',sample));
    const number = el('span',String(count),'category-count');
    number.setAttribute('aria-label',count+' 个动作'); card.append(text,number); return card;
  }
  function summary(title, count='') {
    $('library-heading').textContent=title; $('library-count').textContent=count;
  }
  function render() {
    const query=search.value.trim();
    const {part,equipment}=filters;
    list.replaceChildren(); choices.replaceChildren();
    $('library-common').hidden=true; more.hidden=true; results=[]; shown=0;
    search.closest('.library-toolbar').hidden=reviewing;
    if (reviewing) setFilterPanel(false);
    $('active-filters').hidden=reviewing;
    renderPath(query); renderFilters(); updateFooter();
    if (reviewing) {
      summary('已选动作',pending.length+' 项');
      list.append(...pending.map((row,i)=>createRow(row,i))); return;
    }
    if (!query && !family && !part && !equipment) {
      if (group) {
        const families=catalog.families[group];
        summary(groupLabels[group],Object.keys(families).length+' 类');
        for (const [name,ids] of Object.entries(families)) {
          choices.append(categoryCard(name,ids.slice(0,2).map(id=>moves[id].name).join(' · '),ids.length,()=>navigate(group,name)));
        }
      } else {
        summary('按训练类型浏览');
        for (const [key,families] of Object.entries(catalog.families)) {
          choices.append(categoryCard(groupLabels[key],Object.keys(families).slice(0,2).join(' · '),
            Object.values(families).flat().length,()=>navigate(key)));
        }
        $('library-common').hidden=false;
        list.append(...common.map(id=>createRow(defaults(id))));
      }
      return;
    }
    const pool=ordered.filter(move=>(query || ((!group || group===move.group) && (!family || family===familyOf.get(move.id))))
      && (!part || move.parts[part]) && (!equipment || move.equipment.includes(equipment)));
    if (query) {
      const rank=searchRanker(query);
      results=pool.map(move=>({move,rank:rank(move)})).filter(item=>Number.isFinite(item.rank))
        .sort((a,b)=>a.rank-b.rank).map(item=>item.move);
    } else results=pool;
    summary(query?'搜索结果':family || groupLabels[group] || '筛选结果',results.length+' 个动作');
    if (results.length) appendPage();
    else {
      const empty=el('div',undefined,'library-empty');
      empty.append(el('p','没有匹配动作'),button('清除搜索和筛选','text-action',()=>{
        for (const key of Object.keys(filters)) setFilter(key,'');
        navigate();
      })); list.append(empty);
    }
  }
  search.oninput=()=>{ status.textContent=''; render(); };
  review.onclick=()=>{ reviewing=!reviewing; status.textContent=''; render(); focusHeading(); };
  footer.onclick=()=>{
    if (pending.length && !commit(pending,suggestedTitle)) return;
    pending.length=0; suggestedTitle=''; reviewing=false; status.textContent=''; updateFooter(); goToPlan();
  };
  function browsePart(value) {
    setFilter('part',value); setFilter('equipment',''); group=''; family=''; reviewing=false; search.value='';
  }
  return {render, browsePart, selectedCount, stage, toggle, get size(){ return pending.length; }};
}
