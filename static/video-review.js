(() => {
  const board = document.querySelector('[data-review-board]');
  const controls = board.querySelector('[data-review-playback]');
  const play = board.querySelector('[data-review-toggle]');
  const step = board.querySelector('[data-review-step]');
  const status = board.querySelector('[data-review-status]');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const scenes = new Map(Array.from(board.querySelectorAll('figure[data-phases]'), figure => [figure.id, {
    field: figure.querySelector('.review-field'),
    phases: JSON.parse(figure.dataset.phases),
    markers: Array.from(figure.querySelectorAll('[data-track]'), marker => ({
      marker,
      path: JSON.parse(marker.dataset.track),
    })),
  }]));
  const duration = 5200;
  let scene;
  let progress = 0;
  let frame = null;
  let width = 0;
  let height = 0;

  function draw() {
    for (const { marker, path } of scene.markers) {
      const following = path.findIndex(([time]) => time > progress);
      const [startTime, startX, startY] = path[following === -1 ? path.length - 1 : following - 1];
      const [endTime, endX, endY] = following === -1 ? [startTime, startX, startY] : path[following];
      const fraction = endTime === startTime ? 0 : (progress - startTime) / (endTime - startTime);
      const offsetX = startX + (endX - startX) * fraction - path[0][1];
      const offsetY = startY + (endY - startY) * fraction - path[0][2];
      marker.style.setProperty('--dx', `${offsetX * width / 100}px`);
      marker.style.setProperty('--dy', `${offsetY * height / 100}px`);
    }
    let phaseIndex = 0;
    for (const [index, [threshold]] of scene.phases.entries()) {
      if (progress < threshold) break;
      phaseIndex = index;
    }
    const phase = `${phaseIndex + 1} / ${scene.phases.length}　${scene.phases[phaseIndex][1]}`;
    if (status.textContent !== phase) status.textContent = phase;
  }

  function updateControls() {
    const playLabel = frame !== null ? '暂停' : progress === 1 ? '重播' : progress === 0 ? '播放演示' : '继续播放';
    const stepLabel = progress >= scene.phases[scene.phases.length - 1][0] ? '回到开头' : '下一步';
    if (play.textContent !== playLabel) play.textContent = playLabel;
    if (step.textContent !== stepLabel) step.textContent = stepLabel;
  }

  function measure() {
    width = scene.field.clientWidth;
    height = scene.field.clientHeight;
    draw();
  }

  function pause() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    updateControls();
  }

  function selectScene() {
    const selected = board.querySelector('input[name="review-scene"]:checked');
    scene = scenes.get(selected.getAttribute('aria-controls'));
    progress = 0;
    pause();
    measure();
  }

  play.addEventListener('click', () => {
    if (frame !== null) {
      pause();
      return;
    }
    if (progress === 1) progress = 0;
    const start = performance.now() - progress * duration;
    const tick = now => {
      progress = Math.max(0, Math.min(1, (now - start) / duration));
      draw();
      if (progress === 1) pause();
      else frame = requestAnimationFrame(tick);
      updateControls();
    };
    frame = requestAnimationFrame(tick);
    updateControls();
  });

  step.addEventListener('click', () => {
    const nextIndex = scene.phases.findIndex(([threshold]) => threshold > progress);
    if (nextIndex === -1) progress = 0;
    else if (nextIndex === scene.phases.length - 1) progress = 1;
    else progress = (scene.phases[nextIndex][0] + scene.phases[nextIndex + 1][0]) / 2;
    pause();
    draw();
  });

  function syncMotionPreference() {
    if (reducedMotion.matches) pause();
    play.hidden = reducedMotion.matches;
  }

  board.addEventListener('change', selectScene);
  window.addEventListener('resize', measure);
  reducedMotion.addEventListener('change', syncMotionPreference);
  selectScene();
  syncMotionPreference();
  controls.hidden = false;
})();
