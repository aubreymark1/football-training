import {actions, details} from './gym-poses.js';
import {renderAthlete, renderDetail} from './gym-rig.js';

export const gymIds = Object.freeze([...Object.keys(actions), ...Object.keys(details)]);

const thumbnails = new Map();

export function gymMotion(id, animated = false) {
  if (!animated && thumbnails.has(id)) return thumbnails.get(id);
  let svg;
  if (Object.hasOwn(actions, id)) {
    const action = actions[id];
    svg = renderAthlete(action.poses, action, Boolean(animated));
  } else if (Object.hasOwn(details, id)) {
    svg = renderDetail(details[id], Boolean(animated));
  } else {
    return '';
  }
  if (!animated) thumbnails.set(id, svg);
  return svg;
}
