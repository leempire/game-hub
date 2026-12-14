import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BattlePad } from '../StarfallTouch';
import { WorldPads } from '../WorldPads';
import { angle, bearing, clamp, meters } from '../ridge/world';
import { harvestColors as c } from '../theme';
import { Label, Meter, s, type Glyph, type Layout } from './ui';
import { amount, clock } from './farm';

function IconKey({
  id,
  glyph,
  title,
  press,
}: {
  id: string;
  glyph: Glyph;
  title: string;
  press: () => void;
}) {
  return (
    <BattlePad
      press={press}
      testID={'harvest-' + id}
      accessibilityLabel={title}
      style={[s.box, s.center, a.icon]}
    >
      <Ionicons name={glyph} color={c.paper} size={22} />
    </BattlePad>
  );
}
function Top(props: Layout) {
  const { width, height, game, state } = props,
    p = state.me,
    m = state.match,
    v = game.v.data;
  const slim = width < 578,
    small = height < 316 || slim;
  const i = Math.min(v.places.length - 1, m.mills);
  const target = m.targets[i],
    prev = i ? m.targets[i - 1] : (m.years?.base ?? 0);
  const rush = m.rush;
  const next = rush?.thresholds[rush.grade];
  const waiting = m.years && m.years.remaining > 0 && m.stock >= m.targets[m.targets.length - 1];
  return (
    <>
      <BattlePad
        accessibilityLabel="谷币与产量，打开工坊"
        press={() => game.open('garage')}
        testID="harvest-cash"
        style={[s.box, a.gauge, { width: small ? 143 : 174 }]}
      >
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <View style={s.row}>
            <View
              style={{
                borderRadius: 6,
                height: 11,
                width: 11,
                borderColor: c.paper,
                borderWidth: 1,
                backgroundColor: v.colors[p.seat],
              }}
            />
            <Label small>谷币</Label>
          </View>
          <Label id="harvest-coins" style={[a.value, s.gold]}>
            {amount(p.coins)}
          </Label>
        </View>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Label small style={{ color: c.dim }}>
            {small ? '产量' : '近三秒产量'}
          </Label>
          <Label small id="harvest-rate" style={a.value}>
            +{amount(state.rate)}/秒
          </Label>
        </View>
      </BattlePad>
      <BattlePad
        testID="harvest-mills"
        press={() => game.open(rush ? 'rush' : 'score')}
        accessibilityLabel={rush ? '丰收冲刺倒计时与改装' : '全队产量和磨坊进度'}
        style={[
          s.box,
          a.gauge,
          { left: slim ? 8 : (width - 206) * 0.5, width: slim ? 175 : 206, top: slim ? 67 : 8 },
        ]}
      >
        {rush ? (
          <>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Label id="harvest-countdown" small style={s.gold}>
                {clock(Math.ceil((rush.limit - m.frame) / v.rules.rate))}　
                {rush.grade ? rush.name : m.mills + '/5'}
              </Label>
              <Label id="harvest-mods" small style={{ color: p.draft?.available ? c.mint : c.paper }}>
                改装 {p.draft?.available ?? 0}
              </Label>
            </View>
            <Meter p={next ? m.stock / next : 1} />
            <Label id="harvest-total" small>
              {next ? amount(m.stock) + ' / ' + amount(next, true) : '全队 ' + amount(m.stock) + ' 份'}
            </Label>
          </>
        ) : (
          <>
            <View style={[s.row, { justifyContent: 'space-between' }]}>
              <Label small>
                {m.years ? '第' + (m.years.index + 1) + '年' : v.places[i].name}　{m.mills}/{v.places.length}
              </Label>
              <Label small style={s.gold}>
                ×{m.bonus}
              </Label>
            </View>
            <Meter p={(m.stock - prev) / Math.max(1, target - prev)} />
            <Label id="harvest-total" small>
              {waiting
                ? '产量已达标 · 再交 ' + m.years!.remaining + ' 单'
                : (m.years ? '' : '全队　') + amount(m.stock) + ' / ' + amount(target, true)}
            </Label>
          </>
        )}
      </BattlePad>
      <View style={[s.row, { position: 'absolute', right: 8, top: 8, gap: slim ? 4 : 6 }]}>
        <IconKey
          id="view"
          glyph={['car-sport-outline', 'scan', 'eye-outline'][state.view] as Glyph}
          press={() => game.camera()}
          title="切换视角"
        />
        <IconKey id="map" glyph="map-outline" press={() => game.open('map')} title="原野地图" />
        <IconKey id="menu" glyph="menu" press={() => game.open('pause')} title="农场菜单" />
      </View>
      {state.options.counter && (
        <View
          pointerEvents="none"
          style={[
            s.box,
            {
              position: 'absolute',
              top: slim && m.order ? 122 : 61,
              right: 10,
              width: 69,
              paddingVertical: 2,
            },
          ]}
        >
          <Label small id="harvest-fps" style={{ textAlign: 'center', color: c.mint }}>
            {state.fps} FPS
          </Label>
        </View>
      )}
    </>
  );
}

function Actions({ state, game, width, height }: Layout) {
  const { me, match } = state,
    v = game.v.data;
  const small = width < 452 || height < 339;
  const rad = small ? 57 : 66,
    big = small ? 70 : 80;
  const wind = match.frame < me.power,
    wait = !state.windReady;
  const sec = Math.ceil(((wind ? me.power : me.ready) - match.frame) / v.rules.rate);
  const useful = v.upgrades.filter((t, i) => t.prices[me.levels[i]] <= me.coins).length;
  function action(
    id: string,
    label: string,
    icon: Glyph,
    press: () => void,
    active: boolean,
    right: number,
    bottom: number,
    size = rad,
    accent = false,
  ) {
    const color = active ? c.ink : c.paper;
    return (
      <BattlePad
        testID={'harvest-' + id}
        press={press}
        accessibilityLabel={label}
        style={[
          s.box,
          s.center,
          {
            position: 'absolute',
            right,
            bottom,
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: active ? c.paper : c.border,
            backgroundColor: active ? (accent ? c.mint : c.gold) : c.glass,
          },
        ]}
      >
        <Ionicons name={icon} color={color} size={size >= 70 ? 28 : 21} />
        <Label small style={{ color, textAlign: 'center', width: size - 6 }}>
          {label}
        </Label>
      </BattlePad>
    );
  }
  return (
    <>
      {action(
        'wind',
        wind ? '顺风 ' + sec : wait ? sec + ' 秒' : '顺风',
        'flash',
        () => game.wind(),
        wind || !wait,
        15,
        15,
        big,
        wind,
      )}
      {action(
        'auto',
        state.me.pilot ? '接管' : state.cruise ? '停车' : '巡航',
        state.me.pilot || state.cruise ? 'pause' : 'play',
        () => game.auto(),
        !!state.me.pilot || state.cruise,
        25 + big,
        15,
        rad,
        true,
      )}
      {action('garage', '工坊', 'construct-outline', () => game.open('garage'), !!useful, 15, 24 + big)}
      {!!useful && (
        <View pointerEvents="none" style={[s.center, a.count, { bottom: rad + 10 + big, right: 12 }]}>
          <Label small>{useful}</Label>
        </View>
      )}
    </>
  );
}
export function Controls(props: Layout) {
  const { game, state, width, height } = props;
  const { field, me, mark, notice } = state,
    v = game.v;
  const small = width < 578,
    compact = height < 316;
  const site = me.pilot ? v.center(me.pilot.field) : (game.target() ?? (mark >= 0 ? v.center(mark) : null));
  const current = v.data.fields[field];
  const speed = Math.round(me.speed * 3.6);
  const info = notice || (!me.area ? '摇杆移动 · 右手转向' : '');
  const top = site ? (small ? 171 : 117) : small ? 126 : 69;
  const order = state.match.order,
    papers = me.papers ?? 0,
    stamps = me.available ?? 0;
  const lab = !!v.data.research && !!order;
  const festival = order ? Math.max(0, Math.ceil((order.until - state.match.frame) / v.rules.rate)) : 0;
  const widthLab = small ? Math.min(164, width - 200) : compact ? 143 : 174;
  const bottomW = clamp(width - 352, 114, 223);
  return (
    <WorldPads pointerOnly game={game} state={state} prefix="harvest" width={width} height={height}>
      <Top {...props} />
      <Actions {...props} />
      {lab && order && (
        <BattlePad
          testID="harvest-lab"
          accessibilityRole="button"
          accessibilityLabel="订单与研究"
          press={() => game.open('lab')}
          style={[
            s.box,
            s.center,
            {
              position: 'absolute',
              top: 67,
              ...(small ? { right: 8 } : { left: 8 }),
              width: widthLab,
              height: small ? 52 : 46,
              paddingHorizontal: 7,
              borderColor: papers || stamps ? c.gold : c.border,
            },
          ]}
        >
          <View style={[s.row, { width: '100%', justifyContent: 'space-between', gap: 2 }]}>
            <Label small style={papers || stamps ? s.gold : undefined} id="harvest-lab-count">
              {stamps ? '印记 ' + stamps : '研究 ' + papers}
            </Label>
            <Label small style={{ color: festival ? c.mint : c.paper }} id="harvest-contract">
              {festival ? '丰收 ' + festival + 's' : v.data.crops[order.crop].name}
            </Label>
          </View>
          <View style={{ width: '100%', marginTop: 3 }}>
            <Meter p={order.current / order.goal} />
          </View>
        </BattlePad>
      )}
      <View
        pointerEvents="none"
        style={[
          s.center,
          {
            position: 'absolute',
            top,
            left: small ? 8 : 190,
            right: !small ? 122 : state.options.counter && !site ? 84 : 8,
          },
        ]}
      >
        {!state.connected ? (
          <View style={[s.box, a.hint]}>
            <Label small style={s.gold}>
              正在重连，已停车
            </Label>
          </View>
        ) : (
          !!info && (
            <View style={[s.box, a.hint]}>
              <Label small>{info}</Label>
            </View>
          )
        )}
        {!!state.gain && !info && (
          <View style={[s.box, a.hint]}>
            <Label id="harvest-gain" style={s.gold}>
              +{amount(state.gain)}
            </Label>
          </View>
        )}
      </View>
      {site && (
        <BattlePad
          testID="harvest-guide"
          press={() => (me.pilot ? game.open('map') : game.align())}
          accessibilityLabel={state.seek >= 0 ? '对准寻宝方向' : me.pilot ? '查看自动作业' : '朝向已选田地'}
          style={[
            s.row,
            s.box,
            {
              position: 'absolute',
              left: small || !lab ? 8 : widthLab + 16,
              top: small ? 123 : 67,
              width: 156,
              height: 44,
              paddingHorizontal: 8,
            },
          ]}
        >
          <Ionicons
            name="arrow-up"
            size={21}
            color={c.gold}
            style={{ transform: [{ rotate: angle(bearing(me.x, me.z, site) - state.heading) + 'rad' }] }}
          />
          <Label small id="harvest-guide-status" style={s.fill}>
            {me.pilot
              ? (me.pilot.follow ? '跟单' : '自动') + ' · ' + site.name
              : state.seek >= 0
                ? '寻宝·' + site.name + ' ' + Math.round(meters(me, site)) + 'm'
                : site.name + '　' + Math.round(meters(me, site)) + ' m'}
          </Label>
        </BattlePad>
      )}
      {(!small || height > 413) && (
        <View
          pointerEvents="none"
          style={[
            s.box,
            s.center,
            {
              position: 'absolute',
              bottom: small ? 164 : 12,
              alignSelf: 'center',
              width: small ? 178 : bottomW,
              height: 46,
            },
          ]}
        >
          <Label small id="harvest-crop" style={{ color: current ? c.gold : c.dim }}>
            {current
              ? current.name +
                ' · ' +
                v.data.crops[current.crop].name +
                ' ×' +
                (state.match.yields?.[current.crop] ?? v.data.crops[current.crop].value)
              : state.match.train
                ? '赤岩高原'
                : state.match.flow
                  ? '山间小路'
                  : '原野通道'}
          </Label>
          <Label small id="harvest-speed">
            {state.match.train
              ? Math.ceil((state.match.train.due - state.match.frame) / v.rules.rate) +
                's 发车 · ' +
                v.data.crops[state.match.train.wanted].name +
                ' · +' +
                (state.match.train.permanent + state.match.train.extra) +
                '%'
              : state.match.flow && current?.zone != null && v.data.flow
                ? v.data.flow.wheels[current.zone].name +
                  ' ' +
                  (state.match.flow.progress[current.zone] === state.match.flow.goal
                    ? '已开闸'
                    : state.match.flow.progress[current.zone] + '/' + state.match.flow.goal) +
                  ' · +' +
                  state.match.flow.bonus +
                  '%'
                : speed + ' km/h　割幅 ' + me.width.toFixed(1) + ' m'}
          </Label>
        </View>
      )}
    </WorldPads>
  );
}
const a = StyleSheet.create({
  gauge: {
    position: 'absolute',
    top: 8,
    left: 8,
    height: 54,
    paddingHorizontal: 10,
    paddingVertical: 5,
    justifyContent: 'space-between',
  },
  value: { width: 74, textAlign: 'right' },
  icon: { height: 44, width: 44, borderRadius: 22 },
  hint: { maxWidth: '100%', paddingHorizontal: 13, paddingVertical: 5, marginBottom: 4 },
  count: {
    position: 'absolute',
    width: 21,
    height: 21,
    borderRadius: 11,
    backgroundColor: c.rust,
    borderWidth: 1,
    borderColor: c.paper,
  },
});
