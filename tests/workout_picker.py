"""Exercise the player-facing picker, media and weight changes with Playwright Chromium."""
import os
import secrets
import shutil
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.security import generate_password_hash
from werkzeug.serving import WSGIRequestHandler, make_server
from werkzeug.wrappers import Response

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
fixture = tempfile.TemporaryDirectory()
os.environ.update(TEAM_DATA_DIR=fixture.name, TEAM_SECRET=secrets.token_hex(24), TEAM_HTTPS='0')
import app as club


class QuietHandler(WSGIRequestHandler):
    def log_request(self, *args):
        pass


def verify(page, base, password):
    page.goto(base+'/login')
    page.locator('[name=name]').fill('训练队员')
    page.locator('[name=password]').fill(password)
    page.locator('.auth-submit').click()
    page.locator('a[href$="/workouts"]:visible').first.click()
    page.locator('#add-movement').click()
    expect(page.locator('.category-card')).to_have_count(6)
    page.locator('.category-card').filter(has_text='力量训练').click()
    page.locator('.category-card').filter(has_text='引体与悬垂').click()
    page.get_by_role('button',name='选择器械辅助引体向上',exact=True).click()
    page.get_by_role('button',name='弹力带辅助引体向上 图解与要领').click()
    expect(page.locator('#info-image img')).to_be_visible()
    page.locator('#play-demo').click()
    expect(page.locator('#info-image svg')).to_be_visible()
    page.locator('#info-add').click()
    page.locator('#exercise-search').fill('卧推')
    page.get_by_role('button',name='选择杠铃卧推',exact=True).click()
    page.locator('#review-picks').click()
    page.get_by_role('button',name='移除已选：弹力带辅助引体向上').click()
    page.locator('#back-to-plan').click()
    expect(page.locator('#plan-list>li')).to_have_count(2)
    page.get_by_role('spinbutton',name='器械辅助引体向上 助力 kg',exact=True).fill('25')
    page.get_by_role('spinbutton',name='杠铃卧推 负重 kg',exact=True).fill('40')
    page.get_by_role('spinbutton',name='杠铃卧推 次/组',exact=True).fill('10')
    page.locator('#start').click()
    page.locator('#weight-less').click()
    page.locator('#run-main').click()
    page.locator('#actual-target').fill('6')
    page.locator('#run-main').click()
    expect(page.locator('#runner')).to_have_attribute('data-phase','rest')
    page.locator('#actual-weight').fill('20')
    page.locator('#run-exercises button').nth(1).click()
    expect(page.locator('#actual-weight')).to_have_value('40')
    page.locator('#run-main').click()
    page.locator('#weight-change summary').click()
    page.locator('#segment-reps').fill('6')
    page.locator('#segment-weight').fill('30')
    page.locator('#segment-form button').click()
    page.locator('#fold-run').click()
    page.reload()
    page.locator('#resume').click()
    expect(page.locator('#actual-weight')).to_have_value('30')
    expect(page.locator('#actual-target')).to_have_value('4')
    page.locator('#run-main').click()
    page.locator('#run-exercises button').first.click()
    expect(page.locator('#actual-weight')).to_have_value('20')
    page.once('dialog',lambda dialog:dialog.accept())
    page.locator('#finish-early').click()
    page.wait_for_url('**/workouts/logs/*')
    expect(page.locator('.set-log').nth(1)).to_contain_text('6 次 · 40 kg')
    expect(page.locator('.set-log').nth(1)).to_contain_text('4 次 · 30 kg')
    expect(page.locator('.set-log').first).to_contain_text('助力 22.5 kg')
    log=page.request.get(base+'/workouts/logs').json()['logs'][0]
    assert (log['totals']['reps'],log['totals']['sets'],log['totals']['kg'])==(16,2,360)


def main():
    password=secrets.token_urlsafe(20)
    with club.db() as db:
        db.execute("INSERT INTO users(name,password,tour_seen,update_seen) VALUES(?,?,1,999)",
                   ('训练队员',generate_password_hash(password)))
    server=make_server('127.0.0.1',0,DispatcherMiddleware(Response(status=404),{'/football':club.app}),
                       threaded=True,request_handler=QuietHandler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as runtime:
            browser=runtime.chromium.launch(executable_path=shutil.which('chromium'))
            page=browser.new_page(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,
                                  user_agent='Mozilla/5.0 (Linux; Android 14; wv) Mobile LingzuApp/1.0')
            errors=[]
            page.on('pageerror',lambda error:errors.append(str(error)))
            verify(page,f'http://127.0.0.1:{server.server_port}/football',password)
            assert not errors,errors
            browser.close()
    finally:
        server.shutdown()
        fixture.cleanup()


if __name__=='__main__':
    main()
