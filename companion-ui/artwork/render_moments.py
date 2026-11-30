"""Encode the feed illustrations with cwebp, the WebP command-line encoder."""
import json
from pathlib import Path
import subprocess


def encode(source, output, width, quality):
    subprocess.run(['cwebp','-quiet','-mt','-resize',str(width),'0','-q',str(quality),
                    str(source),'-o',str(output)],check=True)


if __name__ == '__main__':
    artwork = Path(__file__).resolve().parent
    root = artwork.parent.parent
    target = root / 'static' / 'companion-moments'
    catalog = json.loads((root / 'companion_art.json').read_text())['art']
    for key in catalog:
        original = artwork / 'moments' / (key+'.png')
        encode(original,target / (key+'.webp'),1080,86)
        encode(original,target / (key+'.sm.webp'),480,80)
    encode(artwork / 'sprites' / 'actor.png',target / 'actor.webp',80,94)
