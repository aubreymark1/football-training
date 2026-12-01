const mascotName='__MASCOT_NAME__';
const groupPatterns=Object.fromEntries(Object.entries(__GROUP_PATTERNS__).map(([key,value])=>[key,new RegExp(value,'i')]));
const group={transport:null,me:null,members:[],scope:'球队成员可见',cursor:0,reactionCursor:0,reactions:new Map(),turns:new Map(),states:new Map(),
  working:false,sending:false,syncing:null,refreshAgain:false,timer:null,retry:null,quote:null,started:false,hydrated:false};
let drawingTurn=null;
let cardDetail=null;
let readingPosition=null;

// Remember only an anchor in this tab. Fetch the transcript with the current account on each visit.
function readingKey(){return 'club-room-reading/'+location.pathname+'/'+group.me.id;}
window.addEventListener('pagehide',()=>{
  if(!window.clubChat || !group.me || !group.hydrated || assistantView.hidden)return;
  try{
    const key=readingKey();
    if(atEndOfChat()){sessionStorage.removeItem(key);return;}
    const notes=messages.children,top=chatReadingTop();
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
  return text.replace(groupPatterns.mention,'').replace(/^[\s，,、]+|[\s，,、]+$/g,'') || '在吗？';
}
function quoteText(item) {
  const node=group.turns.get(item.id)?.node;
  const text=item.member===null && (node?.querySelector('.card h2') || node?.querySelector(':scope > p'));
  return text?.textContent || item.body || (item.sticker?'[表情] '+(item.stickerCaption || stickerName(item.sticker)):'图片');
}
function quoteMessage(item) {
  group.quote=item?.id ?? null;
  document.getElementById('reply-draft').hidden=!item;
  document.getElementById('quote-author').textContent=item?'回复 '+item.name:'';
  document.getElementById('quote-excerpt').textContent=item?quoteText(item):'';
  chat.placeholder=item?'回复'+item.name+'…':'发群消息，@影帝 提问…';
  syncComposer();
}
document.getElementById('cancel-quote').onclick=()=>{quoteMessage(null);chat.focus({preventScroll:true});};
function bindQuote(node,item) {
  const text=item.member===null?node.querySelector(':scope > p, :scope > .posted-sticker'):
    node.querySelector(item.hasPhoto?'.chat-caption':'.room-bubble');
  const reply=()=>{
    quoteMessage(item);
    chat.focus({preventScroll:true});
  };
  if(text) {
    text.classList.add('quotable');text.setAttribute('role','button');text.tabIndex=0;
    text.title='引用回复';text.setAttribute('aria-label','回复'+item.name+'：'+quoteText(item));
    text.onclick=()=>{
      const selection=window.getSelection();
      if(selection && !selection.isCollapsed && text.contains(selection.anchorNode)) return;
      reply();
    };
    text.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();reply();}};
    bindMessageReactions(node,text,item.id);
  } else {
    const button=document.createElement('button');button.type='button';button.className='stamp-reply';
    button.textContent='↩';button.title='引用回复';button.setAttribute('aria-label','回复'+item.name+'的消息');
    button.onclick=reply;node.querySelector('.message-stamp').append(button);
  }
  const original=group.turns.get(item.quote);
  if(original) {
    const ref=document.createElement('button');ref.type='button';ref.className='quoted-source';
    const arrow=document.createElement('span');arrow.setAttribute('aria-hidden','true');arrow.textContent='↩';
    const excerpt=document.createElement('span');excerpt.textContent=original.item.name+' · '+quoteText(original.item);
    ref.append(arrow,excerpt);
    ref.title='查看被引用的消息';ref.onclick=()=>jumpToMessage(original.node);
    node.querySelector('.message-stamp').after(ref);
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
      link.type='button';link.onclick=()=>jumpToMessage(group.turns.get(fact.target)?.node);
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
function messageStamp(node,name,time) {
  const line=document.createElement('div');
  line.className='message-stamp';
  const label=document.createElement('span');label.textContent=name;
  const clock=document.createElement('time');clock.dateTime=new Date(time).toISOString();
  clock.textContent=new Intl.DateTimeFormat('zh-CN',{hour:'2-digit',minute:'2-digit'}).format(time);
  line.append(label,clock);node.prepend(line);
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
function actorPost(item) {
  const post=group.turns.get(item.replyTo);
  const question=post?.item;
  const owner=String(item.requester);
  const mine=owner===String(group.me.id);
  const previous=state;
  drawingTurn=item;
  state=memberState(owner);
  try {
    if(item.kind==='agent' && item.actions){
      renderAgentTurn(item,question,mine);
    } else if(item.kind==='card') {
      if(asksToSubmitPractice(item.body) && !mine) bot('给'+(question?.name || '队友')+'的训练登记卡已准备好，由本人确认。','','filing');
      else if(groupPatterns.workout.test(item.body) && !mine) bot((question?.name || '队友')+'可以去个人训练场查看了。','','filing');
      else handle(item.body);
    } else bot(item.body,'',item.sticker && Object.hasOwn(alingActions,item.sticker)?item.sticker:item.kind==='error'?'focus':'reply');
    const node=messages.lastElementChild;
    if(item.kind==='moment' && item.momentId){
      const link=document.createElement('a');link.className='section-link';link.textContent='查看动态';
      link.href=(window.clubChat?'../moments/art-':'#moments/art-')+encodeURIComponent(item.momentId);
      node.append(link);
    }
    if(item.sticker && stickerIndex.has(item.sticker)) {
      const sticker=makePostedSticker(item.sticker,item.stickerCaption,!item.body);
      node.append(sticker);node.classList.add('has-sticker');
      if(group.hydrated && sticker.firstElementChild?.matches('.aling-sprite')) playAling(sticker.firstElementChild);
    }
    node.dataset.owner=owner;
    const name=question?.name;
    messageStamp(node,mascotName,item.sentAt);
    if(item.private){
      const scope=document.createElement('span');scope.textContent='仅你可见';node.querySelector('.message-stamp').append(scope);
    }
    if(item.kind==='weekly' || item.kind==='notice'){
      node.classList.add(item.kind==='weekly'?'weekly-post':'notice-post');
      const mark=document.createElement('span');mark.className='weekly-date';
      mark.textContent=item.kind==='weekly'?'周报 · '+item.week.slice(5).replace('-','/'):'球队消息';
      node.querySelector('.message-stamp').append(mark);
      const sources=weeklySources(item);if(sources)node.append(sources);
    }
    if(post && name) {
      const anchor=document.createElement('button');
      anchor.type='button';anchor.className='reply-source';anchor.textContent='回复 '+name;
      anchor.onclick=()=>jumpToMessage(post.node);
      node.querySelector('.message-stamp').append(anchor);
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
    const quotedPhoto=group.turns.get(question?.quote)?.item;
    if(practice && !practice.dataset.photoId){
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
    if(item.body) {
      const text=document.createElement('p');text.className='chat-caption';text.textContent=item.body;bubble.append(text);
    }
    if(item.hasPhoto) addSentPhoto(bubble,{src:group.transport.imageUrl(item.id),label:item.name+'发的群聊图片'});
    node.append(bubble);messageStamp(node,item.name,item.sentAt);messages.append(node);
    if(mine && item.hasPhoto && !item.body) {
      const forms=[...messages.querySelectorAll('.site-practice:not([data-completed])')].filter(f=>!f.dataset.photoId && !f.elements.image.files.length);
      if(forms.length===1) void groupEvidence(forms[0],item.id);
    }
  }
  node.dataset.groupId=item.id;
  group.turns.set(item.id,{node,item});
  bindQuote(node,item);
  if(group.reactions.has(item.id)) paintMessageReactions(item.id);
  group.cursor=item.id;
}
function applyGroupIdentity(info) {
  if(group.me && String(group.me.id)!==String(info.me.id)) {
    clearGroup();chat.value='';resetDraftPhoto();
  }
  const changed=group.members.length!==info.members.length || group.members.some((m,i)=>m.name!==info.members[i]?.name || m.id!==info.members[i]?.id);
  group.me=info.me;group.members=info.members;group.scope=info.scope || '球队成员可见';
  document.getElementById('room-member-name').textContent=info.me.name;
  document.querySelector('.rail-account .preview-avatar').textContent=Array.from(info.me.name)[0];
  document.querySelector('.topaccount').textContent=info.me.name;
  if(changed && companionPanel.open && companionPanel.dataset.mode==='profile' && !panelContent.querySelector('.preview-nick:focus-within')) {
    const expanded=panelContent.querySelector('.group-roster')?.open;renderProfile();
    if(expanded) panelContent.querySelector('.group-roster').open=true;
  }
}
function clearGroup() {
  closeReactionPicker();readingPosition=null;group.reactionCursor=0;group.reactions.clear();
  visibleCards.disconnect();artifactQueue.clear();
  messages.replaceChildren();sentPhotos.clear();group.turns.clear();group.states.clear();group.members=[];group.cursor=0;group.hydrated=false;
  document.getElementById('room-member-name').textContent='队员';
  document.querySelector('.rail-account .preview-avatar').textContent='队';
  document.querySelector('.topaccount').textContent='队员';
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
        try{readingPosition=JSON.parse(sessionStorage.getItem(readingKey()));}catch{}
        chunk=opening.feed;
      }else if(!group.me || refreshIdentity){
        applyGroupIdentity(await group.transport.sessionInfo(refreshIdentity));
      }
      let newReply=false;
      do {
        chunk??=await group.transport.feed(group.cursor,group.reactionCursor);
        const follow=atEndOfChat() || !group.cursor;
        for(const item of chunk.messages) {
          renderGroupTurn(item);
          if(item.member===null) newReply=true;
        }
        for(const change of chunk.reactions) acceptMessageReactions(change);
        group.reactionCursor=chunk.reactionCursor;
        const anchor=group.turns.get(readingPosition?.id)?.node;
        if(anchor){
          chatScroller().scrollTop+=anchor.getBoundingClientRect().top-chatReadingTop()-readingPosition.offset;
          readingPosition=null;
        }else if(follow && chunk.messages.length) {
          const first=group.turns.get(chunk.messages[0].id).node;
          if(!group.hydrated && chunk.more)chatScroller().scrollTop=chatScroller().scrollHeight;
          else readFromMessage(group.hydrated ? first : messages.lastElementChild);
        }
        if(!chunk.more)break;
        chunk=null;
      } while(true);
      readingPosition=null;
      const wasWorking=group.working;group.working=chunk.working;
      if(group.working && !wasWorking) headerAling('think',{play:true});
      else if(newReply && group.hydrated) headerAling(messages.lastElementChild?.dataset.pose || 'reply',{play:true,settle:true});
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
function updateMention() {
  const control=document.getElementById('mention-pick');
  control.hidden=!/[@＠](?:禁区|影)?$/.test(chat.value);
}
function mentionActor() {
  const start=chat.selectionStart,end=chat.selectionEnd;
  const before=chat.value.slice(0,start).replace(/[@＠](?:禁区|影)?$/,'');
  const inserted=before+(before && !/\s$/.test(before)?' ':'')+'@影帝 ';
  chat.value=inserted+chat.value.slice(end);
  chat.focus({preventScroll:true});chat.setSelectionRange(inserted.length,inserted.length);
  chat.dispatchEvent(new Event('input',{bubbles:true}));
}
function groupRoster() {
  const list=document.createElement('details');list.className='group-roster';
  const summary=document.createElement('summary');summary.textContent='群成员 · '+(group.members.length+1);list.append(summary);
  for(const person of group.members) {
    const row=document.createElement('p');row.textContent=person.name+(String(person.id)===String(group.me?.id)?'（我）':'');list.append(row);
  }
  const actor=document.createElement('button');actor.type='button';actor.className='mention-member';
  actor.textContent='@'+mascotName;actor.onclick=()=>closeCompanionPanel(mentionActor);list.append(actor);
  panelContent.append(list);
  if(group.transport?.rename) {
    const profile=document.createElement('form');profile.className='preview-nick';profile.innerHTML='<label>预览昵称<input name="nick" required maxlength="40" autocomplete="off"></label><button class="outline" type="submit">保存</button>';
    profile.elements.nick.value=group.me?.name || '';
    profile.onsubmit=async e=>{e.preventDefault();const name=profile.elements.nick.value.trim();if(!name)return;applyGroupIdentity(await group.transport.rename(name));renderProfile();};
    list.append(profile);
  }
}
