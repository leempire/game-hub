from uuid import uuid4

import pytest
from starlette.websockets import WebSocketDisconnect

from app import database, persistence, room_manager as rm
from app import ws as transport


CAPABILITY = "fruit_bell,gold_miner,gold_miner_shared"


@pytest.fixture
def client(ws_client, monkeypatch, tmp_path):
    monkeypatch.setattr(database, "_db_path", str(tmp_path / "miner.db"))
    database.init_db(database._db_path)
    monkeypatch.setattr(persistence, "_enabled", False)
    persistence.init()
    monkeypatch.setattr(rm, "_rooms", {})
    monkeypatch.setattr(rm, "_dc_tasks", {})
    monkeypatch.setattr(rm, "_game_end_callback", database.save_game_record)
    monkeypatch.setattr(rm, "_dc_timeout_callback", None)
    transport._register_dc_timeout_callback()
    yield ws_client

    async def clear():
        for code in list(rm._rooms):
            rm._destroy_room(code)

    ws_client.portal.call(clear)


def register(client):
    response = client.post("/api/auth/register", json={
        "username": "miner_" + uuid4().hex[:10],
        "password": "mine-local-test",
    })
    assert response.status_code == 200, response.text
    return response.json()["token"]


def headers(token, capability=CAPABILITY):
    return {"Authorization": f"Bearer {token}", "X-GameHub-Game-Capability": capability}


def create(client, token, game="gold_miner", capability=CAPABILITY):
    return client.post("/api/rooms", headers=headers(token, capability), json={"game": game})


def socket(client, code, token, capability=CAPABILITY):
    return client.websocket_connect(f"/ws/room/{code}?token={token}&game_capability={capability}")


def receive(connection, kind, predicate=lambda _: True):
    for _ in range(80):
        message = connection.receive_json()
        if message["type"] == kind and predicate(message):
            return message
    raise AssertionError(f"Missing {kind}")


def test_gated_room_routes_and_legacy_fruit_bell_capability(client):
    token = register(client)
    old_capability = "fruit_bell,gold_miner"
    old = headers(token, old_capability)
    denied = create(client, token, capability=old_capability)
    assert denied.status_code == 409
    assert "更新" in denied.json()["detail"]
    assert create(client, token, game="fruit_bell", capability="fruit_bell").status_code == 200
    assert create(client, token, game="fruit_bell").status_code == 200
    response = create(client, token)
    assert response.status_code == 200, response.text
    code = response.json()["code"]
    assert response.json()["max_players"] == 3
    for _ in range(2):
        assert client.post(f"/api/rooms/{code}/join", headers=headers(register(client)), json={}).status_code == 200
    full = client.post(f"/api/rooms/{code}/join", headers=headers(register(client)), json={})
    assert full.status_code == 409 and "满" in full.json()["detail"]
    with socket(client, code, token) as supported:
        assert receive(supported, "sync")["room"]["game"] == "gold_miner"
        assert code in [r["code"] for r in client.get("/api/rooms", headers=headers(token)).json()["items"]]
        assert code not in [r["code"] for r in client.get("/api/rooms", headers=old).json()["items"]]
        assert client.get(f"/api/rooms/{code}", headers=old).status_code == 409
        assert client.post(f"/api/rooms/{code}/join", headers=old, json={}).status_code == 409
        with socket(client, code, token, old_capability) as unsupported:
            assert "更新" in receive(unsupported, "error")["message"]
            with pytest.raises(WebSocketDisconnect):
                unsupported.receive_json()


def test_shared_casts_idempotent_updates_natural_finish_and_rematch(client, monkeypatch):
    from app import gold_miner_timing
    from app.game import gold_miner

    clock = [1000.0]
    monkeypatch.setattr(gold_miner_timing, "_now", lambda: clock[0])
    monkeypatch.setattr(gold_miner, "LAYOUTS", ((("small_gold", ((210, 164), (270, 164))),), *gold_miner.LAYOUTS[1:]))
    host, guest = register(client), register(client)
    response = create(client, host)
    assert response.status_code == 200, response.text
    code = response.json()["code"]
    assert client.post(f"/api/rooms/{code}/join", headers=headers(guest), json={}).status_code == 200
    with socket(client, code, host) as mine, socket(client, code, guest) as other:
        receive(mine, "sync")
        receive(other, "sync")
        other.send_json({"type": "ready"})
        mine.send_json({"type": "start"})
        first = receive(mine, "game_start")["game"]
        second = receive(other, "game_start")["game"]
        assert not first["solo"] and first["objects"] == second["objects"]
        assert first["hooks"] == second["hooks"] and len(first["hooks"]) == 2
        assert first["your_seat"] != second["your_seat"]
        assert first["match_id"] == second["match_id"]

        clock[0] += 3.0
        mine.send_json({"type": "ping", "gold_miner_probe": 7})
        receive(mine, "gold_miner_state", lambda m: m["game"]["can_cast"])
        pong = receive(mine, "pong")
        assert pong["gold_miner_probe"] == 7 and pong["elapsed_ms"] >= 3000
        action = {"type": "gold_miner_cast", "stage": 1, "match_id": first["match_id"], "action_id": "shot-1"}
        mine.send_json(action)
        shot = receive(mine, "gold_miner_state", lambda m: m.get("action_id") == "shot-1")["game"]
        assert shot["hook"]["phase"] == "extend" and not shot["can_cast"]
        public = receive(other, "gold_miner_state", lambda m: m["game"]["revision"] == shot["revision"])
        assert public["game"]["hook"]["phase"] == "swing" and "action_id" not in public
        assert public["game"]["hooks"][first["your_seat"]]["hook"] == shot["hook"]
        touch_at = shot["hook"]["ends_ms"]
        clock[0] += (touch_at - shot["elapsed_ms"] + 1) / 1000
        mine.send_json({"type": "ping", "gold_miner_probe": 9})
        after_touch = receive(mine, "gold_miner_state", lambda m: m["game"]["hook"]["phase"] != "extend")["game"]
        peer_touch = receive(other, "gold_miner_state", lambda m: m["game"]["revision"] == after_touch["revision"])["game"]
        assert after_touch["objects"] == peer_touch["objects"] and len(after_touch["objects"]) < len(first["objects"])
        mine.send_json(action)
        duplicate = receive(mine, "gold_miner_state", lambda m: m.get("action_id") == "shot-1")
        assert duplicate["game"]["revision"] == after_touch["revision"]

        clock[0] += 150
        mine.send_json({"type": "ping", "gold_miner_probe": 8})
        ended = receive(mine, "game_over")["game"]
        assert ended["finished"] and ended["reason"] == "ranking" and ended["stage"] == 3
        assert receive(other, "game_over")["game"]["match_id"] == first["match_id"]
        receive(mine, "lobby", lambda m: m["room"]["status"] == "waiting")
        history = client.get("/api/history/mine", headers=headers(host)).json()
        records = [r for r in history["items"] if r["game"] == "gold_miner"]
        assert len(records) == 1
        assert records[0]["snapshot"]["match_id"] == first["match_id"]
        assert all("objects" not in seat for seat in records[0]["snapshot"]["standings"])

        other.send_json({"type": "ready"})
        receive(mine, "lobby", lambda m: all(p["ready"] or p["is_host"] for p in m["room"]["players"]))
        mine.send_json({"type": "start"})
        retry = receive(mine, "game_start")["game"]
        assert retry["match_id"] != first["match_id"]
        mine.send_json(action)
        assert receive(mine, "error")["action_id"] == "shot-1"


def test_solo_expiry_pauses_offline_and_preserves_progress(client, monkeypatch):
    from app import gold_miner_timing

    clock = [1000.0]
    monkeypatch.setattr(gold_miner_timing, "_now", lambda: clock[0])
    host = register(client)
    response = create(client, host)
    assert response.status_code == 200, response.text
    code = response.json()["code"]
    with socket(client, code, host) as connection:
        receive(connection, "sync")
        connection.send_json({"type": "start"})
        started = receive(connection, "game_start")["game"]
        assert started["target"] == 500 and started["solo"]
        clock[0] += 13
        connection.send_json({"type": "ping", "gold_miner_probe": 1})
        assert receive(connection, "pong")["elapsed_ms"] == 13_000
    clock[0] += 900
    with socket(client, code, host) as resumed:
        view = receive(resumed, "sync")["game"]
        assert view["match_id"] == started["match_id"]
        assert view["elapsed_ms"] == 13_000 and not view["paused"]
        clock[0] += 36
        resumed.send_json({"type": "ping", "gold_miner_probe": 2})
        result = receive(resumed, "game_over")["game"]
        assert result["reason"] == "target_missed" and result["stage"] == 1


def test_scheduler_finishes_without_client_traffic(client, monkeypatch):
    from app.game import gold_miner

    monkeypatch.setattr(gold_miner, "BREAK_MS", 35)
    monkeypatch.setattr(gold_miner, "MINING_MS", 80)
    token = register(client)
    code = create(client, token).json()["code"]
    with socket(client, code, token) as connection:
        receive(connection, "sync")
        connection.send_json({"type": "start"})
        receive(connection, "game_start")
        result = receive(connection, "game_over")["game"]
        assert result["reason"] == "target_missed" and result["elapsed_ms"] == 115


def test_hot_restore_keeps_the_flight_and_awards_a_return_once(client, monkeypatch):
    from app import gold_miner_timing

    clock = [1000.0]
    monkeypatch.setattr(gold_miner_timing, "_now", lambda: clock[0])
    token = register(client)
    code = create(client, token).json()["code"]
    with socket(client, code, token) as connection:
        receive(connection, "sync")
        connection.send_json({"type": "start"})
        initial = receive(connection, "game_start")["game"]
        clock[0] += 3
        connection.send_json({"type": "gold_miner_cast", "match_id": initial["match_id"], "stage": 1,
                              "action_id": "straight"})
        flight = receive(connection, "gold_miner_state", lambda m: m.get("action_id") == "straight")["game"]
        assert flight["hook"]["phase"] == "extend"

    async def reload_from_disk():
        gold_miner_timing.forget(code)
        rm._cancel_all_dc_tasks(code)
        rm._rooms.clear()
        assert rm.restore_rooms() == 1

    client.portal.call(reload_from_disk)
    clock[0] += 300
    with socket(client, code, token) as connection:
        view = receive(connection, "sync")["game"]
        assert view["elapsed_ms"] == 3000 and view["hook"] == flight["hook"]
        clock[0] += 2
        connection.send_json({"type": "ping", "gold_miner_probe": 3})
        returned = receive(connection, "gold_miner_state")["game"]
        assert returned["score"] == 80 and returned["hook"]["phase"] == "swing"
        connection.send_json({"type": "gold_miner_cast", "match_id": initial["match_id"], "stage": 1,
                              "action_id": "straight"})
        duplicate = receive(connection, "gold_miner_state", lambda m: m.get("action_id") == "straight")["game"]
        assert duplicate["score"] == 80 and duplicate["revision"] == returned["revision"]


def test_restored_room_expires_absent_racer_when_only_forfeiter_returns(client, monkeypatch):
    from app import gold_miner_timing

    monkeypatch.setattr(rm, "_disconnect_timeout", 1)
    first, second = register(client), register(client)
    code = create(client, first).json()["code"]
    assert client.post(f"/api/rooms/{code}/join", headers=headers(second), json={}).status_code == 200
    with socket(client, code, first) as host, socket(client, code, second) as guest:
        receive(host, "sync")
        receive(guest, "sync")
        guest.send_json({"type": "ready"})
        host.send_json({"type": "start"})
        receive(host, "game_start")
        host.send_json({"type": "surrender"})
        assert receive(host, "game_over")["reason"] == "surrender"

    async def reload_from_disk():
        gold_miner_timing.forget(code)
        rm._cancel_all_dc_tasks(code)
        rm._rooms.clear()
        assert rm.restore_rooms() == 1

    client.portal.call(reload_from_disk)
    with socket(client, code, first) as forfeiter:
        state = receive(forfeiter, "sync")
        assert not state["in_game"] and state["game"]["paused"]
        guest_id = next(row["user_id"] for row in state["game"]["standings"] if row["seat"] == 1)
        assert (code, guest_id) in rm._dc_tasks
        assert receive(forfeiter, "game_over")["game"]["reason"] == "aborted"
