"""Isolated battle checkpoints for visual, interaction and frame-delivery regression."""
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
        page = browser.new_page(viewport=dict(width=940, height=455), has_touch=True)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        use_backend(page, origin)
        register(page, UA)
        page.get_by_test_id("game-card-starfall").click()
        page.get_by_text("创建房间", exact=True).click()
        page.get_by_text("夜璇", exact=True).click()
        page.get_by_text("一键补齐人机").click()
        page.get_by_text("开始游戏", exact=True).click()
        page.get_by_test_id("starfall-field").wait_for()
        code = urlsplit(page.url).path.split('/')[-1]

        def river(gs):
            from app.game.starfall import RIVER
            gs.update(frame=749)
            x, y = RIVER[0]
            p = next(p for p in gs['players'].values() if not p['bot'])
            p.update(x=x-130, y=y+40, auto=False, gold=10000, attack=0)
            for other in gs['players'].values():
                if other is not p:
                    other.update(stunned=1300)
            return p['id']

        uid = change(code, river)
        expect(page.get_by_text('河道星兽', exact=True)).to_be_visible()
        page.wait_for_timeout(750)
        page.screenshot(path=shots / 'starfall-river.png')
        page.get_by_text('河道星兽', exact=True).evaluate("""e => {
            const r=e.getBoundingClientRect(); window.guardian=[r.x+r.width/2,r.y+r.height+38];
        }""")
        page.mouse.click(*page.evaluate('window.guardian'))
        page.wait_for_timeout(360)
        assert change(code, lambda gs: gs["players"][uid]["lock"]) == 'river'
        page.keyboard.press('l')
        expect(page.get_by_test_id('starfall-telegraph')).to_be_visible()
        page.screenshot(path=shots / 'starfall-warning.png')
        expect(page.get_by_test_id('starfall-telegraph')).not_to_be_visible()
        assert change(code, lambda gs: any(u['kind']=='boss' and u['hp']<u['maximum'] for u in gs['units']))
        for _ in range(5):
            page.get_by_test_id('starfall-quick').click()
            page.wait_for_timeout(200)
        assert change(code, lambda gs: len(gs['players'][uid]['items']) == 4 and len(gs['players'][uid]['forged']) == 1)
        print('River guardian, target lock, warning, delayed damage, quick purchase and forge passed', flush=True)

        def gather(gs):
            gs.update(frame=1250, notice_until=0)
            for i, p in enumerate(gs['players'].values()):
                p.update(x=1140+(i%5-2)*77 + 80*p['team'], y=1270-(i%3)*49-85*p['team'],
                         hp=p['maximum'], auto=True, attack=0, cd=[0,0,0], stunned=0, lock=None)
        change(code, gather)
        page.evaluate("""() => {
          let prev=performance.now(); window.times=[];
          function monitor(t) { if(t>prev) times.push(t-prev); prev=t; requestAnimationFrame(monitor); }
          requestAnimationFrame(monitor);
        }""")
        page.wait_for_timeout(430)
        page.keyboard.press('j')
        page.wait_for_timeout(200)
        page.screenshot(path=shots / 'starfall-fight.png')
        page.wait_for_timeout(2900)
        times = sorted(page.evaluate('window.times'))
        print('Team fight',len(times),'frames, p95',round(times[int(.95*len(times))],1),'ms',flush=True)
        assert len(times) > 60

        def finish(gs):
            for p in gs['players'].values():
                p.update(stunned=9999)
            gs.update(frame=5999, kills=[15, 4])
            gs['pending'] = []
            for u in gs['units']:
                if u['kind'] in ('tower', 'core'):
                    u['hp'] = u['maximum'] if u['team']==0 else 10

        change(code, finish)
        expect(page.get_by_text('胜利', exact=True).first).to_be_visible()
        page.get_by_text("返回房间", exact=True).click()
        expect(page.get_by_text('开始游戏', exact=True)).to_be_enabled()
        page.get_by_text('开始游戏', exact=True).click()
        expect(page.get_by_test_id('starfall-field')).to_be_visible()
        assert not errors, errors
        print('Settlement, return to lobby, restart passed', flush=True)
        browser.close()


if __name__ == '__main__':
    main()
