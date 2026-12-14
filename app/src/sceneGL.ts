import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import { packStorage } from './packSource';
import type { GL, MapSource } from './cape/gl';

export interface SurfaceProps {
  label: string;
  high: boolean;
  failed: (message: string) => void;
  attach: (gl: GL, present: () => void, canDraw?: () => boolean) => () => void;
}

export async function loadTexture(id: number): Promise<MapSource> {
  const asset = Asset.fromModule(id);
  if (Platform.OS === 'web') {
    const image = new Image();
    image.src = asset.uri;
    await image.decode();
    return image;
  }
  if (packStorage && asset.uri.startsWith(packStorage.root + '/') && asset.uri.endsWith('.webp')) {
    const { width, height } = asset;
    if (!width || !height || !packStorage.glTexture) throw Error('场景贴图无法解码，请更新 GameHub');
    const rgba = await packStorage.glTexture(
      asset.uri.slice(packStorage.root.length + 1),
      width,
      height,
    );
    if (!(rgba instanceof Uint8Array) || rgba.length !== width * height * 4)
      throw Error('场景贴图尺寸错误');
    return { rgba, width, height };
  }
  if (asset.uri.startsWith('file://') && !asset.uri.startsWith('file:///android_res/'))
    return { localUri: asset.uri };
  // 离线 APK 中的图片可能解析成 drawable 的逻辑名称。GL 解码器只能打开本地文件。
  let { localUri } = await asset.downloadAsync();
  if (!localUri?.startsWith('file://') || localUri.startsWith('file:///android_res/')) {
    const file = await Asset.fromURI(asset.uri).downloadAsync();
    localUri = file.localUri;
  }
  if (!localUri?.startsWith('file://')) throw Error('场景贴图加载失败');
  return { localUri };
}
