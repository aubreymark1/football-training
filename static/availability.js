(() => {
  let board = document.getElementById('team-availability');
  if (!board || !window.fetch || !window.SubmitEvent || !('submitter' in SubmitEvent.prototype)) return;
  const feedback = document.getElementById('availability-feedback');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let sequence = 0;
  let loading = false;
  let saving = false;

  function announce(text, visible = false) {
    feedback.className = visible ? 'availability-error' : 'sr-only';
    feedback.textContent = text;
  }

  function moveName(before, player) {
    if (!before || !player || !player.animate || reduceMotion.matches) return;
    const after = player.getBoundingClientRect();
    player.animate([
      {transform: 'translate(' + (before.left - after.left) + 'px,' + (before.top - after.top) + 'px)', opacity: .6},
      {transform: 'translate(0,0)', opacity: 1},
    ], {duration: 300, easing: 'cubic-bezier(.22,1,.36,1)'});
  }

  function busyWithBoard() {
    return document.hidden || board.querySelector('details[open]');
  }

  async function update(url, {body, link, background = false} = {}) {
    if (saving || (background && (loading || busyWithBoard()))) return;
    const ticket = ++sequence;
    loading = true;
    saving = Boolean(body);
    if (!background) board.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, {
        method: body ? 'POST' : 'GET', body, headers: {'X-Requested-With': 'fetch'}, cache: 'no-store',
      });
      if (ticket !== sequence) return;
      if (response.redirected) {
        if (!background) location.assign(response.url);
        return;
      }
      if (!response.ok && response.status !== 409) throw new Error('Unavailable');
      const html = await response.text();
      if (ticket !== sequence || (background && busyWithBoard())) return;
      const next = new DOMParser().parseFromString(html, 'text/html').getElementById('team-availability');
      if (!next) throw new Error('Missing attendance board');
      if (background && next.isEqualNode(board)) return;

      const sameEvent = next.dataset.event === board.dataset.event && next.dataset.eventId === board.dataset.eventId;
      const active = document.activeElement;
      const controls = 'a, button, summary, [tabindex="-1"]';
      const focused = background && board.contains(active) ? [...board.querySelectorAll(controls)].indexOf(active) : -1;
      const before = body && sameEvent && board.querySelector('[data-my-name]')?.getBoundingClientRect();
      board.replaceWith(next);
      board = next;
      if (link) {
        history.replaceState(history.state, '', link.href);
        (board.querySelector('[aria-current]') || board.querySelector('h1')).focus({preventScroll: true});
      } else if (body) {
        const focus = board.querySelector('[data-answer], .availability-picker summary') || board.querySelector('h1');
        focus.focus({preventScroll: true});
      } else if (focused >= 0) {
        const focus = sameEvent && board.querySelectorAll(controls)[focused];
        (focus || board.querySelector('h1')).focus({preventScroll: true});
      }
      if (link && !reduceMotion.matches) {
        board.querySelector('.availability-card')?.animate?.(
          [{opacity: .55, transform: 'translateY(4px)'}, {opacity: 1, transform: 'none'}],
          {duration: 190, easing: 'ease-out'}
        );
      }
      moveName(before, board.querySelector('[data-my-name]'));
      if (!background) announce(board.dataset.feedback || board.querySelector('.availability-fixture h2')?.textContent || '', response.status === 409);
    } catch {
      if (ticket !== sequence || background) return;
      if (link) location.assign(link.href);
      else announce('保存未确认，请刷新后查看。', true);
    } finally {
      if (ticket === sequence) {
        saving = false;
        loading = false;
        board.removeAttribute('aria-busy');
      }
    }
  }

  function panelUrl(kind) {
    const url = new URL(board.dataset.refreshUrl, location.href);
    if (kind) url.searchParams.set('event', kind);
    return url;
  }

  document.addEventListener('click', event => {
    const picker = board.querySelector('.availability-picker[open]');
    if (picker && !picker.contains(event.target)) picker.open = false;
    const link = event.target.closest('[data-event-link]');
    if (!link || !board.contains(link) || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!link.hasAttribute('aria-current')) update(panelUrl(link.dataset.eventLink), {link});
  });
  document.addEventListener('keydown', event => {
    const picker = board.querySelector('.availability-picker[open]');
    if (event.key === 'Escape' && picker) {
      picker.open = false;
      picker.querySelector('summary').focus();
    }
  });
  document.addEventListener('submit', event => {
    const form = event.target;
    if (!board.contains(form)) return;
    event.preventDefault();
    const body = new FormData(form);
    if (event.submitter?.name) body.append(event.submitter.name, event.submitter.value);
    update(form.action, {body});
  });

  const refresh = () => update(panelUrl(new URL(location.href).searchParams.get('event')), {background: true});
  document.addEventListener('visibilitychange', refresh);
  window.setInterval(refresh, 45000);
})();
