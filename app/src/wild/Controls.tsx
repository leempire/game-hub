import React from 'react';
import { Pressable, View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BattlePad } from '../StarfallTouch';
import { WorldPads } from '../WorldPads';
import { wildColors as c } from '../theme';
import { angle, meters, clamp } from '../ridge/world';
import { ledge } from './climb';
import { echo } from './pack';
import { progressText } from './weather';
import { faces } from './Watches';
import { duration, destination } from './trails';
import { timeOfDay } from './cycle';
import { rank, points, progress } from './sim';
import { s, Meter, type Glyph, type Layout } from './ui';

function Status({ game, state, width, height }: Layout) {
  const w = game.v,
    p = state.wolf;
  const small = width < 440 || height < 305;
  const gained = points(w, p);
  const task = w.data.hunt.story[p.chapter];
  const i = Math.floor(timeOfDay(w, p));
  const stage = w.data.cycle.phases[i];
  const storm = p.weather?.run;
  const run = p.trail?.run;
  const next = destination(w, p);
  const n = task ? Math.min(progress(p)[task.field], task.goal) : 0;
  return (
    <View style={{ position: 'absolute', left: 9, top: 8, width: small ? 146 : 178 }}>
      <Pressable
        testID="wild-level"
        onPress={() => game.open('learn')}
        accessibilityRole="button"
        accessibilityLabel={'天赋，等级' + rank(w, p)}
        style={[s.box, s.row, { paddingHorizontal: 6, height: small ? 46 : 52, gap: 6 }]}
      >
        <View
          style={[
            s.center,
            {
              width: 32,
              height: 32,
              borderColor: gained ? c.honey : c.line,
              borderWidth: 1,
              borderRadius: 16,
              backgroundColor: gained ? c.honey : c.faint,
            },
          ]}
        >
          <Text numberOfLines={1} style={[s.num, { fontSize: 15, color: gained ? c.ink : c.bone }]}>
            {rank(w, p)}
          </Text>
          {gained > 0 && (
            <View
              style={[
                s.center,
                {
                  position: 'absolute',
                  right: -4,
                  top: -5,
                  borderRadius: 8,
                  backgroundColor: c.copper,
                  width: 15,
                  height: 15,
                },
              ]}
            >
              <Ionicons name="add" size={13} color={c.bone} />
            </View>
          )}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          {(
            [
              ['flash', p.energy, c.leaf],
              ['nutrition', p.food, c.honey],
            ] as const
          ).map(([icon, value, color]) => (
            <View key={icon} style={[s.row, { gap: 4, height: 16 }]}>
              <Ionicons name={icon} size={13} color={color} />
              <View style={{ flex: 1 }}>
                <Meter value={value / 100} height={5} color={color} />
              </View>
              <Text
                testID={'wild-' + icon}
                numberOfLines={1}
                maxFontSizeMultiplier={1.08}
                style={[s.num, { width: 26, fontSize: 11, color: c.bone, textAlign: 'right' }]}
              >
                {Math.ceil(value)}
              </Text>
            </View>
          ))}
        </View>
      </Pressable>
      <Pressable
        testID="wild-task"
        accessibilityRole="button"
        onPress={() => game.open(storm ? 'weather' : run ? 'trials' : 'story')}
        style={[s.row, { height: 44, gap: 5, paddingHorizontal: 4 }]}
      >
        {storm?.id === 0 ? (
          <Ionicons
            name="arrow-up"
            size={16}
            color={c.honey}
            style={[s.shadow, { transform: [{ rotate: angle(storm.course - state.yaw) + 'rad' }] }]}
          />
        ) : (
          <Ionicons
            name={storm ? (storm.id === 1 ? 'rainy' : 'snow') : run ? 'flag' : faces[i]}
            size={16}
            color={c.honey}
            style={s.shadow}
          />
        )}
        <Text
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.1}
          style={[s.num, s.shadow, { flex: 1, color: c.bone, fontSize: small ? 12 : 13 }]}
        >
          {storm
            ? progressText(w, p)
            : run
              ? duration(p.tick - run.since, w.rules.rate) +
                '  ' +
                (next < 0 ? '捕猎' : w.data.places[next].name)
              : state.quarry >= 0
                ? stage.name + ' · ' + stage.title
                : task
                  ? task.task + ' ' + n + '/' + task.goal
                  : p.water
                    ? '家族团聚　自由潜游'
                    : p.air
                      ? '幼雕归巢　自由飞行'
                      : '族群重聚　自由探索'}
        </Text>
        <Ionicons name="chevron-forward" size={13} color={c.bone} style={s.shadow} />
      </Pressable>
    </View>
  );
}

function Bearing({ game, state, width, height }: Layout) {
  const p = state.wolf,
    signal = state.signal;
  const thermal = game.v.data.air?.lift[state.thermal];
  const basin = game.v.data.water,
    water = p.water;
  const shell = basin?.shells[state.shell];
  const depth = Math.max(0, -p.y);
  const arrowTo = state.route[0];
  const shelf = game.v.data.cat?.shelves[state.shelf];
  const waypoint = shelf
    ? { x: shelf[0], z: shelf[1], name: '岩台' }
    : shell
      ? { x: shell[0], z: shell[1], name: p.pod ? '回声礁' : '河蚌' }
      : thermal
        ? { x: thermal[0], z: thermal[1], name: '风线' }
        : game.v.data.places[state.mark];
  const air = p.air;
  const alt = Math.round(p.y - game.v.ground(p.x, p.z));
  const delta = waypoint ? Math.round(game.v.ground(waypoint.x, waypoint.z) - p.y) : 0;
  const guidance = thermal
    ? p.stealth
      ? '松开压翼'
      : '借风上升'
    : waypoint
      ? delta > 16
        ? '振翅升高'
        : delta < -16
          ? '压翼下降'
          : '巢穴标记'
      : air && air.thermal >= 0 && air.climbing
        ? '乘风上升'
        : (signal?.status ??
          (p.sprint ? '振翅上升' : p.stealth ? '压翼下降' : !air?.flying ? '推杆起飞' : '滑翔中'));
  const narrow = width < 525;
  const label = waypoint?.name ?? (signal ? game.v.data.species[signal.kind].name : '');
  const dir = arrowTo
    ? Math.atan2(arrowTo.x - p.x, p.z - arrowTo.z)
    : waypoint
      ? Math.atan2(waypoint.x - p.x, p.z - waypoint.z)
      : signal?.heading;
  const dist = waypoint ? meters(p, waypoint) : signal?.distance;
  const arrow = angle((dir ?? state.wind) - state.yaw);
  const degrees = (Math.round((state.yaw * 180) / Math.PI) + 360) % 360;
  const color = waypoint ? c.river : signal?.leap && state.canLeap ? c.honey : c.bone;
  return (
    <View
      style={{
        position: 'absolute',
        top: narrow ? (height < 320 ? 59 : 96) : 9,
        left: '50%',
        width: 154,
        marginLeft: -77,
        alignItems: 'center',
      }}
    >
      <Pressable
        testID="wild-bearing"
        onPress={() => game.open('map')}
        accessibilityRole="button"
        accessibilityLabel="目标和地图"
        style={[s.box, s.center, { minHeight: 46, width: 149, paddingVertical: 5, gap: 3 }]}
      >
        <View style={[s.row, { gap: 5 }]}>
          <Ionicons
            name="navigate"
            size={16}
            style={{ transform: [{ rotate: arrow - 0.7854 + 'rad' }] }}
            color={color}
          />
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.09}
            testID="wild-distance"
            style={[s.num, { color, width: 106, fontSize: 13, textAlign: 'center' }]}
          >
            {dist != null
              ? label + '　' + Math.ceil(dist) + ' m'
              : (air || water ? '航向　' : '风向　') + degrees + '°'}
          </Text>
        </View>
        <View style={[s.row, { gap: 5 }]}>
          {!air && !water && (
            <Ionicons
              name="arrow-up-outline"
              size={12}
              color={c.mist}
              style={{ transform: [{ rotate: state.wind - state.yaw + 'rad' }] }}
            />
          )}
          <Text
            maxFontSizeMultiplier={1.1}
            numberOfLines={1}
            testID="wild-guidance"
            style={[
              s.num,
              {
                fontSize: 11,
                color: air?.thermal != null && air.thermal >= 0 ? c.river : c.mist,
                textAlign: 'center',
                width: air || water ? 136 : undefined,
              },
            ]}
          >
            {water
              ? (arrowTo
                  ? '绕过岛岸'
                  : shell
                    ? '下潜贴近'
                    : waypoint
                      ? '巢穴标记'
                      : p.pod && p.pod.school >= 0
                        ? p.pod.formed
                          ? '合围完成'
                          : '正在围鱼'
                        : (signal?.status ?? (p.pod ? '回声感知' : '触须感知'))) +
                ' · ' +
                depth.toFixed(1) +
                ' m'
              : air
                ? p.sail && signal && !waypoint
                  ? guidance +
                    ' · ' +
                    (p.y >= p.beasts[signal.index].y! ? '高' : '低') +
                    Math.round(Math.abs(p.y - p.beasts[signal.index].y!)) +
                    ' m'
                  : guidance + ' · 离地 ' + alt + ' m'
                : shelf
                  ? ledge(game.v, p) >= 0
                    ? '点亮时跃台'
                    : '朝标记靠近'
                  : waypoint
                    ? '巢穴标记'
                    : (signal?.status ?? '嗅闻寻找足迹')}
          </Text>
        </View>
        {water && basin && (
          <View style={{ width: 133 }}>
            <Meter
              value={water.oxygen * 0.01}
              height={3}
              color={water.oxygen <= basin.low ? c.honey : c.river}
            />
            <Text
              testID="wild-oxygen"
              numberOfLines={1}
              maxFontSizeMultiplier={1.07}
              style={[
                s.num,
                {
                  fontSize: 11,
                  textAlign: 'center',
                  color: water.oxygen <= basin.low ? c.honey : c.bone,
                  marginTop: 3,
                },
              ]}
            >
              {water.gasping ? '自动换气' : p.y >= basin.breath ? '水面换气' : '剩余气息'}　
              {Math.ceil(water.oxygen)}%
            </Text>
          </View>
        )}
      </Pressable>
      {!narrow && (
        <Text numberOfLines={1} style={[s.num, s.shadow, { fontSize: 12, marginTop: 5, color: c.bone }]}>
          {'携带 ' + p.carry + '　储粮 ' + p.stock}
        </Text>
      )}
    </View>
  );
}

function Action({
  id,
  label,
  name,
  onPress,
  right,
  bottom,
  size,
  selected,
  strong,
  dim,
}: {
  id: string;
  label: string;
  name: Glyph;
  onPress: () => void;
  right: number;
  bottom: number;
  size: number;
  selected?: boolean;
  strong?: boolean;
  dim?: boolean;
}) {
  const fill = selected ? c.honey : strong ? c.cloud : c.glass,
    fg = selected ? c.black : dim ? c.stone : c.bone;
  return (
    <BattlePad
      testID={'wild-' + id}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      press={onPress}
      style={[
        s.center,
        {
          position: 'absolute',
          right,
          bottom,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: fill,
          borderWidth: strong ? 2 : 1,
          borderColor: selected ? c.bone : strong ? c.honey : c.line,
        },
      ]}
    >
      <Ionicons name={name} size={Math.floor(size * (strong ? 0.388 : 0.346))} color={fg} />
      <Text
        maxFontSizeMultiplier={1.03}
        numberOfLines={1}
        style={[s.num, { fontSize: strong ? 13 : 11.5, color: fg, marginTop: 1 }]}
      >
        {label}
      </Text>
    </BattlePad>
  );
}

export function Controls(props: Layout) {
  const { game, state, width, height } = props;
  const size = clamp(Math.min(width * 0.15, height * 0.153), 48, 64);
  const large = Math.floor(size * 1.32),
    r = 13;
  const sky = !!state.wolf.air;
  const water = !!state.wolf.water;
  const crags = game.v.data.cat,
    cat = state.wolf.cat;
  const climbable = !!crags && !!cat && ledge(game.v, state.wolf) >= 0;
  const jump = cat ? '跃扑' : water ? '突进' : sky ? '俯冲' : '扑跃';
  const p = state.wolf,
    pack = p.pack,
    family = game.v.data.family;
  const callHere = !!family && p.stock >= family.need && echo(game.v, p) >= 0;
  const wait = pack ? Math.ceil((pack.ready - p.tick) / game.v.rules.rate) : 0;
  const bright = state.canLeap && !!state.signal?.leap;
  const tip =
    state.notice ||
    (width > 970 && state.wolf.tick < 280
      ? p.sail
        ? 'WASD 飞行　G 回旋　R 振翅　C 压翼　空格俯冲'
        : p.pod
          ? 'WASD 游动　G 围猎　C 下潜　R 上浮　空格突进'
          : water
            ? 'WASD 游动　C 下潜　R 上浮　空格突进'
            : sky
              ? 'WASD 飞行　R 振翅　C 压翼　空格俯冲'
              : cat
                ? 'WASD 移动　G 跃台　空格跃扑'
                : 'WASD 移动　C 潜行　G 长嗥　空格扑跃'
      : '');
  const compact = width < 605;
  return (
    <WorldPads {...props} prefix="wild">
      <Status {...props} />
      <Bearing {...props} />
      <View style={[s.row, { position: 'absolute', top: 8, right: 8, gap: width < 441 ? 3 : 6 }]}>
        {(
          [
            [
              'eyes',
              state.opts.first ? 'eye' : 'eye-outline',
              '切换视角',
              () => game.option('first', !state.opts.first),
            ],
            ['map', 'map-outline', '领地地图', () => game.open('map')],
            ['pause', 'pause', '暂停', () => game.open('pause')],
          ] as const
        ).map(([key, icon, title, press]) => (
          <Pressable
            testID={'wild-' + key}
            key={key}
            onPress={press}
            accessibilityRole="button"
            accessibilityLabel={title}
            style={({ pressed }) => [
              s.box,
              s.center,
              { width: 44, height: 44, borderRadius: 22, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Ionicons name={icon} color={c.bone} size={20} />
          </Pressable>
        ))}
      </View>
      {state.opts.fps && (
        <View
          pointerEvents="none"
          style={[s.center, s.box, { position: 'absolute', top: 57, right: 11, width: 67, height: 23 }]}
        >
          <Text numberOfLines={1} testID="wild-fps" style={[s.num, { fontSize: 11, color: c.leaf }]}>
            {state.fps + ' FPS'}
          </Text>
        </View>
      )}
      <Action
        id="leap"
        label={
          state.wolf.leap
            ? jump
            : !state.canLeap && state.wolf.ready > state.wolf.tick
              ? ((state.wolf.ready - state.wolf.tick) / game.v.rules.rate).toFixed(1) + ' s'
              : jump
        }
        name={water ? 'flash' : sky ? 'arrow-down-circle' : 'paw'}
        right={r + 6}
        bottom={19}
        size={large}
        selected={bright}
        strong
        dim={!state.canLeap}
        onPress={() => game.jumpNow()}
      />
      <Action
        id="scent"
        label={p.pod ? '回声' : water ? '触须' : p.sail ? '追踪' : sky ? '鹰眼' : '嗅闻'}
        name={sky ? 'scan-outline' : 'radio-outline'}
        right={r + large + 13}
        bottom={15}
        size={size}
        selected={state.scent}
        onPress={() => game.scent()}
      />
      <Action
        id="stalk"
        label={water ? (state.mode === 1 ? '定深' : '下潜') : sky ? '压翼' : '潜行'}
        name={sky || water ? 'chevron-down' : 'footsteps-outline'}
        right={r + large - 2}
        bottom={size + 22}
        size={size}
        selected={state.mode === 1}
        onPress={() => game.stance(1)}
      />
      <Action
        id="dash"
        label={water ? (state.mode === 2 ? '定深' : '上浮') : sky ? '振翅' : '疾跑'}
        name={sky || water ? 'chevron-up' : 'flash-outline'}
        right={r}
        bottom={large + 26}
        size={size}
        selected={state.mode === 2}
        onPress={() => game.stance(2)}
      />
      {cat && crags && (
        <Action
          id="climb"
          name="layers-outline"
          right={r}
          bottom={large + size + 32}
          size={size}
          label={climbable ? (cat.until > p.tick && cat.last >= 0 ? '连跳' : '跃台') : '寻台'}
          selected={climbable && !p.leap && p.ready <= p.tick + 1 && p.energy >= crags.cost}
          dim={!!p.leap || (climbable && (p.energy < crags.cost || p.ready > p.tick + 1))}
          onPress={() => game.climb()}
        />
      )}
      {p.sail && (
        <Action
          id="soar"
          name="sync-outline"
          right={r}
          bottom={large + size + 32}
          size={size}
          label={p.sail.until > p.tick ? '上升' : '回旋' + (p.sail.charges || '')}
          selected={p.sail.charges > 0 && !p.leap && p.sail.until <= p.tick}
          dim={!p.sail.charges || !!p.leap}
          onPress={() => game.callPack()}
        />
      )}
      {p.pod && (
        <Action
          id="pod"
          name="people-outline"
          right={r}
          bottom={large + size + 32}
          size={size}
          label={
            p.pod.school >= 0
              ? p.pod.formed
                ? '合围'
                : '聚鱼'
              : p.pod.ready > p.tick
                ? Math.ceil((p.pod.ready - p.tick) / game.v.rules.rate) + ' s'
                : '围猎'
          }
          selected={p.pod.school >= 0 || p.pod.ready <= p.tick}
          dim={p.pod.school < 0 && p.pod.ready > p.tick}
          onPress={() => game.callPack()}
        />
      )}
      {!!pack && !!family && (
        <Action
          id="howl"
          name="megaphone-outline"
          right={r}
          bottom={large + size + 32}
          size={size}
          label={
            callHere
              ? '回应'
              : pack.caught > p.tick
                ? '已拦'
                : pack.target >= 0
                  ? '追击'
                  : wait > 0
                    ? wait + ' s'
                    : '长嗥'
          }
          selected={callHere || pack.target >= 0 || (!pack.joined && p.stock >= family.need)}
          dim={!callHere && (p.stock < family.need || (wait > 0 && pack.target < 0))}
          onPress={() => game.callPack()}
        />
      )}
      {!!tip && (
        <View
          pointerEvents="none"
          style={[
            a.notice,
            {
              bottom: compact ? (width < height ? 142 : 14) : 21,
              maxWidth: Math.max(106, Math.min(365, width < height ? width - 45 : width - 321)),
            },
          ]}
        >
          <Text
            testID="wild-hint"
            maxFontSizeMultiplier={1.03}
            numberOfLines={1}
            style={[s.label, s.num, { fontSize: compact ? 11.5 : 13 }]}
          >
            {tip}
          </Text>
        </View>
      )}
      {state.busy && (
        <View style={[s.fill, s.center, { backgroundColor: c.fog }]}>
          <Text style={s.heading}>同步足迹中</Text>
        </View>
      )}
    </WorldPads>
  );
}
const a = StyleSheet.create({
  notice: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 19,
    backgroundColor: c.glass,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
});
