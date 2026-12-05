"""Exercise the mounted group chat as two members, using a local tool-calling provider."""
import datetime as dt
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile
import threading

from playwright.sync_api import expect, sync_playwright
from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.serving import make_server
from werkzeug.wrappers import Response

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
fixture = tempfile.TemporaryDirectory()
os.environ.update(TEAM_DATA_DIR=fixture.name,TEAM_SECRET=secrets.token_hex(24),TEAM_HTTPS='0',TEAM_AI_KEY='')
import app as club
from companion_service import create_app


def provider(messages, *, tools, effort):
    question = json.loads(messages[1]['content'])['请求']
    if messages[-1]['role']=='tool':
        body = '' if '贴纸' in question else '你的队务信息在这里。'
        return dict(role='assistant',content=body)
    name,args = ('manage_leave',dict(operation='save'))
    if '贴纸' in question:
        name,args = 'send_sticker',dict(sticker='reply',caption='就你有嘴')
    elif '进度' in question:
        name,args = 'my_data',dict(section='leave')
    assert any(t['function']['name']==name for t in tools)
    return dict(role='assistant',tool_calls=[dict(id='call',type='function',function=dict(name=name,arguments=json.dumps(args)))])


UA = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Mobile Safari/537.36 LingzuApp/1.1.0'


def open_account(browser, origin, uid, width):
    with club.app.test_request_context('/',headers={'User-Agent':UA}):
        club.start_login(uid,0)
        signed = club.app.session_interface.get_signing_serializer(club.app).dumps(dict(club.session))
    ctx = browser.new_context(viewport=dict(width=width,height=820),user_agent=UA,has_touch=width<500,is_mobile=width<500)
    ctx.add_cookies([dict(name=club.app.config['SESSION_COOKIE_NAME'],value=signed,url=origin)])
    page = ctx.new_page()
    page.goto(origin+'/football/club-agent/')
    return ctx,page


def send(page, text):
    page.locator('#chat').fill(text)
    page.locator('#composer .send-message').click()


def verify(browser, origin, width, label):
    start=(dt.datetime.now(club.TZ)+dt.timedelta(days=5)).replace(second=0,microsecond=0)
    with club.db() as c:
        owner,peer=[c.execute('INSERT INTO users(name,password,tour_seen) VALUES(?,?,1)',(n+label,'fixture')).lastrowid
                    for n in ('小林','小周')]
        event=c.execute('''INSERT INTO training_sessions(title,starts_at,ends_at,created_by,created_at)
            VALUES(?,?,?,?,?)''',('晚间队练',start.isoformat(),(start+dt.timedelta(hours=1)).isoformat(),owner,club.now())).lastrowid
        c.execute('INSERT INTO matches(date,time,home,away,competition) VALUES(?,?,?,?,?)',
                  (start.date().isoformat(),'16:00','岭南','院联队','友谊赛'))
    actor,own=open_account(browser,origin,owner,width)
    spectator,other=open_account(browser,origin,peer,width)
    errors=[]
    for page in (own,other):
        page.on('pageerror',lambda error:errors.append(str(error)))
    send(own,'@影帝 帮我请假')
    card=own.locator('.site-action-fields').last
    expect(card).to_be_visible()
    expect(card.locator('select')).to_have_value('')
    card.get_by_role('button',name='提交请假').click()
    assert not card.evaluate('(f)=>f.checkValidity()')
    card.locator('select').select_option('session/'+str(event))
    card.get_by_label('请假原因').fill('只填在本人卡片里')
    collapsed=other.locator('.private-reply').filter(has_text='影帝已私下回复小林'+label).last
    summary=collapsed.locator('summary')
    expect(summary).to_be_visible()
    assert not collapsed.locator('details').evaluate('(d)=>d.open')
    assert not other.locator('.site-action-fields').count()
    summary.click()
    expect(collapsed).to_contain_text('待本人处理')
    summary.click()
    card.get_by_role('button',name='提交请假').click()
    expect(own.get_by_role('link',name='查看我的请假').last).to_be_visible()
    expect(own.locator('.member-action').last).to_contain_text('已按时请假')
    own.reload()
    owner_reply=own.locator('[data-group-id]').filter(has=own.get_by_role('link',name='查看我的请假')).last
    expect(owner_reply).to_contain_text('已按时请假')
    owner_reply.locator('.chat-caption').click()
    send(own,'看下进度')
    expect(other.locator('.private-reply').filter(has_text='影帝已私下回复小林'+label)).to_have_count(2)
    latest=other.locator('.private-reply').last
    latest.locator('summary').click()
    expect(latest).to_contain_text('2 轮回复')
    expect(latest).to_contain_text('已办理')
    expect(latest).to_contain_text('已私下回复')
    latest.locator('ol a').first.click()
    expect(other.locator('.located-message')).to_contain_text('帮我请假')
    other.get_by_role('button',name='查看影帝的群聊回复').last.click()
    expect(other.locator('#companion-panel')).to_contain_text('已载入的私下回复')
    other.locator('#companion-panel .panel-row').filter(has_text='回复小林'+label).first.click()
    expect(latest.locator('details')).to_have_attribute('open','')
    assert '只填在本人卡片里' not in other.locator('body').inner_text()
    send(own,'@影帝 发张就你有嘴的贴纸')
    for page in (own,other):
        sticker=page.locator('.posted-sticker[data-sticker="reply"]').last
        expect(sticker).to_be_visible()
        expect(sticker.locator('.meme-caption')).to_have_text('就你有嘴')
        sticker.scroll_into_view_if_needed()
        assert sticker.locator('img').evaluate('async img=>{await img.decode(); return img.naturalWidth>0}')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    assert not errors,errors
    spectator.close()
    actor.close()
    print(f'{label}: leave form, saved receipt, private thread, avatar and sticker passed',flush=True)


if __name__=='__main__':
    create_app(agent_provider=provider)
    server=make_server('127.0.0.1',0,DispatcherMiddleware(Response(status=404),{'/football':club.app}),threaded=True)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            for engine,width in ((pw.chromium,390),(pw.webkit,390),(pw.chromium,1280)):
                browser=engine.launch()
                try:
                    verify(browser,f'http://127.0.0.1:{server.server_port}',width,engine.name+str(width))
                finally:
                    browser.close()
    finally:
        server.shutdown()
