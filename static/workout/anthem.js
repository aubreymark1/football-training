(() => {
  'use strict';
  const sheet = document.getElementById('anthem');
  const audio = document.getElementById('song-audio');
  const play = document.getElementById('song-play');
  const error = document.getElementById('song-error');
  const modes = sheet.querySelector('.score-modes');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const ending = Number(sheet.dataset.scoreEnd);
  const cues = Array.from(sheet.querySelectorAll('.score-note'), node => ({
    node, time: Number(node.dataset.time), x: Number(node.dataset.x),
    system: node.closest('.score-system')
  }));
  let active = null, system = null, cursor = null, frame = 0, seek = null;
  let started = false, finished = false;

  function follow(next) {
    if (document.hidden) return;
    const bounds = next.getBoundingClientRect();
    const heading = sheet.querySelector('.song-heading').getBoundingClientRect();
    const nav = document.querySelector('.bottom');
    const bottom = nav && getComputedStyle(nav).position === 'fixed'
      ? nav.getBoundingClientRect().top : innerHeight;
    if (bounds.bottom > bottom || bounds.top < heading.bottom - 1) {
      next.scrollIntoView({block: 'center', behavior: reduced.matches ? 'instant' : 'smooth'});
    }
  }

  function sync() {
    const time = audio.currentTime;
    if (started && !finished && time >= ending) {
      finished = true;
      audio.pause();
    }
    let index = -1;
    if (started && !finished && seek === null && time >= cues[0].time) {
      for (let i = cues.length - 1; i >= 0; i--) {
        if (time >= cues[i].time) { index = i; break; }
      }
    }
    const cue = cues[index];
    if (active !== cue) {
      active?.node.classList.remove('is-current');
      cue?.node.classList.add('is-current');
      active = cue;
    }
    if (system !== cue?.system) {
      cursor?.setAttribute('visibility', 'hidden');
      system = cue?.system;
      cursor = system?.querySelector('.playhead');
      if (cursor) {
        cursor.setAttribute('visibility', 'visible');
        if (!audio.paused) follow(system);
      }
    }
    if (!cue) return;
    const next = cues[index + 1];
    const toX = next?.system === system ? next.x : 412;
    const progress = reduced.matches ? 0 : (time - cue.time) / ((next?.time ?? ending) - cue.time);
    cursor.setAttribute('transform', 'translate(' + (cue.x + (toX - cue.x) * progress).toFixed(2) + ' 0)');
  }

  function paintButton() {
    const playing = !audio.paused && !audio.ended;
    play.dataset.playing = String(playing);
    play.title = playing ? '暂停队歌' : '播放队歌';
    play.setAttribute('aria-label', play.title);
  }
  function tick() {
    sync();
    if (!audio.paused && !document.hidden) frame = requestAnimationFrame(tick);
  }
  function resumeFrames() {
    cancelAnimationFrame(frame);
    tick();
  }
  function seekWhenReady() {
    if (seek === null || audio.readyState < 1) return;
    try { audio.currentTime = seek; seek = null; } catch { /* Retry on canplay. */ }
  }
  function playFrom(time) {
    if (audio.error) audio.load();
    error.textContent = '';
    started = true;
    finished = false;
    if (time !== null) seek = time;
    seekWhenReady();
    audio.play().catch(reason => {
      if (reason.name !== 'AbortError') error.textContent = '音频未能播放，请再点播放键。';
    });
  }
  play.onclick = () => {
    if (!audio.paused && !audio.ended) { audio.pause(); return; }
    const restart = !started || finished || audio.ended;
    playFrom(restart ? Math.max(0, cues[0].time - .065) : null);
  };
  for (const row of sheet.querySelectorAll('.score-row')) {
    row.onclick = event => {
      if (event.detail && window.getSelection()?.toString()) return;
      const note = event.target.closest('.score-note') ||
        event.target.closest('.score-system')?.querySelector('.score-note') || row.querySelector('.score-note');
      playFrom(Number(note.dataset.time));
    };
  }
  for (const button of modes.querySelectorAll('button')) {
    button.onclick = () => {
      sheet.dataset.notation = button.dataset.mode;
      for (const mode of modes.children) mode.setAttribute('aria-pressed', String(mode === button));
    };
  }
  audio.addEventListener('loadedmetadata', seekWhenReady);
  audio.addEventListener('canplay', seekWhenReady);
  audio.addEventListener('play', () => { paintButton(); resumeFrames(); });
  audio.addEventListener('pause', () => { cancelAnimationFrame(frame); paintButton(); sync(); });
  audio.addEventListener('ended', () => { finished = true; paintButton(); sync(); });
  audio.addEventListener('seeked', sync);
  audio.addEventListener('timeupdate', sync);
  audio.addEventListener('error', () => { error.textContent = '音频未能播放，请再点播放键。'; });
  document.addEventListener('visibilitychange', resumeFrames);
  play.hidden = modes.hidden = false;
  paintButton();
})();
