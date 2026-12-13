import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import type { SurfaceProps } from './sceneGL';

export default function SceneSurface({ attach, high }: SurfaceProps) {
  const [gl, set] = useState<ExpoWebGLRenderingContext | null>(null);
  const { width, height, scale } = useWindowDimensions();
  // 限制高密屏的水面着色像素数，仪表与文字仍按设备分辨率绘制。
  const factor = Math.max(1, scale * Math.sqrt((width * height) / (high ? 2200000 : 600000)));
  useEffect(() => {
    if (!gl) return;
    // Expo GL 将指令异步发送给渲染线程。限制待处理批次，避免触控已转向，屏上仍在播放旧帧。
    let queued = 0;
    return attach(
      gl,
      () => {
        gl.endFrameEXP();
        queued++;
      },
      () => {
        if (queued >= 2) {
          gl.flushEXP();
          queued = 0;
        }
        return true;
      },
    );
  }, [gl, attach]);
  return (
    <View
      style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}
      pointerEvents="none"
    >
      <GLView
        style={{ width: width / factor, height: height / factor, transform: [{ scale: factor }] }}
        onContextCreate={set}
      />
    </View>
  );
}
