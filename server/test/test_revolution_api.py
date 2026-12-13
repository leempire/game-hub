"""数衍通过真实 HTTP 登录账号，覆盖并发结算、版本检查、备份和只读榜单。"""
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal as D

import pytest

from app import database
from app.game import revolution as game
from app.routers import revolution as api
from test_ws_uttt import client, user

PATH = "/api/revolution"
POST = PATH + "/actions"


@pytest.fixture
def accounts(client, monkeypatch):
    a = user(client, "evo_alice")
    b = user(client, "evo_bill")
    clock = [1_800_000_000]
    monkeypatch.setattr(api, "time", lambda: clock[0])
    return a, b, clock


def test_integrity_and_offline_granted_once(client, accounts):
    (_, _, headers), (_, _, other), clock = accounts
    assert client.get(PATH).status_code == 401
    assert client.get(PATH+"/rank").status_code == 401
    start = client.get(PATH, headers=headers).json()
    assert start["revision"] == 0 and not start["cards"][0]["offers"][0]["enabled"]
    assert client.get(PATH+"?panel=other", headers=headers).status_code == 422
    assert client.get(PATH+"?batch=999", headers=headers).status_code == 422
    cmd = dict(action="compile:0", operation_id="compile-first", revision=0)
    assert client.post(POST, headers=headers, json=cmd).status_code == 409
    clock[0] += 1
    for invalid in (dict(revision=True), dict(user_id=2), dict(now=0), dict(confirm=1),
                    dict(action="compile:-1"), dict(action="."), dict(operation_id="")):
        assert client.post(POST, headers=headers, json={**cmd, **invalid}).status_code == 422
    for illegal in ("compile:1", "tech:0", "clone:0", "unlock:2", "restart"):
        assert client.post(POST, headers=headers, json={**cmd, "action": illegal}).status_code == 409
    first = client.post(POST, headers=headers, json=cmd).json()
    assert first["revision"] == 1 and first["cards"][0]["value"] == "1"
    assert first["resources"][0]["rate"] == "+1/秒"
    assert client.post(POST, headers=headers, json=cmd).json() == first
    assert client.post(POST, headers=headers, json={**cmd, "action": "backup"}).status_code == 409
    assert client.post(POST, headers=headers, json={**cmd, "operation_id": "stale-other"}).status_code == 409
    assert client.get(PATH, headers=other).json()["cards"][0]["value"] == "0"
    clock[0] += 4 * game.OFFLINE_CAP
    later = client.get(PATH, headers=headers).json()
    assert later["offline"] == dict(seconds=86400, capped=True,
                                     gains=[dict(name="编码", value="86400"), dict(name="算力", value="86400")])
    refreshed = client.get(PATH, headers=headers).json()
    assert refreshed["offline"] is None and refreshed["resources"][0]["value"] == "86400"
    clock[0] -= 90
    assert client.get(PATH, headers=headers).json()["resources"] == refreshed["resources"]


def test_backup_and_restore_current_user_only(client, accounts):
    (_, _, headers), (_, _, other), clock = accounts

    def command(action, rev, who=headers, confirm=True):
        return client.post(POST, headers=who, json=dict(action=action, revision=rev, confirm=confirm,
                                                       operation_id=f"submit-operation-{rev}"))

    client.get(PATH, headers=headers)
    assert command("restore", 0).status_code == 409
    assert command("backup", 0, confirm=False).status_code == 409
    clock[0] += 1
    assert command("compile:0", 0).json()["cards"][0]["value"] == "1"
    saved_at = clock[0]
    assert command("backup", 1).json()["backup_at"] == saved_at
    assert command("restore", 0, other).status_code == 409
    clock[0] += 15
    assert command("compile:0", 2).json()["cards"][0]["value"] == "2"
    clock[0] += 100
    assert command("restore", 3, confirm=False).status_code == 409
    restored = command("restore", 3).json()
    assert restored["cards"][0]["value"] == "1" and restored["backup_at"] == saved_at
    assert restored["resources"][0]["value"] == "115"
    assert restored["revision"] == 4
    assert command("restore", 3).json() == restored


def test_simultaneous_http_retries_do_not_duplicate(client, accounts):
    (uid, _, headers), _, clock = accounts
    client.get(PATH, headers=headers)
    clock[0] += 1
    command = api.Action(action="compile:0", revision=0, operation_id="same-request")
    with ThreadPoolExecutor(max_workers=6) as pool:
        responses = list(pool.map(lambda _: api.transact(uid, "items", "one", command), range(10)))
    assert all(r["revision"] == 1 and r["cards"][0]["value"] == "1" for r in responses)
    clock[0] += 800
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda _: api.transact(uid, "items", "one"), range(6)))
    assert all(r["resources"][0]["value"] == "800" for r in responses)
    assert sum(r["offline"] is not None for r in responses) == 1


def test_ranking_large_numbers_ties_and_no_private_fields(client, accounts):
    (uid, _, headers), (peer, _, _), clock = accounts
    assert client.get(PATH+"/rank", headers=headers).json()["items"] == []
    conn = database.get_conn()
    try:
        for owner, value in ((uid, "1.123456789011e555"), (peer, "1.123456789012e555")):
            gs = game.new_save()
            gs["amounts"]["item0"] = D(value)
            api._save(conn, owner, gs, clock[0], 1, None, None)
        conn.commit()
        rows = client.get(PATH+"/rank", headers=headers).json()["items"]
        assert [p["me"] for p in rows] == [False, True]
        assert set(rows[0]) == {"name", "tier", "title", "count", "me", "place"}
        gs = game.new_save()
        gs["items"] = 3
        gs["amounts"].update(item1=D(1), item2=D(0))
        api._save(conn, uid, gs, clock[0], 2, None, None)
        conn.commit()
        winner = client.get(PATH+"/rank", headers=headers).json()["items"][0]
        assert winner["me"] and winner["title"] == "字节" and winner["tier"] == 2
        conn.execute("DELETE FROM users WHERE id=?", (peer,))
        conn.commit()
        assert not conn.execute("SELECT 1 FROM revolution_saves WHERE user_id=?", (peer,)).fetchone()
    finally:
        conn.close()


def test_quote_is_read_only_and_confirm_spends_exact_number_once(client, accounts):
    (uid, _, headers), (_, _, other), clock = accounts
    url = PATH + "/quote?panel=items&action=compile:0"
    assert client.get(url+"&step=0").status_code == 401
    start = client.get(PATH, headers=headers).json()
    assert start["resources"][0]["compact"] == "10"
    empty = client.get(url+"&step=0", headers=headers).json()
    assert not empty["enabled"] and empty["costs"][1]["short"]
    assert empty["costs"][1]["missing"] == "1"
    excess = client.get(url+"&count=2", headers=headers).json()
    assert excess["excess"] and all(row["need"] == "—" and "missing" not in row for row in excess["costs"])
    assert client.get(url+"&step=500", headers=other).json() == dict(empty, position=500)
    cmd = dict(action="compile:0", operation_id="buy-first", revision=0)
    clock[0] += 1
    assert client.post(POST, headers=headers, json=cmd).status_code == 200
    clock[0] += 1000
    preview = client.get(url+"&step=375", headers=headers).json()
    assert preview["count"] == "37" and preview["maximum"] == "100"
    assert preview["revision"] == 1 and preview["position"] == 375
    assert preview["costs"][0]["need"] == "370" and preview["costs"][0]["have"] == "1000"
    conn = database.get_conn()
    try:
        assert api._read(conn, uid)["saved_at"] == clock[0] - 1000
        assert conn.execute("SELECT COUNT(*) FROM revolution_saves").fetchone()[0] == 1
    finally:
        conn.close()
    clock[0] += 200
    cmd.update(operation_id="buy-quantity", count=preview["count"], revision=preview["revision"])
    first = client.post(POST, headers=headers, json=cmd).json()
    assert first["cards"][0]["value"] == "38"
    assert first["resources"][0]["value"] == "830" and first["offline"]["seconds"] == 1200
    assert client.post(POST, headers=headers, json=cmd).json() == dict(first, offline=None)
    cmd.update(count="38")
    assert client.post(POST, headers=headers, json=cmd).status_code == 409
    cmd.update(operation_id="new-at-stale-revision")
    assert client.post(POST, headers=headers, json=cmd).status_code == 409


def test_quote_and_exact_purchase_bounds(client, accounts):
    (_, _, headers), _, clock = accounts
    url = PATH + "/quote?panel=items&action=compile:0"
    client.get(PATH, headers=headers)
    for suffix in ("", "&step=-1", "&step=1001", "&step=1.1", "&count=-1", "&count=1&step=1",
                   "&count=Inf", "&count=0", "&count=1e1000000", "&count=1e-2"):
        assert client.get(url+suffix, headers=headers).status_code == 422
    for panel in ("bad", "thunder"):
        assert client.get(url.replace("items", panel)+"&count=1", headers=headers).status_code == 422
    cmd = dict(action="compile:0", operation_id="exact-quantity", revision=0)
    clock[0] += 1
    for wrong in (True, 1, "0", "100", "1e73333", "8"*48, "1 / 2"):
        assert client.post(POST, headers=headers, json=dict(cmd, count=wrong)).status_code in (409, 422)
    cmd.update(count="1")
    assert client.post(POST+"?batch=max", headers=headers, json=cmd).status_code == 422
    assert client.post(POST, headers=headers, json=dict(cmd, action="backup", confirm=True)).status_code == 422
    assert client.get(PATH, headers=headers).json()["revision"] == 0
    assert client.post(POST, headers=headers, json=cmd).status_code == 200
