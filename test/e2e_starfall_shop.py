"""A real touch sequence across HUD, joystick, shop, minimap and skill. Disposable server only."""
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

from e2e_abyss_complete import isolated_backend, use_backend
from e2e_abyss_smoke import register, UA
from e2e_starfall_input import center


def main():
    shots = Path('tmp/checks')
    shots.mkdir(parents=True, exist_ok=True)
    with isolated_backend() as (api, change), sync_playwright() as pw:
        errors = []
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True)
        page.on("pageerror", lambda error: errors.append(str(error)))
        use_backend(page, api)
        register(page, UA)
        get = lambda key: page.get_by_test_id('starfall-'+key)
        page.get_by_test_id('game-card-starfall').tap()
        page.get_by_text("创建房间", exact=True).tap()
        expect(get('roster')).to_be_visible()
        start = page.get_by_text("开始游戏", exact=True)
        expect(start).to_be_enabled()
        page.wait_for_timeout(380)
        page.get_by_text('凛锋', exact=True).tap()
        expect(get('fill')).to_contain_text('新增 9 名')
        page.screenshot(path=shots / "starfall-open.png")
        start.tap()
        expect(get('stick')).to_be_visible()
        code = urlsplit(page.url).path.split('/')[-1]

        def setup(gs):
            assert len(gs['players']) == 1, 'solo play should not insert bots'
            player = next(iter(gs['players'].values()))
            player.update(gold=10000)
            return player['id']

        uid = change(code, setup)
        def state():
            def read(gs):
                p = gs['players'][uid]
                return p['x'], p['dx'], p['items'][:], p['forged'][:], p['cd'][:], p['auto']
            return change(code, read)

        cdp = page.context.new_cdp_session(page)
        def touch(kind, *points):
            cdp.send('Input.dispatchTouchEvent', {'type':'touch'+kind, 'touchPoints':[
                dict(id=i,x=x,y=y) for i,(x,y) in points]})
            page.wait_for_timeout(96)

        def button(key, finger=1):
            return finger, center(page, 'starfall-'+key)

        def tap_while_walking(key):
            second = button(key)
            touch('Start', stick, second)
            touch('End', second)
            page.wait_for_timeout(180)
            assert state()[1] > 0, ('stopped during '+key, state())

        expect(get("quick")).to_be_visible()
        x, y = center(page, "starfall-stick")
        stick = 0, (x+38, y)
        touch('Start', (0, (x,y)))
        touch('Move', stick)
        anchor = state()[0]
        tap_while_walking("quick")
        assert state()[2] == [2], state()
        tap_while_walking('open-shop')
        expect(get('shop')).to_be_visible()
        tap_while_walking('order-0')
        assert state()[2] == [2,0], state()
        tap_while_walking('order-0')
        assert state()[3] == [0], state()
        # Press a second card and move outside it. It should not fire on re-entry.
        order = button('order-1')
        touch('Start', stick, order)
        touch('Move', stick, (1, (65,500)))
        touch('Move', stick, order)
        touch('End', order)
        assert state()[2] == [2,0], state()
        # Two other fingers buy independent items. Release the third contact first.
        other = button('order-3', 2)
        touch('Start', stick, order)
        touch('Start', stick, order, other)
        touch('End', other)
        touch('End', order)
        page.wait_for_timeout(320)
        assert state()[2] == [2,0,3,1] and state()[3] == [0], state()
        assert state()[0] > anchor+95 and state()[1] == 1, state()
        page.screenshot(path=shots / 'starfall-shop-walk.png')
        tap_while_walking('shop-back')
        expect(get('shop')).not_to_be_visible()
        radar = button('minimap')
        touch('Start', stick, radar)
        expect(get('peek')).to_be_visible()
        shield = 2,center(page,'skill-1')
        touch('Start', stick, radar, shield)
        touch('End', shield)
        touch('End', radar)
        page.wait_for_timeout(120)
        expect(get('peek')).not_to_be_visible()
        assert state()[4][1] > 0 and state()[1] == 1, state()
        tap_while_walking('auto')
        assert not state()[5]
        touch('End')
        page.wait_for_timeout(210)
        assert state()[1] == 0, state()
        print('Single player, quick buy, shop, forge, drag cancel, three touches, map, skill and auto passed.')
        # Press the HUD first. Its card changes on purchase before the stick is released.
        first = button('quick')
        touch('Start', first)
        touch('Start', first, (0,(x,y)))
        touch('Move', first, stick)
        touch('End', first)
        page.wait_for_timeout(480)
        assert state()[3] == [0,2] and state()[1] == 1, state()
        touch('End')
        page.wait_for_timeout(200)
        assert not state()[1], state()
        page.keyboard.down('d')
        get("open-shop").click()
        expect(get('shop')).to_be_visible()
        get("order-1").click()
        page.wait_for_timeout(440)
        assert state()[3] == [0,2,1] and state()[1] == 1, state()
        page.go_back()
        expect(get('shop')).not_to_be_visible()
        page.keyboard.up('d')
        page.wait_for_timeout(340)
        assert state()[1] == 0
        print("Release first button, keyboard purchase and browser back passed.")
        get("open-shop").tap()
        for width,height in ((320,568),(360,640),(390,844),(568,320),(667,375),(844,390),(1280,720)):
            page.set_viewport_size(dict(width=width,height=height))
            page.wait_for_timeout(340)
            page.screenshot(path=shots / f'starfall-window-{width}.png')
            joystick = get("stick").bounding_box()
            store = get("shop").bounding_box()
            assert (joystick['x']+joystick['width'] <= store['x'] or
                    joystick['y'] >= store['y']+store['height']), (width,height,joystick,store)
            me = get("self").bounding_box()
            assert (me['x'] >= store['x']+store['width'] or
                    me['y'] >= store['y']+store['height']), (width,height,me,store)
            skill = page.get_by_test_id("skill-0").bounding_box()
            assert (skill['x'] >= store['x']+store['width'] or
                    skill['y'] >= store['y']+store['height']), (width,height,skill,store)
            for key in ['shop-back', *['order-'+str(i) for i in range(6)]]:
                b = get(key).bounding_box()
                assert b['width']>=44 and b['height']>=44 and b['x']>=0 and b['y']>=0, (width,key,b)
                assert b['x']+b['width'] <= width+1 and b['y']+b['height'] <= height+1, (width,key,b)
        assert not errors,errors
        browser.close()
        print("Shop and stick visible in all seven viewport sizes.")


if __name__ == '__main__':
    main()
