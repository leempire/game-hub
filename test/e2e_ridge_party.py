"""在两个独立浏览器中徒步、合影、重连、收队和回看。只连接临时 API。"""

import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from ridge_photo import save_photo
from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, writes = [], []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
        )
        host = Player(browser, errors, 992, 490, nickname='疏桐')
        guest = Player(browser, errors, 844, 390, touch=True, nickname='南风')
        a, b = host.page, guest.page
        for page in (a, b):
            page.set_default_timeout(26000)
            page.on(
                'request',
                lambda r: (
                    writes.append(r)
                    if urlsplit(r.url).path == '/api/ridge' and r.method == 'POST'
                    else None
                ),
            )
        b.evaluate("""localStorage.setItem('ridge.options.v1', JSON.stringify({quality:'low'}))""")

        def el(page, k):
            return page.get_by_test_id('ridge-' + k)

        def tap(page, k):
            button = el(page, k)
            button.tap() if page is b else button.click()

        def snap(page, k):
            page.screenshot(path=OUTPUT / ('ramble-' + k + '.png'))

        def enter(page):
            page.get_by_test_id('home-search').fill('雾岭')
            page.get_by_test_id('game-card-ridge').click()
            expect(el(page, 'party')).to_be_enabled(timeout=60000)
            tap(page, 'party')

        def play(page):
            expect(el(page, 'play')).to_be_visible(timeout=65000)
            expect(el(page, 'crew')).to_be_in_viewport()
            assert (
                el(page, 'scene')
                .locator('canvas')
                .evaluate("""e=>{
              const gl=e.getContext('webgl2');return gl && !gl.getError() && !gl.isContextLost();
            }""")
            )

        def update(player, check, offset=0):
            return player.message(
                'ridge_state', lambda msg: check(msg['game']), offset=offset, timeout=18
            )['game']

        try:
            enter(a)
            snap(a, 'enter')
            tap(a, 'enter')
            a.get_by_test_id('guide-skip').click()
            expect(a.get_by_text('房间号', exact=True)).to_be_visible()
            code = urlsplit(a.url).path.split('/')[-1]
            a.get_by_test_id('room-settings-row').click()
            a.get_by_test_id('room-settings-area-kanas').click()
            a.get_by_test_id('room-settings-close').click()
            enter(b)
            tap(b, 'join-room')
            el(b, 'code').fill(code)
            tap(b, 'enter')
            b.get_by_test_id('guide-skip').tap()
            b.get_by_text('准 备', exact=True).tap()
            a.get_by_text('开始游戏', exact=True).click()
            first = host.message('game_start')['game']
            assert guest.message('game_start')['game']['you'] == guest.uid
            assert first['area'] == 'kanas' and first['you'] == host.uid and len(first['players']) == 2
            play(a)
            play(b)
            snap(a, 'trail')
            snap(b, 'guest')
            print('两人出发', flush=True)
            a.keyboard.down('w')
            a.keyboard.down('Shift')
            update(guest, lambda s: s['players'][0]['meters'] > 7)
            a.keyboard.up('w')
            a.keyboard.up('Shift')
            tap(a, 'crew')
            tap(a, 'marker')
            update(guest, lambda s: s['marker'] and s['marker']['uid'] == host.uid)
            tap(b, 'map')
            expect(el(b, 'rally-pin')).to_be_visible()
            expect(el(b, 'pin-0')).to_be_visible()
            tap(b, 'close')
            tap(b, 'crew')
            snap(b, 'team')
            tap(b, 'meet-0')
            update(host, lambda s: s['players'][1]['moved'])
            play(b)
            print('行走、地图和集合', flush=True)
            tap(a, 'camera')
            tap(a, 'group')
            expect(el(a, 'timer')).to_be_visible()
            a.wait_for_timeout(700)
            snap(a, 'frame')
            tap(a, 'shutter')
            expect(el(b, 'countdown')).to_be_visible()
            tap(a, 'cancel')
            expect(el(b, 'countdown')).to_have_count(0)
            tap(b, 'crew')
            tap(b, 'pose-wave')
            tap(a, 'pose-cheer')
            tap(a, 'shutter')
            expect(el(a, 'countdown')).to_be_visible(timeout=3500)
            captured = update(guest, lambda s: s.get('book', {}).get('shots') == 1)['book']
            shot = captured['album'][0]
            assert captured['group'] == 1 and shot['author'] == host.uid, shot
            assert {p['pose'] for p in shot['actors']} == {'wave', 'cheer'}, shot
            assert set(shot['seen']) == {host.uid, guest.uid}
            print('合影与快门姿势同步', flush=True)
            tap(a, 'album')
            tap(a, 'picture-0')
            expect(el(a, 'review')).to_contain_text(guest.name)
            a.wait_for_timeout(480)
            snap(a, 'photo')
            original = save_photo(a, shot, 'party')
            tap(a, 'review-back')
            tap(a, 'close')
            tap(a, 'lower')
            a.keyboard.down('s')
            update(guest, lambda s: s['players'][0]['meters'] > 17)
            a.keyboard.up('s')
            start = len(guest.frames)
            b.reload()
            play(b)
            recovered = guest.message('sync', lambda m: bool(m.get('game')), offset=start)['game']
            assert recovered['match'] == first['match'] and recovered['book'] == captured
            tap(b, 'journal')
            tap(b, 'picture-0')
            expect(el(b, 'review')).to_contain_text(host.name)
            b.wait_for_timeout(400)
            snap(b, 'rejoin')
            save_photo(b, shot, 'travel-low', 1280)
            tap(b, 'review-back')
            tap(b, 'close')
            b.set_viewport_size(dict(width=360, height=720))
            b.wait_for_timeout(640)
            if el(b, 'resume').is_visible():
                tap(b, 'resume')
            tap(b, 'camera')
            tap(b, 'shutter')
            view = update(host, lambda s: s.get('book', {}).get('shots') == 2)
            portrait = view['book']['album'][0]
            assert 0.48 < portrait['aspect'] < 0.52
            tap(a, 'pause')
            tap(a, 'finish')
            tap(a, 'finish-confirm')
            for page in (a, b):
                expect(page.get_by_test_id('game-result')).to_contain_text('2 张照片')
            a.wait_for_timeout(500)
            snap(a, 'finish')
            b.get_by_test_id('game-result-room').tap()
            a.get_by_test_id('game-result-history').click()
            a.locator('[data-testid^="history-record-"]').first.click()
            expect(el(a, 'history')).to_contain_text('1 张多人合影')
            tap(a, 'reel-open')
            expect(el(a, 'reel-author')).to_contain_text(guest.name, timeout=48000)
            save_photo(a, portrait, 'portrait')
            a.set_viewport_size(dict(width=320, height=640))
            a.wait_for_timeout(480)
            expect(el(a, 'reel-close')).to_be_in_viewport(ratio=.99)
            expect(el(a, 'save-photo')).to_be_in_viewport(ratio=.99)
            tap(a, 'reel-next')
            expect(el(a, 'reel-author')).to_contain_text(host.name)
            a.wait_for_timeout(600)
            snap(a, 'reel')
            archive = save_photo(a, shot, 'album')
            assert sum(abs(x - y) for x, y in zip(original, archive)) / len(original) < 4
            tap(a, 'reel-clean')
            snap(a, 'clean')
            tap(a, 'reel-clean')
            tap(a, 'reel-close')
            expect(el(a, 'reel')).to_have_count(0)
            expect(el(a, 'history')).to_be_visible()
            expect(b.get_by_text('准 备', exact=True)).to_be_visible()
            assert not writes
            assert not errors, errors
            print('重连、回看、收队与个人存档隔离', flush=True)
        except Exception:
            print('script errors', errors[:2])
            print(
                'messages',
                [
                    (m.get('type'), m.get('message'), m.get('game', {}).get('frame'))
                    for m in host.frames
                    if m['type'] == 'error' or m['type'] == 'ridge_state' and m['game'].get('book')
                ],
            )
            print('crew', host.frames[-1].get('game', {}).get('players'))
            for page in (a, b):
                print(page.locator('body').inner_text()[-470:], flush=True)
                snap(page, 'failure-' + ('a' if page is a else 'b'))
            raise
        finally:
            browser.close()


if __name__ == '__main__':
    main()
