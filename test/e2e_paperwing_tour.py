"""用玩家看得见的朝向和键盘，从外滩飞完正式航线。"""
import os
from time import monotonic
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import OUTPUT, Player


def main():
    assert os.environ.get('GAMEHUB_TEST_API'), '使用隔离服务'
    errors, commits = [], []
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True, executable_path=os.getenv('GAMEHUB_TEST_CHROMIUM'),
            args=['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
                  '--disable-gpu-shader-disk-cache'])
        page = Player(browser, errors, 704, 332, touch=True).page
        page.on('response', lambda response: commits.append(response) if
                response.request.method == 'POST' and urlsplit(response.url).path == '/api/paperwing' else None)

        def item(key):
            return page.get_by_test_id('paperwing-' + key)

        page.get_by_test_id('home-search').fill('纸翼')
        page.get_by_test_id('game-card-paperwing').tap()
        expect(item('launch')).to_be_enabled(timeout=45000)
        item('launch').tap()
        expect(item('fly')).to_be_visible()
        deadline = monotonic() + 240
        held, last = '', ''
        while monotonic() < deadline:
            leg, angle, distance, done, ticks = page.evaluate("""()=>
                ['leg','angle','distance','score','clock'].map(k=>
                  document.querySelector('[data-testid=paperwing-'+k+']')?.innerText || '')""")
            if done:
                break
            if leg and leg != last:
                print(leg, angle, distance, ticks, flush=True)
                last = leg
            if angle and angle != '正前':
                diff = int(angle[1:-1])
                if diff > (9 if held else 12):
                    key = 'a' if angle.startswith('左') else 'd'
                else:
                    key = ''
            else:
                key = ''
            if held != key:
                if held:
                    page.keyboard.up(held)
                if key:
                    page.keyboard.down(key)
                held = key
            page.wait_for_timeout(72)
        if held:
            page.keyboard.up(held)
        page.screenshot(path=OUTPUT / 'paperwing-finish.png')
        expect(item('panel-result')).to_be_visible()
        assert not errors and commits and all(r.ok for r in commits), errors
        saved = commits[-1].json()['run']
        print(saved['result'], flush=True)
        assert saved['result']['stars'] == 3 and saved['leg'] == 8
        assert saved['hits'] == saved['resets'] == 0
        assert len(saved['splits']) == 8 and saved['splits'][-1] == saved['ticks']
        assert 'ghost' not in commits[-1].json()
        item('open-splits').tap()
        expect(item('fastest')).to_contain_text('新纪录')
        expect(item('split-8')).not_to_have_text('—')
        expect(item('delta-1')).to_have_text('—')
        page.set_viewport_size(dict(width=960, height=610))
        expect(item('panel-splits')).to_be_visible()
        page.wait_for_timeout(750)
        page.screenshot(path=OUTPUT / 'paperwing-splits.png')
        item('okay').tap()
        item('port').tap()
        expect(item('route-letter')).to_contain_text(str(saved['result']['score']) + ' 分')
        expect(item('continue')).to_have_count(0)
        page.reload()
        expect(item('route-letter')).to_contain_text(str(saved['result']['score']) + ' 分', timeout=40000)
        # 重开会载入本人的最好航迹。偏离轨迹让影子进入可视范围，暂停后切换同飞。
        item('launch').tap()
        expect(item('fly')).to_be_visible()
        assert len(commits[-1].json()['ghost']) > 30
        item('camera').tap()
        page.keyboard.down('d')
        page.wait_for_timeout(295)
        page.keyboard.up('d')
        page.wait_for_timeout(2300)
        page.screenshot(path=OUTPUT / 'paperwing-ghost.png')
        item('pause').tap()
        expect(item('save')).to_have_text('已保存')
        assert 'ghost' not in commits[-1].json()
        item('open-splits').tap()
        expect(item('fastest')).to_contain_text('最快')
        expect(item('split-ghost')).to_contain_text('同飞已开启')
        item('split-ghost').tap()
        expect(item('split-ghost')).to_contain_text('同飞已关闭')
        item('okay').tap()
        expect(item('panel-pause')).to_be_visible()
        assert not errors, errors
        browser.close()


if __name__ == '__main__':
    main()
