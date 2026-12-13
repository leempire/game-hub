"""用键盘和工坊从零完成一季并回到原房，实际经过数分钟，不改服务器时钟或产量。"""

from time import monotonic
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import Player, OUTPUT


def main():
    assert os.environ.get("GAMEHUB_TEST_API")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"),
            args=["--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader"],
        )
        player = Player(browser, errors, 812, 390, nickname="晨光")
        page = player.page
        page.set_default_timeout(24000)
        page.evaluate(
            "localStorage.setItem('harvest.options.v1',JSON.stringify({sound:false,quality:'low'}))"
        )
        item = page.get_by_test_id
        page.get_by_test_id("home-search").fill("fsyy")
        item("game-card-harvest").click()
        page.get_by_text("创建房间", exact=True).click()
        item("guide-skip").click()
        room = urlsplit(page.url).path
        item("room-settings-row").click()
        item("room-settings-season-short").click()
        item("room-settings-close").click()
        with page.expect_response(lambda r: urlsplit(r.url).path == "/api/harvest") as reply:
            page.get_by_text("开始游戏", exact=True).click()
        catalog = reply.value.json()
        expect(item("harvest-play")).to_be_visible(timeout=42000)
        # 先收南田，再沿石桥东走到紫穗的朝阳坡，在南北两侧依次往返。
        # 给慢帧和转向惯性留足距离，避免擦过溪边的树干。
        route = [("w", 57), ("d", 166), ("s", 142)]
        rows = [("a", 81), ("s", 163), ("d", 180), ("s", 184), ("a", 81), ("s", 208), ("d", 180), ("w", 141)]
        route += rows * 50
        sign = {"w": -1, "s": 1, "a": -1, "d": 1}

        def snapshot():
            return next(
                m["game"] for m in reversed(player.frames) if m["type"] in ("harvest_state", "game_over")
            )

        def available(p):
            choices = []
            for i, t in enumerate(catalog["upgrades"]):
                level = p["levels"][i]
                if level < len(t["prices"]) and t["prices"][level] <= p["coins"]:
                    choices.append((t["prices"][level], i))
            return sorted(choices)

        deadline = monotonic() + 570
        player.message("harvest_state", lambda m: m["game"]["frame"] > 0)
        page.keyboard.press("t")
        item("harvest-licenses").click()
        expect(item("harvest-rank")).to_contain_text("学徒")
        expect(item("harvest-stars")).to_contain_text("0 / 3")
        item("harvest-job-2").click()
        expect(item("harvest-assign")).to_be_disabled()
        item("harvest-job-0").click()
        item("harvest-assign").click()
        expect(item("harvest-rank")).to_contain_text("领机手")
        item("harvest-job-1").click()
        expect(item("harvest-assign")).to_be_disabled()
        expect(item("harvest-assign")).to_contain_text("秒")
        item("harvest-close").click()
        previous = 0
        learned = False
        held = ""
        i = 0
        while monotonic() < deadline:
            msg = snapshot()
            if msg["finished"]:
                break
            p = msg["players"][0]
            if msg["mills"] != previous:
                previous = msg["mills"]
                print(
                    "mill",
                    previous,
                    "elapsed",
                    msg["frame"] / 20,
                    "stock",
                    msg["stock"],
                    "levels",
                    p["levels"],
                    flush=True,
                )
                page.screenshot(path=OUTPUT / f"harvest-mill-{previous}.png")
            if p["papers"] and not learned:
                if held:
                    page.keyboard.up(held)
                    held = ""
                page.keyboard.press("t")
                item("harvest-branch-1").click()
                item("harvest-research-0").click()
                player.message(
                    "harvest_state",
                    lambda m: m.get("action") == "research" and m["game"]["players"][0]["tech"] == [0, 1, 0],
                )
                item("harvest-close").click()
                learned = True
            choices = available(p)
            if choices and msg["stock"] < msg["targets"][-1] * 0.85:
                if held:
                    page.keyboard.up(held)
                    held = ""
                page.keyboard.press("b")
                for _ in range(5):
                    state = snapshot()
                    if state["finished"]:
                        break
                    choices = available(state["players"][0])
                    if not choices:
                        break
                    _, which = choices[0]
                    button = item("harvest-buy-" + str(which))
                    button.click()
                    player.message(
                        "harvest_state",
                        lambda m: (
                            m.get("action") == "buy"
                            and m["game"]["players"][0]["levels"][which]
                            > state["players"][0]["levels"][which]
                        ),
                    )
                if snapshot()["finished"]:
                    break
                item("harvest-close").click()
            key, goal = route[i]
            if sign[key] * (p["x" if key in ("a", "d") else "z"] - goal) >= 0:
                i += 1
                key, goal = route[i]
            # 低帧率下两次采样可能跨过整段地头。参照已下发的田界修正，
            # 再转入下一排，避免脚本一直把车开向路边的树。
            plot = catalog["fields"][4]
            x0, z0 = plot["x"], plot["z"]
            x1 = x0 + plot["cols"] * catalog["cell"]
            z1 = z0 + plot["rows"] * catalog["cell"]
            if i >= 2 and key in ("w", "s"):
                if p["x"] > x1 - 4:
                    key = "a"
                elif p["x"] < x0 + 4:
                    key = "d"
            elif i >= 3:
                if p["z"] > z1 - 3:
                    key = "w"
                elif p["z"] < z0 + 3:
                    key = "s"
            if key != held:
                if held:
                    page.keyboard.up(held)
                held = key
                page.keyboard.down(key)
            if p["ready"] <= msg["frame"]:
                page.keyboard.press("Space")
            page.wait_for_timeout(106)
        if held:
            page.keyboard.up(held)
        final = snapshot()
        print("finish", final["frame"] / 20, final["stock"], final["players"][0]["levels"], "turns", i)
        assert learned and final["players"][0]["tech"] == [0, 1, 0]
        assert final["finished"] and final["reason"] == "restored" and final["mills"] == 5
        expect(item("game-result")).to_contain_text("五座磨坊全部复工")
        gain = final["players"][0]["career"]["gain"]
        assert 3 <= gain <= 4
        expect(item("harvest-earned-0")).to_contain_text(f"穗星 +{gain}")
        expect(item("harvest-earned-0")).to_contain_text("熟手")
        page.screenshot(path=OUTPUT / "harvest-success.png")
        item("game-result-room").click()
        expect(page.get_by_text("开始游戏", exact=True)).to_be_visible()
        assert urlsplit(page.url).path == room
        page.get_by_text("开始游戏", exact=True).click()
        expect(item("harvest-play")).to_be_visible(timeout=36000)
        current = [m["game"] for m in player.frames if m.get("type") == "game_start"][-1]
        assert current["stock"] == 0 and current["seed"] != final["seed"] and current["cuts"] == []
        assert current["order"]["batch"] == 0
        assert current["players"][0]["tech"] == [0, 0, 0] and current["players"][0]["papers"] == 0
        badge = current["players"][0]["career"]
        assert badge["stars"] == gain and badge["job"] == -1 and badge["revision"] == 0
        item("harvest-lab").click()
        item("harvest-licenses").click()
        expect(item("harvest-stars")).to_contain_text(f"{gain} / 8")
        item("harvest-job-2").click()
        expect(item("harvest-assign")).to_be_enabled()
        item("harvest-assign").click()
        expect(item("harvest-rank")).to_contain_text("熟手 · 经纪人")
        page.screenshot(path=OUTPUT / "harvest-license.png")
        assert not errors, errors
        browser.close()
        print("harvest full solo season and fresh season passed")


if __name__ == "__main__":
    main()
