import {artwork, artUrl} from './moves.js';

const factories = {
  gym: () => import('./motion/gym-motion.js').then(module => module.gymMotion),
  field: () => import('./motion/field-motion.js').then(module => module.fieldMotion)
};
const factoryCache = new Map(), posters = new Map(), requests = new WeakMap();
function factoryFor(group) {
  if (!factoryCache.has(group)) {
    const task = factories[group]().catch(error => { factoryCache.delete(group); throw error; });
    factoryCache.set(group, task);
  }
  return factoryCache.get(group);
}

async function posterUrl(id) {
  if (artwork[id].image) return artUrl(id);
  if (!posters.has(id)) {
    const create = await factoryFor(artwork[id].motion);
    if (!posters.has(id)) {
      const source = create(id, false);
      if (!source) throw new Error('Missing illustration for '+id);
      posters.set(id, URL.createObjectURL(new Blob([source], {type:'image/svg+xml'})));
    }
  }
  return posters.get(id);
}
const nearScreen = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const entry of entries) if (entry.isIntersecting) {
    nearScreen.unobserve(entry.target);
    fillThumbnail(entry.target);
  }
}, {rootMargin:'240px'}) : null;
async function fillThumbnail(img) {
  try { img.src = await posterUrl(img.dataset.move); }
  catch { img.hidden = true; }
}
export function thumbnail(id) {
  if (!artwork[id]) return null;
  const img = document.createElement('img');
  img.className='exercise-thumb'; img.width=72; img.height=54; img.alt='';
  img.dataset.move=id; img.decoding='async'; img.loading='lazy';
  if (artwork[id].image) img.src=artUrl(id);
  else if (nearScreen) nearScreen.observe(img);
  else fillThumbnail(img);
  return img;
}
export function dropThumbnails(container) {
  if (nearScreen) for (const img of container.querySelectorAll('.exercise-thumb')) nearScreen.unobserve(img);
}
export function clearMedia(element) {
  requests.delete(element); element.replaceChildren();
  element.removeAttribute('aria-label');
}
export async function showMedia(element, id, animated) {
  const token = {}; requests.set(element, token);
  const art = artwork[id];
  if (!art) { clearMedia(element); return; }
  element.setAttribute('aria-label', art.alt);
  try {
    if (animated) {
      const draw = await factoryFor(art.motion);
      if (requests.get(element) !== token) return;
      const svg = new DOMParser().parseFromString(draw(id, true), 'image/svg+xml').documentElement;
      if (svg.localName !== 'svg') throw new Error('Missing motion');
      svg.setAttribute('aria-hidden','true');
      element.replaceChildren(document.importNode(svg,true));
    } else {
      const url = await posterUrl(id);
      if (requests.get(element) !== token) return;
      const img = document.createElement('img'); img.alt=''; img.src=url;
      element.replaceChildren(img);
    }
  } catch {
    if (requests.get(element) === token) element.textContent = '图解未能载入。';
  }
}
addEventListener('pagehide', event => {
  if (!event.persisted) for (const url of posters.values()) URL.revokeObjectURL(url);
});
