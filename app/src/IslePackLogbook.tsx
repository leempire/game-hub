import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiFetch } from './api';
import { useAuth } from './auth';
import { AppModal } from './ui';
import { isleColors as c } from './theme';
import { badgeTone, IsleButton, Sprite, Stars } from './IslePackArt';
import type { Badge, Earned } from './islePack';

type Medal = Badge & {
  key: string;
  label: string;
  count: number;
  goal: number;
  unlocked: boolean;
  pair: string[] | null;
};
type RecordBook = {
  xp: number;
  level: number;
  floor: number;
  next: number;
  games: number;
  wins: number;
  chain: number;
  badge: string;
  starter: string;
  badges: Medal[];
  species: number;
  names: Record<string, string>;
  pets: Record<string, { stars: number; games: number; wins: number }>;
};
const path = '/api/isle-pack/logbook';
const tabs = ['称号', '伙伴', '起航'];

export function LogbookButton({ earned, small = false }: { earned?: Earned; small?: boolean }) {
  const [show, setShow] = useState(false);
  return (
    <>
      {earned && (
        <View style={s.reward} testID="isle-earned">
          <View style={s.row}>
            <Ionicons name="ribbon-outline" size={23} color={c.wood} />
            <Text style={s.bold}>
              航海经验 +{earned.xp} · {earned.upgraded ? '升至 ' : ''}Lv.{earned.level}
            </Text>
          </View>
          {!!earned.new.length && (
            <View style={[s.row, s.wrap]}>
              <Text style={s.copy}>新伙伴</Text>
              {earned.new.map(id => (
                <Sprite id={id} key={id} size={34} />
              ))}
            </View>
          )}
          {!!earned.unlocked.length && <Text style={s.desc}>获得称号　{earned.unlocked.join('、')}</Text>}
        </View>
      )}
      <IsleButton
        id={earned ? 'isle-earnings-log' : small ? 'isle-guide-log' : 'isle-logbook'}
        mini={small}
        icon="compass-outline"
        label={small ? '日志' : '航海日志 · 成长与起航搭档'}
        press={() => setShow(true)}
        tone={small ? 'paper' : 'navy'}
      />
      {show && <Logbook close={() => setShow(false)} />}
    </>
  );
}

function Logbook({ close }: { close: () => void }) {
  const insets = useSafeAreaInsets();
  const { token } = useAuth();
  const [attempt, retry] = useState(0);
  const [book, setBook] = useState<RecordBook | null>(null);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState(0);
  const pending = useRef(false);
  useEffect(() => {
    const ctl = new AbortController();
    apiFetch<RecordBook>(path, { signal: ctl.signal }, token)
      .then(data => {
        if (!ctl.signal.aborted) setBook(data);
      })
      .catch((e: Error) => {
        if (!ctl.signal.aborted) setError(e.message);
      });
    return () => ctl.abort();
  }, [attempt, token]);
  async function pick(kind: 'starter' | 'badge', key: string) {
    if (pending.current) return;
    pending.current = true;
    setLoading(true);
    setError('');
    setInfo('');
    try {
      const next = await apiFetch<RecordBook>(path, { method: 'POST', body: JSON.stringify({ kind, key }) }, token);
      setBook(next);
      setInfo(kind === 'starter' ? '已保存，下次和人机对战生效。' : '已佩戴，下一局双方可见。');
    } catch (e) {
      setError(e instanceof Error ? e.message : '未能保存，请重试。');
    } finally {
      pending.current = false;
      setLoading(false);
    }
  }
  const current = book?.badges.find(b => b.key === book.badge);
  return (
    <AppModal visible insets={insets} onClose={close} testID="isle-logbook-dialog" cardStyle={s.dialog}>
      <View style={s.row}>
        <View style={s.grow}>
          <Text style={s.title} accessibilityRole="header">
            航海日志
          </Text>
          <Text style={s.desc}>每次出航，都带回一点故事。</Text>
        </View>
        <IsleButton id="isle-logbook-close" label="关闭日志" icon="close" iconOnly press={close} />
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={s.error}>
          {error}
        </Text>
      )}
      {!book ? (
        error ? (
          <IsleButton
            id="isle-logbook-reload"
            label="重新读取"
            press={() => {
              setError('');
              retry(i => i + 1);
            }}
          />
        ) : (
          <Text style={s.desc}>正在读取…</Text>
        )
      ) : (
        <>
          <View style={[s.profile, { borderColor: badgeTone(current?.theme) }]} testID="isle-profile">
            <View style={s.row}>
              <View style={[s.seal, { backgroundColor: badgeTone(current?.theme) }]}>
                <Ionicons name="boat" size={25} color={c.navy} />
              </View>
              <View style={s.grow}>
                <Text style={s.level}>
                  Lv.{book.level}　{current?.title}
                </Text>
                <Text style={s.record}>
                  {book.games} 航程　{book.wins} 胜　最高 {book.chain} 连携
                </Text>
              </View>
            </View>
            <View style={s.track}>
              <View
                style={[
                  s.meter,
                  { width: `${Math.min(100, ((book.xp - book.floor) / (book.next - book.floor)) * 100)}%` },
                ]}
              />
            </View>
            <Text style={s.record}>
              经验 {book.xp} / {book.next}　伙伴 {book.species} / {Object.keys(book.names).length}
            </Text>
          </View>
          <View style={s.row}>
            {tabs.map((name, i) => (
              <IsleButton
                key={name}
                id={'isle-logbook-tab-' + i}
                label={name}
                mini
                style={s.grow}
                tone={tab === i ? 'green' : 'paper'}
                press={() => {
                  setTab(i);
                  setInfo('');
                }}
              />
            ))}
          </View>
          {!!info && (
            <Text accessibilityLiveRegion="polite" style={s.saved}>
              {info}
            </Text>
          )}
          {tab === 0 && (
            <>
              <Text style={s.desc}>
                完整打完一局可得经验。首次带伙伴出战、获胜都有额外奖励，等级和称号不加战力。
              </Text>
              {book.badges.map(b => {
                const active = b.key === book.badge;
                return (
                  <View key={b.key} style={[s.card, active && s.active]}>
                    <View style={[s.row]}>
                      <View style={[s.medal, { backgroundColor: b.unlocked ? badgeTone(b.theme) : c.fog }]}>
                        <Ionicons name={b.unlocked ? 'ribbon' : 'lock-closed-outline'} size={21} color={c.navy} />
                      </View>
                      <View style={s.grow}>
                        <Text style={s.bold}>{b.title}</Text>
                        <Text style={s.copy}>
                          {b.goal ? b.label + ' ' + Math.min(b.count, b.goal) + ' / ' + b.goal : '初始称号'}
                        </Text>
                      </View>
                      {b.unlocked && (
                        <IsleButton
                          id={'isle-badge-' + b.key}
                          mini
                          tone={active ? 'paper' : 'green'}
                          disabled={active || loading}
                          label={active ? '佩戴中' : '佩戴'}
                          style={s.btn}
                          press={() => pick('badge', b.key)}
                        />
                      )}
                    </View>
                    {!!b.pair && (
                      <Text style={s.copy}>
                        {b.unlocked ? '已解锁' : '可解锁'}起航搭档　{b.pair.map(k => book.names[k]).join(' + ')}
                      </Text>
                    )}
                  </View>
                );
              })}
            </>
          )}
          {tab === 1 && (
            <>
              <Text style={s.desc}>记录正式航程里上过场的伙伴。每局只计一次，星星代表历次最高星级。</Text>
              <View style={[s.row, s.wrap]}>
                {Object.entries(book.names)
                  .sort(([a], [b]) => Number(!!book.pets[b]) - Number(!!book.pets[a]))
                  .map(([id, name]) => {
                    const p = book.pets[id];
                    return (
                      <View key={id} testID={'isle-collection-' + id} style={[s.album, p && s.active]}>
                        <View style={!p && s.dim}>
                          <Sprite id={id} size={48} />
                        </View>
                        <Text style={s.bold}>{name}</Text>
                        {p ? (
                          <>
                            <Stars count={p.stars} />
                            <Text style={s.tiny}>
                              {p.games}局 {p.wins}胜
                            </Text>
                          </>
                        ) : (
                          <Text style={s.copy}>未出航</Text>
                        )}
                      </View>
                    );
                  })}
              </View>
            </>
          )}
          {tab === 2 && (
            <>
              <Text style={s.desc}>
                与人机对战时，可指定首轮集市的两名伙伴。双方候选相同，仍需招募。好友对局始终随机。
              </Text>
              <IsleButton
                id="isle-starter-random"
                label={book.starter === 'random' ? '随机搭档 · 已选' : '改为随机搭档'}
                disabled={loading || book.starter === 'random'}
                press={() => pick('starter', 'random')}
              />
              {book.badges
                .filter(b => b.pair)
                .map(b => {
                  const active = book.starter === b.key;
                  const [a, d] = b.pair!;
                  return (
                    <Pressable
                      key={b.key}
                      testID={'isle-starter-' + b.key}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active, disabled: loading || !b.unlocked }}
                      disabled={loading || !b.unlocked}
                      onPress={() => pick('starter', b.key)}
                      style={[s.card, s.row, active && s.active]}
                    >
                      <View style={s.pair}>
                        <Sprite id={a} size={32} />
                        <Sprite id={d} size={32} />
                      </View>
                      <View style={s.grow}>
                        <Text style={s.bold}>
                          {book.names[a]} + {book.names[d]}
                        </Text>
                        <Text style={s.copy}>
                          {active
                            ? '已选 · 下次起航'
                            : b.unlocked
                              ? '点按选择'
                              : b.label + ' ' + Math.min(b.count, b.goal) + ' / ' + b.goal}
                        </Text>
                      </View>
                      <Ionicons
                        name={active ? 'checkmark-circle' : b.unlocked ? 'ellipse-outline' : 'lock-closed-outline'}
                        size={21}
                        color={active ? c.teal : c.slate}
                      />
                    </Pressable>
                  );
                })}
            </>
          )}
        </>
      )}
      <IsleButton id="isle-logbook-return" tone="green" press={close} label="收起日志" />
    </AppModal>
  );
}

const s = StyleSheet.create({
  dialog: { backgroundColor: c.cream, padding: 13, gap: 9, maxWidth: 475 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  wrap: { flexWrap: 'wrap', justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '900', color: c.navy },
  desc: { color: c.muted, fontSize: 13, lineHeight: 19 },
  profile: { backgroundColor: c.navy, borderWidth: 2, padding: 12, borderRadius: 16, gap: 6 },
  seal: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  level: { fontSize: 17, fontWeight: '900', color: c.goldLight },
  record: { color: c.light, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  track: { borderRadius: 4, height: 7, overflow: 'hidden', backgroundColor: c.slate },
  meter: { height: 7, backgroundColor: c.mint },
  bold: { fontSize: 14, fontWeight: '900', color: c.ink },
  copy: { fontSize: 12, lineHeight: 17, color: c.muted },
  medal: { width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  btn: { minWidth: 56 },
  card: { backgroundColor: c.paper, borderColor: c.sand, borderRadius: 13, borderWidth: 1, padding: 8, gap: 6 },
  album: {
    width: '30%',
    minHeight: 122,
    borderWidth: 1,
    borderColor: c.sand,
    borderRadius: 14,
    paddingVertical: 6,
    alignItems: 'center',
    gap: 3,
    backgroundColor: c.paper,
  },
  active: { backgroundColor: c.mintFog, borderColor: c.sea },
  dim: { opacity: 0.42 },
  tiny: { fontSize: 11, color: c.teal, fontWeight: '700' },
  error: { color: c.red, fontWeight: '700' },
  pair: { flexDirection: 'row', alignItems: 'center' },
  saved: { color: c.teal, fontSize: 13, fontWeight: '700' },
  reward: { borderRadius: 14, padding: 11, gap: 6, backgroundColor: c.cream },
});
