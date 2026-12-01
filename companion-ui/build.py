"""Build the authenticated page and both local previews from the same club UI."""
from base64 import b64encode
import hashlib
import json
from pathlib import Path
import re

from PIL import Image


UI = Path(__file__).resolve().parent
ROOT = UI.parent
SRC = UI / 'src'
STATIC = ROOT / 'static'
VENDOR = UI / 'vendor' / 'dsh-genui-0.17.0'
ACTOR = '禁区影帝'


def data_url(path, mime):
    return f'data:{mime};base64,' + b64encode(path.read_bytes()).decode('ascii')


def action_strips():
    result = {}
    for key, name in [('expression','神态动作'), ('assistant','助手动作'),
                      ('pitch','球场梗动作'), ('touchline','场边梗动作')]:
        source = UI / 'artwork' / 'sprites' / f'{ACTOR}-{name}.png'
        digest = hashlib.sha256(source.read_bytes()).hexdigest()[:16]
        with Image.open(source) as sheet:
            if sheet.width != sheet.height or sheet.height % 4:
                raise ValueError(f'Expected a square four-by-four sprite sheet in {source.name}')
            side = sheet.height // 4
            result[key] = []
            for row in range(4):
                relative = f'pet-assets/{key}-{row}.{digest}.webp'
                output = UI / relative
                if not output.is_file():
                    strip = sheet.crop((0, row*side, sheet.width, (row+1)*side))
                    strip.save(output, 'WEBP', lossless=True, exact=True, method=5)
                result[key].append(relative)
    return result


def local_transport():
    pack = json.loads((ROOT / 'companion_art.json').read_text())
    pictures = STATIC / 'companion-moments'
    for key, art in pack['art'].items():
        art['src'] = data_url(pictures / (key+'.webp'), 'image/webp')
    pack['avatar'] = data_url(pictures / 'actor.webp', 'image/webp')
    result = (SRC / 'group-preview.js').read_text()
    result = result.replace('__MOMENT_BANTER__', (ROOT / 'companion_banter.json').read_text())
    result = result.replace('__WEEKLY_RULES__', (ROOT / 'companion_weekly_rules.json').read_text())
    return result.replace('__MOMENT_ART_PACK__', json.dumps(pack, ensure_ascii=False, separators=(',',':')))


def template():
    css = (STATIC / 'style.css').read_text()
    for font in ('google-sans-latin.woff2','noto-sans-sc-ui.woff2'):
        css = css.replace('fonts/'+font, data_url(STATIC / 'fonts' / font, 'font/woff2'))
    runtime = re.sub(r'</script', lambda match: r'<\/' + match[0][2:], (VENDOR / 'runtime.js').read_text(), flags=re.I)
    fields = {
        'SITE_STYLES': css,
        'CREST': b64encode((STATIC / 'brand/logo-96.png').read_bytes()).decode('ascii'),
        'HOME_STYLES': (STATIC / 'home.css').read_text(),
        'GROUP_ICON': data_url(STATIC / 'brand/car-club.png','image/png'),
        'MOMENTS_STYLES': (STATIC / 'moments.css').read_text(),
        'GLASS_STYLES': (SRC / 'chat-glass.css').read_text(),
        'INTERACTION_STYLES': (SRC / 'chat-interactions.css').read_text() + (SRC / 'group-reactions.css').read_text(),
        'GENUI_RUNTIME': runtime,
        'STICKER_PACK': (ROOT / 'companion_stickers.json').read_text(),
        'GROUP_PATTERNS': (ROOT / 'companion_intents.json').read_text(),
        'ACTOR_STRIPS': json.dumps(action_strips(), separators=(',',':')),
    }
    html = (SRC / 'science-coach-site.html.in').read_text()
    for key, name in [('ALING_SCRIPT','aling-motion'), ('CLUB_SCRIPT','club-agent'),
                      ('WORKOUT_SCRIPT','room-workouts'), ('INTERACTION_SCRIPT','chat-interactions'),
                      ('STICKER_SCRIPT','group-reactions'), ('ROOM_SCRIPT','team-room'), ('MEMBER_SCRIPT','member-actions'),
                      ('GLASS_SCRIPT','chat-glass'), ('SCRIPT','science-coach')]:
        html = html.replace(f'__{key}__', (SRC / (name+'.js')).read_text())
    for name, image in json.loads((SRC / 'sticker-atlases.json').read_text()).items():
        if not (UI / image).is_file():
            raise FileNotFoundError(image)
        fields['ATLAS_'+name.upper()] = image
    for key, value in fields.items():
        html = html.replace(f'__{key}__', value)
    font_notices = '\n\n'.join((STATIC / 'fonts' / name).read_text() for name in ('google-sans-OFL.txt','noto-sans-sc-OFL.txt'))
    genui_notices = '\n\n'.join((VENDOR / name).read_text() for name in ('LICENSE','THIRD_PARTY_NOTICES.md'))
    for title, notices in [('Embedded font licenses',font_notices),('DSH GenUI runtime and third-party notices',genui_notices)]:
        embedded = re.sub(r'[ \t]+$', '', notices.replace('--','—'), flags=re.M)
        html = html.replace('</html>', '<!-- '+title+'\n'+embedded+'\n-->\n</html>')
    return html


def hosted_page(html):
    html = re.sub(r'<main class="wide" id="training-view"[^>]*>.*?</main>', '<main id="training-view" hidden></main>',
                  html, count=1, flags=re.S)
    html = html.replace('<body class="has-shell', '<body data-club-live class="has-shell', 1)
    html = html.replace('href="#training"', 'href="../"').replace('href="#moments"', 'href="../moments"')
    html = re.sub(r'<main id="preview-moments".*?</main>', '', html, count=1, flags=re.S)
    html = html.replace('href="https://lingnanunited.site/football/', 'href="../')
    html = html.replace('__ROOM_TRANSPORT__', (ROOT / 'companion_transport.js').read_text())
    return re.sub(r'[ \t]+$', '', html, flags=re.M).rstrip() + '\n'


def build():
    shell, local = template(), local_transport()
    for filename, room in [('球队助手-设计预览.html',False),(ACTOR+'.html',True)]:
        page = shell
        fields = {
            'PAGE_TITLE': '岭足车友会' if room else '本周训练', 'MASCOT_NAME': ACTOR,
            'START_VIEW': 'agent' if room else 'training', 'AGENT_BODY_CLASS': ' agent-active' if room else '',
            'AGENT_INITIAL': '' if room else ' hidden', 'TRAINING_INITIAL': ' hidden' if room else '',
            'TRAINING_CURRENT': '' if room else ' aria-current="page"', 'AGENT_CURRENT': ' aria-current="page"' if room else '',
            'AGENT_LINK': '#agent' if room else ACTOR+'.html',
        }
        for key, value in fields.items():
            page = page.replace(f'__{key}__', value)
        (UI / filename).write_text(page.replace('__ROOM_TRANSPORT__', local))
        if room:
            (UI / 'agent.html').write_text(hosted_page(page))


if __name__ == '__main__':
    build()
