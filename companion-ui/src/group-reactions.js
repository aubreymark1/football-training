const stickerPack=__STICKER_PACK__;
const illustratedStickers=[...stickerPack.actor,...stickerPack.terrace];
const stickerIndex=new Map();
for(const section of ['actor','terrace']) {
  stickerPack[section].forEach(([key,name],index)=>stickerIndex.set(key,{section,name,index}));
}
const reactionOrder=[...stickerIndex.keys(),...Object.keys(stickerPack.emoji)];
const stickerName=key=>stickerIndex.get(key)?.name || stickerPack.emoji[key] || key;

function stickerArt(key) {
  const art=document.createElement('span'),data=stickerIndex.get(key);
  art.setAttribute('aria-hidden','true');
  if(data) {
    art.className='sticker-art art-'+data.section;
    art.style.backgroundPosition=(data.index%4*100/3)+'% '+(Math.floor(data.index/4)*100/3)+'%';
  } else {art.className='sticker-art art-emoji';art.textContent=key;}
  return art;
}
function makePostedSticker(key,caption,standalone) {
  const sticker=document.createElement('div');
  sticker.className='posted-sticker';sticker.dataset.sticker=key;
  sticker.setAttribute('aria-label','表情包「'+stickerName(key)+'」');sticker.setAttribute('role','img');
  if(stickerIndex.get(key).section==='actor') {
    sticker.innerHTML=alingSprite(key,standalone);
    sticker.onpointerenter=()=>playAling(sticker.firstElementChild);
  } else sticker.append(stickerArt(key));
  if(caption) {
    sticker.classList.add('captioned-sticker');
    const words=document.createElement('span');words.className='meme-caption';words.textContent=caption;
    sticker.append(words);sticker.setAttribute('aria-label','表情包「'+stickerName(key)+'」，配字「'+caption+'」');
  }
  return sticker;
}

const picker=document.createElement('div');
picker.id='reaction-picker';picker.setAttribute('role','dialog');picker.setAttribute('aria-label','选择消息回应');
picker.hidden=true;document.body.append(picker);
const quickReactions=['dive','card','butter','post','😂'];
const reactionWrites=new Set();
let picking=null;
function closeReactionPicker(restore=false) {
  const opener=picking?.opener;
  if(!picking) return;
  group.turns.get(picking.id)?.node.querySelector('.reaction-trigger')?.setAttribute('aria-expanded','false');
  picking=null;picker.hidden=true;picker.replaceChildren();
  if(restore && opener?.isConnected) opener.focus({preventScroll:true});
}
function placeReactionPicker() {
  if(!picking) return;
  const rect=picking.anchor.getBoundingClientRect(), scroll=document.getElementById('assistant-scroll').getBoundingClientRect();
  const box=picker.getBoundingClientRect(),vv=window.visualViewport;
  const left=vv?.offsetLeft||0, top=vv?.offsetTop||0, h=vv?.height||innerHeight, w=vv?.width||innerWidth;
  const lo=Math.max(left+8,scroll.left+8),hi=Math.min(left+w-8,scroll.right-8);
  const x=picking.mine?rect.right-box.width:rect.left;
  const y=rect.top-box.height-7>=top+8?rect.top-box.height-7:
    rect.bottom+7+box.height<=top+h-8?rect.bottom+7:top+(h-box.height)/2;
  picker.style.left=Math.max(lo,Math.min(x,hi-box.width))+'px';
  picker.style.top=Math.max(top+8,Math.min(y,top+h-box.height-8))+'px';
}
function reactionOption(key,withLabel) {
  const button=document.createElement('button');button.type='button';
  button.className='reaction-option';button.dataset.reactionKey=key;
  button.title=stickerName(key);button.setAttribute('aria-label',stickerName(key));
  button.setAttribute('aria-pressed',String(Boolean(group.reactions.get(picking.id)?.items.find(r=>r.key===key)?.mine)));
  button.append(stickerArt(key));
  if(withLabel) {const label=document.createElement('span');label.className='sticker-label';label.textContent=stickerName(key);button.append(label);}
  button.onclick=()=>{const id=picking.id;closeReactionPicker(true);void toggleMessageReaction(id,key);};
  return button;
}
function showReactionChoices(section) {
  picker.replaceChildren();picker.classList.toggle('expanded',Boolean(section));
  if(!section) {
    const quick=document.createElement('div');quick.className='quick-reactions';
    quick.append(...quickReactions.map(key=>reactionOption(key,false)));
    const more=document.createElement('button');more.type='button';more.className='reaction-more';
    more.textContent='＋';more.title='更多表情';more.setAttribute('aria-label','更多表情');
    more.onclick=()=>{showReactionChoices('actor');picker.querySelector('[aria-pressed="true"]').focus({preventScroll:true});};
    quick.append(more);picker.append(quick);
  } else {
    const tabs=document.createElement('div');tabs.className='sticker-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','表情分类');
    for(const [key,label] of [['actor','影帝'],['terrace','球场梗'],['emoji','常用']]) {
      const tab=document.createElement('button');tab.type='button';tab.textContent=label;tab.dataset.section=key;
      tab.setAttribute('aria-pressed',String(key===section));
      tab.onclick=()=>{showReactionChoices(key);picker.querySelector('[data-section="'+key+'"]').focus({preventScroll:true});};tabs.append(tab);
    }
    const grid=document.createElement('div');grid.className='sticker-grid';
    const keys=section==='emoji'?Object.keys(stickerPack.emoji):stickerPack[section].map(r=>r[0]);
    grid.append(...keys.map(key=>reactionOption(key,true)));picker.append(tabs,grid);
  }
  placeReactionPicker();
}
function openReactionPicker(id,anchor,opener) {
  closeReactionPicker();
  picking={id,anchor,opener,mine:anchor.closest('.is-mine')!==null};
  group.turns.get(id)?.node.querySelector('.reaction-trigger')?.setAttribute('aria-expanded','true');
  picker.hidden=false;showReactionChoices(null);
  picker.querySelector('button').focus({preventScroll:true});
}
function acceptMessageReactions(change) {
  if((group.reactions.get(change.id)?.revision ?? -1)>=change.revision) return;
  group.reactions.set(change.id,change);paintMessageReactions(change.id);
  if(picking?.id===change.id) {
    for(const b of picker.querySelectorAll('[data-reaction-key]'))
      b.setAttribute('aria-pressed',String(Boolean(change.items.find(i=>i.key===b.dataset.reactionKey)?.mine)));
  }
}
function paintMessageReactions(id) {
  const node=group.turns.get(id)?.node, change=group.reactions.get(id);
  if(!node || !change) return;
  let strip=node.querySelector('.message-reactions');
  if(!change.items.length) {
    if(strip?.contains(document.activeElement)) node.querySelector('.reaction-trigger')?.focus({preventScroll:true});
    strip?.remove();return;
  }
  if(!strip) {
    strip=document.createElement('div');strip.className='message-reactions';strip.setAttribute('role','group');strip.setAttribute('aria-label','表情回应');
    const anchor=node.querySelector('.posted-sticker')||node.querySelector('.room-bubble, :scope > .quotable');
    if(!anchor) return;
    anchor.after(strip);
  }
  const selected=strip.contains(document.activeElement)?document.activeElement.dataset.reactionKey:null;
  strip.replaceChildren();
  for(const {key,count,mine} of [...change.items].sort((a,b)=>reactionOrder.indexOf(a.key)-reactionOrder.indexOf(b.key))) {
    const pill=document.createElement('button');pill.type='button';pill.className='reaction-pill';pill.dataset.reactionKey=key;
    pill.setAttribute('aria-pressed',String(mine));pill.title=stickerName(key)+' · '+count+'人';
    pill.setAttribute('aria-label',stickerName(key)+'，'+count+'人回应');pill.append(stickerArt(key),String(count));
    pill.onclick=()=>void toggleMessageReaction(id,key);strip.append(pill);
    if(selected===key) pill.focus({preventScroll:true});
  }
}
async function toggleMessageReaction(id,key) {
  if(!group.me) return;
  const user=group.me.id, token=user+'/'+id+'/'+key;
  if(reactionWrites.has(token)) return;
  reactionWrites.add(token);
  const active=!group.reactions.get(id)?.items.find(i=>i.key===key)?.mine;
  try {
    const updated=await group.transport.react(id,key,active);
    if(group.me?.id===user) acceptMessageReactions(updated);
  } catch(error) {
    composerNotice(error.message || '表情回应暂时没送达。');
  } finally {reactionWrites.delete(token);void syncGroup();}
}
function bindMessageReactions(node,text,id) {
  const trigger=document.createElement('button');trigger.type='button';trigger.className='reaction-trigger';
  trigger.setAttribute('aria-label','添加表情回应');trigger.title='添加表情回应';
  trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-controls',picker.id);trigger.setAttribute('aria-expanded','false');
  trigger.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8.5 8.5 0 1 1-8-8.5M17.5 5h5m-2.5-2.5v5M8.5 14c1.6 2 4.3 2.4 6.5.1"/><path d="M8.8 9.5h.1m4.8 0h.1" stroke-width="2.6"/></svg>';
  trigger.onclick=()=>openReactionPicker(id,text,trigger);
  node.append(trigger);
  bindChatHold(text,()=>openReactionPicker(id,text,text));
  text.addEventListener('keydown',event=>{
    if(event.key==='ContextMenu'||(event.shiftKey && event.key==='F10')){
      event.preventDefault();openReactionPicker(id,text,text);
    }
  });
}
function bindChatHold(element,activate) {
  let hold=0,origin=null,consumed=false;
  const cancel=()=>{clearTimeout(hold);origin=null;};
  const fire=()=>{
    if(consumed || !element.isConnected) return;
    consumed=true;activate();
  };
  element.addEventListener('pointerdown',event=>{
    cancel();consumed=false;
    if(event.pointerType==='mouse' || !event.isPrimary) return;
    origin=[event.clientX,event.clientY];
    hold=setTimeout(fire,460);
  });
  element.addEventListener('pointermove',event=>{
    if(origin && Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>9) cancel();
  });
  for(const name of ['pointerup','pointercancel','pointerleave']) element.addEventListener(name,cancel);
  element.addEventListener('contextmenu',event=>{
    event.preventDefault();cancel();fire();
  });
  element.addEventListener('click',event=>{
    if(consumed){consumed=false;event.preventDefault();event.stopImmediatePropagation();}
  },true);
}
document.addEventListener('pointerdown',e=>{
  if(picking && !picker.contains(e.target) && !picking.opener.contains(e.target)) closeReactionPicker();
},true);
document.addEventListener('focusin',e=>{
  if(picking && !picker.contains(e.target) && e.target!==picking.opener) closeReactionPicker();
});
picker.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();closeReactionPicker(true);return;}
  const buttons=[...picker.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);
  const step=picker.classList.contains('expanded') && document.activeElement.closest('.sticker-grid')?4:1;
  const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-step,ArrowDown:step}[e.key];
  if(delta){e.preventDefault();buttons[(i+delta+buttons.length)%buttons.length].focus();}
});
document.getElementById('assistant-scroll').addEventListener('scroll',()=>closeReactionPicker(),{passive:true});
window.addEventListener('scroll',()=>closeReactionPicker(),{passive:true});
window.addEventListener('hashchange',()=>closeReactionPicker());
window.addEventListener('resize',placeReactionPicker);
window.visualViewport?.addEventListener('resize',placeReactionPicker);
