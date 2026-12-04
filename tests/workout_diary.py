"""End-to-end diary, side allocation and share-card checks on both site layouts."""
import secrets
import re
import shutil
import threading

from playwright.sync_api import expect, sync_playwright
from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.security import generate_password_hash
from werkzeug.serving import make_server
from werkzeug.wrappers import Response
from workout_picker import QuietHandler,club,fixture


def verify(page,base,member,password,guest,lose_save_response=False):
    page.goto(base+'/login')
    page.locator('[name=name]').fill(member)
    page.locator('[name=password]').fill(password)
    page.locator('.auth-submit').click()
    page.locator('a[href$="/workouts"]:visible').first.click()
    page.locator('#add-movement').click()
    for name in ['支撑单臂划船','对墙传接球']:
        page.locator('#exercise-search').fill(name)
        page.get_by_role('button',name='选择'+name,exact=True).click()
    page.locator('#back-to-plan').click()
    page.locator('#plan-name').fill('球队力量与传接球')
    left=page.get_by_role('spinbutton',name='支撑单臂划船 左侧组数',exact=True)
    right=page.get_by_role('spinbutton',name='支撑单臂划船 右侧组数',exact=True)
    expect(left).to_have_value('2');expect(right).to_have_value('2')
    right.fill('1');right.press('Tab')
    page.get_by_role('spinbutton',name='支撑单臂划船 负重 kg',exact=True).fill('12')
    passes=page.locator('#plan-list>li').nth(1)
    passes.locator('button[data-unit=min]').click()
    passes.get_by_role('spinbutton',name='对墙传接球 分钟/组').fill('15')
    passes.get_by_role('spinbutton',name='对墙传接球 组数').fill('1')
    page.locator('#schedule-picker summary').click()
    date=page.locator('#schedule-form [name=day]').input_value()
    page.get_by_role('button',name='加入日程').click()
    page.wait_for_url('**/workouts/history?day=*')
    expect(page.locator('#agenda')).to_contain_text('待练')
    page.locator('#agenda').get_by_role('link',name='开始训练').click()
    dlg=page.locator('#runner')
    expect(dlg).to_be_visible()
    page.get_by_role('button',name='右侧 第 1 组，待练',exact=True).click()
    page.locator('#actual-weight').fill('10')
    page.locator('#actual-target').fill('6')
    page.get_by_role('button',name='左侧加一组').click()
    expect(page.locator('#count-left')).to_have_text('左侧 3 组')
    page.get_by_role('button',name='左侧减一组').click()
    page.get_by_role('button',name='右侧加一组').click()
    page.get_by_role('button',name='右侧减一组').click()
    expect(page.get_by_role('button',name='右侧减一组')).to_be_disabled()
    page.locator('#fold-run').click();page.reload()
    expect(page.locator('#actual-target')).to_have_value('6')
    expect(page.locator('#actual-weight')).to_have_value('10')
    page.locator('#run-main').click()
    expect(page.locator('#run-set')).to_contain_text('左侧')
    expect(dlg).to_have_attribute('data-phase','work')
    expect(page.locator('#actual-weight')).to_have_value('12')
    page.locator('#run-main').click()
    expect(dlg).to_have_attribute('data-phase','rest')
    page.get_by_role('button',name='左侧减一组').click()
    expect(page.locator('#run-title')).to_have_text('对墙传接球')
    page.locator('#run-main').click()
    expect(page.locator('#actual-weight')).to_be_hidden()
    expect(page.locator('#add-weight-row')).to_be_hidden()
    page.locator('#actual-target').fill('15')
    if lose_save_response:
        def lose_response(route):
            assert route.fetch().ok
            route.fulfill(status=503,json={'error':'连接中断，请重试。'})
        page.route(base+'/workouts/logs',lose_response,times=1)
    page.locator('#run-main').click()
    if lose_save_response:
        expect(page.locator('#run-message')).to_contain_text('连接中断')
        expect(page.locator('#run-set-actions')).to_be_hidden()
        expect(page.locator('#run-main')).to_have_attribute('data-icon','retry')
        page.goto(base+'/workouts')
        page.get_by_role('button',name='保存手记',exact=True).click()
    page.wait_for_url('**/workouts/logs/*')
    assert len(page.request.get(base+'/workouts/logs').json()['logs'])==1
    saved=page.url
    expect(page.locator('.set-log').first).to_contain_text('左侧 1')
    expect(page.locator('.set-log').first).to_contain_text('右侧 1')
    expect(page.locator('.set-log').nth(1)).to_contain_text('15 分钟')
    expect(page.locator('.report-thumb img')).to_have_js_property('naturalWidth',960)
    graph=page.locator('[data-body-map]')
    graph.locator('[data-figure=back] [data-muscle=upper-back]').first.focus()
    page.keyboard.press('Enter')
    expect(graph.locator('[data-region-label]')).to_have_text('背阔肌与上背')
    expect(graph.locator('[data-movements]')).to_contain_text('左 1 / 右 1 组')
    expect(graph.locator('[data-pitch-role]')).to_contain_text('场上作用')
    page.locator('#report summary').click()
    page.locator('[name=rpe]').fill('7');page.locator('[name=kcal]').fill('210')
    page.get_by_role('button',name='保存到训练图').click()
    expect(page.locator('#report')).to_contain_text('设备估算 210 kcal')
    page.locator('#share-card').click()
    expect(page.locator('#share-sheet')).to_be_visible()
    page.locator('#copy-card').click()
    expect(page.locator('#share-url')).to_have_value(re.compile(r'.+/football/workouts/cards/.+\.png'))
    url=page.locator('#share-url').input_value()
    assert guest.request.get(url).headers['content-type']=='image/png'
    page.locator('#revoke-card').click()
    expect(page.locator('#share-status')).to_have_text('分享链接已关闭。')
    assert guest.request.get(url).status==404
    page.locator('#close-share').click()
    page.get_by_role('link',name='右侧历史',exact=True).click()
    expect(page.locator('.exercise-history')).to_contain_text('共 6 次')
    page.locator('.exercise-history a').first.click()
    expect(page).to_have_url(saved)
    page.locator('#schedule-picker summary').click()
    page.locator('#schedule-form [name=day]').fill(date)
    page.get_by_role('button',name='加入日程').click()
    expect(page.locator('#agenda')).to_contain_text('已完成')
    page.locator('#agenda').get_by_role('link',name='开始训练').click()
    page.get_by_role('button',name='右侧 第 1 组，待练',exact=True).click()
    expect(page.locator('#previous-set')).to_contain_text('上次右侧')
    expect(page.locator('#previous-set')).to_contain_text('10 kg × 6 次')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')


def main():
    password=secrets.token_urlsafe(16)
    members=['手机训练队员','电脑训练队员']
    with club.db() as c:
        for member in members:
            c.execute('INSERT INTO users(name,password,tour_seen,update_seen) VALUES(?,?,1,999)',(member,generate_password_hash(password)))
    server=make_server('127.0.0.1',0,DispatcherMiddleware(Response(status=404),{'/football':club.app}),threaded=True,request_handler=QuietHandler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as runtime:
            browser=runtime.chromium.launch(executable_path=shutil.which('chromium'))
            for mobile,member in zip([True,False],members):
                context=browser.new_context(viewport={'width':390 if mobile else 1280,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,
                    **({'user_agent':'Mozilla/5.0 (Linux; Android 14; wv) Mobile LingzuApp/1.0'} if mobile else {}))
                context.add_init_script("""Object.defineProperty(navigator,'canShare',{value:()=>localStorage.getItem('qa-file-share')==='yes'});
                    Object.defineProperty(navigator,'share',{value: async ({files})=>{
                        window.testSharedFile={type:files[0].type,size:files[0].size};
                    }});""")
                page=context.new_page();errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                guest=browser.new_context()
                verify(page,f'http://127.0.0.1:{server.server_port}/football',member,password,guest,lose_save_response=mobile)
                page.locator('#fold-run').click()
                page.evaluate("localStorage.setItem('qa-file-share','yes')")
                page.locator('.studio-topline a').last.click()
                page.locator('#agenda .entry-link').first.click()
                page.wait_for_function("document.getElementById('send-card-file')?.hidden===false")
                page.locator('#share-card').click()
                shared=page.evaluate('window.testSharedFile')
                assert shared['type']=='image/png' and shared['size']>10000
                assert not errors,errors
                context.close();guest.close()
                print(member+'通过',flush=True)
            browser.close()
    finally:
        server.shutdown();fixture.cleanup()


if __name__=='__main__':
    main()
