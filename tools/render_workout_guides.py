"""Export two illustrated phases for moves without an editorial illustration.

Requires Node, Playwright, Pillow, and Chromium. Pass one or more movement IDs
to rebuild individual guides after changing their authored animation.
"""
import argparse
import io
import json
import shutil
import subprocess
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'static/workout/guides'
WIDTH, HEIGHT = 800, 280
RENDER = """
import {readFileSync} from 'node:fs';
import {gymMotion} from './static/workout/motion/gym-motion.js';
import {fieldMotion} from './static/workout/motion/field-motion.js';
import {specialIds} from './static/workout/motion/field-figures.js';
for (const item of JSON.parse(readFileSync(0,'utf8'))) {
  const draw = ['strength','mobility'].includes(item.group) ? gymMotion : fieldMotion;
  const svg = draw(item.id,true);
  if (!svg) throw Error('No animation for '+item.id);
  console.log(JSON.stringify({svg, poster:specialIds.includes(item.id) ? draw(item.id,false) : null}));
}
"""
FREEZE = """({svg, poster, phases}) => {
  for (const [index, panel] of [...document.querySelectorAll('section')].entries()) {
    if (index === 1 && poster) {
      panel.innerHTML = poster;
      continue;
    }
    panel.innerHTML = svg;
    const drawing = panel.firstElementChild;
    drawing.pauseAnimations();
    const duration = Math.max(...[...drawing.querySelectorAll('[dur]')].map(node=>parseFloat(node.getAttribute('dur'))));
    if (!Number.isFinite(duration)) throw Error('Animation has no time base');
    drawing.setCurrentTime(duration * phases[index]);
  }
}"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ids', nargs='*')
    parser.add_argument('--chromium', default=shutil.which('chromium'))
    args = parser.parse_args()
    catalog = json.loads((ROOT / 'workout_catalog.json').read_text(encoding='utf-8'))
    illustrations = json.loads((ROOT / 'workout_illustrations.json').read_text(encoding='utf-8'))
    moves = [move for move in catalog['exercises'] if move['id'] not in illustrations
             and (not args.ids or move['id'] in args.ids)]
    if args.ids and set(args.ids) != {move['id'] for move in moves}:
        parser.error('Each ID must be a catalogue move without an editorial illustration')
    OUTPUT.mkdir(exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        page = browser.new_page(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=1)
        page.set_content("""<style>*{box-sizing:border-box}body{margin:0;display:flex}
          section{width:50vw;height:100vh;padding:4px;background:#f7f2e8}
          section+section{border-left:1px solid #d8d0c3}
          svg{width:100%;height:100%;display:block}</style><section></section><section></section>""")
        for start in range(0, len(moves), 16):
            batch = moves[start:start + 16]
            output = subprocess.run(['node', '--input-type=module', '-e', RENDER], cwd=ROOT,
                                    input=json.dumps(batch), capture_output=True, encoding='utf-8', check=True)
            for move, line in zip(batch, output.stdout.splitlines(), strict=True):
                gym = move['group'] in ('strength', 'mobility')
                page.evaluate(FREEZE, {**json.loads(line), 'phases': [0, .52] if gym else [.10, .77]})
                frame = Image.open(io.BytesIO(page.screenshot())).convert('RGB')
                frame.save(OUTPUT / (move['id'] + '.webp'), quality=88, method=6)
        browser.close()
    print(f'Rendered {len(moves)} two-phase illustrations.')


if __name__ == '__main__':
    main()
