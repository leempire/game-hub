"""用真实三维画面从搜游戏一直玩到首次捕获、回巢、升级和读档。"""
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
        graphics()
        snap('title')
        tap('start')
        expect(item('task')).to_contain_text('雪兔')
        before = {key: box(key) for key in ('flash', 'nutrition', 'distance', 'level', 'task')}
        snap('start')
        tap('stalk')
        page.keyboard.down('w')
        page.wait_for_function("""() => /[　 ][4567] m/.test(
            document.querySelector('[data-testid=wild-distance]').innerText)""", timeout=23000)
        page.keyboard.up('w')
        tap('leap')
        expect(item('task')).to_contain_text('交粮', timeout=15_000)
        for key, bounds in before.items():
            assert box(key) == bounds, key
        snap('caught')
        tap('task')
        expect(item('panel-story')).to_contain_text('携带 2')
        tap('story-home')
        expect(item('task')).to_contain_text('双桦林', timeout=18000)
        assert saved[-1].ok
        data = saved[-1].json()['state']
        assert data['stock'] == 2 and data['kills'][0] == 1
        print('首次潜行、捕获、交粮和单行数字通过', flush=True)
        call = box('howl')
        tap('howl')
        page.wait_for_timeout(1300)
        assert box('howl') == call
        snap('pack')
        tap('task')
        expect(item('family')).to_contain_text('霜耳在你身边')
        tap('family-3')
        expect(item('distance')).to_contain_text('断雪崖')
        tap('level')
        expect(item('points')).to_contain_text('2')
        tap('learn-0')
        expect(item('points')).to_contain_text('1', timeout=14_000)
        tap('close')
        tap('map')
        tap('pin-3')
        expect(item('travel')).to_be_disabled()
        snap('map')
        tap('mark')
        expect(item('distance')).to_contain_text('断雪崖')
        assert box('distance') == before['distance']
        tap('eyes')
        tap('map')
        tap('filter-1')
        expect(item('distance')).to_contain_text('赤鹿')
        # 两个接触点分别移动、改变视线。抬起后不应继续冲刺。
        cdp = page.context.new_cdp_session(page)
        stick = item('stick').bounding_box()
        left = (1, stick['x'] + stick['width']*.5, stick['y'] + stick['height']*.132)

        def touch(phase, *points):
            cdp.send('Input.dispatchTouchEvent', dict(type='touch'+phase, touchPoints=[
                dict(id=i, x=x, y=y) for i, x, y in points]))

        tap('dash')
        touch('Start', left)
        touch('Start', left, (2, 504, 148))
        touch('Move', left, (2, 546, 171))
        expect(item('flash')).not_to_have_text('100', timeout=12000)
        assert box('flash') == before['flash']
        touch('End')
        tap('pause')
        expect(item('summary')).to_contain_text('已保存', timeout=18_000)
        s = saved[-1].json()['state']
        assert s['pack']['joined'] and s['pack']['meters'] > 0
        assert s['talents'][0] == 1 and s['meters'] > data['meters']
        tap('to-settings')
        tap('opt-adaptive')
        expect(item('opt-adaptive')).to_contain_text('已关闭')
        tap('opt-adaptive')
        expect(item('opt-adaptive')).to_contain_text('已开启')
        tap('opt-fps')
        tap('low')
        expect(item('loading')).to_have_count(0, timeout=60000)
        tap('close')
        tap('resume')
        expect(item('fps')).to_have_text(re.compile('[1-9][0-9]* FPS'), timeout=25000)
        graphics()
        print('天赋、转向、选择物种、地图、第一人称、双指、低画质和帧率显示通过', flush=True)
        for width, height in ((320, 568), (592, 272), (1120, 612)):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(550)
            if item('resume').is_visible():
                tap('resume')
            for key in ('stick', 'stalk', 'dash', 'scent', 'leap', 'howl', 'level', 'distance', 'map', 'eyes', 'pause'):
                expect(item(key)).to_be_in_viewport(ratio=.99)
            for key in ('distance', 'flash', 'nutrition'):
                box(key)
            snap(str(width))
        page.reload(timeout=70_000)
        expect(item('start')).to_have_text(re.compile('继续追踪'), timeout=60000)
        tap('start')
        page.keyboard.press('b')
        expect(item('points')).to_contain_text('1')
        expect(item('panel-learn')).to_contain_text('1/3')
        tap('close')
        page.keyboard.press('j')
        expect(item('family')).to_contain_text('霜耳在你身边')
        tap('close')
        tap('pause')
        expect(item('summary')).to_contain_text('储粮 2')
        tap('to-leave')
        tap('exit')
        expect(page.get_by_test_id('home-search')).to_be_visible()
        assert not errors, errors
        print('横竖屏、读档、退出通过', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
