import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gymIds, gymMotion} from './static/workout/motion/gym-motion.js';
import {fieldIds, fieldMotion} from './static/workout/motion/field-motion.js';

const catalogue = JSON.parse(readFileSync(new URL('./workout_catalog.json',import.meta.url),'utf8'));
const animation = /<(animate|animateTransform|animateMotion)\b/;

test('each catalogue action has a static drawing and an animated version in its matching library', () => {
  const ids = catalogue.exercises.map(move => move.id);
  assert.deepEqual([...gymIds,...fieldIds].sort(), ids.slice().sort());
  for (const move of catalogue.exercises) {
    const draw = ['strength','mobility'].includes(move.group) ? gymMotion : fieldMotion;
    const still = draw(move.id, false), active = draw(move.id, true);
    for (const svg of [still, active]) {
      assert.match(svg, /^<svg\b[^>]+viewBox=["'][^"']+["']/, move.id);
      assert.doesNotMatch(svg, /NaN|Infinity|undefined|<script\b|<foreignObject\b/, move.id);
    }
    assert.doesNotMatch(still, animation, move.id);
    assert.match(active, animation, move.id);
  }
  assert.equal(gymMotion('unknown'), '');
  assert.equal(fieldMotion('unknown'), '');
});
