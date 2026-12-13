import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Room, RoomPlayer } from './api';
import { portraits, type Summary } from './starfall';
import { colors, starfallColors as c } from './theme';

export const teams = ['苍蓝', '赤曜'];

export function StarfallLobby({ room, me, send }: {
  room: Room; me: RoomPlayer; send: (msg: Record<string, unknown>) => void;
}) {
  const pick = (op: string, index?: number) => send({ type: 'starfall_pick', op, index });
  const current = room.heroes?.[me.hero!];
  if (!current) return null;
  // The previous server reports only a fixed total during a rolling upgrade.
  const fixedTeamSize = room.max_players == null ? undefined : room.max_players/2;
  const target = room.fill_target ?? fixedTeamSize;
  const canFill = target != null && room.players.length < target * 2;
  return <View style={s.panel}>
    <View style={s.row}>{teams.map((name, i) => {
      const count = room.players.filter(p => p.team === i).length;
      const full = fixedTeamSize != null && count >= fixedTeamSize;
      return <View style={{ flex: 1 }} key={name}>
        <Pressable testID={'starfall-team-'+i} accessibilityRole="button" accessibilityState={{selected:me.team===i}}
          disabled={me.team === i || full} onPress={() => pick('team', i)} style={[s.button,
          me.team === i && { borderColor: c.teams[i], borderWidth: 2 }]}>
          <Text style={s.label}>{me.team === i ? '我方' : '加入'} · {name} {count} 人</Text>
        </Pressable>
        {me.is_host && !full && <Pressable accessibilityRole="button" testID={'starfall-add-'+i} style={s.button} onPress={() => send({ type: 'add_bot', team: i })}>
          <Text style={s.gold}>＋ {name}人机</Text></Pressable>}
      </View>;
    })}</View>
    <View style={s.heroes}>{room.heroes?.map((hero, i) => <Pressable key={hero.name} accessibilityRole="button"
      accessibilityState={{ selected: i === me.hero }} onPress={() => pick('hero', i)}
      style={[s.hero, i === me.hero && { borderColor: c.gold, backgroundColor: c.halo }]}>
      <Image source={portraits[i]} style={{ width: '100%', height: 52 }} resizeMode="contain" />
      <Text style={s.label}>{hero.name}</Text>
    </Pressable>)}</View>
    <Text style={s.gold}>{current.role} · {current.name}　生命 {current.hp}　攻击 {current.power}</Text>
    <Text style={s.label}>{current.text}</Text>
    {me.is_host && canFill && <Pressable accessibilityRole="button" testID="starfall-fill" style={s.button} onPress={() => pick('fill')}>
      <Text style={s.gold}>一键补齐人机</Text>
      <Text style={s.hint}>补到 {target} 对 {target} · 新增 {target*2-room.players.length} 名人机</Text>
    </Pressable>}
    {fixedTeamSize == null && <Text testID="starfall-roster" style={s.hint}>可直接按当前人数开局，支持单人和人数不等的队伍。空队保留兵线和防御塔。</Text>}
  </View>;
}

export function StarfallStandings({ data }: { data: Summary }) {
  const scores = data.zone?.scores ?? data.scores;
  return <View>{data.mode === 'conduit' && scores && <Text style={{color: colors.primary, fontWeight:'bold'}}>
    灵脉争夺 · 苍蓝 {scores[0]}　赤曜 {scores[1]}
  </Text>}{teams.map((team, i) => <View key={team} style={{ marginVertical: 6 }}>
    <Text style={{ color: colors.text, fontWeight: 'bold' }}>{team} · 击败 {data.kills[i]} {data.winner === i ? '· 胜利' : ''}</Text>
    {data.roster.filter(p => p.team === i).map(p => <View key={p.id} style={s.row}>
      <Text numberOfLines={1} style={{ color: colors.text, flex: 1 }}>{p.name}</Text>
      <Text style={{ color: colors.textSecondary }}>{p.level ? 'Lv.'+p.level+' ' : ''}{p.hero}　{p.kills} / {p.deaths}{p.assists!=null ? ' / '+p.assists : ''}{data.mode==='conduit' ? ' · 占领'+(p.control??0)+'秒' : ''}{p.departed && ' · 退出'}</Text>
    </View>)}
  </View>)}</View>;
}
const s = StyleSheet.create({
  panel: { backgroundColor: c.ink, padding: 10, borderRadius: 16, marginVertical: 10, gap: 9 },
  row: { flexDirection: 'row', gap: 4, alignItems: 'center', paddingVertical: 3 },
  heroes: { flexDirection: 'row', justifyContent:'center', flexWrap:'wrap', gap: 5 },
  hero: { flexBasis: '21%', maxWidth: 86, flexGrow: 1, minWidth: 51, paddingVertical: 5, borderWidth: 1, borderRadius: 8, borderColor: c.glass },
  hint: { color: c.steel, fontSize: 12, lineHeight: 18 },
  label: { color: c.pearl, textAlign: 'center', fontSize: 13, fontWeight: '600' },
  gold: { color: c.gold, textAlign: 'center', fontWeight: '700', fontSize: 13 },
  button: { alignItems: 'center', justifyContent: 'center', minHeight: 46, borderWidth: 1, borderColor: c.brass,
    borderRadius: 8, backgroundColor: c.glass, marginVertical: 2 },
});
