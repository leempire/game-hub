"""Exercise both fruit bell modes through the same room and Web clients."""

import json
import os
from pathlib import Path
import re
from time import monotonic
from urllib.parse import urlsplit
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright


BASE = os.environ.get("GAMEHUB_WEB_URL", "http://localhost:50540").rstrip("/")
OUTPUT = Path(__file__).resolve().parent.parent / "tmp" / "checks"
SETTINGS = '[data-testid="room-settings-row"]:visible'


class Player:
    def __init__(self, browser, errors, *, touch=False):
        context = browser.new_context(
            viewport={"width": 360, "height": 640}, has_touch=touch, reduced_motion="reduce",
        )
        self.page = page = context.new_page()
        self.messages = []
        page.set_default_timeout(15000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("console", lambda message: errors.append(message.text)
                if message.type == "error" and "Unexpected text node" in message.text else None)
        page.on("websocket", self.observe)
        page.goto(BASE, timeout=90000)
        page.get_by_text("注册", exact=True).first.click()
        page.get_by_placeholder("3-20位字母数字下划线").fill("fruit_" + uuid4().hex[:9])
        page.get_by_placeholder("6-32位").fill("isolated-fruit-test")
        page.get_by_placeholder("再次输入密码").fill("isolated-fruit-test")
        with page.expect_response(lambda response: response.request.method == "POST"
                                  and urlsplit(response.url).path == "/api/auth/register") as registration:
            page.get_by_text("注 册", exact=True).click()
        assert registration.value.ok
        self.id = registration.value.json()["user"]["id"]

    def observe(self, socket):
        if urlsplit(socket.url).path.startswith("/ws/room/"):
            socket.on("framereceived", lambda payload: self.messages.append(json.loads(payload)))

    def message(self, kind, predicate=lambda message: True, *, offset=0):
        deadline = monotonic() + 15
        while monotonic() < deadline:
            for message in self.messages[offset:]:
                if message["type"] == kind and predicate(message):
                    return message
            self.page.wait_for_timeout(40)
        raise AssertionError(f"Missing {kind}: {[msg['type'] for msg in self.messages[-8:]]}")

    def open_game(self):
        game = self.page.get_by_test_id("game-card-fruit_bell")
        if not game.is_visible():
            self.page.get_by_role("button", name="多人桌游", exact=True).click()
        game.click()

    def join(self, code):
        self.open_game()
        self.page.get_by_text("加入房间", exact=True).click()
        self.page.get_by_placeholder("输入6位房间号").fill(code)
        self.page.get_by_text("加入", exact=True).click()
        expect(self.page.get_by_text("准 备", exact=True)).to_be_visible()


def set_mode(host, peer, mode, label, *, relaxed=False):
    page = host.page
    page.locator(SETTINGS).click()
    option = page.get_by_test_id(f"room-settings-fruit_bell_mode-{mode}")
    option.click()
    expect(option).to_have_attribute("aria-label", re.compile("当前"))
    if relaxed:
        pace = page.get_by_test_id("room-settings-fruit_bell_pace-relaxed")
        pace.click()
        expect(pace).to_have_attribute("aria-label", re.compile("当前"))
    page.get_by_test_id("room-settings-close").click()
    expect(peer.page.locator(SETTINGS)).to_contain_text(label)


def start(host, peer, mode):
    offsets = (len(host.messages), len(peer.messages))
    peer.page.get_by_text("准 备", exact=True).click()
    host.page.get_by_text("开始游戏", exact=True).click()
    states = [player.message("game_start", lambda msg: msg["game"]["mode"] == mode, offset=offset)["game"]
              for player, offset in zip((host, peer), offsets)]
    assert states[0]["match_id"] == states[1]["match_id"]
    for player in (host, peer):
        expect(player.page.get_by_test_id(f"fruit-bell-board-{mode}")).to_be_visible()
    return states[0]


def expect_simple_score_update(player, ack):
    review = player.message(
        "fruit_bell_state",
        lambda msg: msg["game"]["match_id"] == ack["match_id"]
        and msg["game"]["reveal_id"] == ack["reveal_id"]
        and msg["game"]["phase"] == "review",
    )["game"]
    score = next(row["score"] for row in review["scores"] if row["id"] == player.id)
    delta = "+1" if player.id in review["last_result"]["winners"] else "−1"
    row = player.page.get_by_test_id(f"fruit-bell-score-{player.id}")
    expect(row).to_contain_text(re.compile(rf"{score} 分\s*{re.escape(delta)}"))


def main():
    if not os.environ.get("GAMEHUB_TEST_API"):
        raise SystemExit("Run with test/run_e2e_isolated.py e2e_fruit_bell_smoke")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            headless=True, executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
        )
        errors = []
        host = Player(browser, errors)
        peer = Player(browser, errors, touch=True)
        host.open_game()
        host.page.get_by_text("创建房间", exact=True).click()
        expect(host.page.get_by_text("房间号", exact=True)).to_be_visible()
        room_code = urlsplit(host.page.url).path.rsplit("/", 1)[-1]
        assert re.fullmatch(r"[A-Z0-9]{6}", room_code)
        peer.page.goto(f"{BASE}/fruit-bell/{room_code}")
        expect(peer.page.get_by_text("准 备", exact=True)).to_be_visible()
        expect(host.page.locator(SETTINGS)).to_contain_text("经典版")

        set_mode(host, peer, "simple", "简化版", relaxed=True)
        peer.page.locator(SETTINGS).click()
        expect(peer.page.get_by_test_id("room-settings-fruit_bell_mode-classic")).to_have_count(0)
        peer.page.get_by_test_id("room-settings-close").click()

        simple = start(host, peer, "simple")
        ring = host.page.get_by_test_id("fruit-bell-ring")
        expect(ring).to_be_enabled()
        expect(ring).to_be_in_viewport(ratio=0.99)
        for index in range(4):
            expect(host.page.get_by_test_id(f"fruit-bell-slot-{index}")).to_be_in_viewport(ratio=0.99)
        expect(host.page.get_by_test_id("fruit-bell-flip")).to_have_count(0)
        host.page.screenshot(path=OUTPUT / "fruit-bell-simple-phone.png")
        host.page.keyboard.press("Space")
        ack = host.message("fruit_bell_ack", lambda msg: msg["match_id"] == simple["match_id"])
        assert ack["status"] == "recorded", ack["status"]
        expect_simple_score_update(host, ack)

        peer.page.get_by_test_id("fruit-bell-leave").click()
        peer.page.get_by_test_id("fruit-bell-confirm-leave").click()
        expect(host.page.get_by_test_id("fruit-bell-standings")).to_contain_text("简化版")
        host.page.get_by_test_id("game-result-history").click()
        record = host.page.locator('[data-testid^="history-record-"]').filter(has_text="果篮抢铃")
        expect(record).to_contain_text("简化版")
        record.click()
        expect(host.page.get_by_test_id("fruit-bell-history")).to_contain_text("分")
        host.page.go_back()
        expect(host.page.get_by_text("房间号", exact=True)).to_be_visible()

        peer.join(room_code)
        set_mode(host, peer, "classic", "经典版")
        two_player_classic = start(host, peer, "classic")
        drawer = {host.id: host, peer.id: peer}[two_player_classic["next_flipper"]]
        drawer.page.bring_to_front()
        flip = drawer.page.get_by_test_id("fruit-bell-flip")
        expect(flip).to_be_enabled()
        drawer.page.wait_for_function("""() => {
            const button = document.querySelector('[data-testid="fruit-bell-flip"]');
            if (!button || button.disabled || getComputedStyle(button).visibility !== 'visible') return false;
            button.focus();
            return document.activeElement === button;
        }""", timeout=3000)
        drawer.page.keyboard.press("Space")
        ack = drawer.message("fruit_bell_ack", lambda msg: msg["match_id"] == two_player_classic["match_id"])
        assert ack.get("turn_id") == two_player_classic["turn_id"] and ack["status"] == "applied"
        round_id = two_player_classic["match_id"]
        open_table = drawer.message("fruit_bell_state", lambda msg: msg["game"]["match_id"] == round_id
                                    and msg["game"]["phase"] == "open")["game"]
        assert open_table["last_result"] is None
        review = drawer.page.get_by_test_id("fruit-bell-review-count")
        expect(review).to_have_count(0)
        visible = next(seat["top"] for seat in open_table["seats"] if seat["top"])
        drawer.page.get_by_test_id("fruit-bell-ring").click()
        result = drawer.message("fruit_bell_state", lambda msg: msg["game"]["match_id"] == round_id
                                and msg["game"]["last_result"])["game"]["last_result"]
        assert result["fruit_counts"] == {visible["fruit"]: visible["count"]}
        for player in (host, peer):
            tally = player.page.get_by_test_id("fruit-bell-review-count")
            expect(tally).to_be_in_viewport(ratio=1)
            expect(tally).to_contain_text(str(visible["count"]))
        peer.page.get_by_test_id("fruit-bell-leave").click()
        peer.page.get_by_test_id("fruit-bell-confirm-leave").click()
        host.page.get_by_test_id("fruit-bell-result-room").click()
        peer.join(room_code)
        for index, difficulty in enumerate(("easy", "normal", "hard", "easy"), start=1):
            host.page.get_by_test_id(f"bot-difficulty-{difficulty}").click()
            host.page.get_by_text("添加人机", exact=True).click()
            expect(host.page.locator('[data-testid^="remove-bot-"]')).to_have_count(index)

        classic = start(host, peer, "classic")
        assert classic["match_id"] != simple["match_id"]
        assert len(classic["seats"]) == 6 and sum(seat["dark_count"] for seat in classic["seats"]) == 60
        host_board = host.page.get_by_test_id("fruit-bell-board-classic")
        for seat in classic["seats"]:
            expect(host_board.get_by_test_id(f"fruit-bell-seat-{seat['id']}")).to_be_in_viewport(ratio=0.98)
        expect(host.page.get_by_test_id("fruit-bell-ring")).to_be_in_viewport(ratio=0.99)
        host.page.screenshot(path=OUTPUT / "fruit-bell-classic-phone.png")
        host.page.set_viewport_size({"width": 1280, "height": 900})
        expect(host_board.get_by_test_id(f"fruit-bell-seat-{classic['seats'][-1]['id']}")).to_be_in_viewport(ratio=0.99)
        host.page.screenshot(path=OUTPUT / "fruit-bell-classic-desktop.png")

        drawer = {host.id: host, peer.id: peer}.get(classic["next_flipper"])
        if drawer:
            drawer.page.get_by_test_id("fruit-bell-flip").click()
        host.message("fruit_bell_state", lambda msg: msg["game"]["match_id"] == classic["match_id"]
                     and msg["game"]["reveal_id"] > 0)
        offset = len(peer.messages)
        peer.page.reload(wait_until="domcontentloaded")
        peer.message("sync", lambda msg: (msg.get("game") or {}).get("match_id") == classic["match_id"], offset=offset)
        expect(peer.page.get_by_test_id("fruit-bell-board-classic")).to_be_visible()
        assert not errors, errors
        browser.close()
    print("果篮抢铃双端通过，验证房规切换、重开、6 席牌桌、人机、重连和战绩。")


if __name__ == "__main__":
    main()
