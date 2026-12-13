"""Live browser, isolated river match. Uses a checkpoint to accelerate the level and score gates."""
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from e2e_abyss_complete import isolated_backend, use_backend
from e2e_abyss_smoke import register, UA


def main():
    shots = Path('tmp/checks')
    shots.mkdir(exist_ok=True, parents=True)
    with isolated_backend() as (origin, change), sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_page(viewport=dict(width=390, height=844), has_touch=True)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        use_backend(page, origin)
        register(page, UA)
        page.get_by_test_id('game-card-starfall').click()
        page.get_by_text('创建房间', exact=True).click()
        page.get_by_text('玩法设置', exact=True).click()
        sheet = page.get_by_test_id('room-settings-sheet')
        sheet.get_by_text('灵脉争夺', exact=True).last.click()
        expect(sheet.get_by_text('灵脉争夺', exact=True).first).to_be_visible()
        page.get_by_test_id('room-settings-close').click()
        page.get_by_role('button', name='澜音', exact=True).click()
        page.get_by_text('一键补齐人机').click()
        page.get_by_text('开始游戏', exact=True).click()
        guide = page.get_by_test_id('conduit-guide')
        expect(guide).to_contain_text('中庭')
        code = urlsplit(page.url).path.split('/')[-1]

        def arrive(gs):
            gs.update(frame=149)
            p = next(p for p in gs['players'].values() if not p['bot'])
            p.update(x=1160, y=1180, xp=820, level=7, gold=1400)
            for other in gs['players'].values():
                if other is not p:
                    other.update(stunned=1600)
            return p['id']

        uid = change(code, arrive)
        expect(guide).to_contain_text('我方占领')
        expect(page.get_by_test_id('starfall-score')).to_contain_text('澜音')
        expect(page.get_by_test_id('starfall-zone')).to_be_visible()
        page.screenshot(path=shots/'conduit-mobile.png')
        for width, height in [(320, 568), (568, 320), (390, 844)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(350)
            ids = ("starfall-minimap", "starfall-score", "starfall-recall", "starfall-vitals",
                   "talent-ready", "starfall-stick", "conduit-guide", "skill-0", "skill-1", "skill-2")
            boxes = [(key, page.get_by_test_id(key).bounding_box()) for key in ids]
            for i, (key, a) in enumerate(boxes):
                assert a and a['x'] >= 0 and a['y'] >= 0 and a['x']+a['width'] <= width+1
                for name, b in boxes[:i]:
                    overlap = all(min(a[k]+a[size], b[k]+b[size]) - max(a[k], b[k]) > 2
                                  for k, size in (("x", "width"), ("y", "height")))
                    assert not overlap, (width, key, a, name, b)
            page.screenshot(path=shots/f'conduit-{width}.png')
        page.get_by_test_id('talent-ready').click()
        page.get_by_test_id('talent-0-2').click()
        page.wait_for_timeout(400)
        page.get_by_test_id('talent-ready').click()
        page.wait_for_timeout(450)
        page.screenshot(path=shots/'talents.png')
        page.get_by_test_id('talent-1-0').click()
        expect(page.get_by_test_id('talent-ready')).not_to_be_visible()
        page.reload()
        expect(guide).to_contain_text('我方占领')
        page.get_by_test_id('starfall-score').click()
        expect(page.get_by_text('天赋 · 逐流 / 回响')).to_be_visible()
        page.get_by_text('返回战场', exact=True).click()
        assert change(code, lambda gs: gs["players"][uid]["talents"]) == [2, 0]
        page.set_viewport_size(dict(width=844, height=390))
        page.wait_for_timeout(550)
        page.screenshot(path=shots/'conduit-wide.png')
        change(code, lambda gs: gs.update(scores=[99, 22]))
        expect(page.get_by_text('率先集满灵能', exact=True)).to_be_visible()
        page.get_by_text('查看战绩', exact=True).click()
        page.locator('[data-testid^=history-record-]').first.click()
        expect(page.get_by_text('灵脉争夺 · 苍蓝 100　赤曜 22')).to_be_visible()
        assert not errors, errors
        browser.close()
        print('Conduit lobby, hero, score, talent unlock and reconnect, match result and history passed.')


if __name__ == '__main__':
    main()
