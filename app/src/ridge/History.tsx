import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '../navigation';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import { useModalBackGuard } from '../backGuard';
import { PackGate } from '../PackGate';
import { colors, ridgeColors as c } from '../theme';
import { loadLandscape } from './land';
import { byName, type Summary } from './party';
import Surface, { type SceneGame } from './Surface';
import { Key, Loading, s } from './ui';
import { SavePhoto } from './SavePhoto';
import { still } from './photo';
import { Valley, type Shot } from './world';

// 战绩只有静止镜头。相同场景切换照片时更新机位即可，无需重开 WS、加载个人存档或重建 GL。
function roll(v: Valley, first: Shot, progress: (n: number) => void, ready: (yes: boolean) => void) {
  let shot = first,
    loaded = false;
  return {
    v,
    adaptive: false,
    grouped: true,
    loading: progress,
    setReady(ok: boolean) {
      loaded = ok;
      ready(ok);
    },
    select(next: Shot) {
      shot = next;
    },
    get() {
      return { active: true, ready: loaded, panel: 'review', shot, revision: shot.no };
    },
    tick() {
      return still(shot, v.rules.rate, v.rules.eyes);
    },
  } satisfies SceneGame & { select: (next: Shot) => void };
}

function Slideshow({ view, close }: { view: Summary; close: () => void }) {
  const { token } = useAuth();
  const edges = useSafeAreaInsets();
  const photos = useMemo(() => {
    const { album, best } = view.book;
    return [
      ...album,
      ...Object.values(best)
        .filter((shot) => !album.some((a) => a.no === shot.no))
        .sort((a, b) => b.no - a.no),
    ];
  }, [view]);
  const [index, select] = useState(0);
  const [scene, set] = useState<ReturnType<typeof roll>>();
  const [ready, show] = useState(false);
  const [progress, report] = useState(0);
  const [clean, hide] = useState(false);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!token) return;
    const scope = new AbortController();
    const timer = setTimeout(() => scope.abort(), 23000);
    let stopped = false;
    void loadLandscape(view.area, token, scope.signal)
      .then((world) => {
        if (stopped) return;
        set(roll(new Valley(world), photos[0], report, show));
      })
      .catch((e) => {
        if (!stopped) fail(scope.signal.aborted ? '读取地形超时' : String(e?.message || '无法打开照片'));
      })
      .finally(() => clearTimeout(timer));
    return () => {
      stopped = true;
      clearTimeout(timer);
      scope.abort();
    };
  }, [token, view.area, photos, attempt]);
  function change(n: number) {
    const i = (index + n + photos.length) % photos.length;
    scene?.select(photos[i]);
    select(i);
  }
  const shot = photos[index];
  const people = shot.seen?.map((id) => byName(view, id)).join('、');
  return (
    <View style={a.viewer} testID="ridge-reel">
      {scene && !error && <Surface game={scene} quality={attempt ? 'low' : 'high'} failed={fail} />}
      {!error && !ready && <Loading percent={progress} />}
      {error && (
        <View style={[s.fill, s.center, { gap: 16, padding: 30 }]}>
          <Text style={s.note} numberOfLines={4}>
            {error}
          </Text>
          <Key
            label="流畅画质重试"
            press={() => {
              set(undefined);
              select(0);
              fail('');
              retry((n) => n + 1);
            }}
          />
        </View>
      )}
      {ready && !error && (
        <Pressable
          testID="ridge-reel-clean"
          style={s.fill}
          accessibilityRole="button"
          accessibilityLabel={clean ? '显示照片信息' : '隐藏照片信息'}
          onPress={() => hide(!clean)}
        />
      )}
      {(!clean || error) && (
        <View
          pointerEvents="box-none"
          style={[
            s.fill,
            {
              top: edges.top + 9,
              bottom: edges.bottom + 9,
              left: edges.left + 12,
              right: edges.right + 12,
            },
          ]}
        >
          <View style={s.spread} pointerEvents="box-none">
            <Key icon="chevron-back" label="战绩" testID="ridge-reel-close" press={close} />
            <View pointerEvents="none" style={[a.caption, { paddingHorizontal: 8, flexShrink: 1 }]}>
              <Text style={[s.note, s.digits]} numberOfLines={1}>
                {index + 1} / {photos.length}
              </Text>
            </View>
            {scene && ready && !error && <SavePhoto key={shot.no} game={scene} shot={shot} />}
          </View>
          {ready && !error && (
            <View pointerEvents="box-none" style={[s.spread, { marginTop: 'auto' }]}>
              {photos.length > 1 && (
                <Key
                  label="上一张"
                  iconOnly
                  icon="chevron-back"
                  testID="ridge-reel-prev"
                  press={() => change(-1)}
                />
              )}
              <View pointerEvents="none" style={[a.caption, { flexShrink: 1, alignSelf: 'center' }]}>
                <Text style={s.strong} testID="ridge-reel-author" numberOfLines={1}>
                  {scene?.v.data.places[shot.site]?.name} · {byName(view, shot.author!)} 摄
                </Text>
                <Text style={s.note} numberOfLines={1}>
                  {people
                    ? '入镜  ' + people
                    : shot.kind != null
                      ? scene?.v.data.species[shot.kind]?.name + ' · ' + shot.score + ' 分'
                      : view.name}
                </Text>
              </View>
              {photos.length > 1 && (
                <Key
                  label="下一张"
                  iconOnly
                  icon="chevron-forward"
                  testID="ridge-reel-next"
                  press={() => change(1)}
                />
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

export function RidgeHistory({ view }: { view: Summary }) {
  const [open, set] = useState(false);
  const close = () => set(false);
  const nav = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  useEffect(() => {
    if (!open || Platform.OS !== 'android') return;
    nav.setOptions({
      orientation: view.book.album[0]?.aspect < 1 ? 'portrait' : 'landscape',
      navigationBarHidden: true,
      statusBarHidden: true,
    });
    return () =>
      nav.setOptions({ orientation: 'portrait', navigationBarHidden: false, statusBarHidden: false });
  }, [nav, open, view]);
  useModalBackGuard(open, close);
  return (
    <View testID="ridge-history" style={{ gap: 9 }}>
      <Text numberOfLines={1} style={a.title}>
        {view.name}
      </Text>
      <Text numberOfLines={1} adjustsFontSizeToFit style={[a.detail, s.digits]}>
        {view.found.length} 处足迹 · {view.book.shots} 张照片 · {view.book.group} 张多人合影
      </Text>
      {view.roster.map((p) => (
        <View key={p.id} style={s.row}>
          <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.jackets[p.seat] }} />
          <Text style={[a.detail, { flex: 1 }]} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={[a.detail, s.digits]} numberOfLines={1}>
            {p.meters} m · {p.photos} 张
          </Text>
        </View>
      ))}
      {!!view.book.album.length && (
        <Key
          label="打开同行相册"
          icon="images-outline"
          main
          testID="ridge-reel-open"
          press={() => set(true)}
        />
      )}
      {open && (
        <Modal
          visible
          statusBarTranslucent
          navigationBarTranslucent
          supportedOrientations={['portrait', 'landscape']}
          onRequestClose={close}
          animationType="fade"
        >
          <PackGate game="ridge" onBack={close}>
            <Slideshow view={view} close={close} />
          </PackGate>
        </Modal>
      )}
    </View>
  );
}
const a = StyleSheet.create({
  viewer: { flex: 1, backgroundColor: c.deep },
  caption: { backgroundColor: c.shade, borderRadius: 14, paddingVertical: 7, paddingHorizontal: 13 },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  detail: { fontSize: 14, color: colors.textSecondary },
});
