import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isleColors as c } from './theme';
import { AppModal } from './ui';
import { IsleButton, Sky, Sprite } from './IslePackArt';
import { Score, DraftField } from './IslePackField';
import { SoundButton } from './IslePackReplay';
import { IsleGuide } from './IslePackGuide';
import Market, { subject } from './IslePackMarket';
import type { IsleAudio } from './islePackAudio';
import { laneLabel, opLabel, promptFor, targets } from './islePack';
import type { Action, Focus, PackView, Side, Sides } from './islePack';

type Props = {
  game: PackView;
  names: Sides<string>;
  blocked: boolean;
  audio: IsleAudio;
  onAction: (a: Action) => void;
  onLeave: () => void;
  replay: () => void;
};

function Banner({ game: g, blocked, buy }: { game: PackView; blocked: boolean; buy: (a: Action) => void }) {
  const move = g.legal.find(m => m.op === 'flag');
  const flag = g.guide.flags[g.flag];
  return (
    <View style={s.route}>
      <Sprite size={35} id={g.flag} />
      <View style={s.fill}>
        <Text style={s.flagName} testID="isle-flag">
          {flag.name} · {laneLabel(g.lane)}
        </Text>
        <Text style={s.desc}>{flag.detail}</Text>
      </View>
      <IsleButton
        label={move && 'target' in move ? '改到' + laneLabel(move.target) : '已锁定'}
        mini
        id="isle-route"
        tone="navy"
        press={() => move && buy(move)}
        disabled={blocked || !move}
        style={s.routeButton}
      />
    </View>
  );
}

type Question = { action: Action; alternative?: Action; revision: number; body: string };

export default function IslePackBoard({ game: g, names, blocked, audio, onAction, onLeave, replay }: Props) {
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [focus, setFocus] = useState<Focus | null>(null);
  const [guide, setGuide] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const insets = useSafeAreaInsets();
  const confirm = question?.revision === g.revision ? question : null;
  const me = g.side;
  const ready = g.legal.find(m => m.op === 'ready' || m.op === 'cancel');
  const width = Math.min(box.width, 1230);
  const wide = width >= 860 || (width >= 560 && box.height <= 465);
  const compact = wide ? box.height < 430 : box.height < 695;
  const marketWidth = wide ? Math.max(266, Math.round(width * 0.44)) : Math.min(width, 640);
  const fieldWidth = wide ? width - marketWidth - 8 : marketWidth;
  const cardSize = Math.min(
    Math.floor((marketWidth - 34) / g.market.length) - 6,
    compact ? 43 : marketWidth < 420 ? 72 : 94,
  );
  const marketHeight = cardSize + (compact ? 176 : 220);
  const footerHeight = compact ? 50 : 60;
  const fieldHeight = Math.floor(
    Math.max(
      144,
      Math.min(
        fieldWidth * 0.94,
        500,
        box.height - (compact ? 108 : 116) - (wide ? 0 : marketHeight + footerHeight),
      ),
    ),
  );
  const status = (seat: Side) => {
    const label = seat === me ? '我方' : g.last ? '上轮阵容' : '对方';
    return label + ' · ' + (g.ready[seat] ? '已就绪' : '备战中');
  };
  function select(next: Focus) {
    audio.play('pick');
    setFocus(old => (old?.from === next.from && old.index === next.index ? null : next));
  }
  function commit(a: Action) {
    if (blocked) return;
    setQuestion(null);
    if (a.op !== 'freeze' && a.op !== 'flag') setFocus(null);
    onAction(a);
  }
  function request(action: Action, alternative?: Action) {
    if (blocked) return;
    const body = promptFor(g, action);
    if (body) setQuestion({ action, alternative, revision: g.revision, body });
    else commit(action);
  }
  function tap(index: number, rival: boolean) {
    if (!rival) {
      const options = targets(g.legal, focus, index);
      const merge = options.find(m => m.op === 'merge');
      if (merge) {
        request(
          merge,
          options.find(m => m.op === 'swap'),
        );
        return;
      }
      if (options.length) {
        request(options[0]);
        return;
      }
      if (!g.team[index]) {
        setFocus(null);
        return;
      }
    }
    select({ from: rival ? 'rival' : 'team', index });
  }
  const footer = (
    <View style={[s.footer, compact && s.slimFooter]}>
      <IsleButton id="isle-leave" label="离开对局" icon="exit-outline" iconOnly tone="quiet" press={onLeave} />
      <SoundButton audio={audio} />
      <IsleButton
        id="isle-book"
        label="图鉴"
        icon={marketWidth >= 370 ? 'book-outline' : undefined}
        mini
        press={() => setGuide(true)}
        style={s.action}
      />
      {!!g.last && <IsleButton id="isle-log" label="上轮" hint="查看上一战" mini press={replay} style={s.action} />}
      <IsleButton
        id="isle-ready"
        disabled={blocked || !ready}
        label={g.ready[me] ? '撤回' : ready ? '确认出战' : '先招募'}
        style={s.primary}
        mini={marketWidth < 340}
        tone={g.ready[me] ? 'gold' : 'green'}
        press={() => ready && request(ready)}
      />
    </View>
  );
  const field = (
    <View style={{ width: fieldWidth }}>
      <Score
        side={me}
        scores={g.scores}
        names={names}
        status={{ black: status('black'), white: status('white') }}
        tight={compact}
        title={'第 ' + g.number + ' 轮'}
        subtitle={'先胜 ' + g.target + ' 轮'}
      />
      <DraftField game={g} width={fieldWidth} height={fieldHeight} focus={focus} tap={tap} />
      <Banner game={g} blocked={blocked} buy={request} />
    </View>
  );
  const shop = (
    <Market
      game={g}
      focus={focus}
      blocked={blocked}
      buy={request}
      select={select}
      width={marketWidth}
      compact={compact}
      guide={() => setGuide(true)}
    />
  );
  return (
    <View testID="isle-draft" style={s.page} onLayout={e => setBox(e.nativeEvent.layout)}>
      <Sky />
      {width > 0 &&
        (wide ? (
          <View style={[s.split, { width }]}>
            <ScrollView
              style={{ width: fieldWidth, flexGrow: 0, flexShrink: 0, alignSelf: 'stretch' }}
              contentContainerStyle={s.center}
            >
              {field}
            </ScrollView>
            <View
              style={[
                s.column,
                { width: marketWidth, height: Math.min(box.height, marketHeight + footerHeight + 16) },
              ]}
            >
              <ScrollView style={s.scroller} contentContainerStyle={s.bottom} testID="isle-scroll">
                {shop}
              </ScrollView>
              {footer}
            </View>
          </View>
        ) : (
          <View style={[s.column, { width: marketWidth }]}>
            <ScrollView style={s.scroller} contentContainerStyle={s.single} testID="isle-scroll">
              {field}
              {shop}
            </ScrollView>
            {footer}
          </View>
        ))}
      {guide && <IsleGuide guide={g.guide} initial={subject(g, focus)} close={() => setGuide(false)} />}
      {confirm && (
        <AppModal
          visible
          onClose={() => setQuestion(null)}
          insets={insets}
          testID="isle-confirm"
          cardStyle={s.modal}
        >
          <Text style={s.heading} accessibilityRole="header">
            {opLabel[confirm.action.op]}
          </Text>
          <Text style={s.notice}>{confirm.body}</Text>
          <IsleButton
            id="isle-accept"
            label={'确认' + opLabel[confirm.action.op]}
            tone={confirm.action.op === 'sell' ? 'danger' : 'green'}
            press={() => commit(confirm.action)}
            disabled={blocked}
          />
          {confirm.alternative && (
            <IsleButton
              id="isle-swap"
              label="只换位置"
              press={() => commit(confirm.alternative!)}
              disabled={blocked}
            />
          )}
          <IsleButton id="isle-decline" label="取消" press={() => setQuestion(null)} />
        </AppModal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { alignItems: 'center', flex: 1, minHeight: 0, backgroundColor: c.sky },
  fill: { flex: 1, minWidth: 0 },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center' },
  bottom: { flexGrow: 1, justifyContent: 'flex-end' },
  slimFooter: { paddingVertical: 2 },
  column: { flex: 1, minHeight: 0 },
  scroller: { flex: 1, minHeight: 0 },
  single: { flexGrow: 1, justifyContent: 'space-between', gap: 4 },
  split: { flex: 1, flexDirection: 'row', gap: 8, minHeight: 0, alignItems: 'center' },
  footer: {
    paddingHorizontal: 5,
    paddingVertical: 6,
    backgroundColor: c.cream,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    borderColor: c.wood,
    borderWidth: 1.5,
    borderTopWidth: 0,
  },
  action: { flex: 1 },
  primary: { flex: 2, minWidth: 76 },
  route: {
    marginHorizontal: 5,
    borderRadius: 16,
    backgroundColor: c.tint,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderWidth: 1.5,
    borderColor: c.light,
    alignItems: 'center',
  },
  routeButton: { paddingHorizontal: 8 },
  flagName: { color: c.wood, fontWeight: '900', fontSize: 14 },
  desc: { color: c.ink, fontWeight: '600', fontSize: 12, lineHeight: 16 },
  modal: { backgroundColor: c.cream },
  heading: { fontSize: 19, fontWeight: '900', color: c.ink },
  notice: { color: c.ink, fontSize: 15, lineHeight: 23 },
});
