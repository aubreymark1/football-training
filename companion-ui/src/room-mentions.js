const actorMention={id:'actor',name:mascotName,avatar:'__CHAT_ACTOR_AVATAR__'};
const mentionList=document.getElementById('mention-pick');
let selectedMention=-1;

function mentionQuery() {
  if(chat.selectionStart!==chat.selectionEnd) return null;
  const before=chat.value.slice(0,chat.selectionStart);
  const match=/(?:^|[^a-z0-9_.+@＠-])([@＠]([^@＠\n]{0,40}))$/iu.exec(before);
  if(!match || /\s$/.test(match[2])) return null;
  return {start:before.length-match[1].length,query:match[2].toLocaleLowerCase()};
}
function closeMentions() {
  mentionList.hidden=true;
  mentionList.replaceChildren();
  selectedMention=-1;
  chat.removeAttribute('aria-activedescendant');
}
function insertMention(name,fromList=false) {
  const query=mentionQuery();
  const start=query && (fromList || !mentionList.hidden || !query.query)?query.start:chat.selectionStart;
  let end=chat.selectionEnd;
  if(chat.value[end]===' ') end++;
  const gap=start && !/\s/u.test(chat.value[start-1])?' ':'';
  chat.setRangeText(gap+'@'+name+' ',start,end,'end');
  closeMentions();
  chat.focus({preventScroll:true});
  chat.dispatchEvent(new Event('input',{bubbles:true}));
}
function selectMention(index) {
  const options=mentionList.children;
  options[selectedMention]?.setAttribute('aria-selected','false');
  selectedMention=(index+options.length)%options.length;
  const option=options[selectedMention];
  option.setAttribute('aria-selected','true');
  chat.setAttribute('aria-activedescendant',option.id);
  // Only scroll the list; scrollIntoView would also move the chat history.
  if(option.offsetTop<mentionList.scrollTop) mentionList.scrollTop=option.offsetTop;
  else if(option.offsetTop+option.offsetHeight>mentionList.scrollTop+mentionList.clientHeight)
    mentionList.scrollTop=option.offsetTop+option.offsetHeight-mentionList.clientHeight;
}
function updateMention() {
  const token=mentionQuery();
  if(document.activeElement!==chat || composing || !token){closeMentions();return;}
  const people=[actorMention,...group.members.values()].filter(p=>p.name.toLocaleLowerCase().includes(token.query));
  if(!people.length){closeMentions();return;}
  const fragment=document.createDocumentFragment();
  for(const person of people){
    const option=document.createElement('button');
    option.type='button';option.tabIndex=-1;option.setAttribute('role','option');
    option.id='mention-option-'+person.id;option.dataset.name=person.name;
    option.setAttribute('aria-selected','false');
    const face=document.createElement('span');face.className='mention-face';face.setAttribute('aria-hidden','true');
    if(person.avatar){
      const img=new Image(24,24);img.alt='';img.loading='lazy';
      img.onerror=()=>{face.textContent=Array.from(person.name)[0] || '';};
      img.src=person.avatar;face.append(img);
    }else face.textContent=Array.from(person.name)[0] || '';
    option.append(face,person.name);fragment.append(option);
  }
  mentionList.replaceChildren(fragment);mentionList.hidden=false;
  selectedMention=-1;selectMention(0);
}
function handleMentionKey(event) {
  if(mentionList.hidden || composing || event.isComposing || event.keyCode===229) return false;
  switch(event.key){
    case 'ArrowDown': selectMention(selectedMention+1);break;
    case 'ArrowUp': selectMention(selectedMention-1);break;
    case 'Enter':
      if(event.shiftKey) return false;
      insertMention(mentionList.children[selectedMention].dataset.name,true);break;
    case 'Escape': closeMentions();break;
    default:return false;
  }
  event.preventDefault();return true;
}
function bindRoomMentions() {
  mentionList.addEventListener('mousedown',event=>event.preventDefault());
  mentionList.addEventListener('click',event=>{
    const option=event.target.closest('[role=option]');
    if(option) insertMention(option.dataset.name,true);
  });
  chat.addEventListener('click',updateMention);
  chat.addEventListener('keyup',event=>{
    if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) updateMention();
  });
  chat.addEventListener('focus',updateMention);
  chat.addEventListener('blur',closeMentions);
  chat.addEventListener('compositionstart',closeMentions);
  chat.addEventListener('compositionend',updateMention);
  bindChatHold(document.querySelector('[data-aling-header]'),()=>insertMention(mascotName));
}
function roomTags(body,members=group.members.values()) {
  if(!/[@＠]/u.test(body))return [];
  const people=[actorMention,{id:'actor',name:'影帝'},...members].sort((a,b)=>b.name.length-a.name.length);
  const tags=[];
  for(const at of body.matchAll(/[@＠]/gu)){
    if(at.index<(tags.at(-1)?.end || 0) || (at.index && /[\w.+@＠-]/u.test(body[at.index-1])))continue;
    const tail=body.slice(at.index+1);
    const person=people.find(p=>tail.startsWith(p.name) && !/^[\p{L}\p{N}_]/u.test(tail.slice(p.name.length)));
    if(person)tags.push({person,start:at.index,end:at.index+1+person.name.length});
  }
  return tags;
}
function appendMentionText(paragraph,item) {
  let offset=0;
  for(const {person,start,end} of roomTags(item.body,item.mentions)){
    const mark=document.createElement('span');mark.className='chat-mention';
    if(String(person.id)===String(group.me?.id))mark.classList.add('mentions-me');
    mark.textContent=item.body.slice(start,end);
    paragraph.append(item.body.slice(offset,start),mark);offset=end;
  }
  paragraph.append(item.body.slice(offset));
}
