"""Verify stable numeric layout, preview and confirmation with a disposable account."""
import json
import os
from pathlib import Path
import sqlite3
from time import time

from playwright.sync_api import expect, sync_playwright

import e2e_revolution as lab
from e2e_gold_miner_smoke import Player, OUTPUT

DB = None


def set_stock(uid, **amounts):
    assert DB and Path(DB).parent.name.startswith("gamehub-release-e2e-")
    with sqlite3.connect(DB) as db:
        raw, = db.execute("SELECT state FROM revolution_saves WHERE user_id=?", (uid,)).fetchone()
        state = json.loads(raw)
        state["amounts"].update(amounts)
        db.execute("UPDATE revolution_saves SET state=?,saved_at=? WHERE user_id=?",
                   (json.dumps(state), int(time()), uid))


def positions(page):
    return page.evaluate("""() => Array.from(document.querySelectorAll(
      '[data-testid="evo-resources"],[data-testid^="evo-tab-"],[data-testid="evo-overview"],' +
      '[data-testid^="evo-unit-"],[data-testid^="evo-action-"],[data-testid^="evo-cost-"],' +
      '[data-testid="evo-order"],[data-testid="evo-confirm"],[data-testid="evo-slider"]'
    )).map(e => {
      const r = e.getBoundingClientRect();
      return [e.dataset.testid, r.x, r.y, r.width, r.height]
    })""")


def no_overflow(page):
    bad = page.evaluate("""() => Array.from(document.querySelectorAll(
      '[data-testid="evo-screen"] div, [data-testid="evo-dialog"] div:not([aria-hidden])'
    )).filter(e => e.childElementCount === 0 && e.innerText && e.clientWidth > 0 &&
      e.scrollWidth > e.clientWidth + 1).map(e => [e.dataset.testid, e.innerText, e.clientWidth, e.scrollWidth])""")
    assert not bad, bad[:8]


def drag(page, slider, start, end):
    box = slider.bounding_box()
    cdp = page.context.new_cdp_session(page)
    try:
        y = box["y"] + box["height"] / 2
        for i in range(17):
            x = box["x"] + box["width"] * (start+(end-start)*i/16)
            cdp.send("Input.dispatchTouchEvent", {"type": "touchStart" if not i else "touchMove",
                                                  "touchPoints": [{"x": x, "y": y}]})
        cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    finally:
        cdp.detach()


def main():
    assert os.environ.get("GAMEHUB_TEST_API") and DB
    OUTPUT.mkdir(parents=True, exist_ok=True)
    errors, posts = [], []
    lab.DB = DB
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        user = Player(browser, errors, 320, 568, touch=True)
        page = user.page
        page.on("request", lambda req: posts.append(req.post_data_json)
                if req.method == "POST" and "/api/revolution/actions" in req.url else None)

        def item(key):
            return page.get_by_test_id("evo-" + key)

        def tap(key):
            item(key).tap()

        def snap(w, h, name):
            lab.screenshot(page, w, h, name)
            no_overflow(page)
            tabs = positions(page)
            assert len({r[2] for r in tabs if r[0].startswith("evo-tab-")}) == 1
            if item("order").is_visible():
                for key in ("confirm", "dialog-close", "slider"):
                    box = item(key).bounding_box()
                    assert box["height"] >= 44 and 0 <= box["y"] <= h - box["height"], (key, box)
                assert item("count").evaluate("e => e.scrollWidth <= e.clientWidth+1")

        try:
            page.get_by_test_id("game-card-revolution").tap()
            expect(item("unit-item0")).to_be_visible()
            tap("action-run:0")
            expect(item("confirm")).to_contain_text("资源不足")
            expect(item("confirm")).to_be_disabled()
            expect(item("missing-0")).to_have_text("66")
            expect(item("slider")).to_be_disabled()
            snap(320, 568, "shortfall")
            # 数值从缺 66 经缺 1 到刚好足量，再变回不足。图标和提交状态都改变，
            # 但用量表、滑条和确认按钮位置必须保持原样。
            for width, height in ((320, 568), (568, 320), (390, 844)):
                page.set_viewport_size(dict(width=width, height=height))
                expect(item("missing-0")).to_have_text("66")
                page.evaluate("() => document.fonts.ready")
                page.wait_for_timeout(180)
                def measure_order():
                    return {k: item(k).bounding_box() for k in
                            ("order", "costs", "cost-0", "need-0", "have-0", "missing-0",
                             "slider", "confirm", "dialog-close")}
                baseline = measure_order()
                for stock, left in (("65", "1"), ("66", "—"), ("0", "66")):
                    set_stock(user.uid, item0=stock)
                    expect(item("have-0")).to_have_text(stock)
                    expect(item("missing-0")).to_have_text(left)
                    if stock == "66":
                        expect(item("confirm")).to_be_enabled()
                    else:
                        expect(item("confirm")).to_be_disabled()
                    current = measure_order()
                    assert current == baseline, (width, stock, {
                        key: [box, current[key]] for key, box in baseline.items() if box != current[key]})
                    no_overflow(page)
            page.set_viewport_size(dict(width=320, height=568))
            page.go_back()
            expect(item("dialog")).to_have_count(0)
            expect(item('unit-item0')).to_be_visible()
            assert not posts
            lab.advance_fixture(user.uid, late=True)
            set_stock(user.uid, bits="9", item21="9", item20="1e35", power="9", silicon="9", code="9")
            page.reload()
            expect(item("value-item21")).to_have_text("9")
            expect(item("unit-item21")).to_be_visible()
            first = positions(page)
            for value, display in (("999.999", "999.999"), ("999999.99", "999999.99"),
                                   ("1000000", "1e6"), ("9.87654e198", "9.876e198")):
                set_stock(user.uid, bits=value, power=value, item21=value, silicon=value, code=value)
                expect(item("value-item21")).to_have_text(display)
                assert positions(page) == first, value
                no_overflow(page)
            snap(320, 568, "stable")
            for panel, unit in (("thunder", "chaos"), ("dirt", "dirt10"), ("wisdom", "thinking"), ("dark", "explode")):
                tap("tab-" + panel)
                expect(item("unit-" + unit)).to_be_visible()
                no_overflow(page)
            tap("tab-items")
            expect(item("unit-item21")).to_be_visible()
            set_stock(user.uid, item20="1e35", item21="0")
            expect(item("value-item21")).to_have_text("0")
            tap("action-compile:21")
            expect(item("confirm")).to_be_enabled()
            expect(item("count")).to_have_value("1")
            modal = positions(page)
            slider = item("slider")
            slider.press("Home")
            slider.press("ArrowRight")
            expect(slider).to_have_value("1")
            expect(item("share")).to_have_text("0.1%")
            expect(item("confirm")).to_be_enabled()
            assert positions(page) == modal
            drag(page, slider, 0.1, 0.74)
            assert 700 < int(slider.input_value()) < 800
            expect(item("confirm")).to_be_enabled()
            snap(390, 844, "slider")
            snap(320, 568, "slider-small")
            for w, h in ((568, 320), (844, 390), (1180, 808)):
                snap(w, h, "slider-" + str(w))
            page.set_viewport_size(dict(width=390, height=844))
            slider.tap(position={"x": 95, "y": 20})
            assert 220 < int(slider.input_value()) < 330
            for preset, value in (("p10", 100), ("p25", 250), ("p50", 500), ("max", 1000), ("one", 0)):
                tap("batch-"+preset)
                expect(slider).to_have_value(str(value))
                expect(item("confirm")).to_be_enabled()
            item("count").fill("0")
            expect(item("confirm")).to_be_disabled()
            item("count").fill("9"*39)
            expect(item("confirm")).to_contain_text("超出可用次数")
            expect(item("missing-0")).to_have_text("—")
            item("count").fill("99")
            expect(item("confirm")).to_be_enabled()
            tap("more")
            expect(item("count")).to_have_value("100")
            tap("less")
            expect(item("count")).to_have_value("99")
            item("count").fill("123456789")
            item("count").fill("37")
            expect(item("confirm")).to_be_enabled()
            expect(item("need-1")).to_have_text("37")
            assert not posts
            tap("confirm")
            expect(item("value-item21")).to_have_text("37")
            assert len(posts) == 1 and posts[0]["count"] == "37"
            tap("action-compile:0")
            tap("batch-max")
            expect(item("confirm")).to_be_enabled()
            snap(320, 568, "huge")
            tap("dialog-close")
            tap("tab-dirt")
            tap("action-process:0")
            expect(item("order")).to_contain_text("消耗全部")
            snap(320, 568, "process")
            tap("dialog-close")
            assert len(posts) == 1 and not errors, (posts, errors)
            print("Fixed layout through digit changes, scrolling, keyboard, drag, custom and exact purchase passed.")
        except Exception:
            page.screenshot(path=OUTPUT/"evo-order-failed.png")
            print(page.locator("body").inner_text()[-350:], errors)
            raise
        finally:
            browser.close()
