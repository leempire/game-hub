"""在隔离账号上真实驾驶、暂停续航、双指操作并读取 WebGL 画面。"""
import os
import re

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API'), '请通过 test/run_e2e_isolated.py 运行'
    errors, saved = [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
                                     args=['--enable-unsafe-swiftshader'])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.on('response', lambda r: saved.append(r) if r.url.endswith('/api/cape')
                and r.request.method == 'POST' else None)

        def item(key):
            return page.get_by_test_id('cape-' + key)

        def tap(key):
            item(key).tap()

        def snap(name):
            page.screenshot(path=OUTPUT / f'cape-{name}.png')

        def point(key, fx=.5, fy=.5):
            b = item(key).bounding_box()
            return b['x']+b['width']*fx, b['y']+b['height']*fy

        def geometry(*keys):
            # 测量实际排版，溢出的单行省略号也算失败。
            return page.evaluate("""keys => keys.map(k => {
                const e = document.querySelector('[data-testid=cape-' + k + ']');
                const {x,y,width,height} = e.getBoundingClientRect();
                if(e.scrollWidth>e.clientWidth+1 || e.scrollHeight>e.clientHeight+1)
                  throw Error('读数溢出 ' + k + ' ' + e.textContent);
                return [x,y,width,height];
            })""", list(keys))

        def check_graphics():
            scene = item('scene').locator('canvas')
            expect(scene).to_be_visible()
            assert scene.evaluate("""e=>{
                const gl=e.getContext('webgl2');
                return !!gl && !gl.isContextLost() && !gl.getError()
                    && gl.drawingBufferWidth>300 && gl.drawingBufferHeight>240;
            }""")
            # 包含真实地形、天空、海面和船体，不能是空白的透明画布。
            assert len(scene.screenshot()) > 18_000

        page.get_by_test_id('home-search').fill('3D')
        page.get_by_test_id('game-card-cape').click()
        expect(item('launch')).to_be_enabled(timeout=45_000)
        check_graphics()
        snap('harbor')
        tap('launch')
        expect(item('drive')).to_be_visible()
        labels = ('speed', 'power', 'heading', 'distance')
        idle = geometry(*labels)
        tap('camera')
        expect(item('camera')).to_contain_text('驾驶舱')
        snap('helm')
        page.keyboard.press('m')
        expect(item('map-panel')).to_be_visible()
        tap('dismiss')
        tap('pause')
        expect(item('port')).to_be_enabled()
        tap('port')
        expect(item('continue')).to_be_enabled()
        # 有续航进度时，第四条航线也要完整可见，标题不能因列宽被截断。
        for width, height in ((920, 445), (710, 416), (768, 496), (320, 568), (844, 390)):
            page.set_viewport_size(dict(width=width, height=height))
            expect(item('route-free')).to_be_in_viewport(ratio=.99)
            expect(item('continue')).to_be_in_viewport(ratio=.99)
            title = item('harbor').get_by_role('heading', name='岬湾航线')
            expect(title).to_be_in_viewport(ratio=.99)
            assert title.evaluate("e => e.scrollWidth <= e.clientWidth + 1"), (width, height)
        # 记录实际 Web Audio 节点的解码长度与播放，保留浏览器本身的声音路径。
        page.add_init_script("""{
            const start=AudioBufferSourceNode.prototype.start;
            window.capePlayback=[];
            AudioBufferSourceNode.prototype.start=function(...args){
                const result=start.apply(this,args);
                if(this.buffer) window.capePlayback.push([this.loop, this.buffer.duration]);
                return result;
            };
        }""")
        page.reload(timeout=60_000)
        expect(item('continue')).to_be_enabled(timeout=45_000)
        tap('continue')
        expect(item('drive')).to_be_visible()

        # 靠泊辅助只代收油，第一条直航线保持初始方向即可完成。
        page.touchscreen.tap(*point('throttle', .5, .04))
        expect(item('power')).to_contain_text('前进 100%')
        expect(item('speed')).to_have_text(re.compile(r'^\d\d\.'), timeout=35_000)
        assert geometry(*labels) == idle
        snap('underway')
        expect(item('result-panel')).to_be_visible(timeout=105_000)
        expect(item('result-panel')).to_contain_text('1000 分')
        result = saved[-1].json()['voyage']
        assert result['result']['stars'] == 3 and result['hits'] == result['resets'] == 0
        page.wait_for_function("""() => {
            const played=window.capePlayback;
            const heard=(loop,duration)=>played.some(([l,d])=>l===loop&&Math.abs(d-duration)<.02);
            return heard(true,10) && heard(true,4) && heard(true,5) && heard(false,1.3) && heard(false,1.9);
        }""")
        snap('arrival')
        tap('port')
        expect(item('harbor')).to_contain_text('最佳 1000')

        # 矮横屏不应裁掉第四项。天气和视角都可以在自由航行中试用。
        page.set_viewport_size(dict(width=592, height=272))
        for route in ('light', 'sunset', 'rescue', 'free'):
            expect(item('route-' + route)).to_be_in_viewport(ratio=.98)
        tap('route-free')
        tap('sky-sunset')
        page.wait_for_timeout(460)
        snap('short')
        count = len(saved)
        tap('launch')
        expect(item('drive')).to_be_visible()
        spots = geometry('speed', 'power', 'heading')
        cdp = page.context.new_cdp_session(page)

        def touch(phase, *points):
            cdp.send('Input.dispatchTouchEvent', dict(type='touch'+phase, touchPoints=[
                dict(id=i, x=x, y=y) for i, (x, y) in points]))

        power = 0, point('throttle', .5, .91)
        steer = 1, point('steer', .95, .5)
        touch('Start', power)
        touch('Start', power, steer)
        expect(item('power')).to_contain_text('倒车 100%')
        expect(item('speed')).to_have_text(re.compile('−'))
        expect(item('heading')).not_to_have_text('000°', timeout=15_000)
        touch('End')
        assert geometry('speed', 'power', 'heading') == spots
        snap('reverse')
        page.keyboard.down('Space')
        expect(item('speed')).to_have_text('0.0', timeout=12_000)
        page.keyboard.up('Space')
        page.keyboard.press('c')
        page.keyboard.press('c')
        expect(item('camera')).to_contain_text('俯视')
        tap('map')
        expect(item('map-panel')).to_be_visible()
        tap('dismiss')
        tap('pause')
        tap('adjust')
        tap('quality-fast')
        tap('sound')
        tap('steady')
        tap('dismiss')
        expect(item('resume')).to_be_enabled(timeout=45_000)
        sounds = page.evaluate('capePlayback.length')
        tap('resume')
        expect(item('drive')).to_be_visible()
        check_graphics()
        assert page.evaluate('capePlayback.length') == sounds
        page.set_viewport_size(dict(width=320, height=568))
        expect(item('resume')).to_be_enabled(timeout=45_000)
        tap('resume')
        expect(item('drive')).to_be_visible()
        for key in ('steer', 'throttle', 'camera', 'pause', 'brake', 'map'):
            expect(item(key)).to_be_in_viewport(ratio=.97)
        snap('portrait')
        page.go_back(wait_until='commit')
        expect(item('leave-panel')).to_be_visible()
        tap('cancel')
        expect(item('drive')).to_be_visible()
        tap('pause')
        tap('port')
        tap('library')
        expect(page.get_by_test_id('home-search')).to_be_visible()
        assert len(saved) == count and all(r.ok for r in saved)
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
