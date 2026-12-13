"""Run with python test/run_e2e_isolated.py e2e_lighthouse_outlook."""

from contextlib import closing
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from time import time

from playwright.sync_api import expect, sync_playwright

from e2e_gold_miner_smoke import BASE, Player

DB = None


def main():
    assert os.environ.get("GAMEHUB_TEST_API") and DB is not None
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
    from app.game import lighthouse

    errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True, executable_path=os.environ.get("GAMEHUB_TEST_CHROMIUM"))
        captain = Player(browser, errors, 320, 568, touch=True)
        now = int(time())
        save = lighthouse.new_save(now)
        save.update(started_at=now - 4 * lighthouse.DAY, lit=True, battery=True, dock=True, salvage_on=True,
                    signal_on=True, completed=3, charts=3, arrival_at=now + 2 * lighthouse.DAY)
        with closing(sqlite3.connect(DB)) as conn, conn:
            conn.execute("INSERT INTO lighthouse_saves(user_id, state) VALUES (?, ?)", (captain.uid, json.dumps(save)))

        page = captain.page
        page.goto(f"{BASE}/lighthouse")
        outlook = page.get_by_test_id("lighthouse-arrival-outlook")
        expect(outlook).to_be_in_viewport(ratio=1)
        expect(outlook).to_have_text("到港预计还缺 3,360 零件 · 2,760 航运券（按一次离线结算）")
        page.get_by_role("tab", name="调度").tap()
        with page.expect_response(lambda response: response.request.method == "POST"
                                  and response.url.endswith("/api/lighthouse/actions")) as response:
            page.get_by_text(re.compile(r"^优先打捞 ·")).tap()
        assert response.value.ok
        page.get_by_role("tab", name="目标").tap()
        expect(outlook).to_have_text("到港预计还缺 2,760 航运券（按一次离线结算）")
        assert not errors, errors
        browser.close()
    print("潮汐灯塔通过：320px 到港补给缺口和离线估算，切换调度后实时刷新")
