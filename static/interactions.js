/* 动态和赛后反思的点赞、评论使用局部更新。动态评论发送失败时保留草稿。 */
(() => {
  async function send(form, submitter) {
    const body = new FormData(form);
    if (submitter && submitter.name) body.append(submitter.name, submitter.value);
    const response = await fetch(form.action, {
      method: 'POST',
      body,
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'fetch', Accept: 'application/json' },
    });
    if (!response.ok && response.headers.get('content-type')?.includes('application/json')) {
      const error = await response.json();
      throw new Error(error.error || '发送未确认，请再试一次。');
    }
    if (!response.ok) throw new Error('HTTP ' + response.status);
    if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error('not json');
    return response.json();
  }

  function fallback(form, button) {
    form.removeAttribute('data-remote');
    if (button) button.disabled = false;
    delete form.dataset.busy;
    if (form.requestSubmit) form.requestSubmit();
    else form.submit();
  }

  document.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-remote]');
    if (!form || event.defaultPrevented) return;
    event.preventDefault();
    if (form.dataset.busy) return;
    form.dataset.busy = '1';
    const box = form.closest('.moment-comment-box');
    const input = form.querySelector('input[name=content]');
    const submitted = input?.value, recipient = form.elements.reply_to?.value;
    if (box) box.querySelector('.moment-comment-status').textContent = '';
    const button = form.querySelector('button');
    if (button) button.disabled = true;
    try {
      const data = await send(form, event.submitter);
      if (data.label !== undefined && button) button.textContent = data.label;
      if (data.liked !== undefined) {
        form.dataset.liked = data.liked ? '1' : '0';
        if (button) button.classList.toggle('is-liked', Boolean(data.liked));
      }
      const card = form.closest('[data-card]') || document;
      const slot = form.dataset.replace && card.querySelector(form.dataset.replace);
      if (form.dataset.replace && data.html !== undefined) {
        if (data.html) {
          if (slot) slot.outerHTML = data.html;
          else {
            const anchor = card.querySelector(form.dataset.anchor) || form;
            anchor.insertAdjacentHTML('beforebegin', data.html);
          }
        } else if (slot) slot.remove();
      } else if (data.html) {
        form.insertAdjacentHTML('beforebegin', data.html);
      }
      if (box && data.comment_id) {
        const added = card.querySelector('[data-comment-id="'+data.comment_id+'"]');
        if (added && !matchMedia('(prefers-reduced-motion:reduce)').matches)
          added.animate([{opacity:.4,transform:'translateY(4px)'},{opacity:1,transform:'none'}],{duration:170,easing:'ease-out'});
      }
      if (input && form.dataset.remote === 'comment' && input.value===submitted && form.elements.reply_to?.value===recipient) {
        input.value = '';
        if (box) setMomentReply(box);
        if (window.matchMedia && window.matchMedia('(hover: hover)').matches && (!box || form.contains(document.activeElement))) input.focus({preventScroll:true});
      }
    } catch (error) {
      if (box) {
        box.querySelector('.moment-comment-status').textContent=/^(这条评论|评论请填写)/.test(error.message)?error.message:'发送未确认，草稿已保留。';
      } else {
        fallback(form, button);
        return;
      }
    }
    if (button) button.disabled = false;
    delete form.dataset.busy;
  });
})();
