import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GAME_HELP } from '../help';
import { ridgeColors as c } from '../theme';
import { Key, s, type Layout } from './ui';
import { Atlas } from './Map';
import { Crew, Companions } from './Crew';
import { byName } from './party';
import { Destinations } from './Destinations';
import { SavePhoto } from './SavePhoto';

function Settings({ state, game }: Layout) {
  const o = state.options;
  return (
    <>
      <Text style={s.section}>画质</Text>
      <View style={s.row}>
        <Key
          style={{ flex: 1 }}
          main={o.quality === 'high'}
          label="精细"
          testID="ridge-high"
          icon="sunny-outline"
          press={() => game.option('quality', 'high')}
        />
        <Key
          style={{ flex: 1 }}
          main={o.quality === 'low'}
          label="流畅"
          testID="ridge-low"
          icon="speedometer-outline"
          press={() => game.option('quality', 'low')}
        />
      </View>
      <Key
        label={o.adaptive ? '动态分辨率已开' : '动态分辨率已关'}
        icon="resize-outline"
        testID="ridge-adaptive"
        press={() => game.option('adaptive', !o.adaptive)}
      />
      <Text style={s.note}>
        流畅模式减少近景枝叶。动态分辨率在持续卡顿时降低场景清晰度，取景与回看照片保持原有分辨率。
      </Text>
      <Text style={s.section}>视角灵敏度</Text>
      <View style={s.row}>
        {[0.68, 1, 1.45].map((n, i) => (
          <Key
            key={i}
            label={['慢', '标准', '快'][i]}
            style={{ flex: 1 }}
            main={n === o.sensitivity}
            press={() => game.option('sensitivity', n)}
          />
        ))}
      </View>
      <Key
        label={o.sound ? '声音已开' : '声音已关'}
        icon={o.sound ? 'volume-high-outline' : 'volume-mute-outline'}
        testID="ridge-sound"
        press={() => game.option('sound', !o.sound)}
      />
      <Key
        label={o.guides ? '提示和网格已开' : '提示和网格已关'}
        icon="grid-outline"
        press={() => game.option('guides', !o.guides)}
      />
    </>
  );
}
function Journal({ state, game, width }: Layout) {
  const v = game.v.data,
    p = state.trip;
  const [photos, show] = useState((!!state.team || state.photo) && !!p.album.length);
  const columns = width >= 680;
  return (
    <View style={{ flex: 1, minHeight: 0 }}>
      <View style={[s.row, { paddingHorizontal: 13, paddingVertical: 10 }]}>
        <Key
          small
          label={'图鉴  ' + Object.keys(p.best).length + '/' + v.species.length}
          testID="ridge-species"
          style={{ flex: 1 }}
          main={!photos}
          press={() => show(false)}
        />
        <Key
          small
          label={'照片  ' + p.album.length}
          testID="ridge-photos"
          style={{ flex: 1 }}
          main={photos}
          press={() => show(true)}
        />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 16, gap: 10 }}>
        {photos ? (
          <>
            <Text style={s.note}>
              {state.team ? '全队共享相册。' : ''}保留最近 {v.rules.album}{' '}
              张照片，图鉴另存各物种的最高分照片。
            </Text>
            {!p.album.length && (
              <View style={s.card}>
                <Text style={s.strong}>还没有照片</Text>
                <Text style={s.note}>举起相机，拍下沿途风景或图鉴里的动物。</Text>
              </View>
            )}
            {p.album.map((shot, i) => (
              <Pressable
                key={shot.no}
                onPress={() => game.review(shot)}
                accessibilityRole="button"
                style={[s.card, s.row, { minHeight: 66 }]}
                testID={'ridge-picture-' + i}
              >
                <Ionicons
                  name={
                    shot.group ? 'people-outline' : shot.kind == null ? 'image-outline' : 'paw-outline'
                  }
                  color={c.gold}
                  size={27}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.strong} numberOfLines={1}>
                    {shot.group
                      ? '合影留念'
                      : shot.kind == null
                        ? (v.name ?? '湖区') + '风景'
                        : v.species[shot.kind].name}
                    {shot.seen?.length ? ' · ' + shot.seen.length + ' 人入镜' : ''}
                  </Text>
                  <Text style={[s.note, s.digits]} numberOfLines={1}>
                    {v.places[shot.site].name} ·{' '}
                    {state.team && shot.author
                      ? byName(state.team, shot.author) + ' 摄'
                      : shot.zoom + '×'}
                  </Text>
                </View>
                <Text style={[s.section, s.digits]} numberOfLines={1}>
                  {shot.kind == null ? '' : shot.score + ' 分'}
                </Text>
                <Ionicons name="chevron-forward" size={18} color={c.pale} />
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <Text style={s.note}>
              沿线寻找动物，拍照后即可点亮图鉴。靠近栖息地时可以举起相机变焦观察。
            </Text>
            <View
              style={{
                flexDirection: columns ? 'row' : 'column',
                flexWrap: columns ? 'wrap' : 'nowrap',
                gap: 10,
              }}
            >
              {v.species.map((sp, index) => {
                const shot = p.best[index];
                return (
                  <View key={index} style={[s.card, columns && { width: '49%' }]}>
                    <View style={s.spread}>
                      <View style={s.row}>
                        <Ionicons
                          name={shot ? 'checkmark-circle' : 'paw-outline'}
                          size={22}
                          color={shot ? c.gold : c.pale}
                        />
                        <Text style={s.strong}>{sp.name}</Text>
                      </View>
                      <Text style={[s.section, s.digits]} numberOfLines={1}>
                        {shot ? '最佳 ' + shot.score + ' 分' : '尚未拍到'}
                      </Text>
                    </View>
                    <Text style={s.note}>{sp.note}</Text>
                    <View style={[s.row, { marginTop: 'auto' }]}>
                      <Key
                        label={v.places[sp.site].name}
                        small
                        icon="location-outline"
                        style={{ flex: 1, paddingHorizontal: 4 }}
                        press={() => game.choose(sp.site)}
                        testID={'ridge-track-' + index}
                      />
                      {shot && (
                        <Key
                          small
                          label="看照片"
                          main
                          press={() => game.review(shot)}
                          testID={'ridge-best-' + index}
                        />
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}
function Review({ state, game }: Layout) {
  const { shot } = state,
    world = game.v.data;
  const [clean, setClean] = useState(false);
  if (!shot) return null;
  return (
    <View style={s.fill} testID="ridge-review">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={clean ? '显示照片信息' : '隐藏照片信息'}
        style={s.fill}
        onPress={() => setClean(!clean)}
      />
      {!clean && (
        <>
          <Key
            label="返回手记"
            icon="chevron-back"
            testID="ridge-review-back"
            style={{ position: 'absolute', left: 12, top: 12 }}
            press={() => game.close()}
          />
          <View style={{ position: 'absolute', right: 12, top: 12 }}>
            <SavePhoto key={shot.no} game={game} shot={shot} />
          </View>
          <View pointerEvents="none" style={[a.caption, { left: 14, bottom: 14, maxWidth: '90%' }]}>
            <Text numberOfLines={1} style={s.strong}>
              {shot.group
                ? '合影留念'
                : shot.kind == null
                  ? (world.name ?? '湖区') + '风景'
                  : world.species[shot.kind].name + '   ' + shot.score + ' 分'}
            </Text>
            {state.team && shot.author && (
              <Text numberOfLines={1} style={s.note}>
                {byName(state.team, shot.author)} 摄
                {shot.seen?.length
                  ? ' · ' + shot.seen.map((id) => byName(state.team!, id)).join('、')
                  : ''}
              </Text>
            )}
            <Text numberOfLines={1} style={[s.note, s.digits]}>
              {world.places[shot.site].name} / {shot.zoom}× / #{shot.no}
            </Text>
          </View>
        </>
      )}
    </View>
  );
}

function Menu(props: Layout) {
  const { state, game, full, fullscreen, exit, reload } = props;
  const panel = state.panel,
    p = state.trip;
  const team = state.team;
  if (panel === 'companions') return <Companions {...props} />;
  if (panel === 'crew' && team) return <Crew {...props} />;
  if (team && (panel === 'finish' || panel === 'leave')) {
    const host = team.host === team.you;
    const finish = panel === 'finish';
    return (
      <>
        <Text style={s.text}>
          {finish
            ? '结束后，全队可以在战绩中重看同行相册，返回房间还能再选一个目的地。'
            : '离开后将无法再加入本次徒步。' +
              (host ? '如要为全队保存同行相册，请选择结束行程。' : '其他旅伴可以继续探索。')}
        </Text>
        <Key label="继续探索" press={() => game.close()} />
        {host && (
          <Key
            label={finish ? '确认结束行程' : '结束全队行程'}
            main
            testID={finish ? 'ridge-finish-confirm' : 'ridge-finish'}
            disabled={state.busy}
            press={() => (finish ? game.act({ op: 'finish' }) : game.open('finish'))}
          />
        )}
        {!finish && <Key label="离开队伍" testID="ridge-exit" press={exit} />}
      </>
    );
  }
  if (panel === 'sync')
    return (
      <>
        <Text style={s.text}>{state.error}</Text>
        <Text style={s.note}>重试会再次发送刚才的操作。重新载入会以账号最近一次保存的行程为准。</Text>
        <Key label="重试保存" testID="ridge-retry" main press={() => game.retry()} />
        <Key label="重新载入" press={reload} testID="ridge-reload" />
        <Key label="放弃未保存的操作并退出" press={exit} />
      </>
    );
  if (panel === 'settings') return <Settings {...props} />;
  if (panel === 'guide')
    return (
      <>
        {GAME_HELP.ridge.sections.map(({ heading, body }) => (
          <View style={{ gap: 4 }} key={heading}>
            <Text style={s.section}>{heading}</Text>
            <Text style={s.text}>{body}</Text>
          </View>
        ))}
      </>
    );
  if (panel === 'leave')
    return (
      <>
        <Text style={s.text}>
          {state.saving ? '正在保存本次行程…' : '行程已保存。下次可以从这里继续。'}
        </Text>
        <Key label="继续探索" press={() => game.close()} />
        <Key label="返回游戏库" testID="ridge-exit" main disabled={state.saving} press={exit} />
      </>
    );
  return (
    <>
      <View style={[s.row, { justifyContent: 'space-between' }]}>
        <Text style={[s.note, s.digits]} numberOfLines={1}>
          里程 {(p.meters / 1000).toFixed(2)} km 足迹 {p.found.length}/{game.v.data.places.length}
        </Text>
        <Text style={s.section} numberOfLines={1}>
          {team ? '结伴中' : state.saving ? '保存中' : '已保存'}
        </Text>
      </View>
      <Key label="继续探索" main icon="play" press={() => game.close()} testID="ridge-resume" />
      {team && team.host === team.you && (
        <Key
          label="结束全队行程"
          icon="flag-outline"
          testID="ridge-finish"
          press={() => game.open('finish')}
        />
      )}
      <View style={s.row}>
        <Key
          label="设置"
          style={{ flex: 1 }}
          icon="options-outline"
          press={() => game.open('settings')}
          testID="ridge-settings"
        />
        <Key
          label="指南"
          style={{ flex: 1 }}
          icon="help-circle-outline"
          press={() => game.open('guide')}
        />
      </View>
      <View style={s.row}>
        <Key
          label="回正视角"
          small
          style={{ flex: 1, paddingHorizontal: 6 }}
          press={() => {
            game.recenter();
            game.close();
          }}
        />
        {Platform.OS === 'web' && (
          <Key
            label={full ? '退出全屏' : '横屏全屏'}
            small
            style={{ flex: 1, paddingHorizontal: 6 }}
            press={fullscreen}
          />
        )}
      </View>
      {props.toArea && !!game.v.data.areas?.length && (
        <Key
          label="切换目的地"
          icon="earth-outline"
          testID="ridge-areas"
          press={() => game.open('areas')}
        />
      )}
      <Key
        label={team ? '离开队伍' : '结束徒步'}
        icon="log-out-outline"
        testID="ridge-leave"
        press={() => game.open('leave')}
      />
    </>
  );
}

export function Panels(props: Layout) {
  const { game, state, height } = props;
  const { panel } = state;
  if (!panel) return null;
  if (panel === 'review') return <Review {...props} />;
  const big = panel === 'areas' || panel === 'map' || panel === 'journal';
  const heading = {
    crew: '旅伴',
    companions: '结伴徒步',
    finish: '结束全队行程？',
    areas: '选择目的地',
    map: game.v.data.name ?? '山谷地图',
    journal: '野外手记',
    pause: state.team ? '徒步菜单' : '暂停徒步',
    settings: '设置',
    guide: '野外指南',
    leave: state.team ? '离开队伍？' : '返回游戏库？',
    sync: '暂未保存',
  }[panel];
  return (
    <View testID={'ridge-panel-' + panel} style={s.overlay}>
      <View
        style={[
          s.surface,
          { maxWidth: big ? 932 : panel === 'guide' ? 644 : 458 },
          big && { height: Math.min(height - 24, 604) },
        ]}
      >
        <View style={s.header}>
          <Text numberOfLines={1} style={[s.heading, { flex: 1 }]}>
            {heading}
          </Text>
          {panel === 'map' && (
            <Text numberOfLines={1} style={[s.note, s.digits]}>
              足迹 {state.trip.found.length}/{game.v.data.places.length}
            </Text>
          )}
          {panel !== 'sync' && (
            <Key label="关闭" testID="ridge-close" icon="close" iconOnly press={() => game.close()} />
          )}
        </View>
        {panel === 'areas' ? (
          <Destinations {...props} />
        ) : panel === 'map' ? (
          <Atlas {...props} />
        ) : panel === 'journal' ? (
          <Journal {...props} />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ padding: 16, gap: 11 }}
          >
            <Menu {...props} />
          </ScrollView>
        )}
      </View>
    </View>
  );
}
const a = StyleSheet.create({
  caption: {
    position: 'absolute',
    backgroundColor: c.shade,
    borderRadius: 13,
    paddingHorizontal: 19,
    paddingVertical: 12,
    gap: 3,
  },
});
