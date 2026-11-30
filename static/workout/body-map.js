export function attachBodyMap(root, onBrowse) {
  const figures = Array.from(root.querySelectorAll('[data-figure]'));
  const abilities = Array.from(root.querySelectorAll('[data-ability]'));
  const labels = JSON.parse(root.dataset.partLabels);
  const tally = root.querySelector('[data-tally]');
  const breakdown = root.querySelector('[data-breakdown]');
  const browse = root.querySelector('[data-browse-part]');
  let rows = [], ability = '', selected = '', pinned = false;

  function draw() {
    const data = Object.fromEntries(Object.keys(labels).map(part => [part, {primary:0, support:0, abilities:{}}]));
    for (const row of rows) {
      if (!row.sets || (ability && !row.focus.includes(ability))) continue;
      for (const [part, role] of Object.entries(row.parts)) {
        const stats = data[part];
        if (!stats) continue;
        stats[role === 2 ? 'primary' : 'support'] += row.sets;
        for (const key of row.focus) stats.abilities[key] = (stats.abilities[key] || 0) + row.sets;
      }
    }
    const weight = part => data[part].primary + data[part].support / 2;
    if (!pinned) selected = Object.keys(labels).reduce((best, part) =>
      weight(part) > (best ? weight(best) : 0) ? part : best, '');
    for (const figure of figures) {
      const zones = Array.from(figure.querySelectorAll('.body-zone'));
      const target = zones.find(z => z.dataset.part === selected) || zones[0];
      for (const zone of zones) {
        const count = weight(zone.dataset.part);
        zone.dataset.level = count === 0 ? 0 : count < 2 ? 1 : count < 4 ? 2 : count < 7 ? 3 : 4;
        zone.setAttribute('role','button');
        zone.setAttribute('aria-pressed',String(zone.dataset.part === selected));
        zone.setAttribute('tabindex',zone === target ? '0' : '-1');
      }
    }
    for (const b of abilities) b.setAttribute('aria-pressed',String(ability === b.dataset.ability));
    root.querySelector('[data-region-label]').textContent = labels[selected] || '全身';
    const stats = data[selected];
    tally.textContent = stats ? '主练 '+stats.primary+' 组 · 辅助 '+stats.support+' 组' : '0 组';
    breakdown.replaceChildren();
    for (const b of abilities) {
      const k = b.dataset.ability, count = stats?.abilities[k];
      if (!count || (ability && ability !== k)) continue;
      const pair = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = b.textContent; dd.textContent = count+' 组'; pair.append(dt,dd); breakdown.append(pair);
    }
    if (browse) {
      browse.hidden = !onBrowse || !selected;
      browse.textContent = selected ? '查看'+labels[selected]+'动作' : '';
    }
  }
  function select(part) { pinned = true; selected = part; draw(); }
  for (const b of abilities) b.onclick = () => { ability = b.dataset.ability; draw(); };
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
    const zones = Array.from(zone.closest('figure').querySelectorAll('.body-zone'));
    const next = zones[(zones.indexOf(zone) + direction + zones.length) % zones.length];
    select(next.dataset.part); next.focus();
  });
  for (const figure of figures) {
    const img = figure.querySelector('img');
    // The SVG stays visible as an ordinary image while the interactive regions load.
    fetch(img.src).then(response => {
      if (!response.ok) throw new Error('Unavailable figure');
      return response.text();
    }).then(source => {
      const svg = new DOMParser().parseFromString(source,'image/svg+xml').documentElement;
      if (svg.localName === 'svg') { img.replaceWith(document.importNode(svg,true)); draw(); }
    }).catch(() => {});
  }
  draw();
  return {update(next) { rows = next; draw(); }};
}

for (const script of document.querySelectorAll('script[data-log-body]')) {
  const root = script.parentElement.querySelector('[data-body-map]');
  if (root) attachBodyMap(root).update(JSON.parse(script.textContent));
}
