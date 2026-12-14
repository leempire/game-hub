"""Search, favorites, account isolation and room/solo entry. Use test/run_e2e_isolated.py."""
import os
import secrets
from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player, BASE, OUTPUT


def main():
    assert os.environ.get('GAMEHUB_TEST_API')
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        user = Player(browser, errors, 390, 844, touch=True)
        page = user.page
        by = page.get_by_test_id
        query = by("home-search")
        cards = page.locator('[data-testid^="game-card-"]')
        expect(query).to_be_visible()
        expect(by("game-card-revolution")).to_be_visible()
        total = cards.count()
        assert total >= 35

        def tap(key):
            by(key).tap()

        def shot(tag):
            page.wait_for_timeout(180)
            page.screenshot(path=OUTPUT / ("library-" + tag + ".png"))

        for w, h in [(320, 568), (360, 740), (568, 320), (844, 390), (1240, 850), (390, 844)]:
            page.set_viewport_size(dict(width=w, height=h))
            shot(str(w))
            assert page.evaluate("document.body.scrollWidth <= innerWidth")
            expect(query).to_be_in_viewport()
            expect(cards).to_have_count(total)
            expect(cards.first).to_be_in_viewport(ratio=.86)
            expect(by("home-category-single")).to_be_in_viewport()
            assert page.locator('[data-testid^="game-tile-"]').evaluate_all("""tiles =>
              tiles.every(t => {
                const b=t.getBoundingClientRect();
                return b.left >= 0 && b.right<=innerWidth && t.scrollWidth <= b.width+1;
              })""")
            for name in ("home-layout", "home-players", "game-star-gomoku", "help-btn-gomoku"):
                box = by(name).bounding_box()
                assert box["width"] >= 44 and box["height"] >= 44, (name, box)
        assert cards.nth(1).bounding_box()["y"] == cards.first.bounding_box()["y"]
        assert page.locator('[data-testid^="home-category-"]').count() == 6
        tap("home-stars")
        expect(by("home-empty")).to_contain_text("还没有收藏")
        tap("home-show-all")
        tap("home-recent")
        expect(by("home-empty")).to_contain_text("还没有玩过")
        tap("home-all")
        tap("game-star-gomoku")
        expect(by("game-star-gomoku")).to_have_attribute("aria-label", "取消收藏五子棋")
        expect(page.get_by_text("创建房间", exact=True)).not_to_be_visible()
        tap("help-btn-gomoku")
        expect(by("help-close-btn")).to_be_visible()
        expect(page.get_by_text("创建房间", exact=True)).not_to_be_visible()
        tap("help-close-btn")
        by("game-card-lighthouse").scroll_into_view_if_needed()
        expect(query).to_be_in_viewport()
        query.fill("ＸＹＸＧ")
        expect(cards).to_have_count(1)
        expect(by("game-card-starfall")).to_be_in_viewport()
        query.fill("xyxg")
        shot("xyxg")
        tap("game-star-starfall")
        tap("home-clear")
        tap("home-players")
        shot("players")
        page.go_back()
        expect(by("home-party-sheet")).not_to_be_visible()
        tap("home-players")
        tap("home-party-10")
        expect(cards).to_have_count(1)
        expect(by("game-card-starfall")).to_be_visible()
        tap("home-category-board")
        expect(by("home-empty")).to_be_visible()
        query.fill("推塔")
        tap("home-show-all")
        expect(query).to_have_value("推塔")
        expect(by("game-card-starfall")).to_be_visible()
        tap("home-reset")
        tap("home-category-single")
        standalone = ("lighthouse", "revolution", "cape", "ridge", "wild", "masque", "paperwing")
        expect(cards).to_have_count(len(standalone))
        for solo in standalone:
            expect(by("game-card-" + solo)).to_be_visible()
        tap("home-players")
        tap("home-party-2")
        expect(cards).to_have_count(0)
        tap("home-reset")
        expect(cards).to_have_count(total)
        query.fill("猜颜色")
        expect(by("game-card-color_duel")).to_be_visible()
        query.fill("shu yan")
        expect(by("game-card-revolution")).to_be_visible()
        tap("game-star-revolution")
        tap("home-stars")
        expect(cards).to_have_count(3)
        shot("shelf")
        tap("home-layout")
        shot("list")
        assert cards.nth(1).bounding_box()["y"] > cards.first.bounding_box()["y"]
        page.reload()
        tap("home-stars")
        expect(cards).to_have_count(3)
        expect(by("home-layout")).to_have_attribute("aria-label","切换网格视图")
        tap("game-star-gomoku")
        expect(cards).to_have_count(2)
        tap("game-card-revolution")
        expect(by("evo-balance-items")).to_be_visible()
        tap("evo-back")
        tap("home-recent")
        expect(cards).to_have_count(1)
        expect(by("game-card-revolution")).to_be_visible()
        tap("home-all")
        page.get_by_text("输入房间号", exact=True).tap()
        expect(page.get_by_placeholder("输入6位房间号")).to_be_visible()
        page.get_by_text("取消", exact=True).tap()
        expect(page.get_by_placeholder("输入6位房间号")).to_have_count(0)
        page.get_by_text("立即开房", exact=True).tap()
        tap("create-game-picker")
        for width in (320, 366, 390, 960):
            page.set_viewport_size(dict(width=width, height=750))
            expect(by("create-game-uttt")).to_be_visible()
            page.wait_for_timeout(120)
            assert page.locator('[data-testid^="create-game-"]:not([data-testid="create-game-picker"])').evaluate_all("""
                buttons => buttons.length > 20 && buttons.every(btn => {
                  const b = btn.getBoundingClientRect();
                  return b.width >= 106 && b.height >= 44 && [...btn.children].every(child => {
                    const r = child.getBoundingClientRect();
                    return r.left >= b.left && r.right <= b.right && child.scrollWidth <= r.width+1;
                  });
                })"""), width
        page.set_viewport_size(dict(width=390, height=844))
        by("create-search").fill("雾岭行记")
        expect(by("create-game-ridge")).to_be_visible()
        for solo in ("数衍", "岬湾航线", "野境追踪"):
            by("create-search").fill(solo)
            expect(page.get_by_text("没有匹配的可选游戏", exact=True)).to_be_visible()
        by("create-search").fill("黄金矿工")
        tap("create-game-gold_miner")
        expect(by("create-game-picker")).to_contain_text("矿脉竞速")
        page.get_by_text("取消", exact=True).tap()

        # A different account using this exact browser must see a fresh library.
        session = page.evaluate("""() => Object.fromEntries(Object.entries(localStorage)
            .filter(([key]) => key === 'gamehub_token' || key === 'gamehub_user'))""")
        assert session.get('gamehub_token')
        page.get_by_text("我的",exact=True).last.tap()
        page.get_by_text("退出登录",exact=True).tap()
        page.get_by_text("退出登录",exact=True).last.tap()
        page.get_by_text("注册",exact=True).first.tap()
        page.get_by_placeholder("3-20位字母数字下划线").fill("lib_"+secrets.token_hex(4))
        password = secrets.token_hex(8)
        page.get_by_placeholder("6-32位").fill(password)
        page.get_by_placeholder("再次输入密码").fill(password)
        page.get_by_text("注 册",exact=True).tap()
        tap("home-stars")
        expect(cards).to_have_count(0)
        expect(by("home-layout")).to_have_attribute("aria-label","切换列表视图")
        tap("home-recent")
        expect(cards).to_have_count(0)
        page.evaluate("data => Object.assign(localStorage, data)", session)
        page.goto(BASE)
        tap("home-stars")
        expect(cards).to_have_count(2)
        tap("game-card-starfall")
        page.get_by_text("创建房间", exact=True).tap()
        expect(by("starfall-roster")).to_be_visible()
        page.get_by_text("开始游戏", exact=True).tap()
        expect(by("starfall-field")).to_be_visible()
        page.goto(BASE)
        tap("home-recent")
        expect(cards).to_have_count(2)
        expect(cards.first).to_have_attribute("data-testid", "game-card-starfall")
        expect(by("game-card-revolution")).to_be_visible()
        browser.close()
        assert not errors, errors


if __name__ == "__main__":
    main()
