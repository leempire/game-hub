import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import type { PackStorage } from './packTransfer';

export const packStorage =
  Platform.OS === 'android'
    ? requireOptionalNativeModule<
        PackStorage & {
          root: string;
          deviceAbi?: string;
          glTexture?: (name: string, width: number, height: number) => Promise<Uint8Array>;
          terrain?: (name: string) => Promise<string>;
          savePhoto?: (uri: string, filename: string) => Promise<void>;
          verifyApk?: (filename: string, sha256: string) => Promise<boolean>;
        }
      >('GameHubPacks')
    : null;

// 生成的 Android require 只返回本地 URI。打开游戏前，PackGate 会校验整组资源。
export function packSource(file: string, width: number, height: number) {
  const uri = (packStorage?.root ?? '') + '/' + file;
  return width ? { uri, width, height, scale: 1 } : { uri };
}
