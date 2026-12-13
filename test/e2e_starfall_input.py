"""Check overlapping fingers and keyboard combinations against real server frames."""
import os

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player


def center(page, name):
    box = page.get_by_test_id(name).bounding_box()
    return box['x'] + box['width'] / 2, box['y'] + box['height'] / 2


def main():
    assert os.environ.get('GAMEHUB_TEST_API')
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        p = Player(browser, errors, 844, 390, touch=True)
        page = p.page
        page.get_by_test_id('game-card-starfall').click()
        page.get_by_text('创建房间', exact=True).click()
        page.get_by_text('凛锋', exact=True).click()
        page.get_by_text('一键补齐人机').click()
        page.get_by_text('开始游戏', exact=True).click()
        expect(page.get_by_test_id('starfall-stick')).to_be_visible()
        page.wait_for_timeout(420)
        key = f'h{p.uid}'

        def frame():
            return next(f['game'] for f in reversed(p.frames) if f['type'] == 'starfall_state')

        def state():
            return next(u for u in frame()['units'] if u[0] == key)

        def cd():
            return next(u for u in frame()['players'] if u['id'] == p.uid)['cd']

        cdp = page.context.new_cdp_session(page)

        def touch(kind, *points):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touch' + kind, 'touchPoints': [
                dict(x=x, y=y, id=i) for i, (x, y) in points]})
            page.wait_for_timeout(80)

        def button(i):
            return i+1, center(page, 'skill-'+str(i))

        x, y = center(page, 'starfall-stick')
        stick = 0, (x + 38, y)
        shield, swipe = button(1), button(0)
        touch('Start', (0, (x, y)))
        touch('Move', stick)
        touch('Start', stick, shield)
        touch('Start', stick, shield, swipe)
        # CDP releases the points passed to touchEnd, or all if omitted.
        touch('End', swipe)
        page.wait_for_timeout(240)
        assert cd()[0] and not cd()[1], ('second skill lost', cd())
        expect(page.get_by_test_id('starfall-aim')).to_be_visible()
        touch('End', shield)
        page.wait_for_timeout(220)
        assert cd()[1] and state()[8], ('shield lost', cd(), state())
        anchor = state()[3]
        page.wait_for_timeout(810)
        assert state()[3] > anchor + 45, ('moved after releasing skill', state(), anchor)
        touch('End')
        page.wait_for_timeout(230)
        anchor = state()[3]
        page.wait_for_timeout(320)
        assert state()[3] == anchor

        # Hold a skill through a separate joystick down, drag and release.
        ult = button(2)
        touch('Start', ult)
        touch('Start', ult, (0, (x, y)))
        touch('Move', ult, (0, (x, y-37)))
        page.wait_for_timeout(320)
        touch('End', (0, (x, y-37)))
        assert not cd()[2]
        expect(page.get_by_test_id('starfall-aim')).to_be_visible()
        touch('End')
        page.wait_for_timeout(220)
        assert cd()[2]

        for _ in range(35):
            if not cd()[0]:
                break
            page.wait_for_timeout(100)
        assert not cd()[0]
        page.keyboard.down('w')
        page.keyboard.down('d')
        page.wait_for_timeout(450)
        page.keyboard.up('w')
        page.wait_for_timeout(280)
        anchor = state()[3:5]
        page.keyboard.press('j')
        page.wait_for_timeout(280)
        assert cd()[0] > 25, cd()
        page.wait_for_timeout(680)
        assert state()[3] > anchor[0]+36 and state()[4] == anchor[1], ('keyboard movement lost', state(), anchor)
        page.evaluate("window.dispatchEvent(new Event('blur'))")
        page.wait_for_timeout(200)
        anchor = state()[3]
        page.wait_for_timeout(400)
        assert state()[3] == anchor
        page.keyboard.up('d')
        assert not errors, errors
        browser.close()
