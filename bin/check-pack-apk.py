"""发布前核对签名 APK 中的清单、服务端文件和意外内嵌的游戏媒体。"""
from hashlib import sha256
import json
from pathlib import Path
import sys
from zipfile import ZipFile


def check(apk, root):
    groups = json.loads((root / 'app/game-pack-build/manifest.json').read_text())
    required = {name: size for group in groups.values() for name, size in group.items()}
    if not required:
        raise ValueError('资源清单为空')
    with ZipFile(apk) as archive:
        entry = archive.getinfo('assets/index.android.bundle')
        bundle = archive.read(entry)
        print(f'安装包 {apk.stat().st_size / 2**20:.2f} MiB，程序压缩后 {entry.compress_size / 2**20:.2f} MiB'
              f'，原始程序 {entry.file_size / 2**20:.2f} MiB')
        digests = {}
        for name, size in required.items():
            media = root / 'server/data/game-packs' / name
            digest = name.split('.')[0]
            if media.stat().st_size != size or sha256(media.read_bytes()).hexdigest() != digest:
                raise ValueError('服务端文件与清单不符 ' + name)
            if name.encode() not in bundle:
                raise ValueError('安装包缺少内容地址，须重新构建 ' + name)
            digests[digest] = name

        sizes = set(required.values())
        for entry in archive.infolist():
            if entry.file_size in sizes and sha256(archive.read(entry)).hexdigest() in digests:
                raise ValueError('安装包仍然携带外置媒体 ' + entry.filename)
    print(f'资源包核对通过，共 {len(groups)} 款，{len(required)} 个独立文件，合计 {sum(required.values())} 字节')


if __name__ == '__main__':
    check(Path(sys.argv[1]), Path(__file__).resolve().parent.parent)
