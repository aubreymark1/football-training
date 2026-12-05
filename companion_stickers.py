"""The shared room's illustrated sticker vocabulary and the actor's delivery."""
import json
import re
from pathlib import Path

PACK = json.loads(Path(__file__).with_name('companion_stickers.json').read_text(encoding='utf-8'))
STICKERS = {row[0]: row for row in PACK['actor'] + PACK['terrace']}
REACTIONS = STICKERS.keys() | PACK['emoji'].keys()
MARK = re.compile(r'\[\[sticker:([^\]\n]*)\]\]', re.I)
STICKER_NAMES = {row[1]:row[0] for row in STICKERS.values()}
STICKER_TILES = {row[0]:dict(name=row[1],section=section,x=i%4*100/3,y=i//4*100/3)
                 for section in ('actor','terrace') for i,row in enumerate(PACK[section])}
# Earlier replies sometimes echoed the old transcript's human-readable attachment label.
TRANSCRIPT_STICKER = re.compile(
    r'[\[〔【［]\s*表情包\s*[:：]\s*('+'|'.join(map(re.escape, STICKER_NAMES))+
    r')\s*(?:[,，、]\s*配字\s*[:：]\s*([^\]〕】］\n]*))?[\]〕】］]\s*$')


def authored_reply(question, quoted_sticker, quoted_text, db):
    if not question:
        return None
    asked = re.search(PACK['request'], question, re.I) or (quoted_sticker and re.search(PACK['again'], question))
    if not asked and re.search(PACK['serious'], question, re.I):
        return None
    roast = re.search(PACK['roast'], question, re.I)
    social = roast or re.search(PACK['social'], question, re.I)
    if not asked and not social:
        return None
    candidates = [row for row in STICKERS.values() if row[1] in question or re.search(row[2], question, re.I)]
    compose = asked and re.search(PACK['compose'], question)
    if not asked and quoted_text and (compose or social) and re.search(PACK['serious'], quoted_text, re.I):
        return None
    if not candidates and (compose or social) and quoted_text:
        candidates = [row for row in STICKERS.values() if re.search(row[2], quoted_text, re.I)]
    if not candidates:
        if not asked and not roast:
            return None
        candidates = list(STICKERS.values())
        if '足球' in question or '球场' in question:
            candidates = PACK['terrace']
        elif '你自己' in question or '你自己的' in question:
            candidates = PACK['actor']
    used = dict(db.execute('SELECT sticker, MAX(id) FROM messages WHERE sticker IS NOT NULL GROUP BY sticker'))
    choice = min(candidates, key=lambda row: used.get(row[0], 0))
    caption = None
    if compose:
        given = re.search(PACK['caption'], question)
        caption = next((s.strip() for s in given.groups() if s), None) if given else quoted_text or choice[3]
    return ('' if asked else choice[3], choice[0], caption)


def read_model_reply(answer, question=''):
    sticker, caption = None, None
    label = TRANSCRIPT_STICKER.search(answer)
    if label:
        sticker, caption = STICKER_NAMES[label[1]], (label[2] or '').strip() or None
        answer = answer[:label.start()]
    for payload in MARK.findall(answer):
        key, _, words = payload.partition('|')
        if key in STICKERS:
            sticker, caption = key, words.strip() or None
            break
    if re.search(PACK['serious'], question, re.I) and not re.search(PACK['request'], question, re.I):
        sticker, caption = None, None
    return MARK.sub('', answer).strip(), sticker, caption


def for_context(body, sticker, caption):
    if sticker in STICKERS:
        return (body + ' ' if body else '') + '〔表情包：' + STICKERS[sticker][1] + ('，配字：'+caption if caption else '') + '〕'
    return body


def attachment(row):
    """Read today's attachment columns or a sticker in an older assistant transcript."""
    if row['member'] is not None:
        return row['body'], None, None
    body, legacy, words = read_model_reply(row['body'])
    return body, row['sticker'] or legacy, row['sticker_caption'] if row['sticker'] else words
