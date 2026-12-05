const identityButton=document.getElementById('identity');
const companionPanel=document.getElementById('companion-panel');
const panelTitle=document.getElementById('panel-title');
const panelContent=document.getElementById('panel-content');
const photoInput=document.getElementById('chat-photo');
const attachmentDraft=document.getElementById('attachment-draft');
const attachmentStatus=document.getElementById('composer-status');
const micButton=document.getElementById('dictate');
const SpeechInput=window.SpeechRecognition || window.webkitSpeechRecognition;
const sentPhotos=new Map();
const photoIds=new WeakMap();
let draftPhoto=null;
let loadingPhoto=null;
let activeDictation=null;
let panelOpener=null;
let panelReturnScroll=null;
let afterPanelClose=null;
let panelClosing=false;

function composerNotice(text='') {
  attachmentStatus.textContent=text;
  attachmentStatus.hidden=!text;
}
function resetDraftPhoto() {
  loadingPhoto=null;
  draftPhoto=null;
  photoInput.value='';
  attachmentDraft.hidden=true;
  attachmentDraft.querySelector('img').removeAttribute('src');
  syncComposer();
}
async function stagePhoto(file) {
  if(!file) return;
  if(draftPhoto) resetDraftPhoto();
  const selection={file};
  loadingPhoto=selection;
  headerAling('think',{play:true});
  composerNotice();
  syncComposer();
  try {
    const photo=await readClubPhoto(file);
    if(loadingPhoto!==selection) return;
    draftPhoto=photo;
    attachmentDraft.querySelector('img').src=photo.src;
    attachmentDraft.hidden=false;
  } catch(error) {
    if(loadingPhoto===selection) composerNotice(error.message);
  } finally {
    if(loadingPhoto===selection) {
      loadingPhoto=null;
      photoInput.value='';
      if(currentAling==='think') headerAling(restingAling());
      syncComposer();
    }
  }
}
function attachToPractice(form,photo) {
  if(!form?.isConnected || form.dataset.completed || form.dataset.submitting) return false;
  const transfer=new DataTransfer();
  transfer.items.add(photo.file);
  form.elements.image.files=transfer.files;
  void checkPracticeImage(form);
  return true;
}
function practiceLabel(form) {
  const sport=form.elements.sport.value || form.elements.task.selectedOptions[0].text;
  return [sport,form.elements.minutes.value && form.elements.minutes.value+' 分钟'].filter(Boolean).join(' · ');
}
function practiceStatus(form) {
  if(!form.dataset.photoId && !form.elements.image.files.length) return '待补截图';
  return form.matches(':valid')?'待确认':'待补训练信息';
}
function photoId(photo) {
  if(photoIds.has(photo.file || photo)) return photoIds.get(photo.file || photo);
  const id='photo-'+(sentPhotos.size+1);
  sentPhotos.set(id,photo);
  photoIds.set(photo.file || photo,id);
  return id;
}
function addSentPhoto(message,photo) {
  const id=photoId(photo);
  const button=document.createElement('button');
  button.type='button';button.className='chat-photo';button.dataset.photo=id;
  button.setAttribute('aria-label','放大这张图片');
  button.setAttribute('aria-haspopup','dialog');
  const img=document.createElement('img');
  img.loading='lazy';img.src=photo.src;img.alt='发送的图片';
  button.append(img);
  button.onclick=()=>openCompanionPanel(id,button);
  message.prepend(button);
}
function syncInputTools() {
  const hasContent=Boolean(chat.value.trim() || draftPhoto);
  const useMic=Boolean(SpeechInput && (!hasContent || activeDictation) && !loadingPhoto);
  micButton.hidden=!useMic;
  sendButton.hidden=useMic;
  sendButton.disabled=!hasContent || !group.transport || Boolean(loadingPhoto || activeDictation || group.sending);
}
function finishDictation(cancel=false) {
  if(!activeDictation) return;
  const session=activeDictation;
  activeDictation=null;
  session.engine.onresult=session.engine.onerror=session.engine.onend=session.engine.onstart=null;
  if(cancel) chat.value=session.before;
  try {session.engine.abort();} catch {}
  micButton.setAttribute('aria-pressed','false');
  micButton.setAttribute('aria-label','语音输入');
  micButton.title='语音输入';
  chat.placeholder=session.placeholder;
  chat.readOnly=false;
  syncComposer();alingDraft();
}
function toggleDictation() {
  if(activeDictation) {
    try {activeDictation.engine.stop();} catch {finishDictation();}
    return;
  }
  composerNotice();
  try {
    const engine=new SpeechInput();
    const session={engine,before:chat.value,placeholder:chat.placeholder};
    activeDictation=session;
    engine.lang=document.documentElement.lang;
    engine.interimResults=true;
    engine.continuous=false;
    chat.readOnly=true;chat.placeholder='正在听…';
    micButton.setAttribute('aria-pressed','true');
    micButton.setAttribute('aria-label','结束语音输入');
    micButton.title='结束语音输入';
    syncComposer();
    engine.onstart=()=>headerAling('listen',{play:true});
    engine.onresult=event=>{
      chat.value=session.before+Array.from(event.results,result=>result[0].transcript).join('');
      syncComposer();
    };
    engine.onerror=event=>{
      const hint={'not-allowed':'麦克风权限未开启，可以继续打字。','service-not-allowed':'浏览器语音识别未开启，可以继续打字。','audio-capture':'没有找到可用的麦克风。','no-speech':'没听清，再说一次？',network:'语音识别连接失败，可以继续打字。'};
      if(event.error!=='aborted') composerNotice(hint[event.error] || '语音输入暂时不可用，可以继续打字。');
      finishDictation();
    };
    engine.onend=()=>finishDictation();
    engine.start();
  } catch {
    finishDictation();
    composerNotice('语音输入暂时不可用，可以继续打字。');
  }
}
function jumpToMessage(message) {
  if(!message?.isConnected || assistantView.hidden) return;
  readFromMessage(message);
  message.tabIndex=-1;
  message.focus({preventScroll:true});
  const previous=messages.querySelector('.located-message');
  previous?.classList.remove('located-message');
  message.classList.add('located-message');
  clearTimeout(jumpToMessage.timer);
  jumpToMessage.timer=setTimeout(()=>message.classList.remove('located-message'),1100);
}
function positionCompanionPanel() {
  const mode=companionPanel.dataset.mode;
  if(mode==='image' || !mode || matchMedia('(max-width:959px)').matches) return;
  const anchor=identityButton.getBoundingClientRect();
  const width=companionPanel.offsetWidth;
  const x=anchor.left+(anchor.width-width)/2;
  companionPanel.style.setProperty('--panel-top',Math.round(anchor.bottom+7)+'px');
  companionPanel.style.setProperty('--panel-left',Math.round(Math.max(8,Math.min(x,innerWidth-width-8)))+'px');
}
function openCompanionPanel(mode,opener) {
  if(companionPanel.open) return;
  finishDictation();
  panelReturnScroll=atEndOfChat()?'end':chatScroller().scrollTop;
  panelOpener=opener;
  history.pushState({clubPanel:true},'','#agent/'+mode);
  renderRoute();
}
function closeCompanionPanel(after) {
  if(!companionPanel.open || panelClosing) return;
  panelClosing=true;
  afterPanelClose=typeof after==='function'?after:null;
  if(history.state?.clubPanel) history.back();
  else {
    history.replaceState(null,'','#agent');
    renderRoute();
  }
}
function panelRows(items,title) {
  if(!items.length) return;
  if(title) {
    const heading=document.createElement('h3');heading.textContent=title;panelContent.append(heading);
  }
  const list=document.createElement('ul');list.className='panel-list';
  for(const {label,detail,target,openTrail} of items) {
    const li=document.createElement('li'),button=document.createElement('button'),name=document.createElement('span');
    button.className='panel-row';button.type='button';name.textContent=label;
    if(detail) {const small=document.createElement('small');small.textContent=detail;name.append(small);}
    button.append(name);button.onclick=()=>closeCompanionPanel(()=>{
      if(openTrail)target.querySelector('.reply-trail').open=true;
      jumpToMessage(target);
    });
    li.append(button);list.append(li);
  }
  panelContent.append(list);
}
function renderProfile() {
  const cards=[...messages.querySelectorAll('.message.bot:has(.card)')].reverse();
  const pending=messages.querySelectorAll('.site-practice:not([data-completed])');
  const last=cards[0];
  const waiting=pending.length?practiceStatus(pending[pending.length-1]):'';
  const statusText={'待确认':'等你确认训练','待补截图':'等你的训练截图','待补训练信息':'等你补训练信息'};
  const lastReceipt=last?.querySelector('.practice-receipt .status');
  const status=(group.working?'影帝在想…':statusText[waiting]) || (lastReceipt?'训练已提交 · '+lastReceipt.textContent:'场边待命');
  panelContent.innerHTML='<div class="profile-line"><button type="button" class="profile-pet" aria-label="逗一下"><span data-pet-sprite aria-hidden="true"></span><span class="pet-cue">逗一下</span></button><div><strong></strong><small>岭南联队 · 球队助手</small></div></div>';
  panelContent.querySelector('strong').textContent=status;
  const pet=panelContent.querySelector('.profile-pet');
  pet.querySelector('[data-pet-sprite]').innerHTML=alingSprite(currentAling);
  pet.onclick=()=>{
    const action=petReactions[nextPetReaction];
    nextPetReaction=(nextPetReaction+1)%petReactions.length;
    headerAling(action,{play:true,settle:true});
  };
  panelContent.querySelector('.profile-line small').textContent=mascotName+' · '+group.scope;
  groupRoster();
  const themeControl=document.createElement('button');
  themeControl.type='button';themeControl.className='panel-theme';
  themeControl.textContent=themeButton.getAttribute('aria-label');
  themeControl.onclick=()=>{themeButton.click();themeControl.textContent=themeButton.getAttribute('aria-label');};
  panelContent.append(themeControl);
  const entries=[];
  for(const message of cards) {
    const form=message.querySelector('form'), receipt=message.querySelector('.practice-receipt');
    if(!receipt && form && !form.querySelector('button[type="submit"]:enabled')) continue;
    const label=receipt?receipt.querySelector('p').textContent:form?.matches('.site-practice')?practiceLabel(form):message.querySelector('h2').textContent;
    const detail=receipt?receipt.querySelector('.status').textContent:form?.matches('.site-practice')?practiceStatus(form):form?'待补充':'';
    entries.push({label,detail,target:message});
  }
  panelRows(entries,'最近事项');
  const privateReplies=[...messages.querySelectorAll('.message:has(.reply-trail)')].reverse();
  panelRows(privateReplies.map(target=>{
    const item=group.turns.get(Number(target.dataset.groupId)).item;
    return {label:item.privateFor?'回复'+item.privateFor:'回复我',detail:roomTime.format(item.sentAt),target,openTrail:true};
  }),'已载入的私下回复（'+privateReplies.length+'）');
}
function syncCompanionPanel(mode) {
  if(!mode) {
    if(!companionPanel.open) return;
    companionPanel.close();
    companionPanel.style.removeProperty('--drag-y');
    identityButton.setAttribute('aria-expanded','false');
    panelContent.replaceChildren();
    panelClosing=false;
    if(!assistantView.hidden && panelReturnScroll!==null) {
      chatScroller().scrollTop=panelReturnScroll==='end'?chatScroller().scrollHeight:panelReturnScroll;
    }
    panelReturnScroll=null;
    if(afterPanelClose) afterPanelClose();
    else if(!assistantView.hidden) panelOpener?.focus({preventScroll:true});
    panelOpener=afterPanelClose=null;
    return;
  }
  if(companionPanel.open && companionPanel.dataset.route===mode) return;
  const photo=sentPhotos.get(mode);
  panelClosing=false;
  companionPanel.dataset.mode=photo?'image':mode;
  companionPanel.dataset.route=mode;
  panelContent.replaceChildren();
  panelTitle.textContent=photo?'群聊图片':agentTitle.textContent;
  identityButton.setAttribute('aria-expanded',String(mode==='profile'));
  if(photo) {
    const img=document.createElement('img');img.className='panel-image';img.src=photo.src;img.alt=photo.file?.name || photo.label || '群聊图片';panelContent.append(img);
  } else renderProfile();
  if(!companionPanel.open) companionPanel.showModal();
  positionCompanionPanel();
  if(mode==='profile' && group.started) void syncGroup(true);
}
function bindChatInteractions() {
  identityButton.onclick=()=>openCompanionPanel('profile',identityButton);
  companionPanel.querySelector('.panel-close').onclick=()=>closeCompanionPanel();
  companionPanel.addEventListener('cancel',event=>{event.preventDefault();closeCompanionPanel();});
  companionPanel.addEventListener('click',event=>{
    if(event.target!==companionPanel) return;
    const r=companionPanel.getBoundingClientRect();
    if(event.clientX<r.left || event.clientX>r.right || event.clientY<r.top || event.clientY>r.bottom) closeCompanionPanel();
  });
  const grip=companionPanel.querySelector('.panel-head');
  let drag=null;
  grip.addEventListener('pointerdown',event=>{
    if(!event.isPrimary || event.button!==0 || event.target.closest('button') || companionPanel.dataset.mode==='image' || !matchMedia('(max-width:959px)').matches) return;
    drag={id:event.pointerId,y:event.clientY};grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove',event=>{
    if(drag?.id===event.pointerId) companionPanel.style.setProperty('--drag-y',Math.max(0,event.clientY-drag.y)+'px');
  });
  function endDrag(event) {
    if(drag?.id!==event.pointerId) return;
    const dy=event.clientY-drag.y;
    drag=null;companionPanel.style.removeProperty('--drag-y');
    if(event.type==='pointerup' && dy>grip.offsetHeight*.7) closeCompanionPanel();
  }
  grip.addEventListener('pointercancel',endDrag);
  grip.addEventListener('pointerup',endDrag);
  window.addEventListener('resize',positionCompanionPanel);
  document.getElementById('add-photo').onclick=()=>photoInput.click();
  photoInput.onchange=()=>stagePhoto(photoInput.files[0]);
  document.getElementById('remove-photo').onclick=()=>{resetDraftPhoto();composerNotice();document.getElementById('add-photo').focus({preventScroll:true});};
  composer.addEventListener('paste',event=>{
    const file=[...event.clipboardData.files].find(f=>f.type.startsWith('image/'));
    if(file) {event.preventDefault();void stagePhoto(file);}
  });
  composer.addEventListener('dragover',event=>{
    if(!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();event.dataTransfer.dropEffect='copy';composer.classList.add('drag-over');
  });
  composer.addEventListener('dragleave',event=>{if(!composer.contains(event.relatedTarget)) composer.classList.remove('drag-over');});
  composer.addEventListener('drop',event=>{
    composer.classList.remove('drag-over');
    if(!event.dataTransfer.files.length) return;
    event.preventDefault();void stagePhoto(event.dataTransfer.files[0]);
  });
  micButton.onclick=toggleDictation;
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && activeDictation) {event.preventDefault();finishDictation(true);}
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden) finishDictation();});
  window.addEventListener('pagehide',()=>finishDictation());
}
