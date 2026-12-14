"""六处实景切换、相册隔离、地形对照及多尺寸验收。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player

MAPS = dict(kanas='喀纳斯月亮湾', yamdrok='羊卓雍措', guilin='漓江', wuling='张家界武陵源',
            dunhuang='鸣沙山月牙泉', songhu='松湖营地')


def main():
    assert os.environ.get('GAMEHUB_TEST_API')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, writes, reads = [], [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'])
        page = Player(browser, errors, 940, 444, touch=True).page
        page.set_default_timeout(30000)

        def reply(r):
            if urlsplit(r.url).path == '/api/ridge':
                (writes if r.request.method == 'POST' else reads).append(r)
        page.on('response', reply)

        def el(k):
            return page.get_by_test_id('ridge-' + k)

        def tap(k):
            el(k).tap()

        def snap(k):
            page.screenshot(path=OUTPUT / ('ridge-trip-' + k + '.png'))

        def wait_start():
            expect(el('start')).to_be_enabled(timeout=60000)
            expect(el('scene').locator('canvas')).to_be_visible()

        def frame():
            canvas = el('scene').locator('canvas')
            assert canvas.evaluate("""e=>{
              const gl = e.getContext('webgl2');
              return gl && !gl.getError() && !gl.isContextLost() && gl.drawingBufferHeight > 200;
            }""")
            for _ in range(10):
                if len(canvas.screenshot()) > 17000:
                    return
                page.wait_for_timeout(240)
            raise AssertionError('空画布')

        def choose(key):
            expect(el('area-'+key)).to_be_enabled()
            tap('area-'+key)
            expect(el('panel-areas')).to_have_count(0)
            wait_start()
            expect(el('trailhead')).to_contain_text(MAPS[key])
            world = reads[-1].json()['world']
            assert world['area'] == key and len(world['areas']) == 6
            assert len(world['places']) == 8
            return world

        page.get_by_test_id('home-search').fill('雾岭')
        page.get_by_test_id('game-card-ridge').tap()
        wait_start()
        tap('areas')
        page.wait_for_function("""() => {
          const images=[...document.querySelectorAll('[data-testid^="ridge-preview-"] img')];
          return images.length===6 && new Set(images.map(e=>e.src)).size===6
            && images.every(e=>e.complete && e.naturalWidth>=480);
        }""")
        snap('choices')
        previous = None
        for key, title in MAPS.items():
            world = choose(key)
            tap('start')
            expect(el('play')).to_be_visible()
            expect(el('play')).to_contain_text(world['places'][0]['name'])
            frame()
            snap(key)
            if key == 'songhu':
                break
            tap('camera')
            frame()
            snap(key+'-photo')
            n = len(writes)
            tap('shutter')
            expect(el('hint')).to_be_visible(timeout=18000)
            tap('album')
            expect(el('picture-0')).to_be_visible(timeout=20000)
            tap('picture-0')
            expect(el('review')).to_contain_text(world['places'][0]['name'])
            assert len(writes)>n and writes[-1].json()['trip']['shots'] == 1
            tap('review-back')
            tap('close')
            tap('lower')
            tap('map')
            expect(el('point-7')).to_be_visible()
            snap(key+'-map')
            tap('close')
            page.keyboard.down('w')
            page.wait_for_timeout(1150)
            page.keyboard.up('w')
            tap('pause')
            expect(el('panel-pause')).to_contain_text('已保存')
            assert writes[-1].json()['trip']['meters'] > 0
            tap('areas')
            expect(el('progress-'+key)).to_contain_text('摄影 1 次')
            if previous:
                expect(el('progress-'+previous)).to_contain_text('摄影 1 次')
            previous = key
            print(title, len(world['objects']), '拍照、回放、地图、行走和暂停存档通过', flush=True)
        assert reads[-1].json()['revision']==0 and not reads[-1].json()['trip']['album']
        tap('pause')
        tap('areas')
        for w,h in ((568,242), (640,320), (710,356), (844,390), (940,444), (320,568), (390,844), (1194,768)):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(310)
            bad = page.evaluate("""() => [...document.querySelectorAll('[data-testid^="ridge-area-"]')]
              .flatMap(e=>[...e.querySelectorAll('[dir=auto]')])
              .filter(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)
              .map(e=>e.innerText)""")
            assert not bad, (w,h,bad)
            stable = page.evaluate("""() => [...document.querySelectorAll('[data-testid^="ridge-progress-"]')]
              .every(e => {
                const old=e.innerText, card=e.closest('[data-testid^="ridge-area-"]');
                const h=e.offsetHeight, total=card.offsetHeight;
                e.innerText='足迹 8/8　摄影 123456 次';
                const ok=e.offsetHeight===h && card.offsetHeight===total && e.scrollHeight<=h+1;
                e.innerText=old;
                return ok;
              })""")
            assert stable, (w,h,'足迹变化引起卡片跳动')
            if w >= 682:
                expect(el('area-dunhuang')).to_be_in_viewport(ratio=.99)
            expect(el('close')).to_be_in_viewport()
            snap(str(w))
        page.set_viewport_size(dict(width=844, height=390))
        choose('kanas')
        assert reads[-1].json()['trip']['shots']==1
        page.reload(timeout=55000)
        wait_start()
        expect(el('trailhead')).to_contain_text('喀纳斯月亮湾')
        expect(el('start')).to_have_attribute('aria-label', '继续行程')
        tap('start')
        page.keyboard.press('j')
        tap('photos')
        expect(el('picture-0')).to_be_visible()
        assert all(r.ok for r in writes + reads) and not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
