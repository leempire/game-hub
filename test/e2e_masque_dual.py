"""昼夜班双面预演、实际翻转、夜市、刷新续场。"""
import os
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player
from e2e_masque import assert_numbers, geometry


def main():
    assert 'GAMEHUB_TEST_API' in os.environ
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'))
        page = Player(browser, errors, 844, 390, touch=True).page

        def el(key):
            return page.get_by_test_id('masque-' + key)

        def tap(key):
            el(key).tap(timeout=5000)

        def action(key):
            with page.expect_response(lambda r: r.request.method == 'POST' and
                                      urlsplit(r.url).path == '/api/masque', timeout=9000) as response:
                tap(key)
            assert response.value.ok, response.value.text()
            return response.value.json()['run']

        def snap(key):
            page.wait_for_timeout(240)
            page.screenshot(path=OUTPUT / ('masque-dual-' + key + '.png'))

        def widths(*keys):
            for w, h in ((568, 275), (320, 568), (640, 360), (740, 360), (960, 540), (1366, 768), (844, 390)):
                page.set_viewport_size(dict(width=w, height=h))
                page.wait_for_timeout(170)
                geometry(page, *keys)
                assert_numbers(page)
                if 'flip' in keys:
                    for side in ('side-0', 'side-1'):
                        # 不能只量视口，滚动面板末尾可能被操作栏盖住。
                        assert el(side).evaluate("""e => {
                          const b = e.getBoundingClientRect();
                          return [b.top+2, b.bottom-2].every(y =>
                            e.contains(document.elementFromPoint(b.left + b.width/2, y)));
                        }"""), (w, h, side)
                    if w == 568:
                        snap('small')
        page.get_by_test_id('home-search').fill('奇面')
        page.get_by_test_id('game-card-masque').tap()
        tap('album')
        tap('filter')
        tap('only-dual')
        expect(el('filter-apply')).to_contain_text('16')
        tap('filter-apply')
        expect(page.locator('[data-testid^="masque-album-"]')).to_have_count(16)
        snap('album')
        tap('album-lyric')
        expect(page.get_by_text('夜曲', exact=True)).to_be_visible()
        expect(el('flip')).to_have_count(0)
        tap('close')
        tap('close')
        tap('menu')
        tap('speed-0')
        tap('close')
        tap('setup')
        tap('troupe-dual')
        widths('troupe-dual', 'troupe-solo', 'troupe-light', 'begin')
        snap('setup')
        tap('seed')
        el('code').fill('DUSK')
        g = action('begin')
        assert g['troupe'] == 'dual'
        tap('mask-daybreak')
        tap('lead')
        first = 'card-' + str(g['hand'][0]['id'])
        tap(first)
        expect(el('points')).to_have_text('105')
        tap('mask-daybreak')
        expect(el('side-0')).to_have_text('105 分')
        expect(el('side-1')).to_have_text('765 分')
        widths('lead', 'flip', 'side-0', 'side-1')
        snap('compare')
        flipped = action('flip')
        assert (flipped['plays'], flipped['charge'], flipped['hand']) == (g['plays'], g['charge'], g['hand'])
        expect(el('points')).to_have_text('765')
        snap('show')
        tap('mask-daybreak')
        expect(el('flip')).to_be_disabled()
        tap('close')
        played = action('play')
        assert played['score'] == 765 and played['phase'] == 'store'
        tap('offer-0')
        expect(el('dusk')).to_be_visible()
        expect(el('flip')).to_have_count(0)
        snap('buy')
        if not played['offers'][0]['blocked']:
            action('buy')
        else:
            tap('close')
        action('next')
        page.reload(timeout=60000)
        show = action('enter')
        assert show['masks'][0]['night'] and show['masks'][0]['flip']
        tap('mask-daybreak')
        expect(el('flip')).to_contain_text('翻至昼面')
        again = action('flip')
        assert not again['masks'][0]['night'] and not again['masks'][0]['flip']
        assert not errors, errors
        print('昼夜班七档宽度、图鉴 16 对、选牌和领演保留、105/765 预演、夜市、跨场存档通过')
        browser.close()
