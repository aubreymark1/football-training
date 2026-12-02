"""Browser regression for entering and reopening the club room. Run with Playwright installed."""
import asyncio
from pathlib import Path
import os
import secrets
import sys
import tempfile
import threading
from unittest.mock import patch

from playwright.async_api import async_playwright
from werkzeug.middleware.dispatcher import DispatcherMiddleware
from werkzeug.serving import make_server
from werkzeug.wrappers import Response

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
fixture = tempfile.TemporaryDirectory()
os.environ.update(TEAM_DATA_DIR=fixture.name, TEAM_SECRET=secrets.token_hex(24), TEAM_HTTPS='0',
                  TEAM_AI_ENDPOINT='', TEAM_AI_KEY='')
import app as club
from companion_queue import ChatQueue
from companion_service import create_app
from site_updates import CURRENT

UA = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Mobile Safari/537.36 LingzuApp/1.1.0'
with patch('companion_service.threading.Thread.start'):
    create_app()
with club.db() as db:
    uid = db.execute("INSERT INTO users(name,password,tour_seen,update_seen) VALUES('小林','fixture',1,?)", (CURRENT['version'],)).lastrowid
    peer = db.execute("INSERT INTO users(name,password,tour_seen) VALUES('小周','fixture',1)").lastrowid
room = ChatQueue(club.DATA)
with room.connection() as db:
    db.executemany("""INSERT INTO messages(id,member,name,body,sent_at,kind) VALUES(?,?,?,?,?,'text')""",
                   ((i, peer if i % 4 else uid, '小周' if i % 4 else '小林',
                     f'球场集合 {i}', 1796112000000 + i * 30000) for i in range(1,1001)))
    db.execute('UPDATE messages SET quoted_id=321 WHERE id=997')
with club.app.test_request_context('/', headers={'User-Agent': UA}):
    club.start_login(uid, 0)
    signed = club.app.session_interface.get_signing_serializer(club.app).dumps(dict(club.session))
server = make_server('127.0.0.1', 0, DispatcherMiddleware(Response(status=404), {'/football': club.app}), threaded=True)
origin = f'http://127.0.0.1:{server.server_port}'
entry = origin + '/football/club-agent/'

async def verify(browser_type, device):
    browser = await browser_type.launch()
    mobile = device == 'mobile'
    options = dict(viewport={'width': 390 if mobile else 1280, 'height': 780 if mobile else 800},
                   is_mobile=mobile, has_touch=mobile, user_agent=UA)
    context = await browser.new_context(**options)
    await context.add_cookies([dict(name=club.app.config['SESSION_COOKIE_NAME'], value=signed, url=origin)])
    page = await context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    requests = []
    page.on('request', lambda r: requests.append(r.url))
    gate = asyncio.Event()
    async def slow_script(route):
        await gate.wait()
        await route.continue_()
    await page.route('**/static/club-room.js*', slow_script)
    await page.goto(entry, wait_until='commit')
    await page.locator('#room-opening .chat-caption').last.wait_for(state='visible')
    assert await page.locator('#room-opening .message').count() == 8
    assert '球场集合 1000' in await page.locator('#room-opening').inner_text()
    assert 'data:image/webp;base64,' in await page.locator('[data-aling-header]').evaluate(
        '(e) => getComputedStyle(e).backgroundImage')
    await page.wait_for_function("""() => {const box=document.querySelector('#room-opening .sender-group:last-child article:last-child').getBoundingClientRect(); return box.bottom>0 && box.top<innerHeight-75;}""")
    assert not any('/group/messages?' in url for url in requests)
    gate.set()
    await page.locator('[data-group-id="1000"]').wait_for()
    assert await page.locator('#messages [data-group-id]').count() == 24
    assert not await page.locator('#room-opening').count()
    assert not any('/group/history?' in url for url in requests)
    await page.locator('.app-rail a[href="/football/"]:visible').first.click()
    await page.wait_for_url(origin + '/football/')
    await page.locator('.app-rail a[href="/football/club-agent/"]:visible').first.click()
    await page.locator('[data-group-id="1000"]').wait_for()
    assert await page.locator('#messages [data-group-id]').count() == 24
    assert not any('messages?after=0&' in url for url in requests)
    state = await context.storage_state()
    await context.close()

    context = await browser.new_context(storage_state=state, **options)
    page = await context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    requests.clear()
    page.on('request', lambda r: requests.append(r.url))
    await page.goto(entry)
    await page.locator('[data-group-id="1000"]').wait_for()
    assert await page.locator('#messages [data-group-id]').count() == 24
    assert not any('/group/history?' in url or 'messages?after=0&' in url for url in requests)
    top = await page.evaluate("""() => {chatScroller().scrollTop=0; return document.querySelector('[data-group-id="977"]').getBoundingClientRect().top;}""")
    await page.locator('[data-group-id="953"]').wait_for(state='attached')
    kept = await page.locator('[data-group-id="977"]').evaluate('(e)=>e.getBoundingClientRect().top')
    assert abs(kept-top) < 5, (top,kept)
    ids = await page.locator('#messages [data-group-id]').evaluate_all('(nodes)=>nodes.map(n=>+n.dataset.groupId)')
    assert ids == list(range(953,1001)), ids
    await page.locator('[data-group-id="997"] .quoted-source').evaluate('(e)=>e.click()')
    await page.locator('[data-group-id="321"]').wait_for(state='visible')
    await page.wait_for_timeout(2450)
    assert await page.locator('#messages [data-group-id]').count() == 24
    assert any('/group/history?around=321' in url for url in requests)
    assert not any('messages?after=0&' in url for url in requests)
    anchor_before = await page.locator('[data-group-id="321"]').evaluate('(e)=>e.getBoundingClientRect().top')
    await page.reload()
    await page.locator('[data-group-id="321"]').wait_for()
    anchor_after = await page.locator('[data-group-id="321"]').evaluate('(e)=>e.getBoundingClientRect().top')
    assert abs(anchor_after - anchor_before) < 5, (anchor_before, anchor_after)
    await page.locator('#room-newer').click()
    await page.wait_for_function("document.querySelectorAll('#messages [data-group-id]').length > 24")
    live = await context.new_page()
    await live.goto(entry)
    await live.locator('[data-group-id="1000"]').wait_for()
    await live.evaluate("""window.keptBubble=document.querySelector('[data-group-id="1000"]')""")
    new_id = room.post(peer, '小周', 'during-reentry', '刚从西大回来')
    await live.locator(f'[data-group-id="{new_id}"]').wait_for(timeout=8000)
    assert await live.evaluate("""window.keptBubble === document.querySelector('[data-group-id="1000"]')""")
    assert await live.locator('#messages [data-group-id]').count() == 25
    # Chromium cancels a native cross-document transition when the destination room opts out.
    expected_cancel = 'Transition was aborted because of invalid state. ViewTransition opt-in disabled'
    unexpected = [error for error in errors if error != expected_cancel]
    assert not unexpected, unexpected
    await context.close()
    with room.connection() as db:
        db.execute('DELETE FROM messages WHERE id=?', (new_id,))
    await browser.close()
    print(browser_type.name, device, 'first response 8, interactive 24/1000, revisit 24, cold reopen 24, history and reading anchor passed', flush=True)

async def main():
    async with async_playwright() as playwright:
        for engine, device in ((playwright.chromium,'mobile'), (playwright.webkit,'mobile'), (playwright.chromium,'desktop')):
            await verify(engine, device)

if __name__ == '__main__':
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        asyncio.run(main())
    finally:
        server.shutdown()
        fixture.cleanup()
