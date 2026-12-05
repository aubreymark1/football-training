"""Build the authenticated page and both local previews from the same club UI."""
from base64 import b64encode
import hashlib
import io
import json
from pathlib import Path
import re

from jinja2 import Environment, FileSystemLoader
from PIL import Image, ImageOps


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
                # Keep the original for standalone stickers. A 128 px frame covers the
                # header, profile and the small sticker attached to a text reply.
                compact = output.with_name(f'{key}-{row}-128.{digest}.webp')
                if not compact.is_file():
                    with Image.open(output) as strip:
                        strip.resize((512,128), Image.Resampling.LANCZOS).save(compact, 'WEBP', quality=88, method=6)
                result[key].append([compact.relative_to(UI).as_posix(), relative])
    return result


def default_chat_avatars():
    portraits = []
    for source in sorted((STATIC / 'avatars').glob('default-*.jpg')):
        number = source.stem.split('-')[-1]
        output = source.with_name(f'chat-{number}.webp')
        with Image.open(source) as picture:
            thumb = ImageOps.fit(ImageOps.exif_transpose(picture), (96, 96), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            thumb.save(buffer, 'WEBP', quality=84, method=6)
        content = buffer.getvalue()
        if not output.exists() or output.read_bytes() != content:
            output.write_bytes(content)
        portraits.append(data_url(output, 'image/webp'))
    return portraits


def local_transport():
    pack = json.loads((ROOT / 'companion_art.json').read_text(encoding='utf-8'))
    pictures = STATIC / 'companion-moments'
    for key, art in pack['art'].items():
        art['src'] = data_url(pictures / (key+'.webp'), 'image/webp')
    pack['avatar'] = data_url(pictures / 'actor.webp', 'image/webp')
    result = (SRC / 'group-preview.js').read_text(encoding='utf-8')
    result = result.replace('__PREVIEW_AVATARS__', json.dumps(default_chat_avatars()))
    result = result.replace('__MOMENT_BANTER__', (ROOT / 'companion_banter.json').read_text(encoding='utf-8'))
    result = result.replace('__WEEKLY_RULES__', (ROOT / 'companion_weekly_rules.json').read_text(encoding='utf-8'))
    return result.replace('__MOMENT_ART_PACK__', json.dumps(pack, ensure_ascii=False, separators=(',',':')))


def static_url(name):
    path = STATIC / name
    data = path.read_bytes()
    if path.suffix in ('.css', '.js'):
        data = data.replace(b'\r\n', b'\n')
    digest = hashlib.sha256(data).hexdigest()[:12]
    return f'../static/{name}?v={digest}'


def preview_navigation(room):
    preview = {
        'endpoint': 'club_companion.page' if room else 'home',
        'links': {'/': '#training', '/moments': '#moments', '/club-agent/': '#agent' if room else ACTOR+'.html'},
        'crest': data_url(STATIC / 'brand/logo-96.png', 'image/png'),
        'club_icon': data_url(STATIC / 'brand/car-club.png', 'image/png'),
        'avatar': data_url(STATIC / 'avatars/chat-1.webp', 'image/webp'),
    }
    env = Environment(loader=FileSystemLoader(ROOT / 'templates'), autoescape=True,
                      trim_blocks=True, lstrip_blocks=True)
    return env.get_template('_site_rail.html').render(nav_preview=preview, me={'name':'本机队员','role':'member'})


def template(room, hosted, strips, transport):
    html = (SRC / 'science-coach-site.html.in').read_text(encoding='utf-8')
    scripts = ('aling-motion', 'club-agent', 'room-workouts', 'chat-interactions',
               'group-reactions', 'member-actions', 'team-room', 'room-mentions', 'science-coach')
    js = '\n'.join((SRC / (name+'.js')).read_text(encoding='utf-8') for name in scripts)
    for key, value in {
        'MASCOT_NAME': ACTOR,
        'GROUP_PATTERNS': (ROOT / 'companion_intents.json').read_text(encoding='utf-8'),
        'STICKER_PACK': (ROOT / 'companion_stickers.json').read_text(encoding='utf-8'),
        'ACTOR_STRIPS': json.dumps(strips, separators=(',',':')),
        'CHAT_ACTOR_AVATAR': static_url('companion-moments/actor.webp') if hosted else data_url(STATIC / 'companion-moments/actor.webp', 'image/webp'),
    }.items():
        js = js.replace(f'__{key}__', value)
    html = html.replace('__GLASS_STYLES__', (SRC / 'chat-glass.css').read_text(encoding='utf-8'))
    html = html.replace('__INTERACTION_STYLES__', (SRC / 'chat-interactions.css').read_text(encoding='utf-8') + (SRC / 'group-reactions.css').read_text(encoding='utf-8'))
    for name, image in json.loads((SRC / 'sticker-atlases.json').read_text(encoding='utf-8')).items():
        if not (UI / image).is_file():
            raise FileNotFoundError(image)
        html = html.replace('__ATLAS_'+name.upper()+'__', '../club-agent/'+image if hosted else image)

    fields = {
        'PAGE_TITLE': '岭足车友会' if room else '本周训练', 'MASCOT_NAME': ACTOR,
        'START_VIEW': 'agent' if room else 'training', 'AGENT_BODY_CLASS': ' agent-active' if room else '',
        'AGENT_INITIAL': '' if room else ' hidden', 'TRAINING_INITIAL': ' hidden' if room else '',
        'SITE_RAIL': "{% include '_site_rail.html' %}" if hosted else preview_navigation(room),
        'ROOM_LOG': ("{% include '_room_opening.html' %}" if hosted else
                     '<section id="messages" class="messages" role="log" aria-label="球队群消息" aria-live="polite"></section>'),
    }
    for key, value in fields.items():
        html = html.replace(f'__{key}__', value)

    if hosted:
        html = re.sub(r'<main class="wide" id="training-view"[^>]*>.*?</main>', '<main id="training-view" hidden></main>', html, count=1, flags=re.S)
        html = re.sub(r'<main id="preview-moments".*?</main>', '', html, count=1, flags=re.S)
        native_insets = '{% if is_android_app() %} data-native-insets{% endif %}'
        html = html.replace('<body class="has-shell', f'<body{native_insets} data-club-live data-card-runtime="assets/{VENDOR.name}/runtime.js" class="has-shell', 1)
        html = html.replace('href="https://lingnanunited.site/football/', 'href="../')
        head, styles = html.split('<style>', 1)
        styles, body = styles.split('</style>', 1)
        (STATIC / 'club-room.css').write_text(styles.replace('__BASE_STYLES__','').strip()+'\n', encoding='utf-8', newline='\n')
        (STATIC / 'club-room.js').write_text(transport+'\n'+js, encoding='utf-8', newline='\n')
        links = '\n'.join(f'<link rel="stylesheet" href="{static_url(name)}">' for name in ('style.css','club-room.css'))
        portrait = data_url(STATIC / 'companion-moments' / 'actor.webp', 'image/webp')
        links += f'\n<style>[data-aling-header]:empty{{background:center/contain no-repeat url("{portrait}")}}</style>'
        links += '\n<style>#room-older{align-self:center;margin:calc(var(--room-heading,48px) + 12px) auto 6px}#room-older:not([hidden])~#messages{padding-top:6px}</style>'
        html = head + links + f'\n<link rel="license" href="assets/{VENDOR.name}/THIRD_PARTY_NOTICES.md">' + body
        html = html.replace('__ROOM_SCRIPTS__', f'<script defer src="{static_url("club-room.js")}"></script>')
        return re.sub(r'[ \t]+$', '', html, flags=re.M).rstrip() + '\n'

    styles = '\n'.join((STATIC / name).read_text(encoding='utf-8') for name in ('style.css','home.css','moments.css'))
    for font in ('google-sans-latin.woff2','noto-sans-sc-ui.woff2'):
        styles = styles.replace('fonts/'+font, data_url(STATIC / 'fonts' / font, 'font/woff2'))
    html = html.replace('__BASE_STYLES__', styles)
    runtime = re.sub(r'</script', lambda match: r'<\/' + match[0][2:], (VENDOR / 'runtime.js').read_text(encoding='utf-8'), flags=re.I)
    moment_controls = (STATIC / 'moments.js').read_text(encoding='utf-8')
    html = html.replace('__ROOM_SCRIPTS__', '\n'.join('<script>\n'+part+'\n</script>' for part in (runtime,transport,moment_controls,js)))
    for title, files in [('Embedded font licenses', [STATIC / 'fonts' / name for name in ('google-sans-OFL.txt','noto-sans-sc-OFL.txt')]),
                         ('DSH GenUI runtime and third-party notices', [VENDOR / name for name in ('LICENSE','THIRD_PARTY_NOTICES.md')])]:
        notices = '\n\n'.join(path.read_text(encoding='utf-8') for path in files)
        embedded = re.sub(r'[ \t]+$', '', notices.replace('--','—'), flags=re.M)
        html = html.replace('</html>', '<!-- '+title+'\n'+embedded+'\n-->\n</html>')
    return html


def build():
    strips, local = action_strips(), local_transport()
    for filename, room in [('球队助手-设计预览.html',False),(ACTOR+'.html',True)]:
        (UI / filename).write_text(template(room, False, strips, local), encoding='utf-8', newline='\n')
    (UI / 'agent.html').write_text(template(True, True, strips, (ROOT / 'companion_transport.js').read_text(encoding='utf-8')), encoding='utf-8', newline='\n')


if __name__ == '__main__':
    build()
