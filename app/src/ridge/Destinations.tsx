import React from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ridgeColors as c } from '../theme';
import { s, type Layout } from './ui';

// 用游戏相机在六条原路线取景。缩略图只占固定高度，载入前后不改变地名和足迹的位置。
const views: Record<string, ImageSourcePropType> = {
  songhu: require('../../assets/ridge_trips/views/songhu.webp'),
  kanas: require('../../assets/ridge_trips/views/kanas.webp'),
  yamdrok: require('../../assets/ridge_trips/views/yamdrok.webp'),
  guilin: require('../../assets/ridge_trips/views/guilin.webp'),
  wuling: require('../../assets/ridge_trips/views/wuling.webp'),
  dunhuang: require('../../assets/ridge_trips/views/dunhuang.webp'),
};

export function Destinations({ game, state, width, height, toArea }: Layout) {
  const world = game.v.data;
  const columns = width >= 682 ? 3 : width >= 419 ? 2 : 1;
  const mini = height < 437;
  const short = height < 355;
  // 三列时按弹窗可用高度均分两行。窄屏仍可纵向滚动，文字与触控区不跟随照片缩小。
  const previewHeight =
    columns === 3
      ? Math.max(34, Math.min(124, Math.floor((height - (short ? 255 : mini ? 272 : 316)) / 2)))
      : short
        ? 38
        : mini
          ? 54
          : columns === 2
            ? 78
            : 99;
  return (
    <ScrollView testID="ridge-areas-list" contentContainerStyle={{ padding: 12, gap: 10 }}>
      <View style={s.spread}>
        <Text numberOfLines={1} style={[s.note, { flex: 1 }]}>
          {state.saving ? '保存当前行程中…' : '各地分别保存足迹、相册和图鉴'}
        </Text>
        {width > 434 && <Text style={s.note}>实景取材 · 游戏缩景</Text>}
      </View>
      <View
        style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 9 }}
      >
        {world.areas?.map((area) => {
          const on = area.key === world.area;
          const visited = on
            ? state.revision || state.active
              ? state.trip.found.length
              : 0
            : area.found;
          const photos = on ? state.trip.shots : area.shots;
          return (
            <Pressable
              key={area.key}
              testID={'ridge-area-' + area.key}
              accessibilityRole="button"
              accessibilityLabel={area.region + ' ' + area.name}
              accessibilityState={{ selected: on, disabled: state.saving }}
              disabled={state.saving}
              onPress={() => {
                if (on) game.close();
                else if (!game.get().saving) toArea?.(area.key);
              }}
              style={({ pressed }) => [
                a.card,
                {
                  width: columns === 3 ? '32.5%' : columns === 2 ? '49%' : '100%',
                  borderColor: on ? c.gold : c.rim,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
            >
              <Image
                accessible={false}
                testID={'ridge-preview-' + area.key}
                source={views[area.key]}
                fadeDuration={0}
                resizeMode="cover"
                style={{ width: '100%', height: previewHeight }}
              />
              <View style={{ paddingHorizontal: 10, paddingVertical: short ? 3 : 7, gap: 1 }}>
                <View style={[s.row, { gap: 6 }]}>
                  <Text style={s.section} numberOfLines={1}>
                    {area.region}
                  </Text>
                  <Text
                    testID={'ridge-region-' + area.key}
                    numberOfLines={1}
                    style={[s.strong, { flex: 1, fontSize: width < 650 ? 15 : 16 }]}
                  >
                    {area.name}
                  </Text>
                  <Ionicons
                    color={on ? c.gold : c.pale}
                    name={on ? 'checkmark-circle' : 'chevron-forward'}
                    size={18}
                  />
                </View>
                {!mini && (
                  <Text numberOfLines={1} style={s.note}>
                    {area.note}
                  </Text>
                )}
                <Text
                  testID={'ridge-progress-' + area.key}
                  style={[s.note, s.digits, { fontSize: 12 }]}
                  numberOfLines={1}
                >
                  {visited
                    ? '足迹 ' + visited + '/' + area.sites + '　摄影 ' + photos + ' 次'
                    : '等待探索　·　' + area.sites + ' 处地点'}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
const a = StyleSheet.create({
  card: { borderRadius: 13, overflow: 'hidden', backgroundColor: c.card, borderWidth: 1.5 },
});
