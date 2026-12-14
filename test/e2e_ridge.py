"""横屏徒步、拍照、手记和跨刷新恢复。必须指向隔离环境。"""
import os
import re
from playwright.sync_api import expect, sync_playwright
from ridge_photo import save_photo
from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API'), '请通过 test/run_e2e_isolated.py 运行'
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, saved = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
                                     args=['--enable-unsafe-swiftshader'])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.set_default_timeout(30000)
        page.on('response', lambda r: saved.append(r) if r.url.endswith('/api/ridge')
                and r.request.method == 'POST' else None)

        def item(k):
            return page.get_by_test_id('ridge-' + k)

        def tap(k):
            item(k).tap()

        def snap(k):
            page.screenshot(path=OUTPUT / ('ridge-' + k + '.png'))

        def box(k):
            b = item(k).bounding_box()
            assert item(k).evaluate('e=>e.scrollWidth<=e.clientWidth+1 && e.scrollHeight<=e.clientHeight+1')
            return b

        def graphics():
            scene = item('scene').locator('canvas')
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl&&!gl.getError()&&!gl.isContextLost()&&gl.drawingBufferWidth>256&&gl.drawingBufferHeight>220;
            }""")
            assert len(scene.screenshot()) > 15000

        page.get_by_test_id('home-search').fill('wlxj')
        page.get_by_test_id('game-card-ridge').click()
        expect(item('start')).to_be_visible(timeout=60_000)
        graphics()
        snap('title')
        tap('start')
        expect(item('play')).to_be_visible()
        before = box('altitude')
        snap('camp')
        tap('camera')
        expect(item('focus')).to_contain_text('马鹿', timeout=18_000)
        tap('shutter')
        expect(item('hint')).to_contain_text('马鹿', timeout=16_000)
        snap('exposure')
        assert saved and saved[-1].json()['trip']['best']['0']['score'] > 0
        tap('album')
        expect(item('picture-0')).to_be_visible()
        tap('picture-0')
        expect(item('review')).to_contain_text('马鹿')
        snap('review')
        save_photo(page, saved[-1].json()['trip']['album'][0], 'solo')
        tap('review-back')
        tap('species')
        expect(item('best-0')).to_be_visible()
        tap('close')
        tap('lower')
        tap('map')
        expect(item('panel-map')).to_be_visible()
        tap('point-7')
        expect(item('travel')).to_be_disabled()
        snap('map')
        tap('mark')
        expect(item('target')).to_contain_text('月牙洲')
        print('搜索、三维场景、快门、相册、地图标记通过', flush=True)

        # 左摇杆按住的同时右手滑动镜头，释放后读数高度不随角度或海拔变化。
        cdp = page.context.new_cdp_session(page)
        stick = item('stick').bounding_box()
        left = (1, stick['x']+stick['width']*.5, stick['y']+stick['height']*.131)

        def touch(phase, *points):
            cdp.send('Input.dispatchTouchEvent', dict(type='touch'+phase, touchPoints=[
                dict(id=i, x=x, y=y) for i, x, y in points]))

        touch('Start', left)
        touch('Start', left, (2, 501, 167))
        touch('Move', left, (2, 542, 151))
        expect(item('altitude')).not_to_contain_text('000°', timeout=10_000)
        touch('End')
        assert box('altitude') == before
        page.keyboard.down('Shift')
        page.keyboard.down('w')
        page.keyboard.press('Space')
        page.wait_for_timeout(860)
        page.keyboard.up('w')
        page.keyboard.up('Shift')
        tap('pause')
        expect(item('panel-pause')).to_contain_text('已保存', timeout=13_000)
        assert saved[-1].json()['trip']['meters'] > 1 and saved[-1].json()['trip']['shots'] == 1
        tap('settings')
        tap('adaptive')
        expect(item('adaptive')).to_contain_text('动态分辨率已关')
        tap('adaptive')
        expect(item('adaptive')).to_contain_text('动态分辨率已开')
        tap('low')
        expect(item('loading')).to_have_count(0, timeout=48_000)
        tap('close')
        tap('resume')
        graphics()
        print('双指、键盘、保存、流畅画质通过', flush=True)
        for w, h in ((320, 568), (592, 272), (1100, 648)):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(480)
            if item('resume').is_visible():
                tap('resume')
            for k in ('stick', 'camera', 'jump', 'map', 'pause'):
                expect(item(k)).to_be_in_viewport(ratio=.99)
            box('altitude')
            snap(str(w))
        page.reload(timeout=60_000)
        expect(item('start')).to_have_text(re.compile('继续行程'), timeout=55_000)
        tap('start')
        page.keyboard.press('j')
        expect(item('best-0')).to_be_visible()
        tap('close')
        tap('pause')
        tap('leave')
        tap('exit')
        expect(page.get_by_test_id('home-search')).to_be_visible()
        assert not errors, errors
        print('横竖屏、刷新接续、手记和返回通过', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
