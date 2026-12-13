"""晨昏追迹从选时、追踪、捕获、交粮一直测到重新读档。"""
import os
import re

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API'), '请通过 test/run_e2e_isolated.py 运行'
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, saved = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
                                     args=['--enable-unsafe-swiftshader'])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.set_default_timeout(35000)
        page.on('response', lambda r: saved.append(r) if r.url.endswith('/api/wild')
                and r.request.method == 'POST' else None)

        def item(k):
            return page.get_by_test_id('wild-' + k)

        def tap(k):
            item(k).tap()

        def snap(k):
            page.screenshot(path=OUTPUT / ('wild-' + k + '.png'))

        def box(k):
            e = item(k)
            assert e.evaluate('e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1'), k
            return e.bounding_box()

        def graphics():
            scene = item('scene').locator('canvas')
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl&&!gl.getError()&&!gl.isContextLost()&&gl.drawingBufferWidth>256&&gl.drawingBufferHeight>220;
            }""")
            assert len(scene.screenshot()) > 15000

        page.get_by_test_id('home-search').fill('yjzz')
        page.get_by_test_id('game-card-wild').click()
        expect(item('start')).to_be_visible(timeout=65_000)
        tap('start')
        expect(item('task')).to_contain_text('雪兔')
        bounds = {k: box(k) for k in ('distance', 'task', 'flash')}
        tap('task')
        tap('cycle-entry')
        expect(item('watch')).to_contain_text('白昼')
        for width, height in ((320, 568), (592, 272), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(480)
            for key in ('watch', 'watch-prey', 'stamps'):
                box(key)
            for i in range(4):
                size = box(f'watch-{i}')
                assert min(size['width'], size['height']) >= 44
        tap('watch-1')
        expect(item('watch-prey')).to_contain_text('雪冠')
        tap('rest')
        expect(item('task')).to_contain_text('黄昏', timeout=20_000)
        page.wait_for_timeout(1700)
        graphics()
        snap('evening')
        tap('map')
        expect(item('watch-pin')).to_be_visible()
        tap('close')
        page.keyboard.press('t')
        expect(item('watch')).to_contain_text('黄昏')
        expect(item('stamps')).to_contain_text('0/4')
        tap('watch-2')
        expect(item('watch-prey')).to_contain_text('月耳')
        snap('watches')
        tap('rest')
        expect(item('task')).to_contain_text('星夜', timeout=20_000)
        page.wait_for_timeout(1400)
        graphics()
        snap('night')
        print('横竖屏、星标、四段选时、黄昏与夜色绘制通过', flush=True)
        tap('stalk')
        page.keyboard.down('w')
        page.wait_for_function("""() => /[　 ][4567] m/.test(
            document.querySelector('[data-testid=wild-distance]').innerText)""", timeout=23_000)
        page.keyboard.up('w')
        tap('leap')
        expect(item('task')).to_contain_text('交粮', timeout=15_000)
        for key, rect in bounds.items():
            assert box(key) == rect, key
        snap('moon')
        tap('task')
        expect(item('panel-story')).to_contain_text('携带 4')
        tap('story-home')
        expect(item('task')).to_contain_text('双桦林', timeout=18_000)
        assert saved[-1].ok
        data = saved[-1].json()['state']
        assert data['stock'] == 4 and data['cycle']['marks'] == [2]
        page.reload(timeout=70_000)
        expect(item('start')).to_have_text(re.compile('继续追踪'), timeout=60_000)
        tap('start')
        page.keyboard.press('t')
        expect(item('watch')).to_contain_text('星夜')
        expect(item('stamps')).to_contain_text('1/4')
        expect(item('watch-2')).to_have_accessible_name('星夜 已完成')
        expect(item('pursue')).to_have_count(0)
        tap('watch-3')
        tap('rest')
        expect(item('task')).to_contain_text('黎明', timeout=20_000)
        tap('scent')
        page.keyboard.press('t')
        tap('pursue')
        expect(item('task')).to_contain_text('金梢')
        assert not errors, errors
        print('真实潜行、捕获、回巢、印记保存、重载与就地追踪通过', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
