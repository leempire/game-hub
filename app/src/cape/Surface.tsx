import React, { useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { mount, type DisplayProps } from './display';

export default function Surface({ pilot, quality, failed }: DisplayProps) {
  const [gl, set] = useState<ExpoWebGLRenderingContext | null>(null);
  const { width, height, scale } = useWindowDimensions();
  // 限制高密屏的水面着色像素数，仪表与文字仍按设备分辨率绘制。
  const factor = Math.max(1, scale * Math.sqrt((width * height) / (quality === 'high' ? 2200000 : 600000)));
  useEffect(() => {
    if (gl) return mount(gl, { pilot, quality, failed }, () => gl.endFrameEXP());
  }, [gl, pilot, quality, failed]);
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
