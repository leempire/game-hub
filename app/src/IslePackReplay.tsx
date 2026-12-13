import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppModal } from './ui';
import { IsleButton, Sky, Sprite } from './IslePackArt';
import { BattleField, Score } from './IslePackField';
import { useIsleAudio, type IsleAudio } from './islePackAudio';
import { offset, opposite, resultName, stepTime, normalizeReport, size } from './islePack';
import type { PackSnapshot, Report, Side, Sides } from './islePack';
import { isleColors as c } from './theme';

type ReplayProps = {
  report: Report;
  side: Side;
  names: Sides<string>;
  audio: IsleAudio;
  close: () => void;
  exitLabel: string;
  paused?: boolean;
};

function contribution(report: Report, side: Side) {
  const start = offset(side);
  const values = report.damage.slice(start, start + size);
  const best = Math.max(...values);
  const partner = report.lineup[start + values.indexOf(best)];
  return partner && best > 0 ? partner.name + ' · ' + best + ' 点伤害' : '未造成伤害';
}

export function SoundButton({ audio }: { audio: IsleAudio }) {
  return (
    <IsleButton
      id="isle-audio"
      label={audio.muted ? '开启音效' : '关闭音效'}
      iconOnly
      mini
      tone="quiet"
      icon={audio.muted ? 'volume-mute-outline' : 'volume-high-outline'}
      press={audio.toggle}
    />
  );
}

export function IsleReplay({ report, side, names, audio, close, exitLabel, paused }: ReplayProps) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [index, setIndex] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(true);
  const [reduced, setReduced] = useState(true);
  const heard = useRef(-1);
  const n = report.steps.length;
  const done = index >= n;
  const at = Math.min(index, n - 1);
  const step = report.steps[at];
  const duration = stepTime(step) / speed;
  const active = playing && !paused && audio.active && box.width > 0;
  const { play } = audio;
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (alive) setReduced(value);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    if (!active || done) return;
    const timer = setTimeout(() => setIndex(i => i + 1), duration);
    return () => clearTimeout(timer);
  }, [active, done, index, duration]);
  useEffect(() => {
    if (!active || heard.current === index) return;
    heard.current = index;
    if (done) play(report.winner === side ? 'win' : 'rest');
    else if (step.kind === 'clash' || step.kind === 'spark') play('clash');
    else if (step.kind === 'summon') play('join');
    else if (step.kind === 'flag' || step.kind === 'heal' || (step.kind === 'buff' && speed === 1)) play('magic');
  }, [active, play, step, index, report.winner, side, done, speed]);
  function go(next: number, run = false) {
    setPlaying(run);
    setIndex(Math.min(n, Math.max(0, next)));
  }
  const landscape = box.width >= 560 && box.height < 460;
  const width = Math.min(920, box.width);
  const left = landscape ? Math.floor(width * 0.52) : width;
  const board = Math.max(165, Math.min(left * 0.99, box.height - (landscape ? 57 : 264), 540));
  const tight = board < 225;
  const live = (team: Side) =>
    step.state.slice(offset(team), offset(team) + size).filter(frame => frame && frame[1] > 0).length;
  const count = { black: live('black'), white: live('white') };
  const next = () => (done ? go(0, true) : setPlaying(on => !on));
  return (
    <View testID="isle-battle" onLayout={e => setBox(e.nativeEvent.layout)} style={s.page}>
      <Sky />
      {width > 0 && (
        <ScrollView contentContainerStyle={s.center} style={s.scroll}>
          <View style={[{ width }, landscape && s.split]}>
            <View style={{ width: left }}>
              <Score
                side={side}
                scores={count}
                names={names}
                title={'第 ' + report.number + ' 轮'}
                status={{ black: '在场伙伴', white: '在场伙伴' }}
                tight={tight}
                subtitle={report.legacy ? '旧版战报' : report.flag_name + '航标'}
              />
              <BattleField
                report={report}
                side={side}
                width={left}
                height={board}
                index={at}
                duration={duration}
                animate={active && !done && !reduced}
              />
            </View>
            <View style={[s.panel, { width: landscape ? width - left - 8 : Math.min(width - 12, 630) }]}>
              <View style={s.progress}>
                <View style={[s.fill, { width: `${((at + 1) / n) * 100}%` }]} />
              </View>
              {done ? (
                <View testID="isle-tally" style={s.tally}>
                  <Text accessibilityLiveRegion="polite" style={s.outcome}>
                    本轮{resultName(report.winner, side)}
                  </Text>
                  {report.feats && (
                    <Text style={s.leader}>
                      我方最高 {report.feats[offset(side) / size].chain} 连携 · 召唤{' '}
                      {report.feats[offset(side) / size].summons} 次
                    </Text>
                  )}
                  <Text style={s.leader}>我方最高输出　{contribution(report, side)}</Text>
                  <Text style={s.leader}>对方最高输出　{contribution(report, opposite(side))}</Text>
                </View>
              ) : (
                <View style={s.event}>
                  <Text style={s.order}>
                    {step.beat ? '交锋 ' + step.beat : report.legacy ? '历史战报' : '开战'}　·　{index + 1} / {n}
                  </Text>
                  <Text testID="isle-comment" accessibilityLiveRegion="polite" style={s.narrative}>
                    {step.kind !== 'clash' &&
                    step.sources.length &&
                    step.sources.every(i => Math.floor(i / size) === Math.floor(step.sources[0] / size))
                      ? Math.floor(step.sources[0] / size) === offset(side) / size
                        ? '我方 · '
                        : '对方 · '
                      : ''}
                    {step.text}
                  </Text>
                </View>
              )}
              <View style={s.buttons}>
                <IsleButton
                  label="上一步"
                  icon="play-skip-back"
                  iconOnly
                  tone="quiet"
                  press={() => go(index - 1)}
                  disabled={!index}
                  id="isle-prev"
                />
                <IsleButton
                  label={done ? '重播' : playing ? '暂停' : '继续'}
                  icon={done ? 'refresh' : playing ? 'pause' : 'play'}
                  press={next}
                  mini
                  style={s.expand}
                  id="isle-play"
                  tone="navy"
                />
                <IsleButton
                  label="下一步"
                  icon="play-skip-forward"
                  iconOnly
                  tone="quiet"
                  press={() => go(index + 1)}
                  disabled={done}
                  id="isle-next"
                />
                <IsleButton
                  label={speed + '×'}
                  hint="切换播放速度"
                  press={() => setSpeed(v => (v === 1 ? 2 : v === 2 ? 3 : 1))}
                  id="isle-speed"
                  mini
                />
                <SoundButton audio={audio} />
              </View>
              <View style={s.buttons}>
                {!done && (
                  <IsleButton
                    label="跳至结果"
                    id="isle-skip"
                    tone="paper"
                    press={() => go(n, true)}
                    style={s.expand}
                    mini
                  />
                )}
                <IsleButton label={exitLabel} id="isle-continue" tone="green" press={close} style={s.expand} />
              </View>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

export function IsleHistory({ view, side, names }: { view: PackSnapshot; side: Side; names: Sides<string> }) {
  const [open, setOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const audio = useIsleAudio();
  const { height } = useWindowDimensions();
  return (
    <View testID="isle-history" style={s.history}>
      <Text style={s.narrative}>
        我方 {view.scores[side]} ∶ {view.scores[opposite(side)]} 对方
      </Text>
      {!view.rounds.length && <Text style={s.leader}>备战期间结束，尚未交锋。</Text>}
      {view.rounds.map(r => (
        <View key={r.number} style={s.row}>
          <Sprite id={r.flag} size={26} />
          <Text style={s.leader}>
            第 {r.number} 轮 · {r.flag_name}
          </Text>
          <Text style={[s.leader, s.expand]}>
            在场 {r.remaining[offset(side) / size]} ∶ {r.remaining[offset(opposite(side)) / size]}
          </Text>
          <Text style={s.leader}>{resultName(r.winner, side)}</Text>
        </View>
      ))}
      {view.last && (
        <IsleButton
          label="重看最后一战"
          id="isle-rewatch"
          press={() => setOpen(true)}
          icon="play-circle-outline"
          tone="navy"
        />
      )}
      {open && view.last && (
        <AppModal
          visible
          onClose={() => setOpen(false)}
          insets={insets}
          testID="isle-history-dialog"
          cardStyle={[s.dialog, { height: Math.max(245, Math.min(810, height - insets.top - insets.bottom - 54)) }]}
        >
          <IsleReplay
            report={normalizeReport(view.last)}
            side={side}
            names={names}
            audio={audio}
            close={() => setOpen(false)}
            exitLabel="返回战绩"
          />
        </AppModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: c.sky },
  scroll: { flex: 1 },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  split: { flexDirection: 'row', alignItems: 'center' },
  panel: {
    gap: 6,
    borderWidth: 2,
    borderColor: c.wood,
    borderRadius: 20,
    backgroundColor: c.cream,
    alignSelf: 'center',
    padding: 7,
    marginVertical: 4,
  },
  progress: { height: 6, backgroundColor: c.sand, borderRadius: 4 },
  fill: { height: 6, backgroundColor: c.sea, borderRadius: 4 },
  event: {
    minHeight: 73,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    backgroundColor: c.paper,
    borderRadius: 12,
  },
  order: { color: c.wood, fontWeight: '800', fontSize: 12, fontVariant: ['tabular-nums'] },
  narrative: { fontWeight: '800', color: c.ink, fontSize: 16, textAlign: 'center', lineHeight: 21 },
  buttons: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  tally: { alignItems: 'center', gap: 2, paddingVertical: 5 },
  outcome: { color: c.teal, fontWeight: '900', fontSize: 19 },
  leader: { color: c.ink, fontWeight: '600', fontSize: 13, lineHeight: 19, textAlign: 'center' },
  expand: { flex: 1 },
  history: { backgroundColor: c.paper, borderRadius: 12, padding: 8, gap: 6 },
  row: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  dialog: { maxWidth: 880, overflow: 'hidden', padding: 0, backgroundColor: c.sky },
});
