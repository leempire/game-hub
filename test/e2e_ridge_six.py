"""六个登录账号在同一张图碰面，手机横竖屏切换，满队合照和下一局。

一个浏览器走完整交互，另五个座位各自通过真实 REST 和 WebSocket 进房。
"""

import json
import os
from contextlib import ExitStack
from urllib.parse import urlsplit
from uuid import uuid4

import requests
from playwright.sync_api import expect, sync_playwright
from websockets.sync.client import connect

from ridge_photo import save_photo
from e2e_gold_miner_smoke import BASE, OUTPUT, Player


def send(link, **payload):
    link.send(json.dumps(payload))


def guest(stack, api, code, n):
    account = requests.post(
        api + '/api/auth/register',
        json=dict(username='walk_' + uuid4().hex[:10], password='isolated-hikers'),
        timeout=6,
    )
    account.raise_for_status()
    token = account.json()['token']
    headers = {'Authorization': 'Bearer ' + token, 'X-GameHub-Game-Capability': 'ridge'}
    name = ['小桥', '栖霞', '松子', '知夏', '孤舟'][n]
    requests.put(
        api + '/api/auth/me', headers=headers, json=dict(nickname=name), timeout=6
    ).raise_for_status()
    requests.post(
        api + '/api/rooms/' + code + '/join', headers=headers, json={}, timeout=6
    ).raise_for_status()
    url = (
        api.replace('http://', 'ws://')
        + '/ws/room/'
        + code
        + '?token='
        + token
        + '&game_capability=ridge'
    )
    link = stack.enter_context(connect(url, open_timeout=8, close_timeout=2, max_queue=None))
    assert json.loads(link.recv(timeout=5))['type'] in ('lobby', 'sync')
    send(link, type='ready')
    return link


def main():
    api = os.environ['GAMEHUB_TEST_API']
    assert urlsplit(api).hostname == '127.0.0.1'
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw, ExitStack() as stack:
        browser = pw.chromium.launch(
            headless=True,
            executable_path=os.environ.get('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
        )
        stack.callback(browser.close)
        player = Player(browser, errors, 1090, 506, touch=True, nickname='晨星')
        page = player.page
        page.set_default_timeout(25000)

        def el(k):
            return page.get_by_test_id('ridge-' + k)

        def tap(k):
            el(k).tap()

        def snap(k):
            page.screenshot(path=OUTPUT / ('ramble-six-' + k + '.png'))

        def resize(w, h):
            page.set_viewport_size(dict(width=w, height=h))
            page.wait_for_timeout(450)
            if el('resume').is_visible():
                tap('resume')
            expect(el('play')).to_be_visible(timeout=45000)

        def labels():
            bad = page.evaluate("""() => [...document.querySelectorAll('[data-testid="ridge-play"] [dir=auto], [data-testid^="ridge-distance-"]')]
                  .filter(x=>x.clientHeight && x.scrollHeight>x.clientHeight+1)
                  .map(x=>x.textContent)""")
            assert not bad, bad

        def check(keys):
            boxes = []
            for key in keys.split():
                target = el(key)
                expect(target).to_be_in_viewport(ratio=0.97)
                box = target.bounding_box()
                x, y, w, h = [box[f] for f in ('x', 'y', 'width', 'height')]
                assert w >= 43 and h >= 43, (key, box)
                for name, x0, y0, w0, h0 in boxes:
                    assert (
                        min(x + w, x0 + w0) - max(x, x0) < 3 or min(y + h, y0 + h0) - max(y, y0) < 3
                    ), (name, key, box)
                boxes.append([key, x, y, w, h])
            labels()

        try:
            token = page.evaluate("localStorage.getItem('gamehub_token')")
            room = requests.post(
                api + '/api/rooms',
                headers={'Authorization': 'Bearer ' + token, 'X-GameHub-Game-Capability': 'ridge'},
                json=dict(game='ridge'),
                timeout=8,
            ).json()
            code = room['code']
            page.goto(BASE + '/room/' + code)
            page.get_by_test_id('guide-skip').tap()
            page.get_by_test_id('room-settings-row').tap()
            page.get_by_test_id('room-settings-area-wuling').tap()
            page.get_by_test_id('room-settings-close').tap()
            links = [guest(stack, api, code, n) for n in range(5)]
            player.message(
                'lobby',
                lambda m: (
                    len(m['room']['players']) == 6 and all(p['ready'] for p in m['room']['players'][1:])
                ),
            )
            page.get_by_text('开始游戏', exact=True).tap()
            initial = player.message('game_start')['game']
            assert initial['area'] == 'wuling'
            expect(el('play')).to_be_visible(timeout=60000)
            expect(el('crew')).to_contain_text('6')
            for w, h in ((568, 242), (640, 320), (320, 568), (390, 844), (844, 390)):
                resize(w, h)
                check('crew journal map pause jump run camera stick')
                snap('hike-' + str(w))
                tap('crew')
                expect(el('member-5')).to_be_visible()
                labels()
                tap('close')
                tap('camera')
                tap('group')
                page.wait_for_timeout(300)
                snap('finder-' + str(w))
                check('group lower timer album shutter pose-heart pose-cheer pose-wave stick')
                tap('lower')
            resize(1090, 506)
            tap('camera')
            tap('group')
            tap('timer')
            poses = ['wave', 'heart', 'wave', 'cheer', 'heart']
            for link, pose in zip(links, poses):
                send(link, type='ridge_action', match=initial['match'], seq=1, op='pose', pose=pose)
            player.message(
                'ridge_state', lambda m: [p['pose'] for p in m['game']['players'][1:]] == poses
            )
            tap('pose-cheer')
            tap('shutter')
            photo = player.message(
                'ridge_state', lambda m: m['game'].get('book', {}).get('shots') == 1
            )['game']['book']['album'][0]
            assert len(photo['seen']) == 6 and len(photo['actors']) == 6
            assert [p['pose'] for p in photo['actors']] == ['cheer', *poses]
            tap('album')
            expect(el('picture-0')).to_contain_text('6 人入镜')
            tap('picture-0')
            save_photo(page, photo, 'six')
            el('review').tap()
            page.wait_for_timeout(670)
            snap('photo')
            el('review').tap()
            tap('review-back')
            tap('close')
            tap('lower')
            tap('pause')
            tap('finish')
            tap('finish-confirm')
            page.get_by_test_id('game-result-room').tap()
            page.get_by_test_id('room-settings-row').tap()
            page.get_by_test_id('room-settings-area-dunhuang').tap()
            page.get_by_test_id('room-settings-close').tap()
            for link in links:
                send(link, type='ready')
            player.message(
                'lobby',
                lambda m: (
                    m['room']['settings'][0]['value'] == 'dunhuang'
                    and all(p['ready'] for p in m['room']['players'][1:])
                ),
            )
            page.get_by_text('开始游戏', exact=True).tap()
            second = player.message('game_start', lambda m: m['game']['match'] != initial['match'])[
                'game'
            ]
            assert second['area'] == 'dunhuang' and second['book']['shots'] == 0
            expect(el('crew')).to_contain_text('6', timeout=60000)
            page.wait_for_timeout(620)
            snap('dunes')
            assert not errors, errors
            print('六人入镜、五种尺寸、换景续开通过', flush=True)
        except Exception:
            print(errors[:2], page.locator('body').inner_text()[-280:], flush=True)
            snap('failure')
            raise


if __name__ == '__main__':
    main()
