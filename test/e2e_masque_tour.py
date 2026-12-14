"""从游戏库经 UI 打完 18 场。用离线选牌器操作可见控件，核对每条正式响应。"""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player
from e2e_masque import assert_numbers, drag, geometry
from balance_masque import act, masque, shop_action


def main(troupe='light', seed='B006'):
    assert 'GAMEHUB_TEST_API' in os.environ
    errors = []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'))
        page = Player(browser, errors, 896, 414, touch=True).page

        def item(key):
            return page.get_by_test_id('masque-' + key)

        def tap(key):
            item(key).tap(timeout=5500)

        def reply():
            return page.expect_response(lambda r: r.request.method == 'POST' and
                                        urlsplit(r.url).path == '/api/masque', timeout=8500)

        def invoke(op, arg):
            if op in ('play', 'discard'):
                if arg.get('lead'):
                    tap('mask-' + arg['lead'])
                    tap('lead')
                for cid in arg['cards']:
                    tap('card-' + str(cid))
                if op == 'play':
                    expect(item('points')).to_be_visible()
                    geometry(page, 'play', 'points', 'combo')
                    assert_numbers(page)
                tap(op)
            elif op == 'flip':
                tap('mask-' + arg['key'])
                tap('flip')
            elif op == 'sell':
                tap('mask-' + arg['key'])
                tap('sell')
                tap('yes')
            elif op == 'buy':
                tap('offer-' + str(arg['index']))
                if arg.get('target') is not None:
                    tap('to-' + str(arg['target']))
                tap('buy')
            elif op == 'pass':
                tap('pass')
                tap('yes')
            elif op == 'reorder':
                dst = g['masks'][-1]
                drag(page, item('mask-anchor'), item('mask-' + dst))
            else:
                tap(op)

        page.get_by_test_id('home-search').fill('奇面')
        page.get_by_test_id('game-card-masque').tap()
        tap('menu')
        tap('speed-0')
        tap('sound')
        tap('close')
        tap('setup')
        tap('troupe-' + troupe)
        tap('seed')
        item('code').fill(seed)
        with reply() as res:
            tap('begin')
        assert res.value.ok
        data = dict(run=None, revision=1, book=masque.empty_book())
        masque.apply(data, 'start', dict(mode='seed', seed=seed, troupe=troupe, difficulty='tour'))
        g = data['run']
        for n in range(2, 260):
            if g['phase'] == 'clear':
                break
            assert g['phase'] != 'end', '参考巡演中止'
            if g['phase'] == 'show':
                op, arg = act(g)
            elif g['phase'] == 'poster':
                op, arg = 'enter', dict(choice='normal')
            else:
                op, arg = shop_action(g)
            try:
                with reply() as res:
                    invoke(op, arg)
                assert res.value.ok, res.value.text()
                actual = res.value.json()
                masque.apply(data, op, arg)
                assert actual['revision'] == n
                for field in ('phase', 'money', 'score', 'charge', 'plays', 'stage', 'total', 'target'):
                    assert actual['run'][field] == g[field], (field, actual['run'][field], g[field])
                if op == 'enter':
                    print('进入', g['city'], g['scene'], g['target'], '金币', g['money'])
                if n == 62:
                    page.reload(timeout=60_000)
                    expect(item('menu')).to_be_visible()
            except Exception:
                print(n, op, arg, g['stage'], errors)
                page.screenshot(path=OUTPUT / 'masque-stuck.png')
                raise
        expect(item('curtain')).to_have_text('巡演圆满')
        assert g['won'] and g['clears'] == 18 and not errors, errors
        page.screenshot(path=OUTPUT / ('masque-' + troupe + '-clear.png'))
        tap('encore')
        tap('next')
        tap('enter')
        expect(item('target')).to_have_text('290000')
        print(n - 1, '次操作通过，最高一手', g['best'], '总分', g['total'], '确认进入加演')
        browser.close()
