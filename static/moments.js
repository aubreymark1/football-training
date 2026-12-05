function setMomentReply(box,ref='',name='') {
  box.querySelector('[name=reply_to]').value=ref;
  const target=box.querySelector('.moment-reply-target');
  target.hidden=!ref;
  target.querySelector('span').textContent=ref?'回复 '+name:'';
  box.querySelector('[name=content]').placeholder=ref?'回复'+name+'…':'写评论';
  box.querySelector('.moment-comment-status').textContent='';
}
document.addEventListener('click',event=>{
  const link=event.target.closest('[data-comment-open],[data-clear-reply]');
  if(!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const box=link.closest('.moment')?.querySelector('.moment-comment-box');
  if(!box) return;
  event.preventDefault();
  const replying=Boolean(link.dataset.replyTo),wasReplying=Boolean(box.querySelector('[name=reply_to]').value);
  const open=replying || wasReplying || link.hasAttribute('data-clear-reply') || !box.classList.contains('is-open');
  setMomentReply(box,link.dataset.replyTo,link.dataset.replyName);
  box.classList.toggle('is-open',open);
  if(open) box.querySelector('[name=content]').focus();
});

// An open feed receives the new comment in place, including while its author is typing.
(() => {
  const feed = document.querySelector('[data-companion-feed]');
  if (!feed) return;
  let timer, loading = false;
  function schedule() {
    clearTimeout(timer);
    if (!document.hidden && feed.querySelector('[data-pending-quip]')) timer = setTimeout(update, 3000);
  }
  async function update() {
    if (loading || document.hidden) return;
    loading = true;
    const cards = [...feed.querySelectorAll('[data-pending-quip]')];
    const url = new URL(feed.dataset.companionFeed, location.href);
    const before = new URLSearchParams(location.search).get('before');
    if (before) url.searchParams.set('before', before);
    const week = new URLSearchParams(location.search).get('week');
    if (week) url.searchParams.set('week', week);
    for (const card of cards) url.searchParams.append('id', card.dataset.pendingQuip);
    try {
      const response = await fetch(url, {credentials: 'same-origin', cache: 'no-store'});
      if (response.redirected || !response.ok) return;
      const replies = await response.json();
      for (const card of cards) {
        const html = replies[card.dataset.pendingQuip];
        if (html === null) continue;
        delete card.dataset.pendingQuip;
        if (!html || card.querySelector('[data-companion-comment]')) continue;
        let slot = card.querySelector('.moment-interactions');
        if (!slot) {
          slot = document.createElement('div');
          slot.className = 'moment-interactions';
          card.querySelector('.moment-comment-box').before(slot);
        }
        slot.insertAdjacentHTML('beforeend', html);
      }
    } catch { /* Keep the existing thread visible and try again when the feed is active. */ }
    finally { loading = false; schedule(); }
  }
  document.addEventListener('visibilitychange', schedule);
  schedule();
})();
