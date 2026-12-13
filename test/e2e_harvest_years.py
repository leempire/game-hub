"""真实三年联营的端到端回归。按下真实控件、观察房间消息，不修改存档和时钟。"""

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
        player = Player(browser, errors, 844, 390, nickname="晨光")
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
        item("room-settings-season-years").click()
        item("room-settings-close").click()
        with page.expect_response(lambda r: urlsplit(r.url).path == "/api/harvest") as reply:
            page.get_by_text("开始游戏", exact=True).click()
        catalog = reply.value.json()
        expect(item("harvest-play")).to_be_visible(timeout=42000)

        def key(k):
            return item("harvest-" + k)

        def frame():
            return next(
                m["game"] for m in reversed(player.frames) if m["type"] in ("harvest_state", "game_over")
            )

        def click(k, action):
            n = len(player.frames)
            key(k).click()
            return player.message("harvest_state", lambda m: m.get("action") == action, offset=n, timeout=24)[
                "game"
            ]

        def snapshot(k):
            page.screenshot(path=OUTPUT / ("harvest-years-" + k + ".png"))

        def boxes():
            return [key(k).bounding_box() for k in ("mills", "cash", "lab", "wind")]

        def best(p):
            return (
                min(
                    (t["prices"][p["levels"][i]], i)
                    for i, t in enumerate(catalog["upgrades"])
                    if p["levels"][i] < len(t["prices"])
                )
                if any(p["levels"][i] < len(t["prices"]) for i, t in enumerate(catalog["upgrades"]))
                else (float("inf"), -1)
            )

        player.message("harvest_state", lambda m: m["game"]["frame"] > 0)
        first = frame()
        assert first["mode"] == "years" and first["years"]["index"] == 0
        ui = boxes()
        page.keyboard.down("w")
        page.keyboard.press("Space")
        player.message("harvest_state", lambda m: m["game"]["pilot_ready"], timeout=42)
        page.keyboard.up("w")
        key("map").click()
        key("field-0").click()
        expect(key("prime")).to_contain_text("丰产")
        click("work", "work")
        expect(key("guide-status")).to_contain_text("自动")
        tech_plan = [0, 1, 2, 0, 1, 0, 0, 1]
        seal_plan = [0, 1, 2, 1, 0, 2, 1]
        deadline = monotonic() + 670
        years, stamp, prior = set(), False, -1
        while monotonic() < deadline:
            m = frame()
            if m["finished"]:
                break
            y = m["years"]["index"]
            p = m["players"][0]
            if y not in years:
                years.add(y)
                expect(key("mills")).to_contain_text("第" + str(y + 1) + "年")
                assert ui == boxes()
                print("year", y + 1, m["frame"] / 20, m["stock"], p["seals"], flush=True)
                snapshot(str(y + 1))
                if y:
                    assert m["years"]["base"] > prior and m["years"]["marks"][-1] <= m["frame"]
                    prior = m["years"]["base"]
                key("mills").click()
                expect(key("year-info")).to_contain_text(catalog["years"]["stages"][y]["name"])
                snapshot("team-" + str(y + 1))
                key("close").click()
            if p["ready"] <= m["frame"]:
                page.keyboard.press("Space")
            missing = p["navigator"] < len(catalog["pilot"]["stages"]) - 1
            navcost = catalog["pilot"]["stages"][p["navigator"] + 1]["price"] if missing else float("inf")
            if not p["pilot"] or (p["coins"] >= navcost and navcost <= best(p)[0] * 2):
                key("map").click()
                if p["coins"] >= navcost:
                    p = click("tune", "navigator")["players"][0]
                if p["navigator"] >= catalog["pilot"]["follow"] and not (p["pilot"] or {}).get("follow"):
                    click("dispatch", "dispatch")
                elif not p["pilot"]:
                    click("work", "work")
                else:
                    key("close").click()
                continue
            seals = p["extra_seals"]
            costs = catalog["years"]["costs"]
            can_buy = seals < len(costs) and p["coins"] >= costs[seals]
            if p["available"] or can_buy:
                key("lab").click()
                for name in ("year-legacy", "year-tech"):
                    assert key(name).bounding_box()["height"] >= 44
                key("year-legacy").click()
                if can_buy:
                    p = click("seal-buy", "seal")["players"][0]
                if not stamp:
                    stamp = True
                    snapshot("seal")
                before = sum(p["seals"])
                q = click("invest-" + str(seal_plan[before]), "invest")["players"][0]
                assert sum(q["seals"]) == before + 1 and q["available"] < p["available"]
                key("close").click()
                continue
            if p["papers"]:
                branch = tech_plan[sum(p["tech"])]
                level = p["tech"][branch]
                if p["coins"] >= catalog["research"]["costs"][level]:
                    key("lab").click()
                    key("branch-" + str(branch)).click()
                    click("research-" + str(level), "research")
                    key("close").click()
                    continue
            if best(p)[0] <= p["coins"]:
                key("cash").click()
                for _ in range(8):
                    price, device = best(p)
                    if price > p["coins"]:
                        break
                    p = click("buy-" + str(device), "buy")["players"][0]
                key("close").click()
            page.wait_for_timeout(320)
        done = frame()
        print("end", done["stock"], done["frame"] / 20, done["order"], done["players"][0]["seals"])
        assert years == {0, 1, 2} and stamp and done["finished"] and done["mills"] == 5
        assert done["years"]["remaining"] == 0 and done["stock"] >= done["targets"][-1]
        expect(item("game-result")).to_contain_text("三年丰收")
        snapshot("done")
        item("game-result-room").click()
        expect(page.get_by_text("开始游戏", exact=True)).to_be_visible()
        assert urlsplit(page.url).path == room and not errors, errors
        browser.close()


if __name__ == "__main__":
    main()
