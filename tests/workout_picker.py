"""Exercise the player-facing picker, media and weight changes with Playwright Chromium."""
import os
import re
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
    search=page.locator('#exercise-search')
    for term in ['-', '_', '－ ＿']:
        search.fill(term)
        expect(page.locator('#library-list')).to_contain_text('没有匹配动作')
        expect(page.locator('.catalog-item')).to_have_count(0)
    search.fill('- machine_assisted_pull_up _')
    expect(page.get_by_role('button',name='选择器械辅助引体向上',exact=True)).to_be_visible()
    search.fill('-')
    page.get_by_role('button',name='清除搜索和筛选').click()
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
    expect(page.locator('#library-list')).to_contain_text('助力 0 kg')
    page.get_by_role('button',name='移除已选：弹力带辅助引体向上').click()
    page.locator('#back-to-plan').click()
    expect(page.locator('#plan-list>li')).to_have_count(2)
    page.get_by_role('spinbutton',name='器械辅助引体向上 助力 kg',exact=True).fill('25')
    page.get_by_role('spinbutton',name='杠铃卧推 负重 kg',exact=True).fill('40')
    page.get_by_role('spinbutton',name='杠铃卧推 次/组',exact=True).fill('10')
    page.locator('#start').click()
    page.locator('#weight-less').click()
    page.locator('#actual-target').fill('6')
    page.locator('#run-main').click()
    expect(page.locator('#runner')).to_have_attribute('data-phase','rest')
    page.locator('#actual-weight').fill('20')
    page.locator('#run-exercises button').nth(1).click()
    expect(page.locator('#actual-weight')).to_have_value('40')
    page.locator('#run-main').click()
    main,pause=page.locator('#run-main'),page.locator('#run-pause')
    reps,kg=page.locator('#actual-target'),page.locator('#actual-weight')
    rows=page.locator('#weight-rows')
    expect(main).to_have_attribute('data-icon','check')
    expect(main).to_have_text('')
    kg.fill('')
    main.click()
    expect(kg).to_be_focused()
    kg.fill('40')
    pause.click()
    expect(pause).to_have_accessible_name('继续计时')
    reps.fill('6')
    page.locator('#add-weight-row').click()
    expect(rows.locator('[data-field=kg]')).to_have_value('40')
    expect(reps).to_have_value('4')
    main.click()
    expect(page.locator('#runner')).to_have_attribute('data-phase','work')
    expect(kg).to_be_focused()
    kg.fill('30')
    rows.locator('[data-field=target]').fill('7')
    rows.locator('[data-field=target]').fill('6')
    page.locator('#add-weight-row').click()
    page.locator('#remove-last-weight').click()
    expect(kg).to_have_value('30')
    page.locator('#fold-run').click()
    page.reload()
    page.locator('#resume').click()
    expect(rows.locator('[data-field=target]')).to_have_value('6')
    expect(kg).to_have_value('30')
    expect(reps).to_have_value('4')
    expect(pause).to_have_accessible_name('继续计时')
    expect(main).to_be_in_viewport(ratio=1)
    main.click()
    page.locator('#run-exercises button').first.click()
    expect(page.locator('#actual-weight')).to_have_value('20')
    page.once('dialog',lambda dialog:dialog.accept())
    page.locator('#run-options summary').click()
    page.locator('#finish-early').click()
    page.wait_for_url('**/workouts/logs/*')
    expect(page.locator('.set-log').nth(1)).to_contain_text('6 次 · 40 kg')
    expect(page.locator('.set-log').nth(1)).to_contain_text('4 次 · 30 kg')
    expect(page.locator('.set-log').first).to_contain_text('助力 22.5 kg')
    log=page.request.get(base+'/workouts/logs').json()['logs'][0]
    assert (log['totals']['reps'],log['totals']['sets'],log['totals']['kg'])==(16,2,360)

def verify_completed_doses(page,base):
    exercises=[('俯卧撑','8','次'),('前臂平板支撑','25','秒'),('定距匀速跑','2','公里'),('辅助双杠臂屈伸','6','次')]
    page.goto(base+'/workouts')
    page.locator('#add-movement').click()
    for name,_,_ in exercises:
        page.locator('#exercise-search').fill(name)
        page.get_by_role('button',name='选择'+name,exact=True).click()
    page.locator('#back-to-plan').click()
    page.locator('#start').click()
    main=page.locator('#run-main')
    def choose(name):
        page.locator('#run-exercises').get_by_role('button',name=re.compile('^'+name+'，')).click()
    for name,amount,unit in exercises:
        choose(name)
        if page.locator('#runner').get_attribute('data-phase')=='rest': main.click()
        page.locator('#actual-target').fill(amount)
        main.click()
        choose(name)
        first=page.locator('#run-sets button').first
        if first.is_visible(): first.click()
        expect(page.locator('#run-dose')).to_have_text(amount+' '+unit)
        if name=='辅助双杠臂屈伸':
            expect(page.locator('#run-next')).to_have_text('助力 0 kg')
        else:
            expect(page.locator('#run-next')).to_be_hidden()
    choose('俯卧撑')
    page.locator('#run-sets button').nth(1).click()
    page.locator('#actual-weight').fill('5')
    page.locator('#actual-target').fill('3')
    page.locator('#add-weight-row').click()
    page.locator('#actual-weight').fill('0')
    main.click()
    choose('俯卧撑')
    page.locator('#run-sets button').nth(1).click()
    expect(page.locator('#run-next')).to_have_text('5 kg × 3 次 ＋ 0 kg × 5 次')
    page.once('dialog',lambda dialog:dialog.accept())
    page.locator('#run-options summary').click()
    page.locator('#finish-early').click()
    expect(page.locator('.set-log').filter(has_text='5 次 · 0 kg')).to_have_count(1)
    expect(page.locator('.set-log').last).to_contain_text('助力 0 kg')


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
            base=f'http://127.0.0.1:{server.server_port}/football'
            verify(page,base,password)
            verify_completed_doses(page,base)
            assert not errors,errors
            browser.close()
    finally:
        server.shutdown()
        fixture.cleanup()


if __name__=='__main__':
    main()
