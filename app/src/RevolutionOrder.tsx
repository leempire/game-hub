import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Illustration, palette } from './RevolutionArtView';
import { Costs } from './RevolutionCosts';
import { Readout } from './RevolutionReadout';
import { RevolutionSlider } from './RevolutionSlider';
import { getPrice, type Offer, type Price, type Progress } from './revolution';
import { fittedSize, percentage, shiftCount } from './revolutionNumbers';
import { radius, revolutionColors as c } from './theme';
import useForegroundPolling from './useForegroundPolling';

export type Order = { kind: 'order'; action: string; art: string; title: string; offer: Offer; revision: number };
type Choice = { step: number } | { count: string };
type Result = { choice: Choice; price: Price };

function usePrice(token: string, data: Progress, action: string, choice: Choice, batchable: boolean) {
  const [result, setResult] = useState<Result>();
  const [failed, setFailed] = useState<Choice>();
  const controller = useRef<AbortController | null>(null);
  const validCount = 'step' in choice || /^[1-9][0-9]{0,39}$/.test(choice.count);
  const query = 'step' in choice ? 'step=' + choice.step : 'count=' + encodeURIComponent(choice.count);
  useEffect(() => () => controller.current?.abort(), [choice]);
  // Changing position invalidates the previous response immediately. Passive refreshes keep the
  // last quoted exact count usable while a new balance is in flight, even on a slow connection.
  useForegroundPolling('price/' + token + '/' + data.panel + '/' + action + '/' + query, async current => {
    if (!batchable || !validCount) return;
    if (result?.choice !== choice) await new Promise(resolve => setTimeout(resolve, 70));
    if (!current()) return;
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort(), 7000);
    try {
      const price = await getPrice(token, data.panel, action, query, request.signal);
      if (current()) {
        setFailed(undefined);
        setResult({ choice, price });
      }
    } finally {
      clearTimeout(timer);
    }
  }, () => setFailed(choice), 1200);

  return {
    last: result?.price,
    price: result?.choice === choice && result.price.revision === data.revision ? result.price : undefined,
    invalid: !validCount, failed: failed === choice,
  };
}

type Props = {
  token: string; data: Progress; order: Order; busy: boolean; compact: boolean; split: boolean;
  close: () => void; commit: (action: string, revision: number, count?: string) => void;
};

export function RevolutionOrder({ token, data, order, busy, close, commit, compact, split }: Props) {
  const unit = data.cards.find(item => item.art === order.art);
  const live = unit?.offers.find(o => o.key === order.action);
  const offer = live ?? order.offer;
  const { accent, tint } = palette(data.panel);
  const [choice, setChoice] = useState<Choice>({ step: 0 });
  const [focused, setFocused] = useState(false);
  const input = useRef<TextInput>(null);
  const [fieldWidth, setFieldWidth] = useState(0);
  const { last, price, invalid, failed } = usePrice(token, data, order.action, choice, offer.batchable && !!live);
  const changed = !live || live.verb !== order.offer.verb || (!!order.offer.confirm && data.revision !== order.revision);
  const stale = offer.batchable && (!price || failed);
  const details = price ?? offer;
  const position = 'step' in choice ? choice.step : last?.position ?? 0;
  const exact = 'count' in choice ? choice.count : price?.count ?? '';
  const shown = !focused && exact.length > 15 && price ? price.amount : exact;
  const amount = stale && 'step' in choice && last ? last.amount : shown;
  const fieldFont = focused ? 18 : fittedSize(amount, Math.max(0, fieldWidth - 12), 18);
  const decrease = shiftCount(exact, -1);
  const increase = price && price.count === price.maximum ? null : shiftCount(exact, 1);
  const enabled = !busy && !changed && !stale && details.enabled;
  const canMove = !busy && !!last && last.maximum !== '0' && last.maximum !== '1';
  const hint = changed ? '进度已变，请重新打开' : invalid ? '请输入 1 至 40 位正整数' :
    failed ? '正在重新获取价格' : price?.excess ? '超出可用次数' :
    stale ? '计算中' : !details.enabled ? '资源不足' : '';
  const label = offer.verb ?? offer.label;
  const title = order.title === label ? label : order.title + ' · ' + label;
  const select = (step: number) => {
    input.current?.blur();
    setChoice(old => 'step' in old && step === old.step ? old : { step });
  };
  const adjust = (next: string | null, up: boolean) => {
    const disabled = busy || !next;
    return <Pressable testID={up ? 'evo-more' : 'evo-less'} accessibilityRole="button"
      accessibilityLabel={up ? '增加一次' : '减少一次'} disabled={disabled} accessibilityState={{ disabled }}
      onPress={() => { if (next) { input.current?.blur(); setChoice({ count: next }); } }}
      style={({ pressed }) => [s.adjust, disabled && s.dim, pressed && s.pressed]}>
      <Ionicons name={up ? 'add' : 'remove'} size={22} color={accent} />
    </Pressable>;
  };
  return <View testID="evo-order" style={[s.content, compact && s.compact, split && s.split]}>
    <View style={[s.content, compact && s.compact, split && s.column]}>
      <View style={s.heading}>
        <View style={[s.well, { backgroundColor: tint }]}>
          <Illustration name={order.art} size={compact ? 38 : 46} />
        </View>
        <View style={s.column}>
          <Readout text={title} size={18} height={25} testID="evo-order-title" />
          <Readout text={stale ? '—' : details.summary ?? details.effect}
            color={accent} testID="evo-effect" size={13} />
        </View>
        <Pressable testID="evo-close-order" accessibilityRole="button" accessibilityLabel="关闭操作面板"
          onPress={close} style={({ pressed }) => [s.close, pressed && s.pressed]}>
          <Ionicons name="close" size={22} color={c.mist} />
        </Pressable>
      </View>
      <Costs costs={details.costs} stale={stale} compact={compact} />
      {!!offer.confirm && <Text style={s.warning}>{offer.confirm}</Text>}
    </View>
    <View style={[s.content, compact && s.compact, split && s.column]}>
      {offer.batchable && <View>
        <View style={s.row}>
          <Readout text={'最多 ' + (last?.maxLabel ?? '—') + ' 次'} color={c.mist} style={s.column}
            testID="evo-limit" size={13} />
          <Readout text={hint && !stale ? hint : 'step' in choice ? percentage(position) : '指定次数'}
            align="right" style={s.column} color={invalid || price?.excess ? c.red : accent} testID="evo-share" />
        </View>
        <View style={[s.row, s.counter]}>
          {adjust(decrease, false)}
          <TextInput ref={input} testID="evo-count" accessibilityLabel="操作次数" maxLength={47}
            onLayout={e => setFieldWidth(e.nativeEvent.layout.width)}
            keyboardType="number-pad" inputMode="numeric" returnKeyType="done" selectTextOnFocus
            value={amount} placeholder="次数" placeholderTextColor={c.mist}
            selectionColor={accent} editable={!busy} onFocus={() => setFocused(true)}
            onChangeText={count => setChoice({ count })} onBlur={() => setFocused(false)}
            allowFontScaling={focused} style={[s.input, { fontSize: fieldFont }, stale && !focused && s.dim,
              focused && { borderColor: accent }, (invalid || price?.excess) && s.invalid]} />
          {adjust(increase, true)}
        </View>
        <RevolutionSlider value={position} onChange={select} accent={accent} disabled={!canMove} />
        <View style={s.row}>
          {data.batches.map(b => {
            const selected = 'step' in choice && choice.step === b.step;
            const disabled = busy || (b.step > 0 && !canMove);
            return <Pressable key={b.id} testID={'evo-batch-'+b.id} accessibilityRole="button"
              accessibilityLabel={'选择 ' + b.label} aria-pressed={selected} disabled={disabled}
              accessibilityState={{ selected, disabled }} onPress={() => select(b.step)}
              style={({ pressed }) => [s.chip, selected && { borderColor: accent, backgroundColor: tint },
                disabled && s.dim, pressed && s.pressed]}>
              <Text style={[s.chipText, selected && { color: accent }]} numberOfLines={1}
                maxFontSizeMultiplier={1.2}>{b.label}</Text>
            </Pressable>;
          })}
        </View>
      </View>}
      <View style={s.row}>
        <Pressable accessibilityRole="button" testID="evo-dialog-close" onPress={close}
          style={({ pressed }) => [s.cancel, pressed && s.pressed]}>
          <Text style={s.buttonText}>取消</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={!enabled} testID="evo-confirm"
          accessibilityState={{ disabled: !enabled }} accessibilityLabel={hint || '确认' + label + (price ? price.count + '次' : '')}
          onPress={() => commit(order.action, data.revision, price?.count)}
          style={({ pressed }) => [s.submit, enabled && { backgroundColor: accent }, pressed && s.pressed]}>
          <Readout align="center" size={16} height={24} color={enabled ? c.night : c.mist}
            text={hint || '确认' + label} />
        </Pressable>
      </View>
    </View>
  </View>;
}

const s = StyleSheet.create({
  content: { gap: 12, minWidth: 0 },
  compact: { gap: 8 },
  split: { flexDirection: 'row', gap: 14, alignItems: 'center' },
  column: { flex: 1, minWidth: 0 },
  heading: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: c.panel, borderRadius: radius.full },
  well: { padding: 3, borderRadius: radius.md },
  row: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  counter: { marginTop: 6, gap: 8 },
  adjust: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md,
    borderWidth: 1, borderColor: c.edge, backgroundColor: c.panel },
  input: { flex: 1, height: 44, minWidth: 0, paddingHorizontal: 4, paddingVertical: 0, textAlign: 'center',
    borderColor: c.edge, borderWidth: 1, color: c.ink, borderRadius: radius.md, backgroundColor: c.well,
    fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  invalid: { borderColor: c.red },
  chip: { flex: 1, minWidth: 0, height: 44, borderColor: c.line, borderWidth: 1, borderRadius: radius.sm,
    alignItems: 'center', justifyContent: 'center', backgroundColor: c.panel },
  chipText: { fontSize: 13, fontWeight: '700', color: c.ink },
  cancel: { flex: 0.6, height: 46, backgroundColor: c.panel, borderColor: c.line, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  submit: { flex: 1, height: 46, minWidth: 0, justifyContent: 'center', paddingHorizontal: 5,
    backgroundColor: c.rail, borderRadius: radius.md },
  buttonText: { fontSize: 16, color: c.ink, fontWeight: '700' },
  warning: { fontSize: 14, color: c.gold, lineHeight: 20 },
  pressed: { opacity: 0.72 },
  dim: { opacity: 0.55 },
});
