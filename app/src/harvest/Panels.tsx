import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { useWebHeldKeys } from '../backGuard';
import { Terrain } from '../ridge/Map';
import { meters } from '../ridge/world';
import { Key, Label, Meter, s, type Glyph, type Layout } from './ui';
import { amount, clock } from './farm';
import { YearInfo } from './Years';
import { Lab } from './Lab';
import { Freight } from './Freight';
import { Wheels, Zones } from './Water';
import { Pilot } from './Pilot';
import { Rally } from './Rally';
import { KitchenPanel } from './Kitchen';
import { Hunt } from './Hunt';

function Garage({ state, game, width }: Layout) {
  const { me, match } = state,
    { upgrades } = game.v.data;
  const wide = width >= 612;
  return (
    <>
      <View style={[s.row, a.meta]}>
        <Label small id="harvest-budget" style={[s.gold, s.fill]}>
          {state.notice || '全队加成 ×' + match.bonus}
        </Label>
        <Label small>助手 +{amount(me.output ?? me.helper * match.bonus)}/秒</Label>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {upgrades.map((t, i) => {
          const level = me.levels[i],
            price = t.prices[level],
            next = t.levels[level + 1],
            can = price != null && price <= me.coins;
          const busy = state.pending !== -1 || !state.connected;
          const txt =
            price == null ? '已满级' : state.pending === i ? '改良中' : amount(price, true) + ' 谷币';
          return (
            <View
              key={i}
              testID={'harvest-row-' + i}
              style={[s.row, s.box, { height: 72, width: wide ? '49%' : '100%', paddingHorizontal: 9 }]}
            >
              {width > 365 && <Ionicons name={t.icon as Glyph} color={c.gold} size={20} />}
              <View style={s.fill}>
                <Label>
                  {t.name}　{level}/{t.prices.length}
                </Label>
                <Label small style={s.gold}>
                  {t.levels[level]}
                  {next != null ? ' → ' + next : ''} {t.unit}
                </Label>
                <Label small style={{ color: c.dim }}>
                  {t.note}
                </Label>
              </View>
              <Key
                label={txt}
                id={'buy-' + i}
                main={can}
                press={() => game.buy(i)}
                style={{ width: width < 350 ? 92 : 104, paddingHorizontal: 5 }}
                disabled={!can || busy}
              />
            </View>
          );
        })}
      </View>
      {match.order && game.v.data.research && (
        <Key
          id="garage-lab"
          icon="bulb-outline"
          label={'订单与研究　图纸 ' + (me.papers ?? 0)}
          press={() => game.open('lab')}
        />
      )}
      <Text style={s.note}>谷币归自己支配，花掉不会减少全队产量。助手会在你在线时自动生产。</Text>
    </>
  );
}

function Roster({ game, state }: Layout) {
  const { match, me } = state,
    { data: v } = game.v;
  return (
    <>
      <Label style={s.gold}>
        本季 {clock(match.frame / v.rules.rate)}　全队 {amount(match.stock)} 份　×{match.bonus}
      </Label>
      {match.rush && <Key id="team-rally" label="丰收冲刺 · 改装" press={() => game.open('rush')} />}
      <Freight state={state} game={game} />
      <Wheels state={state} game={game} />
      <View style={[s.box, { padding: 10, gap: 9 }]}>
        {match.years && <YearInfo game={game} state={state} />}
        {v.places.map((site, i) => {
          const start = i ? match.targets[i - 1] : (match.years?.base ?? 0);
          return (
            <View key={site.name} style={[s.row, { height: 26 }]}>
              <Ionicons
                name={match.mills > i ? 'checkmark-circle' : 'ellipse-outline'}
                color={match.mills > i ? c.mint : c.dim}
                size={17}
              />
              <Label small style={{ width: 73 }}>
                {site.name}
              </Label>
              <View style={s.fill}>
                <Meter p={(match.stock - start) / (match.targets[i] - start)} />
              </View>
              <Label small style={{ width: 65, textAlign: 'right' }}>
                {amount(match.targets[i], true)}
              </Label>
              <Label small style={[s.gold, { width: 32 }]}>
                ×{(match.years && v.years ? v.years.stages[match.years.index].bonus : v.multipliers)[i + 1]}
              </Label>
            </View>
          );
        })}
      </View>
      <Label>本季贡献{match.order ? '　已交 ' + match.order.batch + ' 单' : ''}</Label>
      {match.players.map((p) => (
        <View key={p.id} style={[s.box, { padding: 10 }]}>
          <View style={s.row}>
            <View style={[a.dot, { backgroundColor: v.colors[p.seat] }]} />
            <Label style={s.fill}>
              {p.id === me.id ? '我 · ' : ''}
              {p.name}
            </Label>
            <Label small style={p.departed || !p.online ? { color: c.dim } : s.gold}>
              {p.departed ? '已离开' : !p.online ? '离线' : amount(p.stock) + ' 份'}
            </Label>
          </View>
          <Label small style={{ color: c.dim }}>
            收割 {amount(p.area)} 格　珍稀 {amount(p.rare)}　助手 {amount(p.assisted)} 份
          </Label>
          {p.career && v.career && (
            <Label small style={{ color: c.mint }}>
              {v.career.ranks[p.career.rank].title} · {v.career.jobs[p.career.job]?.name ?? '未选岗'}
              　预计穗星 +{p.career.gain}
            </Label>
          )}
          {p.seals && (
            <Label small>
              田野 {p.seals[0]}　加工 {p.seals[1]}　集市 {p.seals[2]}
            </Label>
          )}
          {p.navigator != null && (
            <Label small style={{ color: c.dim }}>
              导航 {p.navigator + 1}　自动 {amount(p.guided ?? 0)} 格　
              {p.pilot ? (p.pilot.follow ? '跟单' : '作业') + ' · ' + v.fields[p.pilot.field].name : '未派车'}
            </Label>
          )}
          {!!p.tech && v.research && (
            <Label small style={{ color: c.mint }}>
              交货 {amount(p.fulfilled ?? 0)}　
              {v.research.tracks.map((t, i) => t.name + ' ' + p.tech?.[i]).join('　')}
            </Label>
          )}
        </View>
      ))}
    </>
  );
}

function Atlas({ state, game, width, height }: Layout) {
  const { me, match } = state,
    v = game.v,
    { data } = v;
  const side = Math.round(
    Math.max(162, Math.min(396, width - 64, width > 524 ? width * 0.412 : 352, height - 119)),
  );
  const px = side / (data.limit * 2);
  const xy = (x: number, z: number) => ({ left: (x + data.limit) * px, top: (z + data.limit) * px });
  const [selected, pick] = useState(
    me.pilot?.field ?? (state.mark >= 0 ? state.mark : Math.max(0, state.field)),
  );
  const assigned = match.players.filter(
    (p) => p.online && !p.departed && p.id !== me.id && p.pilot?.field === selected,
  ).length;
  const auto = me.navigator != null && data.pilot;
  const f = data.fields[selected],
    crop = data.crops[f.crop];
  return (
    <View
      style={{
        flexDirection: width > 524 ? 'row' : 'column',
        alignItems: width > 524 ? 'flex-start' : 'center',
        gap: 12,
      }}
    >
      <View
        testID="harvest-map-frame"
        style={{ width: side, height: side, borderRadius: 12, overflow: 'hidden' }}
      >
        <Terrain size={side} v={v} roads={false} />
        {data.fields.map((tile, i) => (
          <Pressable
            key={i}
            testID={'harvest-field-' + i}
            onPress={() => pick(i)}
            accessibilityLabel={tile.name}
            accessibilityRole="button"
            style={[
              a.plot,
              s.center,
              xy(tile.x, tile.z),
              {
                width: tile.cols * data.cell * px,
                height: tile.rows * data.cell * px,
                backgroundColor: c.crops[tile.crop],
                borderColor: selected === i ? c.paper : c.ink,
                borderWidth: selected === i ? 3 : 1,
              },
            ]}
          >
            <Label small style={{ color: c.ink }}>
              {i + 1}
            </Label>
            {match.players.some((p) => p.online && !p.departed && p.pilot?.field === i) && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  bottom: 1,
                  height: 4,
                  left: 3,
                  right: 3,
                  borderRadius: 3,
                  backgroundColor: c.ink,
                }}
              />
            )}
          </Pressable>
        ))}
        {data.rail && (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: side / 2 - 2,
              height: 4,
              backgroundColor: c.ink,
              borderColor: c.gold,
              borderTopWidth: 1,
              borderBottomWidth: 1,
            }}
          />
        )}
        {data.flow &&
          match.flow &&
          data.flow.wheels.map((w, i) => (
            <View
              pointerEvents="none"
              key={'wheel' + i}
              style={[
                a.mapMark,
                xy(w.x, w.z),
                {
                  backgroundColor: match.flow!.progress[i] >= match.flow!.goal ? c.mint : c.gold,
                  transform: [{ rotate: '45deg' }],
                },
              ]}
            />
          ))}
        {data.places.map((p, i) => (
          <View
            pointerEvents="none"
            key={i}
            style={[a.mapMark, xy(p.x, p.z), { backgroundColor: i < match.mills ? c.mint : c.ink }]}
          />
        ))}
        {match.players
          .filter((p) => !p.departed)
          .map((p) => (
            <View
              pointerEvents="none"
              key={p.id}
              style={[
                a.pin,
                s.center,
                xy(p.x, p.z),
                {
                  backgroundColor: data.colors[p.seat],
                  opacity: p.online ? 1 : 0.47,
                  borderColor: p.id === me.id ? c.paper : c.ink,
                },
              ]}
            >
              <Ionicons
                name="arrow-up"
                color={c.paper}
                size={14}
                style={{ transform: [{ rotate: (p.id === me.id ? state.heading : p.yaw) + 'rad' }] }}
              />
            </View>
          ))}
      </View>
      <View
        style={{
          gap: 7,
          alignSelf: 'stretch',
          flex: width > 524 ? 1 : undefined,
          minWidth: 0,
          justifyContent: 'center',
        }}
      >
        <Freight game={game} state={state} choose={pick} selected={f.crop} />
        <Zones game={game} state={state} zone={f.zone} choose={pick} />
        <View style={s.row}>
          <View style={[a.dot, { backgroundColor: c.crops[f.crop] }]} />
          <Label id="harvest-selected" style={s.fill}>
            {selected + 1} · {f.name}
          </Label>
          <Label small>{Math.round(meters(me, v.center(selected)))} m</Label>
        </View>
        <Label style={s.gold}>
          {crop.name}　×{match.yields?.[f.crop] ?? crop.value}　{crop.seconds} 秒再生
        </Label>
        {match.years?.crop === f.crop && data.years && (
          <Label small style={s.gold} id="harvest-prime">
            本年丰产 +{data.years.premium}%
          </Label>
        )}
        <Label small id="harvest-field-ready">
          成熟 {Math.round(v.uncut(selected, match.frame) * 100)}%　
          {auto ? '队友派车 ' + assigned + ' 台' : '珍稀金穗 ×' + data.rare}
        </Label>
        <Pilot state={state} game={game} index={selected} />
        <Key
          id="mark"
          label={me.pilot ? '接管并导航' : '向这里导航'}
          main={!match.pilot_ready}
          press={() => game.destination(selected)}
          icon="navigate"
        />
        {state.mark >= 0 && <Key label="清除标记" id="unmark" press={() => game.destination(-1)} />}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, maxHeight: 46 }}
          contentContainerStyle={{ gap: 6 }}
        >
          {data.fields.map((tile, i) => (
            <Key key={i} label={i + 1 + ' ' + tile.name} press={() => pick(i)} main={selected === i} />
          ))}
        </ScrollView>
        <Text style={s.note}>
          {auto
            ? '箭头显示车的位置，地块底部横线表示已派车。自动收割会在选定的田地往返，跟单会随订单换田。推摇杆或按方向键接管。'
            : '箭头代表收获车。选中田地后，点击导航可将视角对准它，再点巡航出发。遇到树和磨坊时需手动绕行。'}
        </Text>
      </View>
    </View>
  );
}

function Menu({ state, game, width, full, fullscreen }: Layout) {
  const o = state.options,
    two = width > 372;
  return (
    <>
      <Label small style={{ color: c.dim }}>
        已停车　·　队友和助手仍在工作
      </Label>
      <Key id="resume" label="继续驾驶" main icon="play" press={() => game.close()} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(
          [
            ['map', '原野地图', 'map-outline', () => game.open('map')],
            ['score', '本季贡献', 'people-outline', () => game.open('score')],
            ['home', '回到谷仓', 'home-outline', () => game.home()],
            ['help', '驾驶手册', 'book-outline', () => game.open('help')],
            [
              'sound',
              o.sound ? '声音 · 开' : '声音 · 关',
              o.sound ? 'volume-high' : 'volume-mute',
              () => game.option('sound', !o.sound),
            ],
            [
              'quality',
              o.quality === 'high' ? '画质 · 高清' : '画质 · 流畅',
              'options',
              () => game.option('quality', o.quality === 'high' ? 'low' : 'high'),
            ],
            [
              'adaptive',
              o.adaptive ? '动态分辨率 · 开' : '动态分辨率 · 关',
              'resize',
              () => game.option('adaptive', !o.adaptive),
            ],
            [
              'counter',
              o.counter ? '隐藏帧率' : '显示帧率',
              'speedometer',
              () => game.option('counter', !o.counter),
            ],
            ...(Platform.OS === 'web'
              ? [['full', full ? '退出全屏' : '进入全屏', 'expand', fullscreen]]
              : []),
            ['leave', '离开农场', 'exit-outline', () => game.open('exit')],
          ] as [string, string, Glyph, () => void][]
        ).map(([key, label, icon, press]) => (
          <Key
            key={key}
            label={label}
            id={'menu-' + key}
            press={press}
            icon={icon}
            style={{ width: two ? '48%' : '100%' }}
            disabled={key === 'home' && !state.connected}
          />
        ))}
      </View>
    </>
  );
}

function Guidance({ game }: Layout) {
  const { crops, rare, power } = game.v.data;
  return (
    <>
      <Label style={s.gold}>驾驶与巡航</Label>
      <Text style={s.note}>
        左手摇杆或 WASD 移动，右手拖动或 Q、E 转向。R 巡航，手动移动即可取消。V
        在跟车、俯视和驾驶视角间切换。X 对准导航目标或车头。水下车速较慢，卡住可从菜单回到谷仓。
      </Text>
      <Label style={s.gold}>开过就能赚谷币</Label>
      <Text style={s.note}>
        按 M 打开地图。初始每格收益为{crops.map((k) => k.name + ' ×' + k.value).join('、')}
        。亮金色的稀有谷穗再乘 {rare}
        。共享田地的同一格只能收一次，分头开往不同的田地效率更高。
      </Text>
      {!!game.v.data.pilot && (
        <>
          <Label style={s.gold}>自动作业</Label>
          <Text style={s.note}>
            交付首单或修好第一座磨坊后，在地图点田地，再选自动收割。作业中能逛工坊、研究和地图。升级导航仪可按订单和队友分工换田、在田中发动顺风。方向键、摇杆、R
            和暂停都能解除自动作业。
          </Text>
        </>
      )}
      <Label style={s.gold}>顺风、工坊与磨坊</Label>
      <Text style={s.note}>
        空格启动顺风，基础效果是提速、加宽并让每格收成变为 {power.value} 倍，每 {power.cooldown} 秒可用一次。B
        打开工坊改良收获车和雇用助手。地图点寻宝或按 H 追踪风仪零件，点方向箭头对准目标。T
        打开订单与研究。谷币各自使用，产量共同累计。丰收冲刺按三分钟结算，点倒计时或按 J
        改装，其他季长按复工进度结算。
      </Text>
    </>
  );
}
const titles = {
  garage: '改良工坊',
  lab: '订单与研究',
  hunt: '失落的风仪',
  kitchen: '谷物加工坊',
  rush: '丰收冲刺',
  map: '原野地图',
  pause: '风穗原野',
  help: '驾驶手册',
  score: '磨坊与车队',
  exit: '离开本季',
};
export function Panels(props: Layout & { exit: () => void; busy: boolean }) {
  const { game, state, height, exit, busy } = props;
  const p = state.panel;
  useWebHeldKeys(
    (key, repeated) => {
      if (
        key === 'escape' ||
        (p === 'lab' && key === 't') ||
        (p === 'garage' && key === 'b') ||
        (p === 'map' && key === 'm') ||
        (p === 'hunt' && key === 'h') ||
        (p === 'rush' && key === 'j') ||
        (p === 'kitchen' && key === 'k') ||
        (p === 'pause' && key === 'p')
      ) {
        if (!repeated) game.close();
        return true;
      }
      if (p === 'rush' && !repeated && /^[1-3]$/.test(key)) {
        game.draft(Number(key) - 1);
        return true;
      }
      if (p === 'garage' && !repeated && /^[1-5]$/.test(key)) {
        const index = Number(key) - 1;
        if (state.me.coins >= game.v.data.upgrades[index].prices[state.me.levels[index]]) game.buy(index);
        return true;
      }
      return false;
    },
    () => {},
    () => {},
    !!p,
    true,
  );
  if (!p) return null;
  const tight = height < 338;
  return (
    <View style={[s.cover, s.center, { backgroundColor: c.shade, padding: tight ? 6 : 12 }]}>
      <View
        style={[
          s.card,
          {
            width: '100%',
            maxHeight: '100%',
            maxWidth: p === 'pause' || p === 'exit' ? 484 : p === 'map' ? 810 : 722,
          },
        ]}
        testID={'harvest-panel-' + p}
      >
        <View style={[s.row, a.title, { height: tight ? 44 : 52 }]}>
          <Label style={[s.heading, s.fill, { height: 29 }]}>
            {p === 'map' && state.match.train
              ? '赤岩高原'
              : p === 'map' && state.match.flow
                ? '云溪梯田'
                : titles[p]}
          </Label>
          {!state.connected && (
            <Label small style={s.gold}>
              正在重连
            </Label>
          )}
          {(p === 'garage' || p === 'lab') &&
            state.match.millhouse &&
            game.v.data.kitchen &&
            state.me.kitchen && (
              <Key
                id="kitchen"
                label="加工"
                icon="restaurant-outline"
                main
                press={() => game.open('kitchen')}
              />
            )}
          {p === 'kitchen' && <Key id="kitchen-lab" label="研究" press={() => game.open('lab')} />}
          {p === 'map' && state.match.relics && game.v.data.relics && (
            <Key
              id="hunt"
              label={'寻宝 ' + state.match.relics.count + '/' + state.match.relics.pieces.length}
              icon="compass-outline"
              main
              press={() => game.open('hunt')}
            />
          )}
          {p === 'hunt' && (
            <Key id="hunt-map" label="地图" icon="map-outline" press={() => game.open('map')} />
          )}
          {(((p === 'garage' || p === 'lab') && (!state.match.millhouse || props.width >= 438)) ||
            (p === 'map' && (!state.match.relics || props.width > 514))) &&
            state.connected && (
              <Label small style={[s.gold, { width: 94, textAlign: 'right' }]}>
                余额 {amount(state.me.coins)}
              </Label>
            )}
          <Pressable
            testID="harvest-close"
            accessibilityRole="button"
            accessibilityLabel="关闭"
            onPress={() => game.close()}
            style={[s.center, { width: 44, height: 44 }]}
          >
            <Ionicons name="close" color={c.paper} size={25} />
          </Pressable>
        </View>
        <ScrollView
          key={p}
          style={{ flexShrink: 1 }}
          contentContainerStyle={[s.body, { padding: tight ? 8 : 12 }]}
        >
          {p === 'pause' && <Menu {...props} />}
          {p === 'lab' && <Lab {...props} />}
          {p === 'garage' && <Garage {...props} />}
          {p === 'map' && <Atlas {...props} />}
          {p === 'rush' && <Rally {...props} />}
          {p === 'kitchen' && <KitchenPanel {...props} />}
          {p === 'hunt' && <Hunt {...props} />}
          {p === 'score' && <Roster {...props} />}
          {p === 'help' && <Guidance {...props} />}
          {p === 'exit' && (
            <>
              <Text style={s.note}>
                离开会结束你这一季的劳动。已交付的产量会保留给队友，你的收获车和改良将退出本季。
              </Text>
              <Key id="stay" label="留下继续" press={() => game.close()} main disabled={busy} />
              <Key id="confirm-leave" label={busy ? '正在离开' : '确认离开'} press={exit} disabled={busy} />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}
const a = StyleSheet.create({
  title: { paddingLeft: 15, paddingRight: 6, borderBottomColor: c.border, borderBottomWidth: 1 },
  meta: { justifyContent: 'space-between' },
  dot: { width: 11, height: 11, borderRadius: 9, borderWidth: 1, borderColor: c.paper },
  plot: { position: 'absolute', borderRadius: 4 },
  mapMark: {
    position: 'absolute',
    width: 8,
    height: 8,
    marginLeft: -4,
    marginTop: -4,
    transform: [{ rotate: '45deg' }],
    borderColor: c.paper,
    borderWidth: 1,
  },
  pin: {
    position: 'absolute',
    width: 20,
    height: 20,
    marginLeft: -10,
    marginTop: -10,
    borderRadius: 11,
    borderWidth: 2,
  },
});
