import json
import os
import urllib.request
from urllib.parse import urlsplit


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
