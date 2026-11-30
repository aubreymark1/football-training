"""Engrave the college's 16-bar A-major melody and align its two lyric rows."""
from base64 import b64decode
from functools import lru_cache
from hashlib import sha256
import json
import math
from pathlib import Path
from urllib.request import Request, urlopen

OFFICIAL = 'https://lingnan.sysu.edu.cn/song'
PRINT = 'https://lingnan.sysu.edu.cn/sites/default/files/inline-images/%E9%99%A2%E6%AD%8C%E4%BA%94%E7%BA%BF%E8%B0%B120261119.jpg'
CHOIR = 'https://webvideos.sysu.edu.cn/xiaowai/vod/storage/mp4/10E9F130D122B56AE1B42658F6C0A651'
DATA = json.loads(Path(__file__).with_name('anthem_score.json').read_text())
AUDIO = json.loads(Path(__file__).with_name('anthem_audio_index.json').read_text())
HEADER = b64decode(AUDIO['header'])
VOICE_LENGTH = len(HEADER) + sum(length for _, length in AUDIO['ranges'])
_warm_voice = None
# Relative to the bottom line of the treble staff. Degree 1 is A4.
NOTES = {64:(54,'5'), 66:(50,'6'), 68:(46,'7'), 69:(42,'1'),
         71:(38,'2'), 73:(34,'3'), 74:(30,'4'), 0:(38,'0')}


@lru_cache(maxsize=1)
def source_print():
    # The edition-specific source has no CORS header. Use the same published
    # file as input to the player's on-device outline renderer.
    req = Request(PRINT, headers={'User-Agent':'LingnanUnited/1.0', 'Referer':OFFICIAL})
    with urlopen(req, timeout=25) as response:
        data = response.read(2_000_001)
    if len(data)>2_000_000 or not data.startswith(b'\xff\xd8'):
        raise ValueError('College score unavailable')
    return data


def audio_segments(first, stop):
    """Map an audio-only byte range into the fixed college source."""
    position = len(HEADER)
    portions = []
    for address, length in AUDIO['ranges']:
        left, right = max(first, position), min(stop, position + length)
        if left < right:
            portions.append((address + left-position, right-left))
        position += length
        if position >= stop:
            break
    return portions


def voice_range(first, stop):
    """Yield the M4A header immediately. Seeking fetches only the matching passage."""
    global _warm_voice
    if _warm_voice is not None:
        yield _warm_voice[first:stop]
        return
    head = HEADER[first:stop]
    if head:
        yield head
    spans = audio_segments(first, stop)
    if not spans:
        return
    begin, end = spans[0][0], sum(spans[-1])
    req = Request(CHOIR, headers={'User-Agent':'LingnanUnited/1.0', 'Referer':OFFICIAL,
                                  'Range':f'bytes={begin}-{end-1}'})
    full = bytearray(HEADER) if first <= len(HEADER) and stop == VOICE_LENGTH else None
    with urlopen(req, timeout=30) as source:
        if source.status != 206 or source.headers.get('Content-Range') != f'bytes {begin}-{end-1}/{AUDIO["sourceBytes"]}':
            raise ValueError('Unexpected college recording range')
        offset, index = begin, 0
        while index < len(spans):
            block = source.read1(64 * 1024)
            if not block:
                raise OSError('Incomplete college recording')
            limit = offset + len(block)
            while index < len(spans):
                start, length = spans[index]
                if start >= limit:
                    break
                part = block[max(0, start-offset):min(len(block), start+length-offset)]
                if part:
                    if full is not None:
                        full.extend(part)
                    yield part
                if start + length > limit:
                    break
                index += 1
            offset = limit
    if full is not None and sha256(full).hexdigest() == AUDIO['sha256']:
        _warm_voice = bytes(full)


def layout():
    phrases = []
    for phrase, letters in enumerate(DATA['letters']):
        systems = []
        syllable = 0
        for half in range(2):
            measures = []
            start = 66 if half==0 and phrase==0 else 54
            width = (412-start)/2
            for column in range(2):
                index = phrase*4 + half*2 + column
                original = DATA['bars'][index]
                weights = [math.sqrt(duration) for _, duration in original]
                left = start+column*width
                span = (width-15)/sum(weights)
                x, beat = left+12, 0
                notes = []
                for (pitch, duration), weight in zip(original, weights):
                    y, degree = NOTES[pitch]
                    tone = dict(pitch=pitch, duration=duration, x=round(x,2), y=y,
                                degree=degree, beat=beat, down=pitch>=71)
                    if pitch:
                        tone['syllable'] = syllable
                        # Render each note's lyric at the same physical type size.
                        tone['letters'] = {lang: boxes[syllable] for lang, boxes in letters.items()}
                        syllable += 1
                    notes.append(tone)
                    x += span*weight
                    beat += duration
                measures.append(dict(number=index+1, left=round(left,2), right=round(left+width,2), notes=notes))
            systems.append(measures)
        phrases.append(systems)
    return phrases
