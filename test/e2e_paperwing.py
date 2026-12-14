"""隔离账号检验沪上纸翼的 WebGL、操控、存档、防重和小屏布局。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    api = os.environ['GAMEHUB_TEST_API']
    errors, saved = [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
                  '--disable-gpu-shader-disk-cache'])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.on('response', lambda r: saved.append(r) if r.request.method == 'POST'
                and urlsplit(r.url).path == '/api/paperwing' else None)

        def item(key):
            return page.get_by_test_id('paperwing-' + key)

        def tap(key):
            item(key).tap()

        def snap(key):
            page.screenshot(path=OUTPUT / f'paperwing-{key}.png')

        def size(width, height):
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(210)

        def point(key, fx=.5, fy=.5):
            box = item(key).bounding_box()
            return box['x'] + fx*box['width'], box['y'] + fy*box['height']

        def geometry(*keys):
            return page.evaluate("""keys=>keys.map(k=>{
              const e=document.querySelector('[data-testid=paperwing-'+k+']');
              const {x,y,width,height}=e.getBoundingClientRect();
              if (x<-.9||y<-.9||x+width>innerWidth+1||y+height>innerHeight+1
                || e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)
                throw Error('布局溢出 '+k+': '+[innerWidth,innerHeight,x,y,width,height]);
              return [x,y,width,height];
            })""", list(keys))

        def check_graphics():
            canvas = item('scene').locator('canvas')
            expect(canvas).to_be_visible()
            assert canvas.evaluate("""el=>{
               const gl=el.getContext('webgl2');
               return gl && !gl.isContextLost() && !gl.getError() && gl.drawingBufferWidth>300;
            }""")
            for _ in range(10):
                if len(canvas.screenshot()) > 15_000:
                    return
                page.wait_for_timeout(350)
            raise AssertionError('没有绘制城市')

        page.get_by_test_id('home-search').fill('纸翼')
        page.get_by_test_id('game-card-paperwing').tap()
        expect(item('launch')).to_be_enabled(timeout=45_000)
        check_graphics()
        snap('port')
        # 模拟服务端已经放飞、浏览器丢回执。重试必须拿回同一条飞行。
        def drop(route):
            reply = route.fetch(url=api + '/api/paperwing?waterfront=3')
            assert reply.ok and reply.json()['revision'] == 1
            route.abort()

        page.route('**/api/paperwing?waterfront=3', drop, times=1)
        tap('launch')
        expect(item('panel-sync')).to_be_visible()
        tap('retry')
        expect(item('fly')).to_be_visible()
        assert saved[0].json()['revision'] == 1
        info = ('speed', 'alt', 'bearing', 'distance', 'angle', 'tilt', 'steer', 'wind')
        idle = geometry(*info)
        snap('flight')
        page.keyboard.down('w')
        page.keyboard.down('d')
        page.keyboard.down('Space')
        expect(item('bearing')).not_to_have_text('090°')
        expect(item('alt')).not_to_have_text('128')
        for key in ['Space', 'd', 'w']:
            page.keyboard.up(key)
        assert geometry(*info) == idle
        tap('camera')
        expect(item('camera')).to_contain_text('远景')
        page.keyboard.press('c')
        expect(item('camera')).to_contain_text('机头')
        tap('map')
        expect(item('panel-chart')).to_be_visible()
        tap('okay')
        page.keyboard.press('p')
        expect(item('save')).to_have_text('已保存')
        before = saved[-1].json()
        assert before['run']['ticks'] > 0
        tap('reset')
        expect(item('fly')).to_be_visible()
        tap('pause')
        expect(item('save')).to_have_text('已保存')
        assert saved[-1].json()['run']['resets'] == 1
        tap('port')
        page.reload()
        expect(item('continue')).to_be_enabled(timeout=45000)
        tap('route-letter')
        tap('launch')
        expect(item('panel-replace')).to_be_visible()
        tap('cancel')
        tap('continue')
        expect(item('place')).to_have_text('外滩钟楼')
        tap('pause')
        expect(item('save')).to_have_text('已保存')
        tap('port')
        count = len(saved)
        tap('route-free')
        for dims in ((568, 242), (592, 272), (640, 306), (640, 360), (1024, 365),
                     (320, 568), (390, 844), (1366, 768), (844, 390)):
            size(*dims)
            geometry('port', 'launch', 'continue', 'route-letter', 'route-free', 'sky-night', 'spot-next')
        tap('sky-day')
        tap('spot-next')
        tap('skin')
        tap('launch')
        expect(item('fly')).to_be_visible()
        cdp = page.context.new_cdp_session(page)

        def touch(kind, *points):
            cdp.send('Input.dispatchTouchEvent', dict(type='touch' + kind, touchPoints=[
                dict(id=i, x=x, y=y) for i, (x, y) in points]))

        before = geometry('speed', 'alt', 'bearing', 'steer', 'wind')
        tilt, wind = (1, point('steer', .23, .24)), (2, point('wind'))
        heading = item('bearing').inner_text()
        touch('Start', tilt)
        touch('Start', tilt, wind)
        expect(item('note')).to_contain_text('借风')
        expect(item('bearing')).not_to_have_text(heading)
        snap('touch')
        touch('End')
        assert before == geometry('speed', 'alt', 'bearing', 'steer', 'wind')
        tap('pause')
        paused = item('panel-pause').inner_text()
        tap('photo')
        expect(item('postcard')).to_be_visible()
        page.mouse.move(328, 170)
        page.mouse.down()
        page.mouse.move(382, 200, steps=7)
        page.mouse.up()
        tap('zoom-in')
        tap('photo-sky')
        tap('keep')
        expect(item('keep')).to_contain_text('已收藏')
        tap('photo-plane')
        tap('keep')
        tap('clean')
        expect(item('keep')).to_have_count(0)
        page.wait_for_timeout(700)
        snap('postcard')
        tap('shutter')
        tap('photo-back')
        assert item('panel-pause').inner_text() == paused
        tap('open-settings')
        tap('opt-high')
        tap('opt-steady')
        tap('opt-invert')
        tap('okay')
        expect(item('resume')).to_be_enabled(timeout=45000)
        tap('resume')
        check_graphics()
        size(320, 568)
        expect(item('resume')).to_be_enabled(timeout=45000)
        tap('resume')
        geometry('steer', 'wind', 'speed', 'alt', 'camera', 'pause', 'map')
        page.go_back(wait_until='commit')
        expect(item('panel-leave')).to_be_visible()
        tap('cancel')
        tap('pause')
        tap('port')
        size(844, 390)
        page.reload()
        expect(item('album')).to_be_enabled(timeout=45_000)
        tap('album')
        expect(item('postcard')).to_contain_text('1 / 2')
        expect(item('route-free')).to_have_count(0)
        tap('next')
        expect(item('postcard')).to_contain_text('2 / 2')
        tap('delete')
        tap('delete-confirm')
        expect(item('postcard')).to_contain_text('1 / 1')
        tap('photo-back')
        expect(item('continue')).to_be_enabled()
        tap('back')
        expect(page.get_by_test_id('home-search')).to_be_visible()
        assert len(saved) == count and all(r.ok for r in saved)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
