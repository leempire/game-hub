"""More than ten seats, from the public list through team changes and the start of play."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        host = Player(browser, errors, 1100, 800, nickname="星河")
        guest = Player(browser, errors, 320, 568, touch=True, nickname="晴野")
        a, b = host.page, guest.page
        a.get_by_test_id("game-card-starfall").click()
        a.get_by_text("创建房间", exact=True).click()
        expect(a.get_by_test_id("starfall-roster")).to_be_visible()
        code = urlsplit(a.url).path.rsplit("/", 1)[-1]
        for count in range(2, 12):
            a.get_by_test_id("starfall-add-0").click()
            expect(a.get_by_test_id("starfall-team-0")).to_contain_text(f"{count} 人")
        expect(a.get_by_test_id("starfall-fill")).to_contain_text("补到 11 对 11")
        b.get_by_text("房间", exact=True).first.tap()
        card = b.get_by_text("#" + code, exact=True)
        expect(card).to_be_visible()
        assert "11/10" not in b.locator("body").inner_text()
        card.tap()
        expect(b.get_by_test_id("starfall-team-1")).to_contain_text("我方 · 赤曜 1 人")
        b.get_by_test_id("starfall-team-0").tap()
        expect(a.get_by_test_id("starfall-fill")).to_contain_text("补到 12 对 12")
        expect(b.get_by_test_id("starfall-team-0")).to_contain_text("我方 · 苍蓝 12 人")
        b.get_by_test_id("starfall-team-1").tap()
        expect(a.get_by_test_id("starfall-fill")).to_contain_text("新增 10 名")
        expect(a.get_by_text("等待准备", exact=True)).to_be_visible()
        b.get_by_text("准 备", exact=True).tap()
        a.get_by_text("开始游戏", exact=True).click()
        for player, side in ((host, 0), (guest, 1)):
            game = player.message("game_start")["game"]
            assert [p["team"] for p in game["roster"]].count(0) == 11
            assert len(game["roster"]) == 12 and game["you"] == player.uid
            assert next(p["team"] for p in game["roster"] if p["id"] == player.uid) == side
            expect(player.page.get_by_test_id("starfall-field")).to_be_visible()
        assert not errors, errors
        browser.close()
