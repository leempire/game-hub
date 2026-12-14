"""校验同一次 Gradle 编译的双架构包、两个单架构包，再原子替换对外下载文件。"""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ABIS = ('arm64-v8a', 'armeabi-v7a')
UNIVERSAL = 'gamehub-latest.apk'


def apk_outputs(build, version, code):
    data = json.loads((build / 'output-metadata.json').read_text())
    if data.get('applicationId') != 'com.gamehub.app' or data.get('variantName') != 'release':
        raise ValueError('安装包标识或构建类型错误')
    result = {}
    for item in data['elements']:
        filters = item['filters']
        abi = 'universal'
        if filters:
            if len(filters) != 1 or filters[0].get('filterType') != 'ABI':
                raise ValueError('出现非架构拆分')
            abi = filters[0]['value']
        name = item['outputFile']
        if (abi in result or item['versionCode'] != code or item['versionName'] != version
                or Path(name).name != name or not name.endswith('.apk')):
            raise ValueError('安装包重复或版本不符')
        result[abi] = build / name
    if set(result) != {'universal', *ABIS}:
        raise ValueError('需要一个通用包和两种 ARM 独立包')
    return result


def signer(path, tool):
    data = subprocess.check_output([str(tool), 'verify', '--print-certs', str(path)], text=True)
    digests = re.findall(r'^Signer #\d+ certificate SHA-256 digest: ([\da-f]{64})$', data, re.M)
    if len(digests) != 1:
        raise ValueError('无法确认签名 ' + path.name)
    return digests[0]


def contents(path, expected):
    with ZipFile(path) as archive:
        libraries = {p: sha256(archive.read(p)).digest() for p in archive.namelist() if p.startswith('lib/')}
        abis = {name.split('/')[1] for name in libraries}
        if abis != set(expected) or archive.testzip() is not None:
            raise ValueError('原生库列表或压缩内容异常 ' + path.name)
        code = {name: sha256(archive.read(name)).digest() for name in archive.namelist()
                if name.endswith('.dex') or name == 'assets/index.android.bundle'}
        if 'assets/index.android.bundle' not in code or 'classes.dex' not in code:
            raise ValueError('缺少应用程序 ' + path.name)
    return libraries, code


def publish(outputs, destination, code, tool):
    universal = outputs['universal']
    expected = signer(universal, tool)
    old = destination / UNIVERSAL
    if old.exists() and signer(old, tool) != expected:
        raise ValueError('签名变化，不能覆盖安装')
    libs, main = contents(universal, ABIS)
    for abi in ABIS:
        path = outputs[abi]
        if signer(path, tool) != expected:
            raise ValueError('单架构包签名不一致')
        selected, program = contents(path, [abi])
        if program != main or selected != {n: v for n, v in libs.items() if n.startswith(f'lib/{abi}/')}:
            raise ValueError('单架构包与通用包的程序不一致')
    destination.mkdir(parents=True, exist_ok=True)
    manifest = {'version_code': code, 'files': {}}
    with tempfile.TemporaryDirectory(dir=destination) as staging:
        staged = Path(staging)
        for abi, source in outputs.items():
            name = UNIVERSAL if abi == 'universal' else f'gamehub-{code}-{abi}.apk'
            target = staged / name
            shutil.copyfile(source, target)
            size = target.stat().st_size
            digest = sha256(target.read_bytes()).hexdigest()
            if digest != sha256(source.read_bytes()).hexdigest():
                raise ValueError('复制失败 ' + name)
            manifest['files'][abi] = dict(size=size, sha256=digest)
            print(f'APK size {abi}  {size} bytes  {size / 2**20:.2f} MiB')
        meta = f'gamehub-{code}.json'
        (staged / meta).write_text(json.dumps(manifest, separators=(',', ':')) + '\n')
        for abi in ABIS:
            name = f'gamehub-{code}-{abi}.apk'
            (staged / name).replace(destination / name)
        (staged / meta).replace(destination / meta)
        (staged / UNIVERSAL).replace(old)


def main():
    app = ROOT / 'app'
    expo = json.loads((app / 'app.json').read_text())['expo']
    code = expo['android']['versionCode']
    build = app / 'android/app/build/outputs/apk/release'
    outputs = apk_outputs(build, expo['version'], code)
    tool = next((d / 'apksigner' for d in sorted((Path(os.environ['ANDROID_HOME']) / 'build-tools').iterdir(),
                                                reverse=True) if (d / 'apksigner').is_file()), None)
    if not tool:
        raise RuntimeError('构建工具中找不到 apksigner')
    for apk in outputs.values():
        subprocess.run([sys.executable, str(ROOT / 'bin/check-pack-apk.py'), str(apk)], check=True)
    publish(outputs, ROOT / 'server/data/app-release', code, tool)


if __name__ == '__main__':
    main()
