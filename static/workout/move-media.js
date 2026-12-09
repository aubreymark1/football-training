import {artwork, artUrl} from './moves.js';

const factories = {
  gym: () => import('./motion/gym-motion.js').then(module => module.gymMotion),
  field: () => import('./motion/field-motion.js').then(module => module.fieldMotion)
};
const requests = new WeakMap();

export function thumbnail(id) {
  if (!artwork[id]) return null;
  const img = document.createElement('img');
  img.className='exercise-thumb'; img.width=72; img.height=54; img.alt='';
  if (artwork[id].image.startsWith('guides/')) img.classList.add('two-phase-thumb');
  img.decoding='async'; img.loading='lazy'; img.src=artUrl(id);
  return img;
}
export function clearMedia(element) {
  requests.delete(element); element.replaceChildren();
  element.removeAttribute('aria-label');
}
export async function showMedia(element, id, animated) {
  const art = artwork[id];
  if (!art) { clearMedia(element); return false; }
  const token = {}; requests.set(element,token);
  element.setAttribute('aria-label',art.alt);
  const still = document.createElement('img');
  still.alt=''; still.src=artUrl(id); element.replaceChildren(still);
  if (!animated) return true;
  try {
    const draw = await factories[art.motion]();
    if (requests.get(element)!==token) return false;
    const svg=new DOMParser().parseFromString(draw(id,true),'image/svg+xml').documentElement;
    if (svg.localName!=='svg') return false;
    svg.setAttribute('aria-hidden','true');
    element.replaceChildren(document.importNode(svg,true)); return true;
  } catch { return false; }
}
