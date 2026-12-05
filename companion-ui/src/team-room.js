const mascotName='__MASCOT_NAME__';
const roomTime=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const groupPatterns=Object.fromEntries(Object.entries(__GROUP_PATTERNS__).map(([key,value])=>[key,new RegExp(value,'i')]));
const group={transport:null,me:null,members:new Map(),scope:'球队成员可见',cursor:0,reactionCursor:0,reactions:new Map(),turns:new Map(),states:new Map(),
  working:false,sending:false,syncing:null,refreshAgain:false,timer:null,retry:null,quote:null,started:false,hydrated:false};
let drawingTurn=null;
let cardDetail=null;
let readingPosition=null;
let lastRoomScroll=0;
let historyContainer=null, olderBefore=null, olderRequest=null, resumeUntil=0;
const olderButton=document.getElementById('room-older');
const newerButton=document.getElementById('room-newer');
let forwardRequested=false;

// Remember only an anchor in this tab. Fetch the transcript with the current account on each visit.
function readingKey(){return 'club-room-reading/'+location.pathname+'/'+group.me.id;}
window.addEventListener('pagehide',()=>{
  if(!window.clubChat || !group.me || !group.hydrated || assistantView.hidden)return;
  try{
    const key=readingKey();
    if(atEndOfChat()){sessionStorage.removeItem(key);return;}
    const notes=messages.querySelectorAll('[data-group-id]'),top=chatReadingTop();
    let start=0,end=notes.length;
    while(start<end){
      const index=Math.floor((start+end)/2);
      if(notes[index].getBoundingClientRect().bottom<=top)start=index+1;
      else end=index;
    }
    const note=notes[start];
    if(note)sessionStorage.setItem(key,JSON.stringify({id:Number(note.dataset.groupId),offset:note.getBoundingClientRect().top-top}));
  }catch{}
});
function groupQuestion(text) {
  if(!groupPatterns.mention.test(text)) return null;
  let addressed=false,offset=0,question='';
  const actor=new RegExp(groupPatterns.mention.source,'gi');
  const strip=part=>part.replace(actor,()=>{addressed=true;return '';});
  for(const tag of roomTags(text)){
    if(tag.person.id==='actor') continue;
    question+=strip(text.slice(offset,tag.start))+text.slice(tag.start,tag.end);offset=tag.end;
  }
  question+=strip(text.slice(offset));
  return addressed?(question.replace(/^[\s，,、]+|[\s，,、]+$/g,'') || '在吗？'):null;
}
function quoteText(item) {
  const node=group.turns.get(item.id)?.node;
  const text=item.member===null && (node?.querySelector('.card h2') || node?.querySelector('.chat-caption'));
  return text?.textContent || item.body || (item.sticker?'[表情] '+(item.stickerCaption || stickerName(item.sticker)):'图片');
}
function quoteMessage(item) {
  group.quote=item?.id ?? null;
  document.getElementById('reply-draft').hidden=!item;
  document.getElementById('quote-author').textContent=item?'回复 '+item.name:'';
  document.getElementById('quote-excerpt').textContent=item?quoteText(item):'';
  chat.placeholder=item?'回复'+item.name+'…':defaultChatPlaceholder;
  syncComposer();
}
document.getElementById('cancel-quote').onclick=()=>{quoteMessage(null);chat.focus({preventScroll:true});};
function bindQuote(node,item) {
  const text=node.querySelector(':scope > .room-bubble > .chat-caption, :scope > .posted-sticker');
  const reply=()=>{
    quoteMessage(item);
    chat.focus({preventScroll:true});
  };
  if(text) {
    text.classList.add('quotable');text.setAttribute('role','button');text.tabIndex=0;
    text.title='引用回复';text.setAttribute('aria-label','回复'+item.name+'：'+quoteText(item));
    const surface=text.closest('.room-bubble') || text;
    surface.onclick=event=>{
      if(event.target.closest('button,a,input,summary')) return;
      const selection=window.getSelection();
      if(selection && !selection.isCollapsed && surface.contains(selection.anchorNode)) return;
      reply();
    };
    text.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();reply();}};
    bindMessageReactions(node,text,item.id);
  } else {
    const button=document.createElement('button');button.type='button';button.className='stamp-reply';
    button.textContent='↩';button.title='引用回复';button.setAttribute('aria-label','回复'+item.name+'的消息');
    button.onclick=reply;
    const clock=node.querySelector('.bubble-time');
    const footer=document.createElement('div');footer.className='message-footer';
    clock.replaceWith(footer);footer.append(button,clock);
  }
  const source=group.turns.get(item.quote)?.item || item.quoteContext;
  if(source) {
    const ref=document.createElement('button');ref.type='button';ref.className='quoted-source';
    const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent='↩';
    const excerpt=document.createElement('span');excerpt.textContent=source.name+' · '+quoteText(source);
    ref.append(arrow,excerpt);
    ref.title='查看被引用的消息';ref.onclick=()=>jumpToRoomId(source.id);
    messageContext(node).append(ref);
  }
}
function weeklySources(item) {
  const facts=Object.entries(item.facts || {});
  if(!facts.length) return null;
  const details=document.createElement('details');details.className='week-sources';
  const title=document.createElement('summary');title.textContent='看球队记录';details.append(title);
  for(const [idKey,fact] of facts) {
    const key=fact.type || idKey;
    const link=document.createElement(key==='talk'?'button':'a');
    if(key==='talk'){
      link.type='button';link.onclick=()=>jumpToRoomId(fact.target);
    } else {
      const id=encodeURIComponent(fact.target ?? '');
      const urls={game:'../matches/'+id,result:'../matches/'+id,session:'../training-sessions/'+id,
        plan:'../plans/'+id,activity:'../moments?week='+id,tasks:'../'};
      if(document.body.hasAttribute('data-club-live')){
        link.href=urls[key];link.target='_blank';link.rel='noopener';link.title='在新页面查看'+fact.label;
      } else link.href=key==='activity'?'#moments/'+id:'#training';
    }
    const label=document.createElement('strong');label.textContent=fact.label;
    const detail=document.createElement('span');detail.textContent=fact.text;
    link.append(label,detail);details.append(link);
  }
  return details;
}
function memberState(owner) {
  if(!group.states.has(owner)) group.states.set(owner,newCoachState());
  return group.states.get(owner);
}
function updateSenderAvatar(avatar,person) {
  avatar.setAttribute('aria-label','提及'+person.name);
  avatar.title='长按提及'+person.name;
  const initials=Array.from(person.name.trim())[0] || '队';
  if(avatar.dataset.initial!==initials) avatar.dataset.initial=initials;
  const current=avatar.firstElementChild;
  if(current?.getAttribute('src')===person.avatar) return;
  if(!person.avatar) {avatar.replaceChildren();return;}
  const image=new Image(32,32);
  image.alt='';image.loading='lazy';image.decoding='async';image.draggable=false;
  image.onload=()=>image.classList.add('loaded');
  image.src=person.avatar;
  avatar.replaceChildren(image);
}
function roomSenderGroup(item) {
  const container=historyContainer || messages;
  const sender=item.member===null?'actor':String(item.member);
  const previous=container.lastElementChild;
  if(previous?.dataset.sender===sender) return previous;
  const section=document.createElement('div');section.className='sender-group';section.dataset.sender=sender;
  if(sender!==String(group.me.id)) {
    const track=document.createElement('div');track.className='avatar-track';
    const avatar=document.createElement('button');avatar.type='button';avatar.className='sender-avatar';
    updateSenderAvatar(avatar,item.member===null?actorMention:
      group.members.get(sender) || {name:item.name});
    const mention=()=>insertMention(group.members.get(sender)?.name || (item.member===null?mascotName:item.name));
    bindChatHold(avatar,mention);
    if(item.member===null){
      avatar.setAttribute('aria-label','查看影帝的群聊回复');
      avatar.title='查看影帝的群聊回复，长按提及';
    }
    avatar.addEventListener('click',event=>{
      if(item.member===null)openCompanionPanel('profile',avatar);
      else if(!event.detail || !touchInput.matches || event.pointerType==='mouse') mention();
    });
    track.append(avatar);section.append(track);section.classList.add('incoming');
  }
  container.append(section);
  return section;
}
function lastRoomMessage() {return (historyContainer || messages).lastElementChild?.lastElementChild;}
function setOlderBefore(id) {
  olderBefore=id || null;
  if(olderButton) olderButton.hidden=!olderBefore;
}
function jumpToRoomId(id) {
  const target=group.turns.get(Number(id));
  if(target) return jumpToMessage(target.node);
  if(window.clubChat && Number(id)>0) {
    const url=new URL(location.href);
    url.searchParams.set('at',id);
    location.assign(url);
  }
}
function prependHistory(chunk) {
  const first=messages.firstElementChild;
  const anchor=first?.querySelector('[data-group-id]');
  const top=anchor?.getBoundingClientRect().top;
  const latest=group.cursor, fragment=document.createDocumentFragment();
  historyContainer=fragment;group.cursor=0;
  try {for(const item of chunk.messages) renderGroupTurn(item);}
  finally {historyContainer=null;group.cursor=latest;}
  const older=fragment.lastElementChild;
  if(older && first && older.dataset.sender===first.dataset.sender) {
    const last=older.lastElementChild;
    const a=group.turns.get(Number(last.dataset.groupId)).item;
    const b=group.turns.get(Number(anchor.dataset.groupId)).item;
    if(Math.floor(a.sentAt/60000)===Math.floor(b.sentAt/60000)) last.classList.add('shared-minute');
    if(!last.classList.contains('private-reply')) anchor.querySelector('.sender-name')?.remove();
    older.append(...first.querySelectorAll(':scope > .message'));
    first.remove();
  }
  messages.prepend(fragment);
  for(const change of chunk.reactions) acceptMessageReactions(change);
  setOlderBefore(chunk.older);
  if(anchor)chatScroller().scrollTop+=anchor.getBoundingClientRect().top-top;
}
async function loadOlderPage() {
  if(!olderBefore || olderRequest || !group.hydrated) return;
  const before=olderBefore, owner=group.me.id;
  olderButton.disabled=true;
  try {
    olderRequest=group.transport.historyBefore(before);
    const chunk=await olderRequest;
    if(group.me?.id===owner && before===olderBefore) prependHistory(chunk);
  } catch(error) {
    composerNotice(error.message);
  } finally {olderRequest=null;olderButton.disabled=false;}
}
function loadNewerPage() {
  if(!resumeUntil || group.syncing) return;
  forwardRequested=true;
  void syncGroup();
}
if(olderButton) {
  olderButton.onclick=loadOlderPage;
  newerButton.onclick=loadNewerPage;
  let readerMoved=false;
  const nearEnd=scroller=>scroller.scrollHeight-scroller.clientHeight-scroller.scrollTop<140;
  document.addEventListener('wheel',event=>{
    readerMoved=true;
    if(event.deltaY>0 && resumeUntil && nearEnd(chatScroller()))loadNewerPage();
  },{passive:true});
  for(const type of ['touchstart','pointerdown','keydown']){
    document.addEventListener(type,()=>{readerMoved=true;},{passive:true});
  }
  document.addEventListener('scroll',event=>{
    const scroller=chatScroller();
    if(event.target!==document && event.target!==scroller)return;
    const top=scroller.scrollTop;
    if(top<lastRoomScroll && top<160)void loadOlderPage();
    if(readerMoved && top>lastRoomScroll && resumeUntil && nearEnd(scroller))loadNewerPage();
    lastRoomScroll=top;
  },{capture:true,passive:true});
}
function messageContext(node) {
  const surface=node.querySelector(':scope > .room-bubble, :scope > .card') || node;
  let line=surface.querySelector(':scope > .message-context');
  if(!line) {
    line=document.createElement('div');line.className='message-context';
    const name=surface.querySelector(':scope > .sender-name');
    if(name) name.after(line);else surface.prepend(line);
  }
  return line;
}
function placeMessageMeta(node,item) {
  const surface=node.querySelector(':scope > .room-bubble, :scope > .card');
  const previous=group.turns.get(group.cursor);
  if(previous?.node.parentElement===node.parentElement &&
     Math.floor(previous.item.sentAt/60000)===Math.floor(item.sentAt/60000)) {
    previous.node.classList.add('shared-minute');
  }
  if(node.parentElement.classList.contains('incoming') && !item.privateFor && !node.previousElementSibling?.matches('.message:not(.private-reply)')) {
    const name=document.createElement('span');name.className='sender-name';name.textContent=item.member===null?mascotName:item.name;
    (surface || node).prepend(name);
  }
  const clock=document.createElement('time');clock.className='bubble-time';
  clock.dateTime=new Date(item.sentAt).toISOString();clock.textContent=roomTime.format(item.sentAt);
  const caption=surface?.querySelector(':scope > .chat-caption');
  if(caption) caption.dataset.time=clock.textContent;
  (surface || node.querySelector(':scope > .posted-sticker') || node).append(clock);
}
function cardDetails(node) {
  let details=node.querySelector(':scope > .room-card-details');
  if(!details) {details=document.createElement('div');details.className='room-card-details';node.append(details);}
  return details;
}
function useCard(target,action) {
  const host=target.closest('[data-group-id]');
  if(!host) return;
  const previous=state, prior=cardDetail;
  state=memberState(host.dataset.owner);
  cardDetail=cardDetails(host);
  try {return action();} finally {state=previous;cardDetail=prior;}
}
function replyTrail(item,label){
  const trail=memberElement('details',null,'reply-trail');
  const summary=memberElement('summary',label);
  const turns=memberElement('div');
  const questionLink=(id,text)=>{
    const link=memberElement('a',text);
    link.href='?at='+id;
    link.onclick=event=>{event.preventDefault();jumpToRoomId(id);};
    return link;
  };
  turns.append(questionLink(item.replyTo,'查看群里的原消息'));
  trail.append(summary,turns);
  trail.ontoggle=async()=>{
    if(!trail.open || !group.transport.replyThread)return;
    try{
      const result=await group.transport.replyThread(item.id);
      if(!trail.open)return;
      const list=memberElement('ol');
      for(const turn of result.turns){
        const row=memberElement('li');
        row.append(questionLink(turn.question,turn.name+'的提问'),memberElement('span',turn.status+' · '+roomTime.format(turn.sentAt)));
        list.append(row);
      }
      turns.replaceChildren(memberElement('small',result.turns.length+' 轮回复'),list);
    }catch(error){
      turns.replaceChildren(questionLink(item.replyTo,'查看群里的原消息'),memberElement('small',error.message));
    }
  };
  return trail;
}
function actorPost(item) {
  const post=group.turns.get(item.replyTo);
  const question=post?.item || item.replyContext;
  const owner=String(item.requester);
  const mine=owner===String(group.me.id);
  const previous=state;
  drawingTurn=item;
  state=memberState(owner);
  try {
    if(item.privateFor){
      const node=bot('');
      node.classList.add('private-reply');
      node.append(replyTrail(item,'影帝已私下回复'+item.privateFor));
      return node;
    }
    if(item.kind==='agent' && item.actions){
      renderAgentTurn(item,question,mine);
    } else if(item.kind==='card') {
      if(asksToSubmitPractice(item.body) && !mine) bot('给'+(question?.name || '队友')+'的训练登记卡已准备好，由本人确认。','','filing');
      else if(groupPatterns.workout.test(item.body) && !mine) bot((question?.name || '队友')+'可以去个人训练场查看了。','','filing');
      else handle(item.body);
    } else bot(item.body,'',item.sticker && Object.hasOwn(alingActions,item.sticker)?item.sticker:item.kind==='error'?'focus':'reply');
    const node=lastRoomMessage();
    if(item.kind==='moment' && item.momentId){
      const link=document.createElement('a');link.className='section-link';link.textContent='查看动态';
      link.href=(window.clubChat?'../moments/art-':'#moments/art-')+encodeURIComponent(item.momentId);
      node.append(link);
    }
    if(item.sticker && stickerIndex.has(item.sticker)) {
      const sticker=makePostedSticker(item.sticker,item.stickerCaption,!item.body);
      node.append(sticker);node.classList.add('has-sticker');
      if(group.hydrated && !historyContainer && sticker.firstElementChild?.matches('.aling-sprite')) playAling(sticker.firstElementChild);
    }
    node.dataset.owner=owner;
    const name=question?.name;
    if(item.private){
      const scope=document.createElement('span');scope.textContent='仅你可见';messageContext(node).append(scope);
      node.append(replyTrail(item,'查看回复链'));
    }
    if(item.kind==='weekly' || item.kind==='notice'){
      node.classList.add(item.kind==='weekly'?'weekly-post':'notice-post');
      const mark=document.createElement('span');mark.className='weekly-date';
      mark.textContent=item.kind==='weekly'?'周报 · '+item.week.slice(5).replace('-','/'):'球队消息';
      messageContext(node).append(mark);
      const sources=weeklySources(item);if(sources)node.append(sources);
    }
    if(question && name) {
      const anchor=document.createElement('button');
      anchor.type='button';anchor.className='reply-source';anchor.textContent='回复 '+name;
      anchor.onclick=()=>jumpToRoomId(item.replyTo);
      messageContext(node).append(anchor);
    }
    for(const form of node.querySelectorAll('form')) {
      if(!mine) {
        form.replaceWith(Object.assign(document.createElement('p'),{className:'subtle',textContent:'等'+(name || '队友')+'补充条件'}));
      }
    }
    if(!mine) {
      for(const action of node.querySelectorAll('[data-action]')) {
        if(!['pitch-next','pitch-prev','lesson'].includes(action.dataset.action)) action.remove();
      }
    }
    const practice=mine && node.querySelector('.site-practice');
    const quotedPhoto=group.turns.get(question?.quote)?.item || question?.quoteContext;
    if(practice && item.kind!=='agent' && !practice.dataset.photoId){
      if(question?.hasPhoto)void groupEvidence(practice,question.id);
      else if(quotedPhoto?.hasPhoto && String(quotedPhoto.member)===owner)void groupEvidence(practice,quotedPhoto.id);
    }
    return node;
  } finally {drawingTurn=null;state=previous;}
}
async function groupEvidence(form,id) {
  if(form.dataset.slot!==undefined){
    if(form.dataset.completed || form.elements.image.files.length || form.dataset.photoId)return;
    form.dataset.photoId=id;form.elements.image.required=false;
    form.querySelector('[type="submit"]').hidden=false;
    void checkPracticeImage(form);
    return;
  }
  try {
    const file=await group.transport.evidence(id);
    if(!file || !form.isConnected || form.dataset.completed || !form.elements.image || form.elements.image.files.length) return;
    const photo=await readClubPhoto(file);
    if(!form.dataset.completed && form.elements.image && !form.elements.image.files.length) attachToPractice(form,photo);
  } catch(error) {
    const tip=form.querySelector('[data-practice-error]');if(tip){tip.textContent='训练截图没有带入，可以在卡片里重新选择。';tip.hidden=false;}
  }
}
function renderGroupTurn(item) {
  if(group.turns.has(item.id)) return;
  let node;
  if(item.member===null) node=actorPost(item);
  else {
    node=document.createElement('article');const mine=String(item.member)===String(group.me.id);
    node.className='message group-human'+(mine?' is-mine':'');
    node.setAttribute('aria-label',item.name);
    const bubble=document.createElement('div');bubble.className='room-bubble';
    if(item.hasPhoto) addSentPhoto(bubble,{src:group.transport.imageUrl(item.id),label:item.name+'发的群聊图片'});
    if(item.body) {
      const text=document.createElement('p');text.className='chat-caption';appendMentionText(text,item);bubble.append(text);
    }
    node.append(bubble);roomSenderGroup(item).append(node);
    if(!historyContainer && mine && item.hasPhoto && !item.body) {
      const forms=[...messages.querySelectorAll('.site-practice:not([data-completed])')].filter(f=>!f.dataset.photoId && !f.elements.image.files.length);
      if(forms.length===1) void groupEvidence(forms[0],item.id);
    }
  }
  node.dataset.groupId=item.id;
  placeMessageMeta(node,item);
  group.turns.set(item.id,{node,item});
  if(!item.privateFor)bindQuote(node,item);
  if(group.reactions.has(item.id)) paintMessageReactions(item.id);
  group.cursor=item.id;
}
function updateAccountInNav(name,avatar) {
  for(const label of document.querySelectorAll('[data-account-name]')) label.textContent=name;
  const picture=document.querySelector('[data-account-avatar]');
  picture.hidden=!avatar;
  if(!avatar) picture.removeAttribute('src');
  else if(picture.getAttribute('src')!==avatar) picture.src=avatar;
}
function applyGroupIdentity(info) {
  const logoutToken=document.querySelector('.logout-form input[name="csrf"]')?.value;
  if(logoutToken && logoutToken!==info.csrf) location.reload();
  if(group.me && String(group.me.id)!==String(info.me.id)) {
    clearGroup();chat.value='';resetDraftPhoto();
  }
  const members=new Map(info.members.map(person=>[String(person.id),person]));
  const changedSenders=new Set();
  for(const [id,person] of members) {
    const previous=group.members.get(id);
    if(previous?.name!==person.name || previous?.avatar!==person.avatar) changedSenders.add(id);
  }
  for(const id of group.members.keys()) if(!members.has(id)) changedSenders.add(id);
  if(group.hydrated && changedSenders.size) {
    for(const section of messages.querySelectorAll('.sender-group.incoming')) {
      const id=section.dataset.sender;
      if(changedSenders.has(id)) updateSenderAvatar(section.querySelector('.sender-avatar'),
        members.get(id) || {name:section.querySelector('.message').getAttribute('aria-label')});
    }
  }
  group.me=info.me;group.members=members;group.scope=info.scope || '球队成员可见';
  if(changedSenders.size) updateMention();
  updateAccountInNav(info.me.name,members.get(String(info.me.id))?.avatar);
  if(changedSenders.size && companionPanel.open && companionPanel.dataset.mode==='profile' && !panelContent.querySelector('.preview-nick:focus-within')) {
    const expanded=panelContent.querySelector('.group-roster')?.open;renderProfile();
    if(expanded) panelContent.querySelector('.group-roster').open=true;
  }
}
function clearGroup() {
  setOlderBefore(null);resumeUntil=0;forwardRequested=false;
  if(newerButton)newerButton.hidden=true;
  document.getElementById('room-opening')?.remove();
  closeReactionPicker();closeMentions();readingPosition=null;group.reactionCursor=0;group.reactions.clear();
  visibleCards.disconnect();artifactQueue.clear();
  messages.replaceChildren();sentPhotos.clear();group.turns.clear();group.states.clear();group.members.clear();group.cursor=0;group.hydrated=false;
  updateAccountInNav('队员',null);
  pendingAgentNavigation.clear();workoutDestinations.clear();
  quoteMessage(null);
}
async function syncGroup(refreshIdentity=false) {
  if(!group.started || assistantView.hidden || document.hidden) return;
  if(group.syncing) {
    group.refreshAgain=true;return group.syncing;
  }
  clearTimeout(group.timer);
  group.syncing=(async()=>{
    try {
      let chunk;
      if(!group.me && group.transport.openRoom){
        const opening=await group.transport.openRoom();
        applyGroupIdentity(opening.session);
        readingPosition=opening.anchor;
        resumeUntil=opening.latest || 0;
        chunk=opening.feed;
        setOlderBefore(chunk.older);
      }else if(!group.me || refreshIdentity){
        applyGroupIdentity(await group.transport.sessionInfo(refreshIdentity));
      }
      if(!chunk && resumeUntil && !group.sending && !forwardRequested) return;
      forwardRequested=false;
      let newReply=false, firstNew=null, follow=false, scrollBeforeInsert;
      do {
        chunk??=await group.transport.feed(group.cursor,group.reactionCursor);
        if(!firstNew && chunk.messages.length) {
          scrollBeforeInsert=chatScroller().scrollTop;
          follow=atEndOfChat() || !group.hydrated;
        }
        const animateLatest=group.hydrated && follow && !resumeUntil && !alingReduceMotion.matches;
        for(const item of chunk.messages) {
          const fresh=!group.turns.has(item.id);
          renderGroupTurn(item);
          const node=group.turns.get(item.id).node;
          firstNew??=node;
          if(fresh && animateLatest && item===chunk.messages.at(-1)){
            node.firstElementChild?.animate([{opacity:.4,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
              {duration:180,easing:'cubic-bezier(.2,.7,.3,1)'});
          }
          if(item.member===null) newReply=true;
          else if(group.hydrated && !group.members.has(String(item.member))) group.refreshAgain=true;
        }
        for(const change of chunk.reactions) acceptMessageReactions(change);
        group.reactionCursor=chunk.reactionCursor;
        if(group.cursor>=resumeUntil) resumeUntil=0;
        if(!chunk.more || (resumeUntil && !group.sending))break;
        chunk=null;
      } while(true);
      if(newerButton) newerButton.hidden=!resumeUntil;
      if(!group.hydrated){
        messages.hidden=false;
        document.getElementById('room-opening')?.remove();
        if(new URLSearchParams(location.search).has('at')){
          const url=new URL(location.href);url.searchParams.delete('at');history.replaceState(null,'',url);
        }
        scrollBeforeInsert=undefined;
      }
      const anchor=group.turns.get(readingPosition?.id)?.node;
      if(scrollBeforeInsert===undefined || Math.abs(chatScroller().scrollTop-scrollBeforeInsert)<1) {
        if(anchor) chatScroller().scrollTop+=anchor.getBoundingClientRect().top-chatReadingTop()-readingPosition.offset;
        else if(!group.hydrated && lastRoomMessage()) readFromMessage(lastRoomMessage());
        else if(follow && firstNew) readFromMessage(firstNew);
      }
      // WebKit can coalesce the initial scroll with a quick jump back to the top.
      if(!group.hydrated)lastRoomScroll=chatScroller().scrollTop;
      readingPosition=null;
      const wasWorking=group.working;group.working=chunk.working;
      if(group.working && !wasWorking) headerAling('think',{play:true});
      else if(newReply && group.hydrated) headerAling(lastRoomMessage()?.dataset.pose || 'reply',{play:true,settle:true});
      else if(wasWorking && !group.working) headerAling(restingAling());
      if(group.syncError) {group.syncError=false;composerNotice();}
      group.hydrated=true;
      if(newReply && companionPanel.open && companionPanel.dataset.mode==='profile' && !panelContent.contains(document.activeElement)) renderProfile();
    } catch(error) {
      group.syncError=true;
      if(error.status===401) {
        group.me=null;clearGroup();chat.value='';resetDraftPhoto();
        if(companionPanel.open) closeCompanionPanel();
      }
      composerNotice(error.message || '群消息暂时无法同步。');
    } finally {
      syncInputTools();group.syncing=null;
    }
  })();
  await group.syncing;
  const again=group.refreshAgain;group.refreshAgain=false;
  if(!assistantView.hidden && !document.hidden) group.timer=setTimeout(()=>syncGroup(again),again?0:2200);
}
function startGroup() {
  if(!group.started) {
    group.transport=document.body.hasAttribute('data-club-live')?window.clubChat:createGroupPreview();
    group.started=true;
  }
  if(!assistantView.hidden) void syncGroup(true);
}
async function sendToGroup(text,photo,fromCard=false) {
  if(group.sending || !group.transport) return;
  const original=chat.value;
  const quote=fromCard?null:group.quote;
  const prior=group.retry;
  const token=prior && prior.text===text && prior.photo===photo && prior.quote===quote?prior.token:crypto.randomUUID();
  group.retry={text,photo,quote,token};
  group.sending=true;syncComposer();composerNotice();
  try {
    if(!group.me)applyGroupIdentity(await group.transport.sessionInfo());
    const sent=await group.transport.post(text,photo,token,quote);
    if(window.clubChat && sent?.id){
      pendingAgentNavigation.clear();
      pendingAgentNavigation.add(sent.id);
      const reply=[...group.turns.values()].find(turn=>turn.item.replyTo===sent.id);
      if(reply)void navigateAgentWorkout(reply.item);
    }
    group.retry=null;
    if(!fromCard) {
      if(group.quote===quote) quoteMessage(null);
      if(chat.value===original) chat.value='';
      if(draftPhoto===photo) resetDraftPhoto();
    }
    updateMention();
    await syncGroup();
    const own=group.turns.get(sent?.id);
    if(own)readFromMessage(own.node);
    return true;
  } catch(error) {
    composerNotice(error.message || '群消息未确认送达，可以再次发送。');
    return false;
  } finally {group.sending=false;syncComposer();}
}
function groupRoster() {
  const list=document.createElement('details');list.className='group-roster';
  const summary=document.createElement('summary');summary.textContent='群成员 · '+(group.members.size+1);list.append(summary);
  for(const person of [actorMention,...group.members.values()]) {
    const row=document.createElement('button');row.type='button';row.className='mention-member';
    row.textContent='@'+person.name+(String(person.id)===String(group.me?.id)?'（我）':'');
    row.onclick=()=>closeCompanionPanel(()=>insertMention(person.name));list.append(row);
  }
  panelContent.append(list);
  if(group.transport?.rename) {
    const profile=document.createElement('form');profile.className='preview-nick';profile.innerHTML='<label>预览昵称<input name="nick" required maxlength="40" autocomplete="off"></label><button class="outline" type="submit">保存</button>';
    profile.elements.nick.value=group.me?.name || '';
    profile.onsubmit=async e=>{e.preventDefault();const name=profile.elements.nick.value.trim();if(!name)return;applyGroupIdentity(await group.transport.rename(name));renderProfile();};
    list.append(profile);
  }
}
