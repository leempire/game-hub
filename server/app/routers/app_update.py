"""APP 版本与下载接口。旧客户端与浏览器默认得到双 ARM 通用包。"""

import json
import os
from pathlib import Path
import re

from fastapi import APIRouter, Response

from app.cfg import config, server_dir

router = APIRouter(prefix="/api/app", tags=["app"])

APK_FILENAME = "gamehub-latest.apk"
ABIS = ('arm64-v8a', 'armeabi-v7a')


def apk_path() -> str:
    return os.path.join(server_dir(), "data", "app-release", APK_FILENAME)


def download_url(filename=APK_FILENAME) -> str:
    base = config.get("public_base", "").rstrip("/")
    version_code = config.get("app", {}).get("version_code", 0)
    return f"{base}/media/app-release/{filename}?v={version_code}"


def packages(apk, version):
    """只发布当前版本且与制品清单长度匹配的文件。路径和地址不从清单读取。"""
    try:
        info = json.loads(apk.with_name(f'gamehub-{version}.json').read_text())
    except (OSError, ValueError):
        return {}
    if not isinstance(info, dict) or info.get('version_code') != version or not isinstance(info.get('files'), dict):
        return {}
    result = {}
    for abi in ('universal', *ABIS):
        item = info['files'].get(abi)
        if not isinstance(item, dict):
            continue
        size, digest = item.get('size'), item.get('sha256')
        if (type(size) is not int or size <= 0 or not isinstance(digest, str)
                or not re.fullmatch('[a-f0-9]{64}', digest)):
            continue
        file = apk if abi == 'universal' else apk.with_name(f'gamehub-{version}-{abi}.apk')
        try:
            if file.is_file() and file.stat().st_size == size:
                result[abi] = dict(download_url=download_url(file.name), size=size, sha256=digest)
        except OSError:
            continue
    return result if 'universal' in result else {}


@router.get("/version")
def get_version():
    """按版本提供可选分架构文件。未发布或者只有通用包时兼容旧安装流程。"""
    app_cfg = config.get("app", {})
    apk = Path(apk_path())
    released = apk.is_file()
    version = app_cfg.get("version_code", 0) if released else 0
    result = {
        "version_code": version,
        "version_name": app_cfg.get("version_name", "0.0.0") if released else "0.0.0",
        "download_url": download_url() if released else None,
        "has_update": released,
    }
    if released and (available := packages(apk, version)):
        result['packages'] = available
    return result


@router.get("/latest")
def get_latest():
    """302 跳转到通用 APK 实际地址，供浏览器直接下载。"""
    return Response(status_code=302, headers={"Location": download_url()})
