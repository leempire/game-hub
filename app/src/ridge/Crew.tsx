import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { createRoom, getRoom, joinRoom } from '../api';
import { useAuth } from '../auth';
import { FormInput } from '../ui';
import { ridgeColors as c } from '../theme';
import { byName, type Outing } from './party';
import { Key, s, type Layout, type Glyph } from './ui';
import { meters, type Gesture } from './world';

export function Companions({ toRoom, width }: Layout) {
  const { token } = useAuth();
  const [mode, choose] = useState<'new' | 'join'>('new');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const go = async () => {
    if (!token || busy || !toRoom) return;
    setError('');
    setBusy(true);
    try {
      let room;
      if (mode === 'new') room = await createRoom(token, 'ridge', null, password || null);
      else {
        const key = code.trim().toUpperCase();
        if (!/^[A-Z0-9]{6}$/.test(key)) throw Error('请输入六位房间号');
        if ((await getRoom(token, key)).game !== 'ridge') throw Error('这个房间没有在玩雾岭行记');
        if (!mounted.current) return;
        room = await joinRoom(token, key, password || null);
      }
      if (mounted.current) toRoom(room.code);
    } catch (e) {
      if (!mounted.current) return;
      setBusy(false);
      setError(e instanceof Error ? e.message : '暂时无法进入房间');
    }
  };
  const join = mode === 'join';
  return (
    <>
      <View style={s.row}>
        <Key
          testID="ridge-new-room"
          small
          style={a.tab}
          label="创建房间"
          icon="add-circle-outline"
          main={!join}
          disabled={busy}
          press={() => {
            choose('new');
            setError('');
            setPassword('');
          }}
        />
        <Key
          testID="ridge-join-room"
          small
          style={a.tab}
          label="加入房间"
          icon="enter-outline"
          main={join}
          disabled={busy}
          press={() => {
            choose('join');
            setError('');
            setPassword('');
          }}
        />
      </View>
      <Text style={s.note}>
        {join
          ? '问旅伴要六位房间号，也可以从好友邀请直接进房。'
          : '1 至 6 人同行。进房后在玩法设置中选景，分享房间号或邀请好友。结伴相册和个人存档分开保存。'}
      </Text>
      <View style={{ flexDirection: join && width > 440 ? 'row' : 'column', gap: 8 }}>
        {join && (
          <View style={a.field}>
            <FormInput
              label="房间号"
              testID="ridge-code"
              value={code}
              editable={!busy}
              autoCapitalize="characters"
              autoCorrect={false}
              onChangeText={setCode}
              maxLength={6}
              placeholder="六位房间号"
            />
          </View>
        )}
        <View style={a.field}>
          <FormInput
            label="密码（选填）"
            testID="ridge-pass"
            editable={!busy}
            value={password}
            secureTextEntry
            onChangeText={setPassword}
            placeholder="无密码留空"
            onSubmitEditing={() => void go()}
          />
        </View>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={[s.note, { color: c.warn }]}>
          {error}
        </Text>
      )}
      <Key
        label={busy ? '正在进入…' : join ? '和旅伴会合' : '前往房间选景'}
        testID="ridge-enter"
        main
        icon="people"
        disabled={busy}
        press={() => void go()}
      />
    </>
  );
}

const emotes: Record<Gesture, [string, Glyph]> = {
  wave: ['挥手', 'hand-left-outline'],
  cheer: ['欢呼', 'sparkles-outline'],
  heart: ['比心', 'heart-outline'],
};
export function Gestures({
  team,
  game,
  narrow = false,
}: {
  team: Outing;
  game: Layout['game'];
  narrow?: boolean;
}) {
  return (
    <View style={[s.row, { gap: 6 }]}>
      {team.emotes.map((p) => (
        <Key
          key={p}
          small
          label={emotes[p][0]}
          icon={emotes[p][1]}
          style={narrow ? a.small : a.tab}
          testID={'ridge-pose-' + p}
          press={() => game.act({ op: 'pose', pose: p })}
        />
      ))}
    </View>
  );
}

export function Crew({ state, game }: Layout) {
  const team = state.team!;
  return (
    <>
      <View style={s.spread}>
        <Text style={[s.strong, { flex: 1 }]} numberOfLines={1}>
          {team.name}
        </Text>
        <Text style={[s.note, s.digits]} numberOfLines={1}>
          {team.players.filter((m) => m.online).length} 人在线
        </Text>
      </View>
      <Gestures game={game} team={team} />
      <Key
        main
        icon="flag-outline"
        label="在这里集合"
        testID="ridge-marker"
        disabled={state.busy}
        press={() => game.act({ op: 'marker' })}
      />
      {team.players.map((p) => {
        const self = team.you === p.id;
        return (
          <View style={[s.card, s.row, a.line]} key={p.id} testID={'ridge-member-' + p.seat}>
            <Ionicons name="shirt" size={21} color={c.jackets[p.seat]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={s.strong}>
                {byName(team, p.id)}
              </Text>
              <Text numberOfLines={1} style={[s.note, s.digits]} testID={'ridge-distance-' + p.seat}>
                {p.id === team.host ? '房主 · ' : ''}
                {self ? '我' : !p.online ? '离线' : Math.round(meters(p, state.trip)) + ' m'} ·{' '}
                {p.photos} 张
              </Text>
            </View>
            {!self && (
              <Key
                label="去身旁"
                small
                style={{ paddingHorizontal: 10 }}
                testID={'ridge-meet-' + p.seat}
                disabled={state.busy || !p.online}
                press={() => game.act({ op: 'meet', target: p.id })}
              />
            )}
          </View>
        );
      })}
      <Text style={s.note}>
        发起集合会在地图和罗盘上标出你的位置。想和大家合影，打开相机切换到合影，按快门后等待倒计时。
      </Text>
    </>
  );
}
const a = StyleSheet.create({
  field: {
    flexGrow: 1,
    flexShrink: 1,
    backgroundColor: c.frost,
    borderRadius: 13,
    padding: 11,
    minWidth: 120,
  },
  tab: { flex: 1, paddingHorizontal: 5 },
  small: { paddingHorizontal: 9, borderRadius: 24 },
  line: { minHeight: 62, padding: 9 },
});
