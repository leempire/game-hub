import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { wildColors as c } from '../theme';
import { Terrain } from '../ridge/Map';
import { angle, clamp, meters } from '../ridge/world';
import { GAME_HELP } from '../help';
import { WeatherPanel } from './WeatherPanel';
import { s, Key, SwitchAnimal, Meter, type Layout, type Glyph } from './ui';
import { rank, progress, points } from './sim';
import type { Panel } from './hunt';
import { Young } from './Young';
import { Trails } from './Trails';
import { WatchKey, Watches } from './Watches';
import { marked } from './cycle';
const airTitles = { learn: '金雕的天赋', story: '飞越峡江', map: '台地与风线', controls: '飞行指南' };
const titles: Record<Exclude<Panel, null>, string> = {
  map: '领地与追踪',
  story: '迁徙故事',
  cycle: '晨昏追迹',
  trials: '归途试炼',
  young: '春日幼伴',
  weather: '风雪行踪',
  learn: '狼的天赋',
  settings: '画面与操作',
  pause: '野境追踪',
  leave: '返回游戏库',
  sync: '同步足迹',
  controls: '追踪指南',
};

const lakeTitles = { learn: '水獭的天赋', story: '湖湾的记号', map: '湖湾与河蚌', controls: '潜水指南' };
const oceanTitles = { learn: '虎鲸的天赋', story: '鲸群迁徙', map: '鲸湾与回声礁', controls: '围猎指南' };
const falconTitles = { learn: '游隼的天赋', story: '海风归航', map: '列岛与风线', controls: '俯冲指南' };
function titleOf(panel: Exclude<Panel, null>, sky: boolean, water = false, ocean = false, falcon = false) {
  if (falcon && panel in falconTitles) return falconTitles[panel as keyof typeof falconTitles];
  if (ocean && panel in oceanTitles) return oceanTitles[panel as keyof typeof oceanTitles];
  if (water && panel in lakeTitles) return lakeTitles[panel as keyof typeof lakeTitles];
  return sky && panel in airTitles ? airTitles[panel as keyof typeof airTitles] : titles[panel];
}
function Talents({ game, state, width }: Layout) {
  const v = game.v,
    p = state.wolf;
  const h = v.data.hunt,
    tier = rank(v, p),
    last = h.ranks[tier - 1],
    next = h.ranks[tier];
  const available = points(v, p);
  const small = width < 395;
  return (
    <>
      <View style={s.surface}>
        <View style={[s.row, { justifyContent: 'space-between' }]}>
          <Text style={[s.label, s.num]}>等级 {tier}</Text>
          <Text testID="wild-points" style={[s.label, s.num, { color: c.honey }]}>
            可用天赋点 {available}
          </Text>
        </View>
        <Meter value={next ? (p.xp - last) / (next - last) : 1} height={7} color={c.honey} />
        <Text numberOfLines={1} style={[s.desc, s.num]}>
          {next ? '经验 ' + p.xp + ' / ' + next + '　升级获得 1 点' : '所有能力已掌握'}
        </Text>
      </View>
      {h.talents.map((t, i) => {
        const level = p.talents[i],
          max = level >= t.cap;
        return (
          <View key={t.name} style={[s.row, s.surface, { paddingHorizontal: small ? 9 : 13 }]}>
            <View style={{ flex: 1, gap: 5 }}>
              <Text numberOfLines={1} style={[s.label, s.num]}>
                {t.name}　{level}/{t.cap}
              </Text>
              <Text style={[s.desc, s.num, { fontSize: small ? 11.5 : 13 }]} numberOfLines={1}>
                {t.desc} {level * t.step}
                {t.unit}
                {max ? '' : ' → ' + (level + 1) * t.step + t.unit}
              </Text>
            </View>
            <Key
              id={'learn-' + i}
              press={() => game.learn(i)}
              disabled={max || available === 0 || state.busy}
              label={max ? '已满' : '提升'}
              main={available > 0 && !max}
              style={{ minWidth: 63, paddingHorizontal: 10 }}
            />
          </View>
        );
      })}
      <Text style={s.note}>
        发现巢穴、完成故事和捕获猎物都能增加经验。
        {p.water
          ? p.pod
            ? '在海底听见一段鲸歌可以获得经验。'
            : '每处河蚌第一次靠近时都有经验。'
          : p.air
            ? '第一次借助每处上升气流也会获得经验。'
            : '潜行突袭还有额外经验。'}
      </Text>
    </>
  );
}

function Story({ game, state }: Layout) {
  const p = state.wolf,
    w = game.v;
  const chapters = w.data.hunt.story;
  const task = chapters[p.chapter];
  const climb = !!p.sail && task?.field === 'climbs';
  const combo = !!p.sail && task?.field === 'combo';
  const lift = !!p.air && (task?.field === 'soar' || task?.field === 'thermals');
  const shell = !!p.water && task?.field === 'shells';
  const shelf = !!p.cat && (task?.field === 'prints' || task?.field === 'chain');
  const target = p.cat
    ? ['hare', 'deer', 'goat'].indexOf(task?.field)
    : p.water
      ? ['carp', 'trout', 'gold'].indexOf(task?.field)
      : p.air
        ? ['hare', 'marmot', 'bird'].indexOf(task?.field)
        : -1;
  const goal = task ? Math.min(progress(p)[task.field], task.goal) : 0;
  return (
    <>
      {p.sail && (
        <View style={s.surface}>
          <Text style={[s.num, s.label]} numberOfLines={1} testID="wild-sail">
            回旋 {p.sail.charges}　高空截获 {p.sail.steep}　最高连击 {p.sail.best}
          </Text>
          <Text style={s.desc}>
            命中后用回旋抢高，体力恢复 {w.data.ride!.recover}。{w.data.ride!.combo / w.rules.rate}{' '}
            秒内再命中可连击。高出猎物 {w.data.ride!.drop} 米再俯冲有额外经验。
          </Text>
        </View>
      )}
      {p.weather && w.data.cycle.weather && (
        <Key
          id="weather-entry"
          label={'风雪行踪　' + p.weather.best.filter(Boolean).length + '/' + p.weather.best.length}
          icon="partly-sunny-outline"
          press={() => game.open('weather')}
        />
      )}
      {p.pup && w.data.cycle.pup && (
        <Key
          id="pup-entry"
          label={
            '幼伴 · ' + w.data.cycle.pup.name + '　' + p.pup.stage + '/' + w.data.cycle.pup.stages.length
          }
          icon="paw"
          press={() => game.open('young')}
        />
      )}
      <WatchKey game={game} state={state} />
      {p.trail && (
        <Key
          id="trial-entry"
          icon="flag-outline"
          press={() => game.open('trials')}
          label={'归途试炼　' + p.trail.best.filter(Boolean).length + ' / ' + p.trail.best.length}
        />
      )}
      {p.pod && (
        <Text style={[s.label, s.num]} numberOfLines={1} testID="wild-whales">
          围猎成功 {p.pod.sweeps} 次　单次最多 {p.pod.best} 条
        </Text>
      )}
      <View style={s.surface}>
        <Text style={[s.desc, s.num, { color: c.honey }]}>
          {task
            ? '第 ' + (p.chapter + 1) + ' 段　/　共 ' + chapters.length + ' 段'
            : p.cat
              ? '终章　/　踏雪归来'
              : p.water
                ? '终章　/　同伴重聚'
                : p.air
                  ? p.sail
                    ? '终章　/　追风归航'
                    : '终章　/　幼雕归巢'
                  : '终章　/　族群重聚'}
        </Text>
        <Text style={s.heading}>
          {task?.title ??
            (p.pod
              ? '鲸湾的歌声'
              : p.cat
                ? '双生谷的晨光'
                : p.water
                  ? '新巢的清晨'
                  : p.air
                    ? p.sail
                      ? '追风列岛'
                      : '北风过峡'
                    : '一同越冬')}
        </Text>
        <Text style={s.desc}>
          {task?.text ??
            (p.cat
              ? '两只小豹蜷在你身边。风雪停了，温暖的石缝里响起了呼噜声。回到雪岭，还能继续寻找岩台足迹。'
              : p.pod
                ? '从归潮门到白浪口，海面上接连升起背鳍。还可以和幼鲸继续围猎，潜到海底寻找余下的鲸歌。'
                : p.water
                  ? '幼獭们第一次独自游出了小湾。清晨的湖面上出现了许多道并排的水纹。剩下的河蚌和鱼群仍在等你。'
                  : p.air
                    ? p.sail
                      ? '候鸟在崖上落脚。也许明天会有新的海风，带你们一起飞得更远。'
                      : '风暴渐远，两只幼雕沿着你走过的风线上升，飞过了峡江。白石肩仍有风，你可以在整片台地自由滑翔。'
                    : '你在河湾留下的气味把族群带了回来。第一场雪来临时，巢中的食物足够大家一起度过寒夜。仍可回到原野，继续追猎。')}
        </Text>
        {task && (
          <>
            <Meter value={goal / task.goal} color={c.honey} />
            <Text style={[s.label, s.num]} numberOfLines={1}>
              {task.task}　{goal}/{task.goal}
            </Text>
            {task.field === 'stock' && (
              <Text style={s.note}>靠近任一巢穴中心或直接回巢，即可交出携带的口粮。</Text>
            )}
            <Key
              id="waypoint"
              label={
                climb
                  ? '回旋上升'
                  : combo
                    ? '追踪最近的鸟群'
                    : shelf
                      ? '寻找岩台'
                      : shell
                        ? p.pod
                          ? '寻找回声礁'
                          : '寻找最近的河蚌'
                        : lift
                          ? '寻找下一处风线'
                          : target >= 0
                            ? '追踪' + w.data.species[target].name
                            : '标记' + w.data.places[task.site].name
              }
              icon="location-outline"
              press={() =>
                climb
                  ? game.soarFromStory()
                  : combo
                    ? game.select(-1)
                    : shelf
                      ? game.findShelf()
                      : shell
                        ? game.findShell()
                        : lift
                          ? game.markThermal()
                          : target >= 0
                            ? game.select(target)
                            : game.markSite(task.site)
              }
              main
            />
          </>
        )}
      </View>
      <View style={s.row}>
        <Key id="story-map" icon="map-outline" press={() => game.open('map')} label="地图" style={a.flex} />
        <Key
          id="story-home"
          icon="home-outline"
          press={() => game.travel(0)}
          label={p.trail?.run ? '放弃回巢' : '回巢交粮'}
          disabled={state.busy}
          style={a.flex}
        />
      </View>
      <View style={s.surface}>
        <Text style={[s.label, s.num]}>
          携带 {p.carry}　巢中 {p.stock}　突袭 {p.hidden}
        </Text>
        <Text style={[s.desc, s.num]}>
          探索 {Math.floor(p.meters)} m　巢穴 {p.found.length}/{w.data.places.length}
        </Text>
        {w.data.species.map((prey, i) => (
          <View key={i} style={[s.row, { justifyContent: 'space-between' }]}>
            <Text style={[s.label, s.num]}>
              {prey.name} × {p.kills[i]}
            </Text>
            <Text style={[s.note, s.num]}>
              每只 {prey.rations} 口粮 · {prey.xp} 经验
            </Text>
          </View>
        ))}
      </View>
      {p.cat && w.data.cat && (
        <View style={s.surface}>
          <Text style={s.label}>
            岩台足迹　{p.cat.prints.length}/{w.data.cat.shelves.length}
          </Text>
          <Text style={s.desc}>
            点跃台或按 G 跳向金色爪印。落地后 {w.data.cat.link / w.rules.rate} 秒内跃上另一块岩台，恢复{' '}
            {w.data.cat.refund} 体力。每枚新足迹增加 {w.data.cat.prints} 经验。
          </Text>
          <Text style={s.desc}>
            从高出 {w.data.cat.drop} 米的地方跃扑，距离增加 {w.data.cat.gain} 米，捕获时多得 1 份口粮和{' '}
            {w.data.cat.bonus} 经验。
          </Text>
          <Text style={[s.note, s.num]} numberOfLines={1}>
            最长连跳 {p.cat.best}　高处伏击 {p.cat.drops}
          </Text>
          <Key id="shelves" icon="layers-outline" label="寻找岩台" press={() => game.findShelf()} />
        </View>
      )}
      {p.pack && w.data.family && (
        <View style={s.surface} testID="wild-family">
          <Text numberOfLines={1} style={[s.label, s.num]}>
            霜耳归来　{p.pack.kin.length}/{w.data.family.dens.length}
          </Text>
          <Text style={s.desc}>
            {p.pack.joined
              ? '霜耳在你身边。'
              : '巢中存够 ' + w.data.family.need + ' 份口粮，点长嗥或按 G 呼唤霜耳。'}
            朝 {w.data.family.distance} 米内的猎物长嗥，趁霜耳拦截时靠近扑击，额外获得 {w.data.family.food}{' '}
            份口粮和 {w.data.family.xp} 经验。
          </Text>
          <Text numberOfLines={1} style={[s.note, s.num]}>
            协作捕获 {p.pack.helped}　间隔{' '}
            {(w.data.family.cooldown - w.data.family.bonus * p.pack.kin.length) / w.rules.rate} 秒
          </Text>
          <Text style={s.desc}>
            在这些巢穴长嗥。每听到一次回应，间隔缩短 {w.data.family.bonus / w.rules.rate} 秒。
          </Text>
          {w.data.family.dens.map((i, j) => (
            <Key
              key={i}
              id={'family-' + i}
              label={
                w.data.places[i].name +
                ' · ' +
                w.data.family!.voices[j] +
                (p.pack!.kin.includes(i) ? ' 已归队' : '')
              }
              icon={p.pack!.kin.includes(i) ? 'checkmark-circle' : 'location-outline'}
              press={() => game.markSite(i)}
            />
          ))}
        </View>
      )}
      {chapters
        .slice(0, p.chapter)
        .reverse()
        .map((item) => (
          <View key={item.title} style={s.surface}>
            <Text style={[s.label, { color: c.leaf }]}>{item.title}　已完成</Text>
            <Text style={s.desc}>{item.text}</Text>
          </View>
        ))}
    </>
  );
}

function MapPanel({ game, state, width, height }: Layout) {
  const w = game.v,
    p = state.wolf,
    dens = w.data.places;
  const quarry = p.beasts[marked(w, p)];
  const nearest = dens.reduce((best, d, i) => (meters(p, d) < meters(p, dens[best]) ? i : best), 0);
  const [index, pick] = useState(state.mark >= 0 ? state.mark : nearest);
  const d = dens[index],
    known = p.found.includes(index);
  const wide = width > 536;
  const size = Math.floor(
    wide ? clamp(Math.min(width * 0.41, height - 126), 174, 308) : Math.min(280, width - 66),
  );
  const at = (x: number) => size * ((x / w.data.limit) * 0.5 + 0.5);
  return (
    <>
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: 'center', gap: 14 }}>
        <View style={{ width: size, height: size, borderRadius: 14, backgroundColor: c.bone }}>
          <View style={{ borderRadius: 14, overflow: 'hidden' }}>
            <Terrain v={w} size={size} roads={false} />
          </View>
          {(w.data.cat?.shelves ?? w.data.water?.shells)?.map(([x, z], i) => (
            <View
              key={'shell' + i}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: at(x) - 4,
                top: at(z) - 4,
                backgroundColor: (p.cat?.prints ?? p.water?.shells)?.includes(i) ? c.leaf : c.honey,
                borderRadius: 4,
                width: 8,
                height: 8,
                borderWidth: 1,
                borderColor: c.deep,
              }}
            />
          ))}
          {w.data.air?.lift.map(([x, z], i) => {
            const used = p.air?.used.includes(i);
            return (
              <View
                key={'air' + i}
                pointerEvents="none"
                style={[
                  s.center,
                  {
                    position: 'absolute',
                    left: at(x) - 7,
                    top: at(z) - 7,
                    width: 14,
                    height: 14,
                    borderRadius: 7,
                    backgroundColor: used ? c.ink : c.river,
                    borderWidth: 1,
                    borderColor: c.bone,
                  },
                ]}
              >
                <Ionicons name={used ? 'checkmark' : 'arrow-up'} size={11} color={used ? c.bone : c.ink} />
              </View>
            );
          })}
          {dens.map((site, i) => {
            const chosen = i === index;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={site.name}
                key={i}
                onPress={() => pick(i)}
                testID={'wild-pin-' + i}
                style={[
                  s.center,
                  {
                    position: 'absolute',
                    left: at(site.x) - 20,
                    top: at(site.z) - 20,
                    width: 40,
                    height: 40,
                  },
                ]}
              >
                <View
                  style={[
                    s.center,
                    {
                      borderWidth: chosen ? 2 : 1,
                      borderColor: c.bone,
                      borderRadius: 15,
                      width: chosen ? 28 : 23,
                      height: chosen ? 28 : 23,
                      backgroundColor: chosen ? c.rust : p.found.includes(i) ? c.ink : c.ash,
                    },
                  ]}
                >
                  <Text style={[s.label, s.num, { fontSize: 12 }]}>{i + 1}</Text>
                </View>
              </Pressable>
            );
          })}
          {quarry && !quarry.down && (
            <View
              pointerEvents="none"
              testID="wild-watch-pin"
              style={{ position: 'absolute', left: at(quarry.x) - 10, top: at(quarry.z) - 10 }}
            >
              <Ionicons name="star" size={20} color={c.honey} style={s.shadow} />
            </View>
          )}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: at(p.x) - 8,
              top: at(p.z) - 9,
              transform: [{ rotate: angle(state.yaw) - 0.7854 + 'rad' }],
            }}
          >
            <Ionicons name="navigate" color={c.clay} size={19} style={s.shadow} />
          </View>
        </View>
        <View style={[{ gap: 7 }, wide ? { flex: 1 } : { alignSelf: 'stretch' }]}>
          <Text style={[s.label, s.num]} numberOfLines={1}>
            {index + 1}　{d.name}　{Math.ceil(meters(p, d))} m
          </Text>
          <Text style={s.desc}>
            {p.pack && w.data.family?.dens.includes(index)
              ? p.pack.kin.includes(index)
                ? '已听到回应 · 族群在此重聚。'
                : '这里留有同伴的气味，进巢长嗥试试。'
              : d.note}
          </Text>
          <Key id="mark" label="标记方向" icon="location-outline" press={() => game.markSite(index)} />
          <Key
            id="travel"
            label={known ? (p.trail?.run ? '放弃试炼并回巢' : '回巢交粮') : '尚未抵达'}
            main={known}
            disabled={!known || state.busy}
            icon={known ? 'home-outline' : 'lock-closed-outline'}
            press={() => game.travel(index)}
          />
        </View>
      </View>
      {w.data.water && p.water && (
        <View style={s.surface}>
          <Text numberOfLines={1} style={[s.label, s.num]} testID="wild-shells">
            {p.pod ? '回声礁' : '湖底河蚌'}　{p.water.shells.length} / {w.data.water.shells.length}
          </Text>
          <Text style={s.note}>
            {p.pod
              ? '黄色圆点标出未发现的回声礁。上推摇杆穿过峡湾，跟着气泡潜到海底。'
              : '黄色圆点标出未发现的河蚌。向前游，靠近气泡后下潜到湖底。上浮可以回复气息。'}
          </Text>
          {p.water.shells.length < w.data.water.shells.length && (
            <Key
              id="seek"
              label={p.pod ? '寻找回声礁' : '寻找最近的河蚌'}
              icon="navigate-outline"
              press={() => game.findShell()}
            />
          )}
        </View>
      )}
      {w.data.air && p.air && (
        <View style={s.surface}>
          <Text numberOfLines={1} style={[s.label, s.num]}>
            上升气流　{p.air.used.length} / {w.data.air.lift.length}
          </Text>
          <Text style={s.note}>
            蓝色箭头标出上升气流。沿风线滑翔，松开压翼就能借风升高。初次利用的气流会在地图上打勾。
          </Text>
          {p.air.used.length < w.data.air.lift.length && (
            <Key id="wind" label="寻找下一处风线" icon="navigate-outline" press={() => game.markThermal()} />
          )}
        </View>
      )}
      <Text style={[s.label, { marginTop: 7 }]}>选择追踪目标</Text>
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {['最近的猎物', ...w.data.species.map((a) => a.name)].map((label, i) => (
          <Key
            key={i}
            main={state.filter === i - 1}
            label={label}
            id={'filter-' + (i - 1)}
            style={{ paddingHorizontal: 12 }}
            press={() => game.select(i - 1)}
          />
        ))}
      </View>
      {w.data.species.map((a) => (
        <Text key={a.name} style={s.desc}>
          {a.name} · {dens[a.site].name}　{a.note}
        </Text>
      ))}
    </>
  );
}

function Settings({ game, state, full, fullscreen }: Layout) {
  const o = state.opts;
  return (
    <>
      <View style={s.row}>
        {(['low', 'high'] as const).map((q) => (
          <Key
            key={q}
            label={q === 'high' ? '精细画质' : '流畅画质'}
            id={q}
            main={o.quality === q}
            style={a.flex}
            press={() => {
              if (o.quality !== q) game.option('quality', q);
            }}
          />
        ))}
      </View>
      {(
        [
          ['first', '第一人称'],
          ['assist', '追踪辅助'],
          ['sound', '声音'],
          ['fps', '显示帧率'],
          ['adaptive', '动态分辨率'],
        ] as const
      ).map(([k, label]) => (
        <Pressable
          key={k}
          testID={'wild-opt-' + k}
          accessibilityRole="switch"
          accessibilityState={{ checked: o[k] }}
          onPress={() => game.option(k, !o[k])}
          style={({ pressed }) => [
            s.surface,
            s.row,
            { minHeight: 48, justifyContent: 'space-between', opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Text style={s.label}>{label}</Text>
          <Text style={[s.label, { color: o[k] ? c.honey : c.mist }]}>{o[k] ? '已开启' : '已关闭'}</Text>
        </Pressable>
      ))}
      <Text style={s.note}>
        开启辅助后，
        {state.wolf.water
          ? state.wolf.pod
            ? '开启回声后上推摇杆，辅助追踪鱼群、调整深度。'
            : '开启触须后上推摇杆，辅助追踪猎物、调整深度。'
          : state.wolf.air
            ? '打开鹰眼或标记地图后，上推摇杆可跟随目标。'
            : '嗅闻时上推摇杆会跟随前方目标。'}
        拖动镜头可以暂时接管。帧率只统计实际绘制的画面。动态分辨率会在持续卡顿时暂时降低场景清晰度。
      </Text>
      <Text style={s.label}>镜头灵敏度</Text>
      <View style={s.row}>
        {[0.68, 1, 1.45].map((k, i) => (
          <Key
            key={k}
            label={['低', '中', '高'][i]}
            press={() => game.option('sensitivity', k)}
            style={a.flex}
            main={o.sensitivity === k}
          />
        ))}
      </View>
      {Platform.OS === 'web' && (
        <Key
          label={full ? '退出全屏' : '全屏显示'}
          press={fullscreen}
          icon={full ? 'contract-outline' : 'expand-outline'}
        />
      )}
    </>
  );
}

function Pause({ game, state, width, change }: Layout) {
  const nav: [Exclude<Panel, null>, string, Glyph][] = [
    ['map', '领地地图', 'map-outline'],
    ['story', '迁徙故事', 'book-outline'],
    ['cycle', '晨昏追迹', 'time-outline'],
    ['trials', '归途试炼', 'flag-outline'],
    ['young', '春日幼伴', 'paw'],
    ['weather', '风雪行踪', 'partly-sunny-outline'],
    ['learn', '狼的天赋', 'sparkles-outline'],
    ['settings', '画面设置', 'options-outline'],
    ['controls', '追踪指南', 'help-circle-outline'],
    ['leave', '返回游戏库', 'exit-outline'],
  ];
  return (
    <>
      <Text style={[s.desc, s.num]} testID="wild-summary" numberOfLines={1}>
        {state.saving ? '正在保存…' : '已保存'}　等级 {rank(game.v, state.wolf)}　储粮 {state.wolf.stock}
      </Text>
      <Key id="resume" label="继续追踪" icon="play" press={() => game.close()} main />
      <SwitchAnimal
        animal={
          state.wolf.sail
            ? 'falcon'
            : state.wolf.pod
              ? 'orca'
              : state.wolf.cat
                ? 'leopard'
                : state.wolf.water
                  ? 'otter'
                  : state.wolf.air
                    ? 'eagle'
                    : 'wolf'
        }
        small
        change={change}
        disabled={state.saving}
      />
      <View style={[s.row, { flexWrap: 'wrap' }]}>
        {nav
          .filter(
            ([k]) =>
              (k !== 'trials' || state.wolf.trail) &&
              (k !== 'young' || state.wolf.pup) &&
              (k !== 'weather' || state.wolf.weather),
          )
          .map(([k, label, icon]) => (
            <Key
              key={k}
              id={'to-' + k}
              label={
                titleOf(k, !!state.wolf.air, !!state.wolf.water, !!state.wolf.pod, !!state.wolf.sail) !==
                titles[k]
                  ? titleOf(k, !!state.wolf.air, !!state.wolf.water, !!state.wolf.pod, !!state.wolf.sail)
                  : label
              }
              icon={icon}
              style={{ width: width < 381 ? '100%' : '48%', flexGrow: 1, paddingHorizontal: 7 }}
              press={() => game.open(k)}
            />
          ))}
      </View>
    </>
  );
}

export function Panels(props: Layout) {
  const { state, game, width, height, reload, exit } = props;
  const { panel } = state;
  if (!panel) return null;
  const large = panel === 'map';
  const fixed = panel === 'sync';
  return (
    <View style={[s.fill, s.center, { backgroundColor: c.fog, padding: 9 }]}>
      <View
        testID={'wild-panel-' + panel}
        style={[a.panel, { width: Math.min(width - 18, large ? 687 : 489), maxHeight: height - 18 }]}
      >
        <View
          style={[s.row, { paddingHorizontal: 15, height: 51, borderBottomWidth: 1, borderColor: c.faint }]}
        >
          <Ionicons
            name={state.wolf.water ? 'water' : state.wolf.air ? 'paper-plane' : 'paw'}
            color={c.honey}
            size={19}
          />
          <Text numberOfLines={1} style={[s.heading, { fontSize: 18, flex: 1 }]}>
            {titleOf(panel, !!state.wolf.air, !!state.wolf.water, !!state.wolf.pod, !!state.wolf.sail)}
          </Text>
          {!fixed && (
            <Pressable
              testID="wild-close"
              accessibilityRole="button"
              accessibilityLabel="关闭"
              disabled={state.busy}
              onPress={() => game.close()}
              style={[s.center, { height: 44, width: 44, marginRight: -10 }]}
            >
              <Ionicons name="close" color={c.bone} size={25} />
            </Pressable>
          )}
        </View>
        <ScrollView key={panel} style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 10, padding: 14 }}>
          {panel === 'pause' ? (
            <Pause {...props} />
          ) : panel === 'weather' ? (
            <WeatherPanel {...props} />
          ) : panel === 'young' ? (
            <Young {...props} />
          ) : panel === 'trials' ? (
            <Trails {...props} />
          ) : panel === 'cycle' ? (
            <Watches {...props} />
          ) : panel === 'story' ? (
            <Story {...props} />
          ) : panel === 'map' ? (
            <MapPanel {...props} />
          ) : panel === 'learn' ? (
            <Talents {...props} />
          ) : panel === 'settings' ? (
            <Settings {...props} />
          ) : panel === 'controls' ? (
            GAME_HELP.wild.sections
              .filter(
                (t) =>
                  !/^(灰狼|金雕|水獭|雪豹|虎鲸|游隼)/.test(t.heading) ||
                  t.heading.startsWith(
                    state.wolf.sail
                      ? '游隼'
                      : state.wolf.pod
                        ? '虎鲸'
                        : state.wolf.cat
                          ? '雪豹'
                          : state.wolf.water
                            ? '水獭'
                            : state.wolf.air
                              ? '金雕'
                              : '灰狼',
                  ),
              )
              .map((t) => (
                <View style={s.surface} key={t.heading}>
                  <Text style={[s.label, { color: c.honey }]}>{t.heading}</Text>
                  <Text style={s.desc}>{t.body}</Text>
                </View>
              ))
          ) : panel === 'sync' ? (
            <>
              <Text style={s.desc}>{state.error}</Text>
              <Key id="retry" label="重试保存" main press={() => game.retry()} />
              <Key label="读取上次存档" press={reload} />
              <Key label="放弃未保存进度并返回" press={exit} />
            </>
          ) : (
            <>
              <Text style={s.desc}>
                {state.saving ? '正在同步本次足迹，请稍候。' : '足迹和口粮已保存。下次可以从这里继续。'}
              </Text>
              <Key id="exit" label="返回游戏库" press={exit} disabled={state.saving} main />
              <Key
                label={
                  state.wolf.cat
                    ? '留在雪岭'
                    : state.wolf.water
                      ? '留在湖湾'
                      : state.wolf.air
                        ? '留在台地'
                        : '留在河谷'
                }
                press={() => game.close()}
              />
            </>
          )}
        </ScrollView>
      </View>
    </View>
  );
}
const a = StyleSheet.create({
  panel: {
    backgroundColor: c.deep,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: 19,
    overflow: 'hidden',
  },
  flex: { flexGrow: 1, flexBasis: 0, paddingHorizontal: 8 },
});
