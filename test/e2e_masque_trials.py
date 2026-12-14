"""从横屏界面通关 18 道试演，换位、领演、断网重试和复盘。"""
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player
from e2e_masque import assert_numbers

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server' / 'test'))
from masque_answers import SOLUTIONS  # noqa: E402


def main():
    api = os.environ['GAMEHUB_TEST_API']
    errors, calls, lists = [], [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'))
        page = Player(browser, errors, 844, 390, touch=True).page

        def observe(r):
            if urlsplit(r.url).path == '/api/masque/trials' and r.ok:
                if r.request.method == 'POST':
                    calls.append(r)
                elif r.request.method == 'GET':
                    lists.append(r)

        page.on('response', observe)

        def el(key):
            return page.get_by_test_id(key)

        def tap(key):
            el(key).tap()

        def burst(*keys):
            # 原生慢帧期间连续触摸时，多个选择可以在同一次重绘前到达。
            page.evaluate("""keys => {
                for (const key of keys) window.dispatchEvent(
                    new KeyboardEvent('keydown',{ key, cancelable:true, bubbles:true }));
            }""", list(keys))

        def snap(name):
            page.screenshot(path=OUTPUT / ('trials-' + name + '.png'))

        def size(w, h):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(145)

        def area():
            result = []
            for key in ('goals', 'result', 'play', 'log', 'next', 'back', 'mask-' + masks[0], 'card-1'):
                box = el('trial-' + key).bounding_box()
                assert box and box['x'] >= -1 and box['y'] >= -1, (key, box)
                assert box['x'] + box['width'] < page.viewport_size['width'] + 1, (key, box)
                assert box['y'] + box['height'] < page.viewport_size['height'] + 1, (key, box)
                result.append(box)
            return result

        page.get_by_test_id('home-search').fill('奇面')
        tap('game-card-masque')
        expect(el('masque-trials')).to_be_enabled()
        page.wait_for_function('() => [...document.images].every(i=>i.complete)')
        snap('opening')
        tap('masque-album')
        tap('masque-page-next')
        tap('masque-filter')
        tap('masque-timing-2')
        tap('masque-rarity-3')
        tap('masque-owned-1')
        expect(el('masque-filter-apply')).to_contain_text('0')
        tap('masque-filter-apply')
        expect(page.get_by_text('没有符合条件的戏面')).to_be_visible()
        tap('masque-filter')
        tap('masque-owned-2')
        snap('filter')
        tap('masque-filter-apply')
        expect(page.locator('[data-testid^="masque-album-"]')).to_have_count(6)
        expect(el('masque-album-inventor')).to_have_count(1)
        expect(el('masque-album-hourglass')).to_have_count(1)
        snap('select')
        tap('masque-album-bull')
        page.keyboard.press('Escape')
        expect(el('masque-album-bull')).to_be_visible()
        tap('masque-filter')
        tap('masque-filter-reset')
        tap('masque-filter-apply')
        expect(el('masque-page-next')).to_be_enabled()
        tap('masque-close')

        # 初次读取失败应允许重试，随后拿到的是本账号的题库。
        page.route('**/api/masque/trials', lambda route: route.abort(), times=1)
        tap('masque-trials')
        page.get_by_text('读取失败，点此重试').tap()
        expect(el('trial-footlight')).to_be_visible()
        assert lists[-1].json()['best'] == {}
        items = lists[-1].json()['items']
        assert list(SOLUTIONS) == [q['key'] for q in items]
        for i in range(3):
            assert el('trial-act-' + str(i)).bounding_box()['height'] >= 44
        snap('index')
        tap('trial-footlight')
        tap('trial-guide')
        expect(page.get_by_text('试演说明')).to_be_visible()
        tap('masque-close')
        burst('1','2','3','4','5','6')
        expect(el('trial-play')).to_contain_text('5 / 5')
        expect(el('trial-result')).to_contain_text('最多选')
        burst('4','1','2','3','5')
        expect(el('trial-play')).to_be_disabled()
        for i, q in enumerate(items):
            key = q['key']
            cards, masks, lead = SOLUTIONS[key]
            expect(el('trial-play')).to_be_disabled()
            order = q['masks'][:]
            for pos, mask in enumerate(masks):
                before = order.index(mask)
                if before == pos:
                    continue
                tap('trial-mask-' + mask)
                for _ in range(before - pos):
                    tap('trial-left')
                tap('trial-mask-ok')
                order.insert(pos, order.pop(before))
            if lead:
                tap('trial-mask-' + lead)
                tap('trial-lead')
                tap('trial-mask-ok')
            before = area()
            for card in cards:
                if i % 2:
                    tap('trial-card-' + str(card))
                else:
                    page.keyboard.press(str(card))
            if i == 0:
                def drop(route):
                    response = route.fetch(url=api + '/api/masque/trials')
                    assert response.ok
                    route.abort()

                page.route('**/api/masque/trials', drop, times=1)
                page.keyboard.press('Enter')
                expect(el('trial-result')).to_contain_text('重试')
            if i % 2:
                tap('trial-play')
            else:
                page.keyboard.press('Enter')
            expect(el('trial-score')).to_have_text(f"{q['stars'][-1]:,}")
            assert_numbers(page)
            assert before == area()
            assert len(calls) == i + 1 and calls[-1].json()['stars'] == 3
            if i in (0, 8, 17):
                snap(key)
                tap('trial-log')
                expect(el('masque-full-score')).to_contain_text(f"{q['stars'][-1]:,}")
                tap('masque-close')
            if i == 17:
                for w, h in [(430, 320), (568, 275), (320, 568), (640, 360), (960, 412), (1366, 768), (844, 390)]:
                    size(w, h)
                    area()
                    assert_numbers(page)
                    snap(str(w))
            tap('trial-next')
        expect(page.get_by_text('一手试演　54 / 54 星')).to_be_visible()
        snap('complete')
        tap('masque-close')
        tap('masque-start')
        expect(el('masque-play')).to_be_disabled()
        page.keyboard.press('1')
        expect(el('masque-points')).to_be_visible()
        points = el('masque-points').inner_text()
        tap('masque-menu')
        tap('masque-menu-trials')
        expect(page.get_by_text('一手试演　54 / 54 星')).to_be_visible()
        tap('trial-act-2')
        tap('trial-last')
        tap('trial-card-1')
        tap('trial-play')
        expect(el('trial-result')).to_contain_text('升星')
        tap('trial-help')
        tap('trial-restore')
        tap('trial-play')
        expect(el('trial-score')).to_have_text('2,181,579,143')
        for _ in range(3):
            page.keyboard.press('Escape')
        expect(el('masque-points')).to_have_text(points)
        burst('2','3','4','5')
        expect(el('masque-play')).to_be_enabled()
        burst('1','2','3','4','5')
        expect(el('masque-play')).to_be_disabled()
        with page.expect_response(lambda r: urlsplit(r.url).path == '/api/masque'
                                  and r.request.method == 'POST') as played:
            burst('1','2','3','4','5','Enter')
        assert len(played.value.request.post_data_json['cards']) == 5
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
