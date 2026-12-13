"""A spectator enters an empty-sided lobby and stays for the solo game. Isolated backend."""
import os
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
from e2e_gold_miner_smoke import Player, OUTPUT


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        host = Player(browser, errors, 1080, 800, nickname="破晓")
        guest = Player(browser, errors, 360, 800, touch=True, nickname="星河")
        a, b = host.page, guest.page
        a.get_by_test_id("game-card-starfall").click()
        a.get_by_text("创建房间", exact=True).click()
        expect(a.get_by_test_id("starfall-roster")).to_be_visible()
        code = urlsplit(a.url).path.rsplit("/", 1)[-1]
        a.get_by_test_id("room-settings-row").click()
        a.get_by_test_id("room-settings-battle_mode-conduit").click()
        a.get_by_test_id("room-settings-allow_spectators-on").click()
        host.message("lobby", lambda m: m["room"].get("allow_spectators"))
        a.get_by_test_id("room-settings-close").click()
        b.get_by_text("房间", exact=True).first.tap()
        b.get_by_test_id("watch-room-"+code).tap()
        expect(b.get_by_text("房间等待中，开局后将自动显示公共局面")).to_be_visible()
        a.get_by_text("开始游戏", exact=True).click()
        assert len(host.message("game_start")["game"]["roster"]) == 1
        expect(b.get_by_test_id("watch-starfall-map")).to_be_visible()
        expect(b.get_by_test_id("watch-starfall")).to_contain_text("仅兵线和建筑")
        expect(b.get_by_test_id("watch-starfall")).to_contain_text("即将开启")
        expect(b.get_by_test_id("starfall-stick")).to_have_count(0)
        expect(b.get_by_test_id("starfall-quick")).to_have_count(0)
        b.wait_for_timeout(720)
        OUTPUT.mkdir(exist_ok=True, parents=True)
        b.screenshot(path=OUTPUT / "starfall-public.png")
        b.reload()
        expect(b.get_by_test_id("watch-starfall-map")).to_be_visible()
        b.get_by_test_id("watch-leave").tap()
        expect(b.get_by_test_id("spectator-screen")).not_to_be_visible()
        expect(a.get_by_test_id("starfall-field")).to_be_visible()
        assert not guest.frames and not errors, errors
        browser.close()
