"""Run with python test/run_e2e_isolated.py e2e_fish_dash."""

import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import BASE, Player


def swimmer(message, uid):
    return next(p for p in message["game"]["players"] if p["id"] == uid)


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"))
        host = Player(browser, errors, 320, 568, touch=True)
        guest = Player(browser, errors, 1180, 820)
        phone, desktop = host.page, guest.page
        card = phone.get_by_test_id("game-card-fish")
        if not card.is_visible():
            phone.get_by_role("button", name="各玩各的", exact=True).click()
        card.click()
        phone.get_by_text("创建房间", exact=True).click()
        expect(phone.get_by_text("房间号", exact=True)).to_be_visible()
        code = urlsplit(phone.url).path.rsplit("/", 1)[-1]
        desktop.goto(f"{BASE}/room/{code}")
        for page in (phone, desktop):
            page.get_by_test_id("guide-skip").click()
        desktop.get_by_text("准 备", exact=True).click()
        phone.get_by_text("开始游戏", exact=True).click()
        host.message("game_start")
        guest.message("game_start")
        for page in (phone, desktop):
            expect(page.get_by_test_id("guide-skip")).to_be_hidden()

        phone.bring_to_front()
        button = phone.get_by_test_id("fish-dash")
        expect(button).to_be_in_viewport(ratio=1)
        assert button.bounding_box()["height"] >= 44
        button.tap()
        mobile_dash = host.message("fish_state", lambda msg: swimmer(msg, host.uid)["dash"])
        expect(button).to_have_attribute("aria-disabled", "true")
        first_frame = mobile_dash["game"]["frame"]
        peer_dash = guest.message("fish_state", lambda msg: msg["game"]["frame"] == first_frame)
        assert swimmer(mobile_dash, host.uid)["dash"] == swimmer(peer_dash, host.uid)["dash"]
        expect(button).to_contain_text("冷却")

        desktop.bring_to_front()
        desktop.keyboard.down("ArrowUp")
        desktop.keyboard.press("Shift")
        keyboard_dash = guest.message("fish_state", lambda msg: swimmer(msg, guest.uid)["dash"])
        desktop.keyboard.up("ArrowUp")
        assert swimmer(keyboard_dash, guest.uid)["dash"][:2] == [0, -1]
        expect(desktop.get_by_test_id("fish-dash")).to_be_enabled(timeout=4500)

        phone.bring_to_front()
        expect(button).to_be_enabled()
        sea = phone.get_by_test_id("fish-sea").bounding_box()
        action = button.bounding_box()
        x, y = sea["x"] + sea["width"] / 2, sea["y"] + sea["height"] / 2
        cdp = phone.context.new_cdp_session(phone)

        def touch(kind, *points):
            cdp.send("Input.dispatchTouchEvent", {"type": kind, "touchPoints": [
                {"id": i, "x": px, "y": py} for i, (px, py) in enumerate(points)]})

        offset = len(host.frames)
        touch("touchStart", (x, y))
        touch("touchMove", (x, y + 40))
        phone.wait_for_timeout(100)
        touch("touchStart", (x, y + 40), (action["x"] + action["width"] / 2, action["y"] + 22))
        touch("touchEnd", (x, y + 40))
        touch("touchEnd")
        moving_dash = host.message("fish_state", lambda msg: swimmer(msg, host.uid)["dash"], offset=offset)
        assert swimmer(moving_dash, host.uid)["dash"][:2] == [0, 1]
        assert not errors, errors
        browser.close()
    print("潮汐鱼群冲刺回归通过：320px 单触及双触方向、方向键 + Shift、双端一致、冷却后恢复按键")


if __name__ == "__main__":
    main()
