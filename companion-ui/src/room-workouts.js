function workoutLink(label,path='',proposal=null){
  const base=window.clubChat?'../workouts':'https://lingnanunited.site/football/workouts';
  const fragment=proposal?'#room-plan='+encodeURIComponent(JSON.stringify(proposal)):'';
  return '<a class="smallbtn" href="'+esc(base+path+fragment)+'">'+esc(label)+'</a>';
}

function lessonWorkoutLink(goal,minutes,experience,blocks){
  const times=splitTime(minutes,lessonData[goal].duration);
  const focus={tech:'skill',endurance:'engine',strength:'strength',speed:'speed'}[goal];
  const row=(id,sets,target,rest=0)=>({id,sets,target,rest,kg:0});
  const items=blocks.map(([,name],i)=>{
    if(i===0)return row(goal==='endurance'?'easy-run':'dynamic-warmup',1,times[i]);
    if(goal==='endurance' && i===2)return row('cooldown-walk',1,times[i]);
    if(goal==='endurance' && i===1 && experience==='new')return row('easy-run',1,times[i]);
    const custom={...row('custom',1,times[i]),name,focus,unit:'min'};
    if(i===1 && minutes===30){
      if(goal==='tech')Object.assign(custom,{sets:2,target:4,rest:120});
      if(goal==='endurance' && experience!=='new')Object.assign(custom,{sets:4,target:2,rest:120});
    }
    return custom;
  });
  return workoutLink('带到个人训练场','',{title:minutes+' 分钟 · '+goals[goal],items});
}

function showPersonalWorkout(text){
  const add=text.match(/^(?:请|麻烦|帮我|请帮我|影帝|把|将|给我|\s)*(.+?)(?:加到|加入|添加到|放进|放到|存入|保存到)(?:我[的]?|今天的|今日的|个人|的|\s)*(?:训练场|今日计划)[。！!\s]*$/s)
    || text.match(/(?:训练场|今日计划)[里中]?(?:加入|添加|加上|加|录入)[：:\s]*(.+)$/s);
  if(add){
    const prescription=add[1].trim().replace(/^(?:帮我|把|将)\s*/,'').replace(/[。！!]+$/,'');
    bot('',card('加入今日计划','<p>'+esc(prescription)+'</p><div class="actions">'+workoutLink('去训练场核对动作','',{text:prescription})+'</div>'),'filing');
    return;
  }
  const review=/复盘|分析|训练量|训练负荷|练得怎么样|训练怎么样|看看(?:我(?:的)?(?:最近|本周|这周)|最近|本周|这周)(?:的)?训练/.test(text);
  const logs=review||/手记|训练记录|练了什么/.test(text);
  const thisWeek=/本周|这周/.test(text);
  const title=review?(thisWeek?'本周训练复盘':'最近训练复盘'):logs?'我的训练手记':'我的今日计划';
  if(!window.clubChat){
    bot('',card(title,'<div class="actions">'+workoutLink(logs?'在官网看我的手记':'打开官网个人训练场',logs?'/history':'')+'</div>'),'filing');
    return;
  }
  const node=bot('',card(title,'<details class="source personal-workout"><summary>查看'+(logs?(thisWeek?'本周手记':'最近手记'):'计划动作')+'</summary><div data-private-workout aria-live="polite"></div></details><div class="actions">'+workoutLink(logs?'打开训练手记':'打开个人训练场',logs?'/history':'')+'</div>'),'filing');
  const details=node.querySelector('.personal-workout'), content=details.lastElementChild;
  let version=0;
  async function readMine(){
    const current=++version;
    if(!details.open)return;
    const owner=String(drawingTurn?.requester ?? node.dataset.owner);
    if(owner!==String(group.me?.id))return;
    const pinned=()=>node===lastRoomMessage() && atEndOfChat();
    const followLoading=pinned();
    content.textContent='读取中…';
    if(followLoading)chatScroller().scrollTop=chatScroller().scrollHeight;
    let follow;
    try{
      const result=logs?await window.clubChat.workoutLogs(thisWeek):await window.clubChat.workoutPlan();
      if(current!==version || !node.isConnected || owner!==String(group.me?.id))return;
      follow=pinned();
      content.replaceChildren();
      const list=document.createElement('ul');
      if(logs){
        if(review && result.logs.length){
          const records=/上次/.test(text)?result.logs.slice(0,1):result.logs;
          const seconds=records.reduce((n,x)=>n+x.seconds,0),sets=records.reduce((n,x)=>n+x.totals.sets,0);
          const duration=seconds>=60?Math.floor(seconds/60)+' 分钟'+(seconds%60?' '+seconds%60+' 秒':''):seconds+' 秒';
          const headline=document.createElement('strong');
          headline.textContent=(thisWeek?'本周':'最近')+' '+records.length+' 次 · '+duration+' · 实做 '+sets+' 组';
          content.append(headline);
          const rated=records.filter(x=>Number.isFinite(x.session_load));
          if(rated.length || /负荷/.test(text)){
            const load=document.createElement('p');
            load.textContent=rated.length?'已填用力评分的 '+rated.length+'/'+records.length+' 次，训练负荷合计 '+rated.reduce((n,x)=>n+x.session_load,0)+' 单位。':'补上训练用力评分后，可以估算训练负荷。';
            content.append(load);
          }
          result.logs=records;
        }
        for(const log of result.logs){
          const li=document.createElement('li'),link=document.createElement('a');
          link.href='../workouts/logs/'+encodeURIComponent(log.id);
          link.textContent=log.title+' · '+log.created.slice(5,10)+' · 实做 '+log.totals.sets+' 组';
          const repeat=document.createElement('a');
          repeat.className='section-link';repeat.textContent='沿用原计划';
          repeat.href='../workouts#room-plan='+encodeURIComponent(JSON.stringify({logId:log.id}));
          li.append(link,' · ',repeat);list.append(li);
        }
      }else{
        const heading=document.createElement('strong');heading.textContent=result.plan.title;content.append(heading);
        const units={reps:'次',sec:'秒',min:'分钟',m:'米',km:'公里'};
        for(const row of result.plan.items){
          const ex=result.moves.get(row.id)||row,li=document.createElement('li');
          const weight=row.assist_kg!==undefined?' · 助力 '+row.assist_kg+' kg':row.kg?' · '+row.kg+' kg':'';
          let sets=row.sets+' 组';
          if(row.sides){
            const left=row.sides.filter(side=>side==='left').length,right=row.sets-left;
            sets=left===right?'每侧 '+left+' 组':'左 '+left+' 组 · 右 '+right+' 组';
          }
          li.textContent=(ex.name||row.id)+' · '+sets+' × '+row.target+' '+units[row.unit||ex.unit]+weight+(row.per_set?'（有逐组调整）':'');
          list.append(li);
        }
      }
      if(list.children.length)content.append(list);
      else content.append(logs?'还没有完成的训练手记。':'今天还没有安排动作。');
    }catch(error){
      if(current!==version)return;
      follow=pinned();content.textContent=error.message;
    }
    if(follow)chatScroller().scrollTop=chatScroller().scrollHeight;
  }
  details.addEventListener('toggle',readMine);
  if(group.hydrated)details.open=true;
}
