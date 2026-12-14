"""奇面剧场，手机横屏与竖持旋转、选牌预演、夜市、弱网与返回保护。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def geometry(page, *keys):
    return page.evaluate("""keys => keys.map(k => {
      const view=document.querySelector('[data-testid=masque-'+k+']');
      const {x,y,width,height}=view.getBoundingClientRect();
      if(x<-.9 || y<-.9 || x+width>innerWidth+1 || y+height>innerHeight+1)
        throw Error('超出屏幕 '+k);
      return [x,y,width,height];
    })""", list(keys))


def assert_numbers(page):
    bad = page.evaluate("""()=>[...document.querySelectorAll('[data-testid=masque-screen] *')]
      .filter(e=>!e.childElementCount && e.clientWidth && /[0-9]/.test(e.innerText)
        && (e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1))
      .map(e=>[e.innerText,e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight])""")
    assert not bad, bad


def drag(page, src, dst):
    start, end = src.bounding_box(), dst.bounding_box()
    page.mouse.move(start['x'] + start['width']/2, start['y'] + 18)
    page.mouse.down()
    page.mouse.move(end['x'] + end['width']/2, end['y'] + 18, steps=9)
    page.mouse.up()


def main():
    api = os.environ['GAMEHUB_TEST_API']
    errors, moves = [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'))
        page = Player(browser, errors, 844, 390, touch=True).page
        page.on('response', lambda r: moves.append(r) if r.request.method == 'POST'
                and urlsplit(r.url).path == '/api/masque' else None)

        def item(key):
            return page.get_by_test_id('masque-' + key)

        def tap(key):
            item(key).tap()

        def snap(name):
            page.screenshot(path=OUTPUT / ('masque-' + name + '.png'))

        def size(w, h):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(160)

        page.get_by_test_id('home-search').fill('奇面')
        page.get_by_test_id('game-card-masque').tap()
        expect(item('start')).to_be_enabled()
        page.wait_for_function('() => [...document.images].every(i=>i.complete)', timeout=30_000)
        snap('opening')
        tap('album')
        tap('page-next')
        tap('album-falcon')
        expect(page.get_by_text('每张 J 计分时底分 +32、倍率 +3')).to_be_visible()
        page.keyboard.press('Escape')
        expect(item('album-falcon')).to_be_visible()
        tap('close')
        tap('setup')
        tap('seed')
        item('code').fill('abc')
        tap('begin')
        expect(item('play')).to_be_disabled()
        assert moves[-1].json()['run']['seed'] == 'ABC'
        faces = page.locator('[data-testid^="masque-card-"]')
        expect(faces).to_have_count(8)
        expect(faces.nth(3)).to_have_accessible_name('梅花10')
        controls = ('equation', 'play', 'discard', 'menu', 'lamp', 'deck')
        layout = geometry(page, *controls)
        for index in (0, 1, 2, 3, 5):
            faces.nth(index).tap()
        expect(item('points')).to_have_text('460')
        assert geometry(page, *controls) == layout
        snap('hand')
        for dims in ((568, 275), (320, 568), (640, 360), (960, 412), (1366, 768), (844, 390)):
            size(*dims)
            geometry(page, *controls)
            assert_numbers(page)
        tap('equation')
        expect(page.get_by_text('本手预演')).to_be_visible()
        expect(item('full-score')).to_have_text('得分 460')
        expect(item('subtotal-0')).to_be_visible()
        assert_numbers(page)
        tap('close')
        tap('reset')
        tap('menu')
        tap('keys')
        tap('close')
        page.keyboard.press('1')
        expect(item('play')).to_be_disabled()
        tap('menu')
        tap('keys')
        tap('close')
        page.keyboard.press('1')
        expect(item('points')).to_be_visible()
        value = int(item('points').inner_text())
        expect(item('gap')).to_have_text(str(280 - value))
        expect(item('forecast')).to_be_visible()
        assert geometry(page, *controls) == layout
        page.keyboard.press('Escape')
        expect(item('play')).to_be_disabled()
        for key in '12346':
            page.keyboard.press(key)
        expect(item('points')).to_have_text('460')

        # 服务器已经提交，但浏览器丢失响应，重试不得发两次奖金。
        def drop(route):
            reply = route.fetch(url=api + '/api/masque')
            assert reply.ok
            route.abort()

        page.route('**/api/masque', drop, times=1)
        tap('play')
        expect(item('retry')).to_be_visible()
        tap('retry')
        expect(item('skip')).to_be_visible()
        page.keyboard.press('p')
        expect(item('pause-step')).to_have_accessible_name('继续')
        step_count = len(moves[-1].json()['run']['last']['events'])
        for _ in range(step_count + 1):
            page.keyboard.press('ArrowLeft')
        expect(item('prev-step')).to_be_disabled()
        expect(item('subtotal-0')).to_have_count(0)
        costs = moves[-1].json()['run']['last']['events']
        assert len(costs) >= 6
        expect(item('points')).to_have_text(str(costs[0]['subtotal']))
        tap('next-step')
        expect(item('points')).to_have_text(str(costs[1]['subtotal']))
        tap('prev-step')
        expect(item('points')).to_have_text(str(costs[0]['subtotal']))
        for e in costs[1:]:
            page.keyboard.press('ArrowRight')
            expect(item('points')).to_have_text(str(e['subtotal']))
            expect(item('source')).to_have_text(e['label'])
            assert_numbers(page)
        snap('score')
        for dims in ((568, 242), (320, 568), (1180, 640), (844, 390)):
            size(*dims)
            geometry(page, 'skip', 'pause-step', 'prev-step', 'next-step', 'equation')
            assert_numbers(page)
        assert len(moves) == 2
        tap('skip')
        expect(item('market')).to_be_visible()
        expect(item('score')).to_have_text('460')
        expect(item('gold')).to_have_text('14')
        assert moves[-1].json()['revision'] == 2
        snap('night')
        tap('offer-2')
        tap('buy')
        expect(item('mask-puffin')).to_be_visible()
        with page.expect_response(lambda r: urlsplit(r.url).path == '/api/masque') as order:
            drag(page, item('mask-puffin'), item('mask-lantern'))
        assert order.value.json()['run']['masks'][0]['key'] == 'puffin'
        tap('offer-4')
        tap('to-13')
        tap('buy')
        expect(item('gold')).to_have_text('8')
        page.reload(timeout=60_000)
        expect(item('market')).to_be_visible()
        expect(item('gold')).to_have_text('8')
        size(568, 275)
        geometry(page, 'next', 'refresh', 'offer-6')
        assert_numbers(page)
        tap('next')
        expect(item('special')).to_be_visible()
        tap('enter')
        expect(item('play')).to_be_disabled()
        assert_numbers(page)
        size(844, 390)
        tap('hands')
        expect(page.get_by_text('牌型 · 底分与倍率')).to_be_visible()
        tap('close')
        tap('mask-lantern')
        tap('lead')
        expect(item('mask-lantern')).to_contain_text('领演')
        faces.first.tap()
        expect(item('points')).to_be_visible()
        tap('discard')
        expect(item('discard')).to_contain_text('2')
        tap('menu')
        tap('speed-0')
        tap('close')
        page.go_back()
        expect(item('yes')).to_be_visible()
        tap('no')
        tap('leave')
        tap('yes')
        expect(page.get_by_test_id('home-search')).to_be_visible()
        assert not errors, errors
        browser.close()
        print('奇面剧场横竖屏、预演、丢包重试、商店、拖动、改牌、存档及返回通过')
