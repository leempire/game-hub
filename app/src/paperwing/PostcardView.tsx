import React, { useRef, useState } from 'react';
import { View, StyleSheet, Platform, type GestureResponderEvent } from 'react-native';
import { useModalBackGuard } from '../backGuard';
import { wingColors as p } from '../theme';
import { Action, Line, skyNames, skyGlyphs, id, u, type Props } from './ui';
import type { Sky } from './flight';
import { capacity } from './postcard';

const touchLayer =
  Platform.OS === 'web'
    ? ({ cursor: 'pointer', touchAction: 'none', userSelect: 'none' } as const)
    : null;
const skies: Sky[] = ['day', 'sunset', 'night'];
export function PostcardView({ s, g, w, h }: Props) {
  const [hidden, hide] = useState(false);
  const [remove, setRemove] = useState(false);
  const shot = s.photo!;
  const album = s.opts.album;
  const browsing = s.photoIndex >= 0;
  const compact = w < 576;
  const tiny = w < 380;
  const drag = useRef({ x: 0, y: 0, moved: false });
  const coords = (e: GestureResponderEvent) => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
  useModalBackGuard(remove || hidden, () => {
    setRemove(false);
    hide(false);
  });
  const sky = shot.sky;
  const space = compact ? 7 : 13;
  const restore = () => hide(false);
  const close = (
    <Action name="photo-back" icon="chevron-back" tone="glass" onPress={() => g.close()} aria="返回" />
  );
  const clean = (
    <Action
      name="clean"
      icon="scan-outline"
      title={compact ? undefined : '净屏'}
      aria="隐藏按钮，轻点画面恢复"
      tone="glass"
      size={13}
      onPress={() => hide(true)}
    />
  );
  const scale = (
    <View style={[u.row, u.dark, { gap: 3 }]}>
      <Action
        name="zoom-out"
        tone="glass"
        icon="remove"
        aria="拉远"
        disabled={shot.zoom <= 0.62}
        onPress={() => g.compose({ zoom: shot.zoom - 0.16 })}
      />
      <Line color={p.light} size={14} style={{ width: 45, textAlign: 'center' }}>
        {shot.zoom.toFixed(1)}×
      </Line>
      <Action
        name="zoom-in"
        tone="glass"
        icon="add"
        aria="拉近"
        disabled={shot.zoom >= 2.1}
        onPress={() => g.compose({ zoom: shot.zoom + 0.16 })}
      />
    </View>
  );
  const gallery = browsing && (
    <View style={[u.row, u.dark, { gap: 5 }]}>
      <Action
        name="previous"
        icon="chevron-back"
        tone="glass"
        aria="上一张"
        disabled={album.length < 2}
        onPress={() => g.browse(-1)}
      />
      <Line color={p.light} size={13} style={{ width: 58, textAlign: 'center' }}>
        {s.photoIndex + 1} / {album.length}
      </Line>
      <Action
        name="next"
        icon="chevron-forward"
        tone="glass"
        aria="下一张"
        disabled={album.length < 2}
        onPress={() => g.browse(1)}
      />
    </View>
  );
  return (
    <View testID={id('postcard')} style={StyleSheet.absoluteFill}>
      <View
        testID={id('shutter')}
        accessibilityLabel="拖动环顾，轻点切换按钮"
        style={[StyleSheet.absoluteFill, touchLayer]}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => {
          drag.current = { ...coords(e), moved: false };
        }}
        onResponderMove={(e) => {
          const { x, y } = coords(e),
            prev = drag.current;
          if (!prev.moved && Math.abs(x - prev.x) + Math.abs(y - prev.y) < 4) return;
          if (!browsing)
            g.compose({
              spin: shot.spin - ((x - prev.x) * 4.2) / w,
              tilt: shot.tilt + ((y - prev.y) * 1.81) / h,
            });
          drag.current = { x, y, moved: true };
        }}
        onResponderRelease={() => {
          if (!drag.current.moved) hide(!hidden);
        }}
        onAccessibilityTap={restore}
      />
      {!hidden && (
        <>
          <View
            pointerEvents="box-none"
            style={[u.spread, { position: 'absolute', top: space, right: space, left: space }]}
          >
            <View style={[u.row, { gap: 6 }]}>
              {close}
              {(!compact || browsing) && (
                <View style={[u.dark, { paddingHorizontal: 11, paddingVertical: 6 }]}>
                  <Line color={p.paper} size={14}>
                    {browsing ? '我的明信片' : '浦江取景'}
                  </Line>
                  {!tiny && (
                    <Line color={p.muted} size={11}>
                      {browsing
                        ? skyNames[sky] + ' · ' + Math.round(shot.plane.y) + ' m'
                        : '拖动环顾 · 轻点隐藏按钮'}
                    </Line>
                  )}
                </View>
              )}
            </View>
            <View style={[u.row, { gap: 5 }]}>
              {!browsing && (
                <>
                  <Action
                    name="photo-sky"
                    tone="glass"
                    title={skyNames[sky]}
                    icon={skyGlyphs[sky]}
                    size={13}
                    onPress={() => g.compose({ sky: skies[(skies.indexOf(sky) + 1) % 3] })}
                  />
                  <Action
                    name="photo-plane"
                    tone={shot.wing ? 'amber' : 'glass'}
                    title={compact ? undefined : '纸机'}
                    aria="显示纸机"
                    selected={shot.wing}
                    icon="paper-plane"
                    size={13}
                    onPress={() => g.compose({ wing: !shot.wing })}
                  />
                </>
              )}
              {clean}
            </View>
          </View>
          <View
            pointerEvents="box-none"
            style={[u.spread, { position: 'absolute', bottom: space, right: space, left: space }]}
          >
            {browsing ? gallery : scale}
            {!compact && (
              <View style={[u.glass, { paddingHorizontal: 12, paddingVertical: 7 }]}>
                <Line size={12} color={p.light}>
                  {browsing ? '轻点隐藏按钮 · 可用系统截图' : '本机保留最近 ' + capacity + ' 张'}
                </Line>
              </View>
            )}
            {browsing ? (
              <Action
                name="delete"
                title="删除"
                tone="glass"
                size={14}
                icon="trash-outline"
                onPress={() => setRemove(true)}
              />
            ) : (
              <Action
                name="keep"
                style={{ width: tiny ? 91 : 108 }}
                title={s.photoSaved ? '已收藏' : tiny ? '收藏' : '收进邮册'}
                tone={s.photoSaved ? 'jade' : 'seal'}
                size={14}
                icon={s.photoSaved ? 'checkmark' : 'camera-outline'}
                onPress={() => g.storeView()}
              />
            )}
          </View>
        </>
      )}
      {remove && (
        <View style={[StyleSheet.absoluteFill, u.center, { backgroundColor: p.dim }]}>
          <View style={[u.card, { padding: 15, gap: 12, width: Math.min(w - 18, 320) }]}>
            <Line size={16}>从本机删除这张明信片？</Line>
            <View style={[u.row, { gap: 6 }]}>
              <Action
                name="delete-cancel"
                title="取消"
                style={u.fill}
                tone="paper"
                onPress={() => setRemove(false)}
              />
              <Action
                name="delete-confirm"
                title="确认删除"
                style={u.fill}
                tone="seal"
                onPress={() => {
                  setRemove(false);
                  g.browse(0, true);
                }}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}
