import React, { useCallback } from 'react';
import SceneSurface from '../SceneSurface';
import type { SurfaceProps } from '../sceneGL';
import { mount, type DisplayProps } from './display';

export default function Surface({ pilot, quality, failed }: DisplayProps) {
  const attach = useCallback<SurfaceProps['attach']>(
    (gl, present, canDraw) => mount(gl, { pilot, quality, failed }, present, canDraw),
    [pilot, quality, failed],
  );
  return <SceneSurface label="岬湾立体海景" high={quality === 'high'} failed={failed} attach={attach} />;
}
