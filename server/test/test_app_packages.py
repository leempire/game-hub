"""旧客户端字段稳定，按版本验证通用包和可选的两种 ARM 安装包。"""
import json

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.routers import app_update


@pytest.fixture
def publish(tmp_path, monkeypatch):
    monkeypatch.setattr(app_update, 'server_dir', lambda: str(tmp_path))
    monkeypatch.setattr(app_update, 'config', {'app': dict(version_name='1.0.0', version_code=99)})
    location = tmp_path / 'data' / 'app-release'
    location.mkdir(parents=True)
    api = FastAPI()
    api.include_router(app_update.router)
    with TestClient(api) as client:
        yield location, client


def test_legacy_download(publish):
    root, c = publish
    empty = dict(version_code=0, version_name='0.0.0', download_url=None, has_update=False)
    assert c.get('/api/app/version').json() == empty
    (root / 'gamehub-latest.apk').write_bytes(b'old')
    old = dict(version_code=99, version_name='1.0.0', has_update=True,
               download_url='/media/app-release/gamehub-latest.apk?v=99')
    assert c.get('/api/app/version').json() == old
    redirect = c.get('/api/app/latest', follow_redirects=False)
    assert redirect.status_code == 302 and redirect.headers['location'] == old['download_url']
    for text in ('', 'null', '{"version_code":99}', '{"version_code":99,"files":[]}', '[]'):
        (root / 'gamehub-99.json').write_text(text)
        assert c.get('/api/app/version').json() == old


def test_only_complete_current_packages(publish):
    root, c = publish
    (root / 'gamehub-latest.apk').write_bytes(b'big')
    files = {k: dict(size=3, sha256='c'*64, download_url='/invalid') for k in ['universal', 'extra']}
    for abi in ('arm64-v8a', 'armeabi-v7a'):
        (root / f'gamehub-99-{abi}.apk').write_bytes(b'ok')
        files[abi] = dict(size=2, sha256='a'*64)
    def get(version=99):
        (root / 'gamehub-99.json').write_text(json.dumps(dict(version_code=version, files=files)))
        return c.get('/api/app/version').json()
    assert 'packages' not in get(98)
    info = get()
    assert info['download_url'] == '/media/app-release/gamehub-latest.apk?v=99'
    assert set(info['packages']) == {'universal', 'arm64-v8a', 'armeabi-v7a'}
    assert info['packages']['universal']['download_url'] == info['download_url']
    assert info['packages']['arm64-v8a'] == dict(size=2, sha256='a'*64,
        download_url='/media/app-release/gamehub-99-arm64-v8a.apk?v=99')
    (root / 'gamehub-99-armeabi-v7a.apk').write_bytes(b'x')
    assert set(get()['packages']) == {'universal', 'arm64-v8a'}
    (root / 'gamehub-99-armeabi-v7a.apk').unlink()
    files['arm64-v8a']['sha256'] = '!'*64
    assert set(get()['packages']) == {'universal'}
    (root / 'gamehub-latest.apk').write_bytes(b'changed')
    assert 'packages' not in get()
    (root / 'gamehub-latest.apk').unlink()
    assert get()['has_update'] is False
