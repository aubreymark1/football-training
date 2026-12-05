// Local design preview. Authenticated team members use the club service.
const previewArt=__MOMENT_ART_PACK__;
const shareArt=new RegExp(previewArt.request,'i'),holdArt=new RegExp(previewArt.hold,'i');
function wantsMoment(text){return Boolean(text && shareArt.test(text) && !holdArt.test(text));}
const diaryAsk=new RegExp(previewArt.diary_ask),diaryPublish=new RegExp(previewArt.diary_publish);
const diarySubject=new RegExp(previewArt.diary_subject),memberDiary=new RegExp(previewArt.diary_own_member);
function diaryIntent(text){
  if(!text || memberDiary.test(text))return null;
  if(!holdArt.test(text) && diarySubject.test(text) && (shareArt.test(text)||diaryPublish.test(text)))return 'publish';
  return diaryAsk.test(text)?'ask':null;
}
function createGroupPreview() {
  const key='lingnan-team-preview-v1';
  const portraits=__PREVIEW_AVATARS__;
  function withPortrait(person) {
    const index=parseInt(String(person.id).replaceAll('-','').slice(-8),16) || 0;
    return {...person,avatar:portraits[index%portraits.length]};
  }
  const me={id:crypto.randomUUID(),name:'本机队员'};
  try {
    const saved=JSON.parse(sessionStorage.getItem(key+'-member') || 'null');
    if(saved?.id && saved.name) Object.assign(me,saved);
    sessionStorage.setItem(key+'-member',JSON.stringify(me));
  } catch {}
  const memory=[],photos=new Map(),receipts=new Map(),localPosts=[],localDiaries=new Map();
  let memoryFeedVersion=0;
  const memoryReactions=new Map();
  const voice=__MOMENT_BANTER__;
  const weekly=__WEEKLY_RULES__;
  let nextWeekCheck=0;
  let db=null,channel=null;
  const ready=(async()=>{
    try {
      db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open(key,5);
        request.onblocked=()=>composerNotice('另一个标签页还开着旧版群聊。刷新那一页后，这里的表情就能同步。');
        request.onupgradeneeded=()=>{
          if(!request.result.objectStoreNames.contains('messages')) {
            const turns=request.result.createObjectStore('messages',{keyPath:'id',autoIncrement:true});
            turns.createIndex('request','request',{unique:true});
            request.result.createObjectStore('members',{keyPath:'id'});
          }
          if(!request.result.objectStoreNames.contains('receipts')) request.result.createObjectStore('receipts');
          if(!request.result.objectStoreNames.contains('moments')) {
            const posts=request.result.createObjectStore('moments',{keyPath:'id'});posts.createIndex('theme','theme');
          }
          if(!request.result.objectStoreNames.contains('feedUpdates')) request.result.createObjectStore('feedUpdates');
          if(!request.result.objectStoreNames.contains('diaries')) request.result.createObjectStore('diaries',{keyPath:'day'});
          const turns=request.transaction.objectStore('messages');
          if(!turns.indexNames.contains('sticker')) turns.createIndex('sticker','sticker');
          if(!request.result.objectStoreNames.contains('reactions')) {
            request.result.createObjectStore('reactions',{keyPath:'id'}).createIndex('revision','revision',{unique:true});
          }
        };
        request.onsuccess=()=>{
          request.result.onversionchange=()=>request.result.close();
          if(attachmentStatus.textContent.startsWith('另一个标签页还开着旧版群聊')) composerNotice();
          resolve(request.result);
        };
        request.onerror=()=>reject(request.error);
      });
      if(typeof BroadcastChannel==='function') {
        channel=new BroadcastChannel(key);
        channel.onmessage=()=>{
          if(location.hash.startsWith('#moments')) void showLocalMoments();
          else if(!document.hidden) void syncGroup(true);
        };
      }
      const refreshOpenFeed=()=>{if(!document.hidden && location.hash.startsWith('#moments')) void showLocalMoments();};
      document.addEventListener('visibilitychange',refreshOpenFeed);
      window.addEventListener('pageshow',refreshOpenFeed);
      window.addEventListener('focus',refreshOpenFeed);
    } catch {db=null;}
  })();
  function read(request) {
    return new Promise((resolve,reject)=>{
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
    });
  }
  function markFeed(tx){
    if(tx)tx.objectStore('feedUpdates').put(crypto.randomUUID(),'latest');
    else memoryFeedVersion++;
  }
  async function feedRevision(){
    await ready;
    return db?await read(db.transaction('feedUpdates').objectStore('feedUpdates').get('latest')):memoryFeedVersion;
  }
  async function storeFile(file) {
    // WebKit file:// previews cannot persist a File directly in IndexedDB.
    return {bytes:await file.arrayBuffer(),name:file.name,type:file.type,modified:file.lastModified};
  }
  function loadFile(stored) {
    return stored instanceof Blob?stored:new File([stored.bytes],stored.name,{type:stored.type,lastModified:stored.modified});
  }
  async function sessionInfo() {
    await ready;
    if(!db) return {me,members:[withPortrait(me)],scope:'单窗口预览'};
    const tx=db.transaction('members','readwrite'),store=tx.objectStore('members');
    store.put(me);
    return {me,members:(await read(store.getAll())).map(withPortrait),scope:'本机群聊预览'};
  }
  async function rename(name) {
    me.name=name;
    try {sessionStorage.setItem(key+'-member',JSON.stringify(me));} catch {}
    const info=await sessionInfo();channel?.postMessage('members');return info;
  }
  function localWeeklyAnswer(target,question) {
    if(new RegExp(weekly.discuss).test(question))return null;
    const facts=target.facts || {};
    let keys=Object.keys(weekly.lookup).filter(k=>new RegExp(weekly.lookup[k]).test(question));
    if(!keys.length && /几点|什么时间|在哪里|在哪儿|在哪|哪天/.test(question)) keys=['session','game'];
    if(keys.length) return keys.filter(k=>facts[k]).map(k=>facts[k].text).join('\n') || '发这条周报时，球队还没发布这项记录。';
    if(/哪些记录|看了什么|依据|来源/.test(question))return Object.keys(facts).length?'我看的是'+Object.values(facts).map(f=>f.label).join('、')+'，点「看球队记录」能回到原处。':'这条周报还没有可引用的球队记录。';
    return null;
  }
  function addReply(question,member,source,add,target,turns,posts) {
    if(question===null) return;
    function saveArt(post){
      if(posts)posts.add(post);else localPosts.push(post);
      markFeed(posts?.transaction);
    }
    const diary=diaryIntent(question);
    if(diary){
      const when=Date.now(),day=new Date(when+8*3600000).toISOString().slice(0,10);
      const store=turns?.transaction.objectStore('diaries');
      function reply(history){
        let entry=history.find(d=>d.day===day);
        if(!entry){
          const catalog=Object.entries(previewArt.art).filter(([,art])=>art.diary);
          const match=catalog.filter(([,art])=>new RegExp(art.match,'i').test(question));
          const candidates=match.length?match:catalog;
          const last=key=>history.filter(d=>d.art===key).map(d=>d.day).sort().at(-1)||'';
          const sorted=candidates.slice().sort(([a],[b])=>last(a).localeCompare(last(b)));
          const least=sorted.filter(([key])=>last(key)===last(sorted[0][0]));
          const [key,art]=least[Math.floor(Math.random()*least.length)];
          entry={day,art:key,note:art.diary[history.filter(d=>d.art===key).length%art.diary.length]};
        }
        if(diary==='publish' && !entry.post){
          entry.post=source;
          saveArt({id:'art-'+source,art:entry.art,name:mascotName,note:entry.note,when,likes:[],replies:[]});
        }
        if(store)store.put(entry);else localDiaries.set(day,entry);
        add({kind:diary==='publish'?'moment':'text',member:null,name:mascotName,body:entry.note,sentAt:when,
          replyTo:source,requester:member,momentId:diary==='publish'?entry.post:null});
      }
      if(store){const lookup=store.getAll();lookup.onsuccess=()=>reply(lookup.result);}else reply([...localDiaries.values()]);
      return;
    }
    if(wantsMoment(question) && memberDiary.test(question)){
      add({kind:'text',member:null,name:mascotName,body:'你的训练可以在打卡时发到动态，我把署名留给你。',sentAt:Date.now(),replyTo:source,requester:member});return;
    }
    if(wantsMoment(question)){
      const publish=history=>{
        const last=new Map();
        for(const p of history)if(p.art)last.set(p.art,Math.max(last.get(p.art)||0,p.when));
        const entries=Object.entries(previewArt.art);
        const exact=entries.filter(([,item])=>question.includes(item.title));
        const matches=entries.filter(([,item])=>new RegExp(item.match,'i').test(question));
        const options=exact.length?exact:matches.length?matches:entries;
        const earliest=Math.min(...options.map(([key])=>last.get(key)||0));
        const choices=options.filter(([key])=>(last.get(key)||0)===earliest);
        const [key,art]=choices[Math.floor(Math.random()*choices.length)],when=Date.now();
        const post={id:'art-'+source,art:key,name:mascotName,note:art.caption,when,likes:[],replies:[]};
        saveArt(post);
        add({kind:'moment',member:null,name:mascotName,body:'发了，《'+art.title+'》。',sentAt:when,replyTo:source,requester:member,momentId:source});
      };
      if(posts){const all=posts.getAll();all.onsuccess=()=>publish(all.result);}
      else publish(localPosts);
      return;
    }
    const create=new RegExp(weekly.create).test(question);
    const personal=groupPatterns.workout.test(question);
    const direct=target?.kind==='weekly' && !create && !personal?localWeeklyAnswer(target,question):null;
    const asked=new RegExp(stickerPack.request,'i').test(question) || (target?.sticker && new RegExp(stickerPack.again).test(question));
    const roast=new RegExp(stickerPack.roast,'i').test(question),social=roast || new RegExp(stickerPack.social,'i').test(question);
    const compose=asked && new RegExp(stickerPack.compose).test(question),original=target?.stickerCaption || target?.body;
    const serious=new RegExp(stickerPack.serious,'i');
    if(!direct && (asked||social) && !serious.test(question) && !((compose||social) && original && serious.test(original))) {
      let options=illustratedStickers.filter(row=>question.includes(row[1]) || new RegExp(row[2],'i').test(question));
      if(!options.length && (compose||social) && original) options=illustratedStickers.filter(row=>new RegExp(row[2],'i').test(original));
      if(!options.length && (asked || roast)) {
        options=/足球|球场/.test(question)?stickerPack.terrace:/你自己/.test(question)?stickerPack.actor:illustratedStickers;
      }
      if(options.length) {
        const used=new Map();
        const deliver=()=>{
          const [sticker,,,line]=options.reduce((a,b)=>(used.get(a[0])||0)<=(used.get(b[0])||0)?a:b);
          const given=compose?new RegExp(stickerPack.caption).exec(question):null;
          const stickerCaption=compose?(given?.slice(1).find(Boolean)?.trim() || original || line):null;
          add({member:null,name:mascotName,body:asked?'':line,kind:'sticker',sticker,stickerCaption,sentAt:Date.now(),replyTo:source,requester:member,hasPhoto:false});
        };
        if(turns) {
          const lookup=turns.index('sticker').openKeyCursor();
          lookup.onsuccess=()=>{const c=lookup.result;if(c){used.set(c.key,c.primaryKey);c.continue();}else deliver();};
        } else {for(const m of memory)if(m.sticker) used.set(m.sticker,m.id);deliver();}
        return;
      }
    }
    const supported=personal || groupPatterns.card.test(question) && !groupPatterns.conversation.test(question) && (target?.kind!=='weekly'||create)
      || /^(?:在吗|在不在|嗨|你好|hey|hi|你是谁|你叫什么)[？?！!。\s]*$/i.test(question);
    add({member:null,name:mascotName,body:direct || (supported?question:'本机预览的开放问答需要连接球队模型服务。'),
      kind:direct?'text':supported?'card':'error',sentAt:Date.now(),replyTo:source,requester:member,hasPhoto:false});
  }
  async function post(text,photo,token,quote) {
    await ready;
    const target=quote==null?null:db?await read(db.transaction('messages').objectStore('messages').get(quote)):memory.find(m=>m.id===quote);
    if(quote!=null && !target)throw new Error('找不到引用的群消息。');
    const explicit=groupQuestion(text),addressed=explicit ?? (target?.member===null && text?text:null),request=me.id+'/'+token;
    const row={member:me.id,name:me.name,body:text,sentAt:Date.now(),kind:'text',request,quote,hasPhoto:Boolean(photo)};
    if(/[@＠]/u.test(text)){
      const people=new Map();
      for(const {person} of roomTags(text)) if(person.id!=='actor')people.set(person.id,{id:person.id,name:person.name});
      row.mentions=[...people.values()];
    }
    if(photo) row.file=await storeFile(photo.file);
    if(!db) {
      const previous=memory.find(x=>x.request===request);
      if(previous) return {id:previous.id};
      row.id=memory.length+1;memory.push(row);
      addReply(addressed,me.id,row.id,reply=>memory.push({...reply,id:memory.length+1}),target);
      return {id:row.id};
    }
    const id=await new Promise((resolve,reject)=>{
      const diary=diaryIntent(addressed),art=wantsMoment(addressed)||diary==='publish';
      const stores=['messages'];
      if(art)stores.push('moments','feedUpdates');
      if(diary)stores.push('diaries');
      const tx=db.transaction(stores,'readwrite'), turns=tx.objectStore('messages');
      let id;
      const old=turns.index('request').getKey(request);
      old.onsuccess=()=>{
        if(old.result!==undefined) {id=old.result;return;}
        const inserted=turns.add(row);
        inserted.onsuccess=()=>{id=inserted.result;addReply(addressed,me.id,id,reply=>turns.add(reply),target,turns,art?tx.objectStore('moments'):null);};
      };
      tx.oncomplete=()=>resolve(id);
      tx.onabort=()=>reject(tx.error || new Error('本机群消息未能保存。'));
    });
    channel?.postMessage('turn');return {id};
  }
  async function weeklyIfDue() {
    const now=Date.now();
    if(now<nextWeekCheck)return;
    const day=86400000,zone=8*3600000,local=new Date(now+zone);
    const mondayDay=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()-(local.getUTCDay()+6)%7);
    const monday=mondayDay-zone,due=monday+weekly.hour*3600000,week=new Date(mondayDay).toISOString().slice(0,10);
    if(now<due){nextWeekCheck=due;return;}
    const request='weekly/'+week;
    const exists=db?await read(db.transaction('messages').objectStore('messages').index('request').getKey(request)):memory.find(m=>m.request===request);
    if(!exists){
      const previous=monday-7*day,within=t=>t>=previous && t<monday;
      const [posts,turns]=db?await Promise.all(['moments','messages'].map(name=>read(db.transaction(name).objectStore(name).getAll()))):[localPosts,memory];
      const activity=posts.filter(p=>!p.art && within(p.when)),discussion=turns.filter(m=>m.member!=null && within(m.sentAt));
      const facts={};
      if(activity.length) {
        const people=new Set(activity.map(p=>p.member)).size,total=activity.reduce((n,p)=>n+p.minutes,0);
        facts.activity={label:'上周训练动态',text:'上周动态里有'+people+'人打卡，共'+activity.length+'次、'+total+'分钟。',target:new Date(mondayDay-7*day).toISOString().slice(0,10)};
      }
      let most=0;
      for(const [topic,pattern] of Object.entries(weekly.topics)){
        const regex=new RegExp(pattern),hits=discussion.filter(m=>regex.test(m.body));
        if(hits.length>most){most=hits.length;facts.talk={label:'群里那段讨论',text:'上周群里有'+most+'条消息提到'+topic+'。',target:hits.at(-1).id};}
      }
      const lines=Object.values(facts).map(f=>f.text);
      if(!lines.length){nextWeekCheck=due+7*day;return;}
      const row={member:null,name:mascotName,kind:'weekly',week,facts,request,sentAt:now,hasPhoto:false,
        body:lines.join('\n')};
      if(db){
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('messages','readwrite'),store=tx.objectStore('messages'),lookup=store.index('request').getKey(request);
          lookup.onsuccess=()=>{if(lookup.result===undefined)store.add(row);};
          tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        });
      } else if(!memory.some(m=>m.request===request)) memory.push({...row,id:memory.length+1});
      channel?.postMessage('weekly');
    }
    nextWeekCheck=due+7*day;
  }
  const reactionView=row=>({id:row.id,revision:row.revision,items:Object.entries(row.people).map(
    ([key,people])=>({key,count:people.length,mine:people.includes(me.id)}))});
  async function react(id,key,active) {
    await ready;
    function update(existing,clock) {
      const row=existing || {id,revision:0,people:{}}, members=new Set(row.people[key]||[]);
      if(members.has(me.id)===active) return row;
      if(active) members.add(me.id);else members.delete(me.id);
      if(members.size) row.people[key]=[...members];else delete row.people[key];
      row.revision=clock+1;return row;
    }
    if(!db) {
      if(!memory.some(m=>m.id===id)) throw new Error('找不到这条群消息。');
      const row=update(memoryReactions.get(id),Math.max(0,...Array.from(memoryReactions.values(),r=>r.revision)));
      if(row.revision) memoryReactions.set(id,row);
      return reactionView(row);
    }
    const row=await new Promise((resolve,reject)=>{
      const tx=db.transaction(['messages','reactions'],'readwrite'), store=tx.objectStore('reactions');
      const exists=tx.objectStore('messages').getKey(id), current=store.get(id), clock=store.index('revision').openKeyCursor(null,'prev');
      let row;
      clock.onsuccess=()=>{
        if(exists.result===undefined){tx.abort();return;}
        const rev=current.result?.revision||0;
        row=update(current.result,clock.result?.key||0);
        if(row.revision!==rev) store.put(row);
      };
      tx.oncomplete=()=>resolve(row);tx.onabort=()=>reject(tx.error||new Error('这条回应未能保存。'));
    });
    channel?.postMessage('reaction');return reactionView(row);
  }
  async function feed(after,reactionsAfter=0) {
    await ready;
    await weeklyIfDue();
    const tx=db?.transaction(['messages','reactions']);
    const [rows,changes]=tx?await Promise.all([
      read(tx.objectStore('messages').getAll(IDBKeyRange.lowerBound(after,true),101)),
      read(tx.objectStore('reactions').index('revision').getAll(IDBKeyRange.lowerBound(reactionsAfter,true),101))
    ]):[memory.filter(m=>m.id>after).slice(0,101),[...memoryReactions.values()].filter(r=>r.revision>reactionsAfter).sort((a,b)=>a.revision-b.revision)];
    const slice=rows.slice(0,100);
    for(const item of slice) if(item.file && !photos.has(item.id)) {
      const file=loadFile(item.file);
      photos.set(item.id,{file,src:URL.createObjectURL(file)});
    }
    const reactions=changes.slice(0,100).map(reactionView);
    return {messages:slice,more:rows.length>100 || changes.length>100,working:false,
      reactions,reactionCursor:reactions.at(-1)?.revision ?? reactionsAfter};
  }
  async function localReceipt(source,record,evidence) {
    const id=me.id+'/'+source;
    const proof=record?await storeFile(evidence.file):null;
    let theme;
    if(record) {
      const details=[evidence.note,record.sport,record.task];
      const match=(entry,text)=>new RegExp(entry.match,'i').test(text);
      theme=match(voice[0],details.join(' '))?voice[0]:
        details.map(text=>voice.slice(1,-1).find(entry=>match(entry,text))).find(Boolean) || voice.at(-1);
    }
    const post=n=>({id:source,member:me.id,name:me.name,sport:record.sport,minutes:record.minutes,task:record.task,
      when:record.when,note:evidence.note,file:proof,theme:theme.match,comment:theme.lines[n%theme.lines.length].replace('{分钟}',record.minutes)});
    if(!db) {
      if(record && !receipts.has(id)) {
        receipts.set(id,record);localPosts.push(post(localPosts.filter(p=>p.theme===theme.match).length));markFeed();
      }
      return receipts.get(id);
    }
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(record?['receipts','moments','feedUpdates']:['receipts'],record?'readwrite':'readonly'), table=tx.objectStore('receipts');
      let result;
      const lookup=table.get(id);
      lookup.onsuccess=()=>{
        result=lookup.result;
        if(!result && record){
          result=record;table.put(record,id);
          const posts=tx.objectStore('moments'), count=posts.index('theme').count(theme.match);
          count.onsuccess=()=>{posts.add(post(count.result));markFeed(tx);};
        }
      };
      tx.oncomplete=()=>{if(record) channel?.postMessage('moment');resolve(result);};tx.onabort=()=>reject(tx.error);
    });
  }
  async function moments(){
    await ready;
    const posts=db?await read(db.transaction('moments').objectStore('moments').getAll()):localPosts;
    return posts.map(post=>post.art?post:{...post,file:loadFile(post.file)});
  }
  async function momentInteraction(id,action,value,replyTo=''){
    const change=post=>{
      if(!post)throw Error('找不到这条动态。');
      post.likes??=[];post.replies??=[];
      if(action==='like'){
        const index=post.likes.findIndex(person=>person.id===me.id);
        if(index>=0)post.likes.splice(index,1);else post.likes.push({id:me.id,name:me.name});
      }else if(action==='comment' && value.trim() && value.trim().length<=300){
        if(replyTo && !(replyTo==='actor' && post.comment) && !post.replies.some(reply=>reply.id===replyTo))
          throw Error('这条评论已不可回复。可以取消回复，继续评论这条动态。');
        post.replies.push({id:crypto.randomUUID(),user:me.id,name:me.name,text:value.trim(),replyTo});
      }else if(action==='delete')post.replies=post.replies.filter(reply=>reply.user!==me.id||reply.id!==value);
    };
    await ready;
    if(!db){change(localPosts.find(post=>post.id===id));markFeed();return;}
    await new Promise((resolve,reject)=>{
      const tx=db.transaction(['moments','feedUpdates'],'readwrite'),store=tx.objectStore('moments'),request=store.get(id);
      request.onsuccess=()=>{
        try{change(request.result);store.put(request.result);markFeed(tx);}
        catch(error){tx.abort();reject(error);}
      };
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('这条动态未能更新。'));
    });
    channel?.postMessage('moment');
  }
  return {sessionInfo,post,feed,react,rename,localReceipt,moments,feedRevision,momentInteraction,imageUrl:id=>photos.get(id)?.src,evidence:async id=>photos.get(id)?.file};
}

const momentImages=new Map();
function localMoment(post){
  const article=document.createElement('article');
  article.className='moment';article.id='moment-'+post.id;
  article.innerHTML=`<span class="moment-avatar"></span><div class="moment-body">
    <div class="moment-head"><span class="moment-author"></span><time></time></div>
    <p class="moment-note"></p><div class="moment-image"><img></div>
    <div class="moment-meta"><div class="moment-bar-actions"><button class="moment-btn" type="button" data-like></button>
    <button class="moment-btn" type="button" data-comment-open>评论</button></div></div>
    <div class="moment-interactions"></div><div class="moment-comment-box">
    <div class="moment-reply-target" hidden><span></span><button type="button" data-clear-reply>取消</button></div>
    <form><input type="hidden" name="reply_to"><input name="content" maxlength="300" required aria-label="评论内容" placeholder="写评论">
    <button class="smallbtn" type="submit">发送</button></form><p class="moment-comment-status" role="status"></p></div></div>`;
  const find=selector=>article.querySelector(selector),box=find('.moment-comment-box'),form=box.querySelector('form');
  const face=find('.moment-avatar'),note=find('.moment-note'),picture=find('.moment-image img');
  find('.moment-author').textContent=post.name;note.textContent=post.note || '';
  const time=find('time');time.dateTime=new Date(post.when).toISOString();
  time.textContent=new Intl.DateTimeFormat('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(post.when);
  if(post.art){
    face.classList.add('moment-actor');const actor=new Image(36,36);actor.alt='';actor.src=previewArt.avatar;face.append(actor);
    const art=previewArt.art[post.art],link=document.createElement('a');
    link.className='moment-image moment-art';link.href=art.src;link.setAttribute('aria-label','放大'+art.title);
    picture.parentElement.replaceWith(link);link.append(picture);
    picture.alt=art.alt;picture.src=art.src;picture.width=picture.height=480;
    link.onclick=event=>{
      event.preventDefault();
      const dialog=document.createElement('dialog');dialog.className='local-art-zoom';
      const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭大图');
      dialog.setAttribute('aria-label',art.title);dialog.append(picture.cloneNode(),close);document.body.append(dialog);
      close.onclick=()=>dialog.close();dialog.onclick=e=>{if(e.target===dialog)dialog.close();};
      dialog.addEventListener('close',()=>{dialog.remove();link.focus({preventScroll:true});},{once:true});dialog.showModal();
    };
  }else{
    face.classList.add('local-player');face.textContent=Array.from(post.name)[0];face.setAttribute('aria-hidden','true');
    const training=document.createElement('p');training.className='moment-training';
    const title=document.createElement('strong'),meta=document.createElement('span');
    title.textContent=post.task;meta.className='moment-meta-tag';meta.textContent=post.sport+' · '+post.minutes+' min';
    training.append(title,' ',meta);note.before(training);if(!post.note)note.remove();
    if(!momentImages.has(post.id)) momentImages.set(post.id,URL.createObjectURL(post.file));
    picture.src=momentImages.get(post.id);picture.alt='训练截图';
  }
  const status=box.querySelector('.moment-comment-status');
  async function act(control,action,value,replyTo=''){
    if(control.disabled)return;
    control.disabled=true;
    try{
      await group.transport.momentInteraction(post.id,action,value,replyTo);
      if(action==='comment' && form.elements.content.value===value && form.elements.reply_to.value===replyTo){
        form.elements.content.value='';setMomentReply(box);
      }
      await showLocalMoments();
    }catch(error){box.classList.add('is-open');status.textContent=error.message;}
    finally{control.disabled=false;}
  }
  find('[data-like]').onclick=e=>act(e.currentTarget,'like');
  form.onsubmit=e=>{e.preventDefault();if(form.elements.content.value.trim())void act(form.querySelector('button'),'comment',form.elements.content.value,form.elements.reply_to.value);};
  article.addEventListener('click',e=>{
    const remove=e.target.closest('[data-delete-comment]');
    if(remove)void act(remove,'delete',remove.dataset.deleteComment);
  });
  return article;
}
function updateLocalComments(article,post,viewer){
  const likes=post.likes || [],replies=post.replies || [];
  const liked=likes.some(person=>String(person.id)===String(viewer.id)),like=article.querySelector('[data-like]');
  like.textContent=liked?'♥ 取消':'♡ 赞';like.setAttribute('aria-label',liked?'取消点赞':'点赞');like.classList.toggle('is-liked',liked);
  const slot=article.querySelector('.moment-interactions'),fragment=document.createDocumentFragment();
  if(likes.length){
    const names=document.createElement('p');names.className='moment-likes';names.textContent='♡ '+likes.map(p=>p.name).join('，');fragment.append(names);
  }
  const all=post.comment?[{id:'actor',name:mascotName,text:post.comment},...replies]:replies;
  const names=new Map(all.map(reply=>[reply.id,reply.name]));
  for(const reply of all){
    const row=document.createElement('div'),line=document.createElement('button'),name=document.createElement('strong');
    row.className='moment-comment';row.dataset.commentId=reply.id;if(reply.id==='actor')row.dataset.companionComment='';
    line.type='button';line.className='moment-comment-line';line.dataset.commentOpen='';line.dataset.replyTo=reply.id;
    line.dataset.replyName=reply.name;line.title='回复'+reply.name;name.textContent=reply.name;line.append(name);
    if(names.has(reply.replyTo)){
      const target=document.createElement('strong');target.textContent=names.get(reply.replyTo);line.append(' 回复 ',target);
    }
    line.append('：'+reply.text);row.append(line);
    if(String(reply.user)===String(viewer.id)){
      const remove=document.createElement('button');remove.className='moment-hide';remove.type='button';
      remove.textContent='删除';remove.dataset.deleteComment=reply.id;row.append(remove);
    }
    fragment.append(row);
  }
  slot.replaceChildren(fragment);slot.hidden=!slot.childElementCount;
}
let localFeedTimer,localFeedRender=0,lastFeedRevision,lastFeedRoute;
async function showLocalMoments() {
  const page=document.querySelector('#preview-moments .moments-feed');
  clearTimeout(localFeedTimer);
  if(!page || document.getElementById('preview-moments').hidden) return;
  const route=location.hash,render=++localFeedRender;
  try {
    const revision=await group.transport.feedRevision();
    if(render!==localFeedRender || (lastFeedRoute===route && lastFeedRevision===revision))return;
    const [posts,identity]=await Promise.all([group.transport.moments(),group.transport.sessionInfo()]);
    if(render!==localFeedRender || location.hash!==route || page.closest('main').hidden)return;
    const date=location.hash.slice('#moments/'.length);
    const start=/^\d{4}-\d\d-\d\d$/.test(date)?Date.parse(date+'T00:00:00+08:00'):NaN;
    const single=/^art-\d+$/.test(date);
    const visible=single?posts.filter(p=>p.id===date):Number.isFinite(start)?posts.filter(p=>!p.art && p.when>=start && p.when<start+7*86400000):posts;
    if(lastFeedRoute!==route)page.replaceChildren();
    if(single && !page.querySelector('.section-link')){
      const all=document.createElement('a');all.className='section-link';all.href='#moments';all.textContent='全部动态';page.prepend(all);
    }
    const byId=new Map([...page.querySelectorAll('article')].map(article=>[article.id,article]));
    page.querySelector('.empty')?.remove();
    let next=page.querySelector('article');
    for(const post of visible.slice().sort((a,b)=>b.when-a.when)){
      const article=byId.get('moment-'+post.id) || localMoment(post);
      byId.delete(article.id);updateLocalComments(article,post,identity.me);
      if(article!==next)page.insertBefore(article,next);
      next=article.nextElementSibling;
    }
    for(const stale of byId.values())stale.remove();
    if(!visible.length){
      const empty=document.createElement('p');empty.className='empty';empty.textContent='还没有动态';page.append(empty);
    }
    lastFeedRoute=route;lastFeedRevision=revision;
  } catch {if(render===localFeedRender){lastFeedRoute=null;page.textContent='本机球队动态读取失败。';}}
  finally {
    if(render===localFeedRender && !page.closest('main').hidden)localFeedTimer=setTimeout(showLocalMoments,2200);
  }
}
