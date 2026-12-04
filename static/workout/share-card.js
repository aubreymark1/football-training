(() => {
  const root=document.getElementById('report'), open=document.getElementById('share-card');
  if(!open)return;
  const sheet=document.getElementById('share-sheet'), input=document.getElementById('share-url');
  const copy=document.getElementById('copy-card'), revoke=document.getElementById('revoke-card');
  const status=document.getElementById('share-status');
  let imageFile, supportsFiles=false;
  const sendFile=document.getElementById('send-card-file');
  const imageUrl=root.querySelector('.report-thumb').href;
  try {supportsFiles=navigator.canShare?.({files:[new File([''],'training.png',{type:'image/png'})]});} catch {}
  if (supportsFiles) {
    fetch(imageUrl).then(r=>{if(!r.ok)throw Error();return r.blob();})
      .then(blob=>{if(blob.type==='image/png'){
        imageFile=new File([blob],'training.png',{type:'image/png'});sendFile.hidden=false;
      }}).catch(()=>{});
  }
  function setLink(url){
    input.value=url?new URL(url,location.href).href:'';input.hidden=!url;revoke.hidden=!url;
  }
  setLink(input.dataset.url);
  sendFile.onclick=async()=>{
    try{await navigator.share({files:[imageFile]});sheet.close();}
    catch(error){if(error.name!=='AbortError')status.textContent='也可以复制链接或保存图片。';}
  };
  open.onclick=async()=>{
    if(!input.value && imageFile && navigator.share){
      try{await navigator.share({files:[imageFile]});return;}
      catch(error){if(error.name==='AbortError')return;}
    }
    status.textContent='';sheet.showModal();
  };
  document.getElementById('close-share').onclick=()=>sheet.close();
  async function update(action){
    const response=await fetch(root.dataset.share,{method:'POST',body:new URLSearchParams({csrf:root.dataset.csrf,action})});
    if(!response.ok || response.redirected)throw Error();
    const data=await response.json();setLink(data.url);
  }
  copy.onclick=async()=>{
    copy.disabled=revoke.disabled=true;
    try{
      if(!input.value)await update('create');
      try{await navigator.clipboard.writeText(input.value);status.textContent='链接已复制，可以发给教练或队友。';}
      catch{input.focus();input.select();status.textContent='长按选中的链接即可复制。';}
    }catch{status.textContent='链接未生成，请重试。';}
    finally{copy.disabled=revoke.disabled=false;}
  };
  revoke.onclick=async()=>{
    copy.disabled=revoke.disabled=true;
    try{await update('revoke');status.textContent='分享链接已关闭。';}
    catch{status.textContent='关闭失败，请重试。';}
    finally{copy.disabled=revoke.disabled=false;}
  };
})();
