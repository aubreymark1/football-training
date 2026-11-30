export function attachBodyMap(root, onBrowse) {
  const figures = Array.from(root.querySelectorAll('[data-figure]'));
  const poseButtons = Array.from(root.querySelectorAll('.pose-switch button'));
  const abilityButtons = Array.from(root.querySelectorAll('[data-ability]'));
  const labels = JSON.parse(root.dataset.partLabels);
  const tally = root.querySelector('[data-tally]');
  const breakdown = root.querySelector('[data-breakdown]');
  const browse = root.querySelector('[data-browse-part]');
  const loading = new Map();
  let rows = [], ability = '', pose = 'strike', selected = '', pinned = false, chosePose = false;

  function totals() {
    const data = Object.fromEntries(Object.keys(labels).map(key => [key, {primary:0, support:0, abilities:{}}]));
    for (const row of rows) {
      if (!row.sets || (ability && !row.focus.includes(ability))) continue;
      for (const [part, role] of Object.entries(row.parts)) {
        const stats = data[part];
        if (!stats) continue;
        stats[role === 2 ? 'primary' : 'support'] += row.sets;
        for (const key of row.focus) stats.abilities[key] = (stats.abilities[key] || 0) + row.sets;
      }
    }
    return data;
  }
  function currentFigure() { return figures.find(f => f.dataset.figure === pose); }
  function draw() {
    const data = totals();
    const zones = Array.from(currentFigure().querySelectorAll('.body-zone'));
    const available = [...new Set(zones.map(z => z.dataset.part))];
    const weight = p => data[p].primary + data[p].support / 2;
    if (!pinned || (available.length && !available.includes(selected))) {
      const choices = available.length ? available : Object.keys(labels);
      selected = choices.reduce((best, p) => weight(p) > (best ? weight(best) : 0) ? p : best, '');
      pinned = false;
    }
    for (const figure of figures) figure.hidden = figure.dataset.figure !== pose;
    for (const b of poseButtons) b.setAttribute('aria-pressed', String(b.dataset.pose === pose));
    for (const b of abilityButtons) b.setAttribute('aria-pressed', String(b.dataset.ability === ability));
    const target = zones.find(z => z.dataset.part === selected) || zones[0];
    for (const z of zones) {
      const amount = weight(z.dataset.part);
      z.dataset.level = amount === 0 ? 0 : amount < 2 ? 1 : amount < 4 ? 2 : amount < 7 ? 3 : 4;
      z.setAttribute('role','button');
      z.setAttribute('aria-pressed', String(z.dataset.part === selected));
      z.setAttribute('tabindex', z === target ? '0' : '-1');
    }
    root.querySelector('[data-region-label]').textContent = labels[selected] || '全身';
    const stats = data[selected];
    tally.textContent = stats ? '主练 '+stats.primary+' 组 · 辅助 '+stats.support+' 组' : '0 组';
    breakdown.replaceChildren();
    for (const b of abilityButtons) {
      const k = b.dataset.ability, count = stats?.abilities[k];
      if (!count || (ability && ability !== k)) continue;
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = b.textContent; dd.textContent = count+' 组'; breakdown.append(dt,dd);
    }
    if (browse) {
      browse.hidden = !onBrowse || !selected;
      browse.textContent = selected ? '查看'+labels[selected]+'动作' : '';
    }
  }
  function showBestView() {
    if (!chosePose && !pinned) {
      const data = totals();
      const ranked = Object.entries(data).sort(([,a],[,b]) => b.primary + b.support/2 - a.primary - a.support/2);
      const best = ranked[0][0];
      showPose(best === 'back' || best === 'hamstrings' ? 'drive' : 'strike');
    } else draw();
  }
  function showPose(next) {
    pose = next;
    const figure = currentFigure();
    draw();
    if (figure.querySelector('svg') || loading.has(figure)) return;
    const fetchFigure = async () => {
      const response = await fetch(figure.dataset.src);
      if (!response.ok) throw new Error('Unavailable football figure');
      const xml = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
      if (xml.documentElement.localName !== 'svg') throw new Error('Invalid football figure');
      figure.replaceChildren(document.importNode(xml.documentElement, true));
      if (pose === figure.dataset.figure) draw();
    };
    loading.set(figure, fetchFigure().catch(() => {
      if (!figure.querySelector('img')) {
        const img = document.createElement('img');
        img.src = figure.dataset.src; img.alt = figure.getAttribute('aria-label'); figure.append(img);
      }
    }).finally(() => loading.delete(figure)));
  }
  function select(part) { selected = part; pinned = true; draw(); }
  for (const b of poseButtons) b.onclick = () => { chosePose = true; showPose(b.dataset.pose); };
  for (const b of abilityButtons) b.onclick = () => { ability = b.dataset.ability; showBestView(); };
  if (browse) browse.onclick = () => onBrowse?.(selected);
  root.querySelector('.body-canvas').addEventListener('click', event => {
    const zone = event.target.closest('.body-zone');
    if (zone) select(zone.dataset.part);
  });
  root.addEventListener('keydown', event => {
    const zone = event.target.closest('.body-zone');
    if (!zone) return;
    if (['Enter',' '].includes(event.key)) { event.preventDefault(); select(zone.dataset.part); return; }
    const direction = {ArrowLeft:-1, ArrowUp:-1, ArrowRight:1, ArrowDown:1}[event.key];
    if (!direction) return;
    event.preventDefault();
    const parts = [...new Set(Array.from(currentFigure().querySelectorAll('.body-zone'), z => z.dataset.part))];
    select(parts[(parts.indexOf(zone.dataset.part) + direction + parts.length) % parts.length]);
    currentFigure().querySelector('[tabindex="0"]').focus();
  });
  showPose(pose);
  return {update(next) { rows=next; showBestView(); }};
}

for (const script of document.querySelectorAll('script[data-log-body]')) {
  const root = script.parentElement.querySelector('[data-body-map]');
  if (root) attachBodyMap(root).update(JSON.parse(script.textContent));
}
