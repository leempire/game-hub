"""Play one mining race through the exported Web client and a temporary backend."""

import json
import os
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright


BASE = os.environ.get("GAMEHUB_WEB_URL", "http://localhost:50540").rstrip("/")
OUTPUT = Path(__file__).resolve().parent.parent / "tmp" / "checks"


class Player:
    def __init__(self, browser, errors, width, height, *, touch=False, nickname=None):
        self.frames = []
        context = browser.new_context(viewport={"width": width, "height": height}, has_touch=touch)
        self.page = page = context.new_page()
        page.set_default_timeout(15_000)
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("websocket", self.observe)
        page.goto(BASE, timeout=90_000)
        page.get_by_text("注册", exact=True).first.click()
        page.get_by_placeholder("3-20位字母数字下划线").fill("miner_" + uuid4().hex[:9])
        page.get_by_placeholder("6-32位").fill("isolated-miner-test")
        page.get_by_placeholder("再次输入密码").fill("isolated-miner-test")
        with page.expect_response(lambda response: response.request.method == "POST"
                                  and urlsplit(response.url).path == "/api/auth/register") as registration:
            page.get_by_text("注 册", exact=True).click()
        assert registration.value.ok
        registered = registration.value.json()
        user = registered["user"]
        self.uid = user["id"]
        self.name = nickname or user["username"]
        if nickname:
            updated = context.request.put(f"{os.environ['GAMEHUB_TEST_API']}/api/auth/me",
                                          headers={"Authorization": f"Bearer {registered['token']}"},
                                          data={"nickname": nickname})
            assert updated.ok, updated.text()

    def observe(self, socket):
        if urlsplit(socket.url).path.startswith("/ws/room/"):
            socket.on("framereceived", lambda payload: self.frames.append(json.loads(payload)))

    def message(self, kind, predicate=lambda _: True, *, offset=0, timeout=15):
        deadline = monotonic() + timeout
        while monotonic() < deadline:
            for message in self.frames[offset:]:
                if message["type"] == kind and predicate(message):
                    return message
            self.page.wait_for_timeout(50)
        raise AssertionError(f"Missing {kind}, recent: {[m['type'] for m in self.frames[-8:]]}")

    def open_lobby(self):
        page = self.page
        card = page.get_by_test_id("game-card-gold_miner")
        if not card.is_visible():
            page.get_by_role("button", name="各玩各的", exact=True).click()
        card.click()
        page.get_by_text("创建房间", exact=True).click()
        expect(page.get_by_text("房间号", exact=True)).to_be_visible()
        return urlsplit(page.url).path.rsplit("/", 1)[-1]


def main():
    if not os.environ.get("GAMEHUB_TEST_API"):
        raise SystemExit("Run with test/run_e2e_isolated.py e2e_gold_miner_smoke")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=True, executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"))
        common = "地下矿井的卷扬机旁正在采矿"
        host = Player(browser, errors, 1180, 820, nickname=common + "阿甲")
        guest = Player(browser, errors, 320, 568, touch=True, nickname=common + "阿乙")
        third = Player(browser, errors, 390, 844, touch=True, nickname=common + "阿丙")
        code = host.open_lobby()
        a, b = host.page, guest.page
        b.goto(f"{BASE}/gold-miner/{code}")
        b.get_by_text("准 备", exact=True).click()
        third.page.goto(f"{BASE}/gold-miner/{code}")
        third.page.get_by_text("准 备", exact=True).click()
        a.get_by_text("开始游戏", exact=True).click()
        first = host.message("game_start")["game"]
        second = guest.message("game_start")["game"]
        third_view = third.message("game_start")["game"]
        assert first["match_id"] == second["match_id"]
        assert first["objects"] == second["objects"] and first["your_seat"] != second["your_seat"]
        assert first["objects"] == third_view["objects"]
        assert first["hooks"] == second["hooks"] == third_view["hooks"]
        assert [hook["pivot"] for hook in first["hooks"]] == [[144, 44], [240, 44], [336, 44]]

        for page, filename in [(a, "gold-miner-wide.png"), (b, "gold-miner-320x568.png")]:
            expect(page.get_by_test_id("gold-miner-board")).to_be_visible()
            expect(page.get_by_test_id("gold-miner-goal")).to_have_count(0)
            expect(page.get_by_test_id("gold-miner-mouse")).to_be_visible()
            expect(page.get_by_test_id("gold-miner-barrel")).to_be_visible()
            expect(page.get_by_test_id("gold-miner-cast")).to_be_in_viewport(ratio=0.95)
            board = page.get_by_test_id("gold-miner-board")
            label_bounds = []
            for seat, player in enumerate((host, guest, third)):
                claw = board.get_by_test_id(f"gold-miner-claw-{seat}")
                label = board.get_by_test_id(f"gold-miner-hook-owner-{seat}")
                expect(claw).to_be_visible()
                expect(label).to_have_text(player.name)
                assert claw.bounding_box()["width"] >= 20
                assert label.evaluate("""node => {
                    const text = document.createRange();
                    text.selectNodeContents(node);
                    return [...text.getClientRects()].every(line => line.bottom <= node.getBoundingClientRect().bottom + 2);
                }"""), f"Clipped hook owner: {player.name}"
                label_bounds.append(label.bounding_box())
            assert max(item["y"] for item in label_bounds) - min(item["y"] for item in label_bounds) < 1
            assert all(left["x"] + left["width"] <= right["x"] for left, right in zip(label_bounds, label_bounds[1:]))
            expect(board.locator("[stroke-dasharray]")).to_have_count(0)
            page.screenshot(path=OUTPUT / filename)
        a.bring_to_front()
        host.message("gold_miner_state", lambda msg: msg["game"]["can_cast"])
        expect(a.get_by_test_id("gold-miner-board").locator("[stroke-dasharray]")).to_have_count(0)
        a.keyboard.press("Space")
        shot = host.message("gold_miner_state", lambda msg: msg.get("action_id"))
        assert shot["game"]["hook"]["phase"] == "extend"
        other_view = guest.message("gold_miner_state", lambda msg: msg["game"]["revision"] == shot["game"]["revision"])
        assert other_view["game"]["hook"]["phase"] == "swing" and "action_id" not in other_view
        assert other_view["game"]["hooks"][first["your_seat"]]["hook"] == shot["game"]["hook"]

        b.bring_to_front()
        b.get_by_test_id("gold-miner-cast").tap()
        guest.message("gold_miner_state", lambda msg: msg.get("action_id"))
        offset = len(guest.frames)
        b.reload()
        guest.message("sync", lambda msg: (msg.get("game") or {}).get("match_id") == first["match_id"], offset=offset)
        expect(b.get_by_test_id("gold-miner-board")).to_be_visible()
        expect(b.get_by_test_id(f"gold-miner-hook-owner-{first['your_seat']}")).to_have_text(host.name)
        b.get_by_test_id("gold-miner-leave").click()
        b.get_by_test_id("gold-miner-leave-confirm").click()
        host.message("gold_miner_state", lambda msg: any(
            row["user_id"] == guest.uid and row["finish_reason"] for row in msg["game"]["standings"]))
        expect(a.get_by_test_id(f"gold-miner-hook-owner-{second['your_seat']}")).to_have_count(0)
        third.page.get_by_test_id("gold-miner-leave").click()
        third.page.get_by_test_id("gold-miner-leave-confirm").click()
        host.message("gold_miner_state", lambda msg: any(
            row["user_id"] == third.uid and row["finish_reason"] for row in msg["game"]["standings"]))

        a.bring_to_front()
        over = host.message("game_over", timeout=150)["game"]
        assert over["reason"] == "ranking" and over["stage"] == 3
        assert next(row for row in over["standings"] if row["user_id"] == host.uid)["rank"] == 1
        a.get_by_test_id("game-result-history").click()
        a.locator('[data-testid^="history-record-"]').filter(has_text="矿脉竞速").first.click()
        expect(a.get_by_test_id("gold-miner-history")).to_be_visible()
        a.screenshot(path=OUTPUT / "gold-miner-history.png")
        a.go_back()
        expect(a.get_by_text("房间号", exact=True)).to_be_visible()
        for tier in ("easy", "hard"):
            a.get_by_test_id(f"bot-difficulty-{tier}").click()
            a.get_by_text("添加人机", exact=True).click()
        a.get_by_text("开始游戏", exact=True).click()
        retry = host.message("game_start", lambda msg: msg["game"]["match_id"] != first["match_id"])["game"]
        assert {row["ai_difficulty"] for row in retry["standings"] if row["is_bot"]} == {"easy", "hard"}
        host.message("gold_miner_state", lambda msg: msg["game"]["match_id"] == retry["match_id"]
                     and any(row["is_bot"] and row["score"] > 0 for row in msg["game"]["standings"]))

        solo = Player(browser, errors, 320, 568, touch=True)
        solo.open_lobby()
        page = solo.page
        page.get_by_text("开始游戏", exact=True).click()
        opening = solo.message("game_start")["game"]
        target = opening["target"]
        goal = page.get_by_test_id("gold-miner-goal")
        layer_score = page.get_by_test_id("gold-miner-stage-score")
        expect(goal).to_be_in_viewport(ratio=1)
        expect(goal).to_have_text(f"还差 {target} 分")
        expect(layer_score).to_have_text(f"本层 0/{target}")
        mining = solo.message("gold_miner_state", lambda msg: msg["game"]["can_cast"])["game"]
        # The first layer has a small nugget right below the pivot in both mirrors.
        # At half a sweep cycle the claw points down again.
        turn = mining["hook"]["started_ms"] + mining["sweep_period_ms"] // 2
        page.wait_for_timeout(turn - mining["elapsed_ms"])
        page.get_by_test_id("gold-miner-cast").tap()
        cargo = solo.message("gold_miner_state", lambda msg: msg["game"]["hook"]["cargo"])["game"]
        value = cargo["hook"]["cargo"]["value"]
        expect(page.get_by_test_id("gold-miner-status")).to_contain_text(f"价值 {value} 分")
        expect(layer_score).to_have_text(f"本层 0/{target}")
        expect(goal).to_have_text(f"还差 {target - value} 分")
        expect(layer_score).to_have_text(f"本层 {value}/{target}")
        print("单人小屏检查通过：钩上矿物先显示价值，归位后更新本层分和目标差额")
        assert not errors, errors
        browser.close()
    print("矿脉竞速通过：短屏、触控、键盘、三人同井、钩爪昵称、刷新保座、自然结算、战绩、人机和续开")


if __name__ == "__main__":
    raise SystemExit(main())
