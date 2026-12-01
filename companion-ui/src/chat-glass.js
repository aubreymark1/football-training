(function mountChatGlass() {
  const lens={
    control:composer, face:composer.querySelector('.glass-optics'),
    sample:document.createElement('canvas'), diffuse:document.createElement('canvas'),
  };
  const visibleMessages=new Set();
  const solid=matchMedia('(prefers-reduced-transparency:reduce),(prefers-contrast:more),(forced-colors:active)');
  const still=matchMedia('(prefers-reduced-motion:reduce)');
  const pad=12;
  const spread=5;
  let frame=0,bottomInset=0;
  let topFragment=null;

  function updateTopFragment(){
    let fragment=null;
    if(assistantScroll.scrollTop>0 && atEndOfChat()){
      const top=assistantScroll.getBoundingClientRect().top;
      const edge=parseFloat(getComputedStyle(assistantScroll).scrollPaddingTop);
      for(const note of visibleMessages){
        const box=note.getBoundingClientRect();
        if(box.top>=top || box.bottom<=top || note===messages.lastElementChild)continue;
        if(note.querySelector('.card,.week-sources,.message-reactions'))break;
        const line=parseFloat(getComputedStyle(note).lineHeight);
        const sticker=note.querySelector(':scope > .posted-sticker')?.getBoundingClientRect();
        const stickerTail=sticker && top>=sticker.top+sticker.height/2;
        if(box.bottom-top>edge+line && !stickerTail)break;
        // Keep any complete line of text, photograph or sticker at the boundary.
        const parts=note.querySelectorAll(':scope > p,.chat-caption,.chat-photo,.posted-sticker');
        const readable=Array.from(parts).some(part=>{
          if(!part.matches('p'))return part.getBoundingClientRect().top>=top;
          const range=document.createRange();range.selectNodeContents(part);
          return Array.from(range.getClientRects()).some(rect=>rect.width && rect.top>=top);
        });
        if(parts.length && !readable)fragment=note;
        break;
      }
    }
    if(fragment===topFragment)return;
    topFragment?.removeAttribute('data-edge-fragment');
    fragment?.setAttribute('data-edge-fragment','');
    topFragment=fragment;
  }

  // Each curved edge samples a different point of the scene. Its map only changes on resize.
  function sizeLens(lens,w,h) {
    const {face,sample,diffuse}=lens;
    face.width=w;face.height=h;sample.width=w+2*pad;sample.height=h+2*pad;
    diffuse.width=Math.ceil(sample.width/spread);diffuse.height=Math.ceil(sample.height/spread);
    lens.softPixels=diffuse.getContext('2d').createImageData(diffuse.width,diffuse.height);
    const radius=Math.min(w/2,h/2,parseFloat(getComputedStyle(composer).borderTopLeftRadius));
    const bevel=Math.min(9,radius*.36);
    const map=new Int32Array(w*h),blend=new Float32Array(w*h);
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      const px=x+.5,py=y+.5;
      const dx=px-Math.max(radius,Math.min(w-radius,px));
      const dy=py-Math.max(radius,Math.min(h-radius,py));
      const length=Math.hypot(dx,dy);
      const depth=radius-length;
      if(depth<0 || depth>=bevel)continue;
      const curve=1-depth/bevel;
      const travel=bevel*1.25*curve*curve;
      const sx=Math.round(x-dx/length*travel)+pad;
      const sy=Math.round(y-dy/length*travel)+pad;
      const index=y*w+x;
      map[index]=(sy*sample.width+sx)*4;
      blend[index]=Math.sqrt(curve);
    }
    lens.map=map;lens.blend=blend;
  }

  function overlaps(a,b){
    return a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top;
  }
  function paintMessages(ctx,area) {
    for(const message of visibleMessages){
      if(!overlaps(message.getBoundingClientRect(),area))continue;
      const blocks=message.classList.contains('user')?[message]:message.children;
      for(const block of blocks){
        const r=block.getBoundingClientRect();
        if(!overlaps(r,area))continue;
        const style=getComputedStyle(block);
        ctx.fillStyle=style.backgroundColor;
        ctx.beginPath();ctx.roundRect(r.left,r.top,r.width,r.height,parseFloat(style.borderTopLeftRadius)||0);ctx.fill();
        for(const pitch of block.querySelectorAll('.club-pitch canvas')){
          const bounds=pitch.getBoundingClientRect();
          if(overlaps(bounds,area))ctx.drawImage(pitch,bounds.left,bounds.top,bounds.width,bounds.height);
        }
      }
    }
  }
  function diffuseScene(source,w,h,lens,light){
    const {softPixels,diffuse}=lens,tones=softPixels.data;
    let strongest=0;
    for(let y=0;y<h;y+=spread) for(let x=0;x<w;x+=spread){
      const right=Math.min(x+spread,w),bottom=Math.min(y+spread,h);
      let red=0,green=0,blue=0;
      for(let sy=y;sy<bottom;sy++) for(let sx=x;sx<right;sx++){
        const i=(sy*w+sx)*4;
        red+=source[i];green+=source[i+1];blue+=source[i+2];
      }
      const count=(right-x)*(bottom-y);
      const i=((y/spread)*diffuse.width+x/spread)*4;
      tones[i]=red/count;tones[i+1]=green/count;tones[i+2]=blue/count;tones[i+3]=255;
      const luma=(.213*tones[i]+.715*tones[i+1]+.072*tones[i+2])/255;
      strongest=Math.max(strongest,light?1-luma:luma);
    }
    diffuse.getContext('2d').putImageData(softPixels,0,0);
    return strongest;
  }
  function paintLens(lens,light){
    const {control,face,sample,diffuse}=lens;
    const rect=control.getBoundingClientRect();
    const w=Math.round(rect.width),h=Math.round(rect.height);
    if(!w||!h)return;
    if(!lens.map || face.width!==w || face.height!==h)sizeLens(lens,w,h);
    const src=sample.getContext('2d',{willReadFrequently:true});
    const out=face.getContext('2d',{willReadFrequently:true});
    src.fillStyle=getComputedStyle(assistantView).backgroundColor;src.fillRect(0,0,sample.width,sample.height);
    const area={left:rect.left-pad,top:rect.top-pad,right:rect.right+pad,bottom:rect.bottom+pad};
    src.save();src.translate(-area.left,-area.top);
    paintMessages(src,area);src.restore();
    // A diffuse centre and a clearer bevel keep the controls readable over a moving card.
    const source=src.getImageData(0,0,sample.width,sample.height).data;
    const strongest=diffuseScene(source,sample.width,sample.height,lens,light);
    out.drawImage(diffuse,-pad,-pad,diffuse.width*spread,diffuse.height*spread);
    const pixels=out.getImageData(0,0,w,h),color=pixels.data;
    for(let i=0;i<lens.blend.length;i++){
      const weight=lens.blend[i];
      if(!weight)continue;
      const dst=i*4,from=lens.map[i];
      for(let ch=0;ch<3;ch++)color[dst+ch]+=(source[from+ch]-color[dst+ch])*weight;
    }
    out.putImageData(pixels,0,0);
    control.style.setProperty('--glass-opacity',(.27+.57*strongest).toFixed(2));
  }
  function paint(){
    frame=0;
    if(assistantView.hidden)return;
    assistantScroll.toggleAttribute('data-scrolled',assistantScroll.scrollTop>0);
    const theme=document.documentElement.dataset.theme;
    const bottom=composer.parentElement.offsetHeight;
    if(bottom!==bottomInset) {
      const followEnd=atEndOfChat();
      bottomInset=bottom;
      assistantScroll.style.setProperty('--chat-bottom-inset',bottom+'px');
      if(followEnd) assistantScroll.scrollTop=assistantScroll.scrollHeight;
    }
    updateTopFragment();
    if(!solid.matches)paintLens(lens,theme==='light');
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(paint);}
  const viewObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(entry.isIntersecting)visibleMessages.add(entry.target);
      else visibleMessages.delete(entry.target);
    }
    schedule();
  },{root:assistantScroll});
  new MutationObserver(records=>{
    for(const record of records)for(const node of record.addedNodes){
      if(node.nodeType===1)viewObserver.observe(node);
    }
    schedule();
  }).observe(messages,{childList:true});
  const sizes=new ResizeObserver(schedule);
  for(const element of [assistantScroll,composer.parentElement,messages])sizes.observe(element);
  new MutationObserver(schedule).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
  assistantScroll.addEventListener('scroll',schedule,{passive:true});
  messages.addEventListener('click',schedule);
  messages.addEventListener('load',schedule,true);
  solid.addEventListener('change',schedule);
  function resetGlint(){composer.style.removeProperty('--glint-x');composer.style.removeProperty('--glint-y');}
  function glint(event){
    if(still.matches||solid.matches)return;
    const r=composer.getBoundingClientRect();
    composer.style.setProperty('--glint-x',(event.clientX-r.left).toFixed(1)+'px');
    composer.style.setProperty('--glint-y',(event.clientY-r.top).toFixed(1)+'px');
  }
  composer.addEventListener('pointermove',glint,{passive:true});
  composer.addEventListener('pointerdown',glint,{passive:true});
  composer.addEventListener('pointerleave',resetGlint);
  composer.addEventListener('pointercancel',resetGlint);
  still.addEventListener('change',resetGlint);
  schedule();
})();
