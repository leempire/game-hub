"""用最小 ZIP 验证发布边界。正式签名仍在构建机用 apksigner 核对。"""
import importlib.util
import json
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import pytest

_spec = importlib.util.spec_from_file_location("publish_apks", Path(__file__).parents[2] / "bin/publish_apks.py")
release = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(release)


def write_apk(target, abis, bundle="game", lib="lib"):
    with ZipFile(target, "w") as archive:
        archive.writestr("classes.dex", b"app")
        archive.writestr("assets/index.android.bundle", bundle)
        for abi in abis:
            archive.writestr(f"lib/{abi}/libgame.so", abi + lib)


@pytest.fixture
def builds(tmp_path, monkeypatch):
    monkeypatch.setattr(release, "signer", lambda path, tool: "a" * 64)
    data = {"applicationId": "com.gamehub.app", "variantName": "release", "elements": []}
    for abi in (*release.ABIS, "universal"):
        universal = abi == "universal"
        filters = [] if universal else [{"filterType": "ABI", "value": abi}]
        name = f"app-{abi}.apk"
        data["elements"].append(dict(filters=filters, versionName="1.2.3", versionCode=12, outputFile=name))
        write_apk(tmp_path / name, release.ABIS if universal else [abi])
    meta = tmp_path / "output-metadata.json"
    meta.write_text(json.dumps(data))
    return data, meta, release.apk_outputs(tmp_path, "1.2.3", 12)


def test_three_packages_match_manifest(tmp_path, builds):
    destination = tmp_path / "release"
    release.publish(builds[2], destination, 12, None)
    manifest = json.loads((destination / "gamehub-12.json").read_text())
    assert manifest["version_code"] == 12
    assert manifest["files"].keys() == builds[2].keys()
    for abi, source in builds[2].items():
        name = release.UNIVERSAL if abi == "universal" else f"gamehub-12-{abi}.apk"
        data = (destination / name).read_bytes()
        assert data == source.read_bytes()
        assert manifest["files"][abi] == {"size": len(data), "sha256": sha256(data).hexdigest()}


@pytest.mark.parametrize("damage", ["path", "repeat", "version", "missing", "extra", "density"])
def test_reject_bad_outputs(builds, damage):
    data, meta, _ = builds
    items = data["elements"]
    if damage == "path":
        items[0]["outputFile"] = "../foreign.apk"
    elif damage == "repeat":
        items.append(items[1])
    elif damage == "version":
        items[1]["versionCode"] = 11
    elif damage == "missing":
        items.pop()
    elif damage == "extra":
        items[1]["filters"][0]["value"] = "x86"
    else:
        items[1]["filters"][0]["filterType"] = "DENSITY"
    meta.write_text(json.dumps(data))
    with pytest.raises(ValueError):
        release.apk_outputs(meta.parent, "1.2.3", 12)


@pytest.mark.parametrize("damage", ["bundle", "abi", "library", "old_signature", "new_signature"])
def test_mismatch_preserves_previous_release(tmp_path, builds, monkeypatch, damage):
    dest = tmp_path / "release"
    dest.mkdir()
    old = dest / release.UNIVERSAL
    old.write_bytes(b"previous")
    outputs = builds[2]
    abi = release.ABIS[1]
    target = outputs[abi]
    if damage.endswith("signature"):
        changed = old if damage == "old_signature" else target
        monkeypatch.setattr(release, "signer", lambda path, tool: "b" if path == changed else "a")
    else:
        write_apk(target, ["x86"] if damage == "abi" else [abi],
                  "other" if damage == "bundle" else "game", "bad" if damage == "library" else "lib")
    with pytest.raises(ValueError):
        release.publish(outputs, dest, 12, None)
    assert list(dest.iterdir()) == [old]
    assert old.read_bytes() == b"previous"
