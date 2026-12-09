(() => {
  const stage = document.getElementById('birthday-stage');
  const dataEl = document.getElementById('birthday-data');
  if (!stage || !dataEl) return;

  const payload = JSON.parse(dataEl.textContent);
  const canvas = document.getElementById('bday-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;
  const center = document.getElementById('bday-center');
  const cardWrap = stage.querySelector('.bday-card-wrap');
  const scene = document.getElementById('bday-scene');
  const slab = document.getElementById('bday-slab');
  const shadow = document.getElementById('bday-shadow');
  const sheenFront = document.getElementById('bday-sheen');
  const sheenBack = document.getElementById('bday-sheen-back');
  const flipBtn = stage.querySelector('[data-birthday-flip]');
  const burstBtn = stage.querySelector('[data-birthday-burst]');
  const closeBtns = Array.from(stage.querySelectorAll('[data-birthday-close]'));
  const replayBtns = Array.from(document.querySelectorAll('[data-birthday-replay]'));
  const switchBtns = Array.from(stage.querySelectorAll('[data-birthday-person]'));
  const motionQuery = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  const isReduced = () => Boolean(motionQuery && motionQuery.matches);

  const SEEN_KEY = 'lu_bday_seen_' + (stage.dataset.birthdayKey || payload.key || 'today');
  const PALETTE = ['#e53958', '#ff6b8b', '#f5c85c', '#ffe29a', '#f2f4f8'];
  const TAU = Math.PI * 2;
  const MAX_SPARKS = 720;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rand = (lo, hi) => lo + Math.random() * (hi - lo);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const nearbyAngle = (target, current) => current + ((((target - current) % 360) + 540) % 360) - 180;
  const isShowingBack = (deg) => Math.abs((((deg % 360) + 540) % 360) - 180) > 90;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let rafId = 0;
  let startedAt = 0;
  let lastFrame = 0;
  let lastAmbientBurst = 0;
  let closeTimer = 0;
  const timers = [];

  let pitch = 8;
  let yaw = -16;
  let flipped = false;
  let hover = null;
  let drag = null;

  const rockets = [];
  const sparks = [];
  const flashes = [];
  const confetti = [];
  const embers = [];
  const rings = [];

  function hasActiveParticles() {
    return rockets.length > 0 || sparks.length > 0 || flashes.length > 0 || confetti.length > 0 || rings.length > 0;
  }

  function scheduleTimer(fn, ms) {
    const id = window.setTimeout(fn, ms);
    timers.push(id);
    return id;
  }

  function clearTimers() {
    while (timers.length) window.clearTimeout(timers.pop());
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = 0;
    }
  }

  function markSeen() {
    try { localStorage.setItem(SEEN_KEY, '1'); } catch (_) {}
  }

  function hasSeen() {
    try { return localStorage.getItem(SEEN_KEY) === '1'; } catch (_) { return false; }
  }

  function skyScale() {
    return clamp(Math.min(width, height) / 720, 0.62, 1.38);
  }

  function resize() {
    width = stage.clientWidth || window.innerWidth || document.documentElement.clientWidth || 375;
    height = stage.clientHeight || window.innerHeight || document.documentElement.clientHeight || 667;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas && ctx) {
      const nextW = Math.round(width * dpr);
      const nextH = Math.round(height * dpr);
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW;
        canvas.height = nextH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (cardWrap && center) {
      const heroCopy = center.querySelector('.bday-hero-copy');
      const heroH = heroCopy ? heroCopy.offsetHeight + 18 : 76;
      const availH = Math.max(240, center.clientHeight - heroH);
      const availW = Math.max(240, width - 36);
      const scale = clamp(Math.min(availH / 400, availW / 300, 1.06), 0.64, 1.06);
      cardWrap.style.setProperty('--bday-scale', scale.toFixed(3));
    }
  }

  function seedEmbers() {
    embers.length = 0;
    const count = width < 600 ? 16 : 28;
    for (let i = 0; i < count; i++) {
      embers.push({
        x: rand(0, width),
        y: rand(0, height),
        r: rand(1.1, 2.4),
        vy: rand(-0.32, -0.1),
        vx: rand(-0.12, 0.12),
        alpha: rand(0.16, 0.5),
        phase: rand(0, TAU),
        color: Math.random() < 0.45 ? '#f5c85c' : '#ff8da1'
      });
    }
  }

  function pushSpark(item) {
    if (sparks.length >= MAX_SPARKS) sparks.shift();
    sparks.push(item);
  }

  function spawnSubBurst(cx, cy, color) {
    const scale = skyScale();
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rand(-0.15, 0.15);
      const spd = rand(1.8, 3.6) * scale;
      pushSpark({
        x: cx, y: cy,
        trail: [{ x: cx, y: cy }],
        maxTrail: 7,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        drag: 0.96,
        gravity: 0.036,
        alpha: 0.95,
        decay: rand(0.008, 0.013),
        size: rand(1.6, 2.4),
        color,
        twinkle: true,
        splitAge: 0
      });
    }
  }

  function spawnBurst(cx, cy, style) {
    const kind = style || pick(['brocade', 'chrysanthemum', 'ring', 'cascade']);
    const scale = skyScale();
    const mainColor = kind === 'brocade' ? '#f5c85c' : pick(PALETTE);
    const subColor = mainColor === '#f5c85c' ? '#e53958' : pick(PALETTE);

    flashes.push({
      x: cx,
      y: cy,
      r: 170 * scale,
      alpha: 0.52,
      decay: 0.022,
      color: mainColor
    });
    rings.push({
      x: cx,
      y: cy,
      r: 14 * scale,
      maxR: rand(150, 240) * scale,
      alpha: 0.65,
      color: mainColor
    });

    if (kind === 'ring') {
      const outerN = width < 600 ? 52 : 74;
      const outerSpeed = rand(6.4, 7.2) * scale;
      for (let i = 0; i < outerN; i++) {
        const a = (i / outerN) * TAU + rand(-0.025, 0.025);
        pushSpark({
          x: cx, y: cy,
          trail: [{ x: cx, y: cy }],
          maxTrail: 10,
          vx: Math.cos(a) * outerSpeed,
          vy: Math.sin(a) * outerSpeed,
          drag: 0.968,
          gravity: 0.026,
          alpha: 1,
          decay: rand(0.0052, 0.0076),
          size: rand(2.3, 3.2),
          color: mainColor,
          twinkle: true,
          splitAge: 0
        });
      }
      const innerN = width < 600 ? 28 : 42;
      const tilt = rand(-0.45, 0.45);
      for (let i = 0; i < innerN; i++) {
        const a = (i / innerN) * TAU;
        const rx = Math.cos(a) * 3.8 * scale;
        const ry = Math.sin(a) * 2.1 * scale;
        pushSpark({
          x: cx, y: cy,
          trail: [{ x: cx, y: cy }],
          maxTrail: 8,
          vx: rx * Math.cos(tilt) - ry * Math.sin(tilt),
          vy: rx * Math.sin(tilt) + ry * Math.cos(tilt),
          drag: 0.966,
          gravity: 0.024,
          alpha: 1,
          decay: rand(0.006, 0.0085),
          size: rand(2.0, 2.8),
          color: subColor,
          twinkle: false,
          splitAge: 0
        });
      }
      return;
    }

    if (kind === 'cascade') {
      const comets = width < 600 ? 22 : 32;
      for (let i = 0; i < comets; i++) {
        const a = (i / comets) * TAU + rand(-0.08, 0.08);
        const spd = rand(5.2, 8.2) * scale;
        pushSpark({
          x: cx, y: cy,
          trail: [{ x: cx, y: cy }],
          maxTrail: 12,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          drag: 0.97,
          gravity: 0.032,
          alpha: 1,
          decay: 0.008,
          size: rand(2.6, 3.5),
          color: i % 2 === 0 ? mainColor : subColor,
          twinkle: false,
          splitAge: rand(0.55, 0.72),
          splitColor: i % 2 === 0 ? subColor : '#ffe29a'
        });
      }
      return;
    }

    const isBrocade = kind === 'brocade';
    const count = isBrocade ? (width < 600 ? 82 : 124) : (width < 600 ? 88 : 136);
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const spd = (isBrocade ? rand(3.0, 8.8) : rand(3.2, 9.4)) * scale;
      pushSpark({
        x: cx, y: cy,
        trail: [{ x: cx, y: cy }],
        maxTrail: isBrocade ? 13 : 10,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        drag: isBrocade ? 0.972 : 0.967,
        gravity: isBrocade ? 0.038 : 0.026,
        alpha: 1,
        decay: isBrocade ? rand(0.0042, 0.0068) : rand(0.0048, 0.0078),
        size: isBrocade ? rand(2.2, 3.3) : rand(2.0, 3.1),
        color: isBrocade
          ? (Math.random() < 0.75 ? '#f5c85c' : '#ffe29a')
          : (i % 4 === 0 ? subColor : mainColor),
        twinkle: isBrocade ? Math.random() < 0.65 : Math.random() < 0.55,
        splitAge: 0
      });
    }

    if (!isBrocade) {
      const coreN = width < 600 ? 28 : 42;
      for (let i = 0; i < coreN; i++) {
        const a = rand(0, TAU);
        const spd = rand(1.6, 4.2) * scale;
        pushSpark({
          x: cx, y: cy,
          trail: [{ x: cx, y: cy }],
          maxTrail: 7,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          drag: 0.962,
          gravity: 0.022,
          alpha: 1,
          decay: rand(0.0065, 0.0095),
          size: rand(1.8, 2.5),
          color: subColor,
          twinkle: true,
          splitAge: 0
        });
      }
    }
  }

  function launchRocket(targetX, targetY, style) {
    const sx = clamp(targetX + rand(-width * 0.06, width * 0.06), width * 0.08, width * 0.92);
    const sy = height + 14;
    const tx = clamp(targetX, width * 0.09, width * 0.91);
    const ty = clamp(targetY, height * 0.11, height * 0.44);
    const flight = rand(48, 66);
    const gravity = 0.055;
    const vx = (tx - sx) / flight;
    const vy = (ty - sy - 0.5 * gravity * flight * flight) / flight;
    rockets.push({
      x: sx, y: sy, vx, vy, gravity,
      frames: 0, maxFrames: flight,
      color: Math.random() < 0.5 ? '#f5c85c' : '#e53958',
      style: style || null,
      trail: []
    });
  }

  function fireConfettiCannon(fromLeft, count) {
    const originX = fromLeft ? width * 0.08 : width * 0.92;
    const originY = height + 10;
    const baseAngle = fromLeft ? -Math.PI * 0.35 : -Math.PI * 0.65;
    for (let i = 0; i < count; i++) {
      const a = baseAngle + rand(-0.34, 0.34);
      const speed = rand(height * 0.015, height * 0.026);
      const ribbon = Math.random() < 0.72;
      confetti.push({
        x: originX + rand(-18, 18),
        y: originY,
        vx: Math.cos(a) * speed + rand(-1.1, 1.1),
        vy: Math.sin(a) * speed,
        drag: 0.978,
        gravity: rand(0.055, 0.092),
        w: ribbon ? rand(8, 14) : rand(6, 10),
        h: ribbon ? rand(4, 7) : rand(6, 10),
        rot: rand(0, TAU),
        rotV: rand(-0.1, 0.1),
        tilt: rand(0, TAU),
        tiltV: rand(0.045, 0.11),
        wobble: rand(0, TAU),
        color: pick(PALETTE),
        alpha: 1,
        star: !ribbon && Math.random() < 0.38
      });
    }
  }

  function fireOpeningSalvo(gentle) {
    clearTimers();
    const perCannon = gentle ? (width < 600 ? 18 : 28) : (width < 600 ? 28 : 42);
    fireConfettiCannon(true, perCannon);
    fireConfettiCannon(false, perCannon);
    spawnBurst(width * 0.5, height * 0.24, 'chrysanthemum');

    if (gentle) {
      scheduleTimer(() => spawnBurst(width * 0.22, height * 0.2, 'brocade'), 420);
      scheduleTimer(() => spawnBurst(width * 0.78, height * 0.2, 'ring'), 780);
      return;
    }

    scheduleTimer(() => launchRocket(width * 0.2, height * 0.21, 'brocade'), 220);
    scheduleTimer(() => launchRocket(width * 0.8, height * 0.21, 'ring'), 480);
    scheduleTimer(() => launchRocket(width * 0.34, height * 0.16, 'cascade'), 1050);
    scheduleTimer(() => launchRocket(width * 0.67, height * 0.17, 'chrysanthemum'), 1450);
    scheduleTimer(() => {
      fireConfettiCannon(true, Math.round(perCannon * 0.5));
      fireConfettiCannon(false, Math.round(perCannon * 0.5));
      launchRocket(width * 0.5, height * 0.16, 'brocade');
    }, 2200);
  }

  function renderSlab(floatY) {
    if (!slab) return;
    slab.style.transform = `translateY(${floatY.toFixed(2)}px) rotateX(${pitch.toFixed(2)}deg) rotateY(${yaw.toFixed(2)}deg)`;
    const sinY = Math.sin(yaw * Math.PI / 180);
    const sinX = Math.sin(pitch * Math.PI / 180);
    const sx = clamp(sinY * 1.35, -1.1, 1.1);
    const sy = clamp(-sinX * 1.35, -1.1, 1.1);
    if (sheenFront) sheenFront.style.transform = `translate3d(${(sx * 32).toFixed(1)}%, ${(sy * 32).toFixed(1)}%, 0)`;
    if (sheenBack) sheenBack.style.transform = `translate3d(${(-sx * 32).toFixed(1)}%, ${(sy * 32).toFixed(1)}%, 0)`;
    if (shadow) {
      shadow.style.transform = `translate3d(${(-sx * 24).toFixed(1)}px, ${(floatY * 0.45).toFixed(1)}px, 0) scale(${(0.96 - Math.abs(sinY) * 0.24).toFixed(3)}, 1)`;
      shadow.style.opacity = (0.85 - Math.abs(sinY) * 0.28).toFixed(2);
    }
    if (flipBtn) {
      flipBtn.textContent = isShowingBack(yaw) ? '看正面' : '翻转背面';
    }
  }

  function stepParticles(now, dt) {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);

    if (!isReduced() && now - lastAmbientBurst > 3400 && rockets.length < 3 && sparks.length < 420) {
      lastAmbientBurst = now;
      launchRocket(rand(width * 0.15, width * 0.85), rand(height * 0.13, height * 0.36));
    }

    for (let i = embers.length - 1; i >= 0; i--) {
      const e = embers[i];
      if (!isReduced()) {
        e.x += (e.vx + Math.sin(now * 0.001 + e.phase) * 0.1) * dt;
        e.y += e.vy * dt;
        if (e.y < -10) { e.y = height + 8; e.x = rand(0, width); }
      }
      ctx.globalAlpha = e.alpha * (isReduced() ? 0.65 : 0.65 + 0.35 * Math.sin(now * 0.0025 + e.phase));
      ctx.fillStyle = e.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, TAU);
      ctx.fill();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.alpha -= f.decay * dt;
      if (f.alpha <= 0.01) { flashes.splice(i, 1); continue; }
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      grad.addColorStop(0, f.color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = f.alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, TAU);
      ctx.fill();
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.r += (ring.maxR - ring.r) * (1 - Math.pow(0.9, dt));
      ring.alpha *= Math.pow(0.94, dt);
      if (ring.alpha < 0.02) { rings.splice(i, 1); continue; }
      ctx.globalAlpha = ring.alpha;
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, TAU);
      ctx.stroke();
    }

    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.trail.push({ x: r.x, y: r.y });
      if (r.trail.length > 14) r.trail.shift();
      r.x += r.vx * dt;
      r.y += r.vy * dt + 0.5 * r.gravity * dt * dt;
      r.vy += r.gravity * dt;
      r.frames += dt;

      if (Math.random() < 0.45 * dt && sparks.length < MAX_SPARKS) {
        pushSpark({
          x: r.x, y: r.y,
          trail: [{ x: r.x, y: r.y }],
          maxTrail: 4,
          vx: rand(-0.45, 0.45),
          vy: rand(0.4, 1.2),
          drag: 0.94,
          gravity: 0.03,
          alpha: 0.65,
          decay: 0.025,
          size: 1.5,
          color: '#ffe29a',
          twinkle: false,
          splitAge: 0
        });
      }

      if (r.trail.length > 1) {
        ctx.lineCap = 'round';
        for (let t = 1; t < r.trail.length; t++) {
          const p0 = r.trail[t - 1];
          const p1 = r.trail[t];
          ctx.globalAlpha = (t / r.trail.length) * 0.72;
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 2.6 * (t / r.trail.length);
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(r.x, r.y, 3.2, 0, TAU);
      ctx.fill();

      if (r.frames >= r.maxFrames || r.vy >= -0.25) {
        spawnBurst(r.x, r.y, r.style);
        rockets.splice(i, 1);
      }
    }

    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > s.maxTrail) s.trail.shift();

      const damp = Math.pow(s.drag, dt);
      s.vx *= damp;
      s.vy = s.vy * damp + s.gravity * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.alpha -= s.decay * dt;

      if (s.splitAge && s.alpha <= s.splitAge) {
        s.splitAge = 0;
        spawnSubBurst(s.x, s.y, s.splitColor || s.color);
      }
      if (s.alpha <= 0.015) { sparks.splice(i, 1); continue; }

      const flicker = s.twinkle ? (0.62 + 0.38 * Math.sin(now * 0.02 + i * 1.7)) : 1;
      const alpha = clamp(s.alpha * flicker, 0, 1);

      if (s.trail.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.trail[0].x, s.trail[0].y);
        for (let t = 1; t < s.trail.length; t++) {
          ctx.lineTo(s.trail[t].x, s.trail[t].y);
        }
        ctx.lineTo(s.x, s.y);

        ctx.globalAlpha = alpha * 0.32;
        ctx.strokeStyle = s.color;
        ctx.lineWidth = s.size * 2.4;
        ctx.stroke();

        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = s.alpha > 0.8 ? '#ffffff' : s.color;
        ctx.lineWidth = s.size * 0.95;
        ctx.stroke();
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = s.alpha > 0.65 ? '#ffffff' : s.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size * 0.72, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      const damp = Math.pow(c.drag, dt);
      c.vx *= damp;
      c.vy = c.vy * damp + c.gravity * dt;
      c.wobble += 0.045 * dt;
      c.x += (c.vx + Math.sin(c.wobble) * 0.45) * dt;
      c.y += c.vy * dt;
      c.rot += c.rotV * dt;
      c.tilt += c.tiltV * dt;
      if (c.y > height + 32) { confetti.splice(i, 1); continue; }
      if (c.y > height * 0.85) c.alpha -= 0.018 * dt;
      if (c.alpha <= 0.02) { confetti.splice(i, 1); continue; }

      ctx.save();
      ctx.globalAlpha = clamp(c.alpha, 0, 1);
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, Math.cos(c.tilt));
      ctx.fillStyle = c.color;
      if (c.star) {
        ctx.beginPath();
        for (let k = 0; k < 5; k++) {
          const outer = (k * 2 * Math.PI) / 5 - Math.PI / 2;
          const inner = outer + Math.PI / 5;
          ctx.lineTo(Math.cos(outer) * c.w * 0.6, Math.sin(outer) * c.w * 0.6);
          ctx.lineTo(Math.cos(inner) * c.w * 0.25, Math.sin(inner) * c.w * 0.25);
        }
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function tick(now) {
    rafId = 0;
    if (!stage.open || document.hidden) return;
    const t = (now - startedAt) / 1000;
    const dt = clamp((now - lastFrame) / 16.6667, 0.25, 2.5);
    lastFrame = now;

    const reduced = isReduced();
    const baseYaw = flipped ? 180 : 0;
    const resting = reduced
      ? { pitch: 8, yaw: baseYaw - 12 }
      : { pitch: 5 + Math.sin(t * 1.4) * 8, yaw: baseYaw + Math.sin(t * 0.85) * 14 };
    const target = drag || (hover ? { pitch: hover.pitch, yaw: baseYaw + hover.yaw } : resting);
    const targetYaw = drag ? target.yaw : nearbyAngle(target.yaw, yaw);
    const ease = 1 - Math.pow(drag ? 0.76 : 0.9, dt);
    const dPitch = target.pitch - pitch;
    const dYaw = targetYaw - yaw;
    pitch += dPitch * ease;
    yaw += dYaw * ease;
    const floatY = !reduced && !drag && !hover ? Math.sin(t * 1.6) * 5 : 0;
    renderSlab(floatY);
    stepParticles(now, dt);

    const slabMoving = Math.abs(dPitch) > 0.08 || Math.abs(dYaw) > 0.08;
    if (!reduced || hasActiveParticles() || slabMoving || drag) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function scheduleLoop() {
    if (!rafId && stage.open && !document.hidden) {
      lastFrame = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  function applyPerson(person) {
    if (!person) return;
    const titleEl = stage.querySelector('[data-bday-headline]');
    const numEl = stage.querySelector('[data-bday-jersey]');
    const numWrap = stage.querySelector('[data-bday-jersey-wrap]');
    const starWrap = stage.querySelector('[data-bday-star-wrap]');
    const ribbonEl = stage.querySelector('[data-bday-jersey-name]');
    const nameEl = stage.querySelector('[data-bday-name]');
    const backMeta = stage.querySelector('[data-bday-back-meta]');
    const backName = stage.querySelector('[data-bday-back-name]');
    const msgEl = stage.querySelector('[data-bday-message]');
    const sigEl = stage.querySelector('[data-bday-signature]');

    if (titleEl) titleEl.textContent = person.is_self ? `生日快乐，${person.name}` : `${person.name} · 生日快乐`;
    if (numEl) numEl.textContent = person.jersey || '';
    if (numWrap) numWrap.hidden = !person.jersey;
    if (starWrap) starWrap.hidden = Boolean(person.jersey);
    if (ribbonEl) {
      ribbonEl.textContent = person.jersey_name || '';
      ribbonEl.hidden = !person.jersey_name;
    }
    if (nameEl) nameEl.textContent = person.name;
    if (backMeta) {
      const parts = [];
      if (person.jersey) parts.push('#' + person.jersey);
      if (person.jersey_name) parts.push(person.jersey_name);
      backMeta.textContent = parts.join(' · ') || payload.date_label;
    }
    if (backName) backName.textContent = person.name;
    if (msgEl) msgEl.textContent = person.message;
    if (sigEl) sigEl.textContent = person.signature;
  }

  function restartEntrance() {
    stage.classList.remove('is-entering', 'is-closing');
    void stage.offsetWidth;
    stage.classList.add('is-entering');
  }

  function clearParticles() {
    rockets.length = 0;
    sparks.length = 0;
    flashes.length = 0;
    confetti.length = 0;
    rings.length = 0;
  }

  function openCelebration(mark, explicitTrigger) {
    clearTimers();
    if (mark) markSeen();
    clearParticles();
    flipped = false;
    hover = null;
    drag = null;
    const gentle = isReduced() && !explicitTrigger;
    pitch = gentle ? 10 : 16;
    yaw = gentle ? -22 : -378;
    startedAt = performance.now();
    lastAmbientBurst = startedAt;

    document.body.classList.add('bday-open');
    if (!stage.open) {
      if (typeof stage.showModal === 'function') stage.showModal();
      else stage.setAttribute('open', '');
    }
    resize();
    seedEmbers();
    restartEntrance();
    fireOpeningSalvo(gentle);
    scheduleLoop();
  }

  function closeCelebration() {
    markSeen();
    clearTimers();
    document.body.classList.remove('bday-open');
    if (!stage.open) return;
    if (isReduced()) {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      clearParticles();
      if (typeof stage.close === 'function') stage.close();
      else stage.removeAttribute('open');
      return;
    }
    stage.classList.add('is-closing');
    closeTimer = window.setTimeout(() => {
      closeTimer = 0;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      clearParticles();
      stage.classList.remove('is-closing', 'is-entering');
      if (typeof stage.close === 'function') stage.close();
      else stage.removeAttribute('open');
    }, 240);
  }

  if (scene) {
    scene.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      hover = null;
      drag = {
        id: event.pointerId,
        x: event.clientX, y: event.clientY,
        startPitch: pitch, startYaw: yaw,
        pitch, yaw, moved: false
      };
      if (scene.setPointerCapture) scene.setPointerCapture(event.pointerId);
      scheduleLoop();
    });

    scene.addEventListener('pointermove', (event) => {
      if (drag) {
        if (event.pointerId !== drag.id) return;
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        if (Math.hypot(dx, dy) > 6) drag.moved = true;
        drag.yaw = drag.startYaw + dx * 0.65;
        drag.pitch = clamp(drag.startPitch - dy * 0.55, -68, 68);
      } else if (event.pointerType !== 'touch') {
        const box = scene.getBoundingClientRect();
        const nx = clamp((event.clientX - box.left) / box.width * 2 - 1, -1, 1);
        const ny = clamp((event.clientY - box.top) / box.height * 2 - 1, -1, 1);
        hover = { pitch: -ny * 18, yaw: nx * 22 };
      }
      scheduleLoop();
    });

    const endDrag = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const wasTap = !drag.moved;
      flipped = isShowingBack(drag.yaw);
      drag = null;
      if (wasTap) flipped = !flipped;
      scheduleLoop();
    };
    scene.addEventListener('pointerup', endDrag);
    scene.addEventListener('pointercancel', endDrag);
    scene.addEventListener('lostpointercapture', endDrag);
    scene.addEventListener('pointerleave', () => {
      hover = null;
      scheduleLoop();
    });
  }

  stage.addEventListener('click', (event) => {
    if (event.target.closest('.bday-scene, .bday-controls, .bday-topbar, .bday-switcher')) return;
    spawnBurst(event.clientX, event.clientY);
    scheduleLoop();
  });

  stage.addEventListener('cancel', (event) => {
    event.preventDefault();
    closeCelebration();
  });

  if (flipBtn) {
    flipBtn.addEventListener('click', () => {
      flipped = !flipped;
      scheduleLoop();
    });
  }

  if (burstBtn) {
    burstBtn.addEventListener('click', () => {
      const perCannon = width < 600 ? 26 : 38;
      fireConfettiCannon(true, perCannon);
      fireConfettiCannon(false, perCannon);
      spawnBurst(width * 0.5, height * 0.22, 'brocade');
      launchRocket(width * 0.22, height * 0.2, 'chrysanthemum');
      launchRocket(width * 0.78, height * 0.2, 'cascade');
      scheduleLoop();
    });
  }

  closeBtns.forEach((btn) => btn.addEventListener('click', closeCelebration));
  replayBtns.forEach((btn) => btn.addEventListener('click', () => openCelebration(false, true)));

  switchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.birthdayPerson);
      const person = payload.people && payload.people[idx];
      if (!person) return;
      switchBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      applyPerson(person);
      flipped = false;
      yaw -= 360;
      spawnBurst(width * 0.5, height * 0.24, 'brocade');
      scheduleLoop();
    });
  });

  window.addEventListener('resize', () => {
    resize();
    if (stage.open) scheduleLoop();
  });
  document.addEventListener('visibilitychange', scheduleLoop);
  if (motionQuery && motionQuery.addEventListener) {
    motionQuery.addEventListener('change', () => {
      if (stage.open) scheduleLoop();
    });
  }

  applyPerson(payload.primary || (payload.people && payload.people[0]) || null);
  if (stage.dataset.autoOpen === '1' && !hasSeen()) {
    window.requestAnimationFrame(() => openCelebration(true, false));
  }
})();
