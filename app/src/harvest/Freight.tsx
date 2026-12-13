import React from 'react';
import { View, Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { harvestColors as c } from '../theme';
import { Label, Meter, s, type Layout } from './ui';
import { amount } from './farm';

type Props = Pick<Layout, 'game' | 'state'>;

export function Freight({
  game,
  state,
  choose,
  selected,
}: Props & { choose?: (i: number) => void; selected?: number }) {
  const v = game.v,
    book = v.data.rail,
    t = state.match.train;
  if (!book || !t) return null;
  const seconds = Math.ceil((t.due - state.match.frame) / v.rules.rate);
  const full = t.bins.filter((n) => n >= t.need).length;
  const next = book.price[(t.no + 1) % book.price.length];
  const earned = book.express[full] + (t.bins[t.wanted] >= t.need ? book.premium : 0);
  return (
    <View style={[s.box, { padding: choose ? 7 : 10, gap: 6 }]}>
      <View style={s.row}>
        <Ionicons name="train-outline" size={18} color={c.gold} />
        <Label small id="harvest-freight" style={[s.gold, s.fill]}>
          {seconds} 秒发车 · {full}/4 节
        </Label>
        <Label small id="harvest-freight-bonus" style={{ width: 76, textAlign: 'right', color: c.mint }}>
          收割 +{t.extra + t.permanent}%
        </Label>
      </View>
      <View style={[s.row, { gap: 4 }]}>
        {v.data.crops.map((crop, i) => {
          const enough = t.bins[i] >= t.need;
          const on = selected === i;
          return (
            <Pressable
              key={i}
              testID={'harvest-load-' + i}
              accessibilityRole="button"
              accessibilityLabel={'选择' + crop.name + '田地'}
              accessibilityState={{ selected: on }}
              aria-pressed={choose ? on : undefined}
              onPress={() => {
                if (!choose) game.fieldFor(i);
                else {
                  const k = game.recommend(i);
                  if (k >= 0) choose(k);
                }
              }}
              style={({ pressed }) => [
                s.box,
                {
                  flex: 1,
                  minWidth: 44,
                  height: 53,
                  borderRadius: 9,
                  gap: 2,
                  padding: 4,
                  justifyContent: 'center',
                  borderColor: on ? c.gold : c.border,
                  opacity: pressed ? 0.65 : 1,
                },
              ]}
            >
              <Label small style={{ color: c.crops[i] }}>
                {crop.name}
              </Label>
              <Meter p={Math.min(1, t.bins[i] / t.need)} />
              <Label id={'harvest-bin-' + i} small style={{ color: enough ? c.mint : c.dim }}>
                {enough ? '满 ' + Math.floor(t.bins[i] / t.need) : '缺 ' + (t.need - t.bins[i])}
              </Label>
            </Pressable>
          );
        })}
      </View>
      <Label small id="harvest-premium">
        高价 {v.data.crops[t.wanted].name}　下次 {v.data.crops[next].name}　预计 +{earned}%
      </Label>
      {choose ? (
        <Label small>点作物选田 · 每节 {t.need} 格 · 余粮保留</Label>
      ) : (
        <>
          <Label small id="harvest-trips">
            运出 {amount(t.trips)} 班 · {amount(t.wagons)} 节 · 全满 {amount(t.full)} 班
          </Label>
          <Text style={s.note}>
            每 {book.interval} 秒发车，每种最多装一节。每班有货，全队长效增产 {book.step}%，上限 {book.cap}
            %。装 1 至 4 节另加 {book.express.slice(1).join(' / ')}%，送出高价货再加 {book.premium}%，持续{' '}
            {book.seconds} 秒。只影响田间收割。
          </Text>
        </>
      )}
    </View>
  );
}
