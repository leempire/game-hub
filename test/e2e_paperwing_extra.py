"""横竖屏多航线切换、重开确认和过环前的预告，必须走实际客户端与隔离账号。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API')
    errors, writes = [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
                  '--disable-gpu-shader-disk-cache'])
        page = Player(browser, errors, 844, 390, touch=True).page
        page.on('response', lambda r: writes.append(r) if r.request.method == 'POST'
                and urlsplit(r.url).path == '/api/paperwing' else None)

        def el(name):
            return page.get_by_test_id('paperwing-' + name)

        def tap(name):
            el(name).tap()

        def port():
            tap('pause')
            expect(el('save')).to_have_text('已保存', timeout=10000)
            tap('port')
            expect(el('port')).to_be_visible()
            return writes[-1].json()

        def snap(name):
            page.screenshot(path=OUTPUT / ('paperwing-' + name + '.png'))

        page.get_by_test_id('home-search').fill('纸翼')
        page.get_by_test_id('game-card-paperwing').tap()
        expect(el('launch')).to_be_enabled(timeout=45000)
        tap('route-creek')
        expect(el('route-creek')).to_contain_text('12 环')
        tap('launch')
        expect(el('place')).to_have_text('苏河拂晓')
        expect(el('note')).to_contain_text('过环后 左转', timeout=10000)
        expect(el('distance')).to_contain_text(' m')
        page.wait_for_function("parseInt(document.querySelector('[data-testid=paperwing-distance]').innerText) < 66")
        snap('morning')
        expect(el('place')).to_have_text('旧仓库', timeout=18000)
        creek = port()['run']
        assert creek['route'] == 'creek' and creek['leg'] == 1 and creek['hits'] == 0
        tap('route-halo')
        expect(el('continue')).to_have_count(0)
        expect(el('route-halo')).to_contain_text('16 环')
        tap('launch')
        expect(el('place')).to_have_text('十六铺水面')
        page.wait_for_timeout(950)
        snap('halo')
        saved = port()
        assert saved['parked']['creek']['ticks'] == creek['ticks']
        assert saved['run']['route'] == 'halo' and saved['run']['ticks'] > 0
        page.reload()
        expect(el('continue')).to_be_enabled(timeout=45000)
        expect(el('route-halo')).to_contain_text('续飞')
        expect(el('route-creek')).to_contain_text('续飞 2/12 环')
        tap('route-creek')
        for w, h in ((568, 242), (592, 272), (640, 306), (640, 360), (1024, 365),
                     (320, 568), (390, 844), (1366, 768), (844, 390)):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(340)
            bad = page.evaluate("""() => Array.from(document.querySelectorAll(
              '[data-testid^="paperwing-route-"], [data-testid=paperwing-continue], [data-testid=paperwing-launch]'))
              .filter(e => {
                const r = e.getBoundingClientRect();
                return r.left < -1 || r.top < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1
                    || r.height < 43.9 || [...e.querySelectorAll('[dir=auto]')].some(t =>
                       t.scrollWidth > t.clientWidth+1 || t.scrollHeight > t.clientHeight+1);
              }).map(e => e.innerText)""")
            assert not bad, (w, h, bad)
        expect(el('launch')).to_be_enabled(timeout=45000)
        page.wait_for_timeout(1400)
        snap('connections')
        tap('launch')
        expect(el('panel-replace')).to_contain_text('其他航线')
        tap('cancel')
        n = len(writes)
        tap('continue')
        expect(el('place')).to_have_text('旧仓库')
        assert writes[n].request.post_data_json.get('resume') is True
        assert writes[n].json()['run'] == creek
        assert port()['parked']['halo']['ticks'] == saved['run']['ticks']
        tap('route-halo')
        tap('launch')
        tap('confirm')
        expect(el('place')).to_have_text('十六铺水面')
        assert port()['parked']['creek']['ticks'] >= creek['ticks']
        assert all(r.ok for r in writes) and not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
