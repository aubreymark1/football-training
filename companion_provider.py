import base64
import io
import json
import os
import urllib.request
from urllib.parse import urlsplit
from PIL import Image, ImageOps


def photo_parts(raw):
    """Send the uploaded image at reading resolution. Split scrolling screenshots in reading order."""
    def part(data, mime):
        encoded = base64.b64encode(data).decode('ascii')
        return {'type':'image_url','image_url':{'url':f'data:{mime};base64,{encoded}','detail':'high'}}

    with Image.open(io.BytesIO(raw)) as image:
        short, long = sorted(image.size)
        if long <= 8192 and (long <= 2400 or long <= 3 * short):
            return [part(raw, Image.MIME[image.format])]
        image = ImageOps.exif_transpose(image)
        vertical = image.height >= image.width
        # Keep the short side of phone screenshots legible within the API's per-image budget.
        image.thumbnail((1440,16000) if vertical else (16000,1440), Image.Resampling.LANCZOS)
        length = image.height if vertical else image.width
        parts = []
        for start in range(0, length, 2000):
            # A line cut at a boundary is readable in the following section.
            lo, hi = max(0,start-48), min(length,start+2000)
            box = (0,lo,image.width,hi) if vertical else (lo,0,hi,image.height)
            tile = image.crop(box).convert('RGB')
            output = io.BytesIO()
            tile.save(output,'JPEG',quality=92)
            parts.append(part(output.getvalue(),'image/jpeg'))
        return parts


def settings():
    return (os.environ.get('TEAM_AI_ENDPOINT') or 'https://api.deepseek.com/chat/completions',
            os.environ.get('TEAM_AI_MODEL') or 'deepseek-flash', os.environ.get('TEAM_AI_KEY'))


def provider_ready():
    endpoint, _, key = settings()
    return bool(key and endpoint.startswith('https://'))


def completion(messages, *, tools=None, effort=None, json_output=False):
    endpoint, model, key = settings()
    if not key:
        raise ValueError('尚未配置 AI 服务。')
    if not endpoint.startswith('https://'):
        raise ValueError('AI 接口必须使用 HTTPS。')
    payload = {'model':model, 'messages':messages}
    if tools:
        payload['tools'] = tools
    if json_output:
        payload['response_format'] = {'type':'json_object'}
    if urlsplit(endpoint).hostname == 'api.deepseek.com':
        payload['thinking'] = {'type':'enabled' if effort else 'disabled'}
        if effort:
            payload['reasoning_effort'] = effort
    else:
        payload['temperature'] = 0.2
    req = urllib.request.Request(endpoint, data=json.dumps(payload,ensure_ascii=False).encode(),
        headers={'Authorization':'Bearer '+key, 'Content-Type':'application/json'})
    with urllib.request.urlopen(req,timeout=60) as response:
        return json.load(response)['choices'][0]['message']
