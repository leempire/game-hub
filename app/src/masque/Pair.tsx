import React from 'react';
import { Text, View } from 'react-native';
import { masqueColors as p } from '../theme';
import { MaskCard, rarity } from './cards';
import { useStage } from './director';
import { exact, short } from './format';
import type { Mask } from './types';
import { Badge, Line, ui } from './ui';

export function Pair({ mask, held, foil }: { mask: string; held?: Mask; foil?: string }) {
  const { c, r, preview, picks, previewError, shape: { u, h } } = useStage();
  const day = c.masks[mask], night = day.reverse;
  if (!night) return null;
  const show = held && r?.phase === 'show';
  const choice = show && held.flip;
  const compare = choice && !!picks.length && picks.length <= r.maxPlay;
  const compact = h < 346;
  const finish = foil || held?.foil;
  const hint = choice ? (compare ? '只翻这一张，其他选择保持不变' : '先选牌，再比较两面的得分')
    : show ? '本场已翻过，下场可再翻' : '昼夜班专属，每张每场可翻一次';
  return <View style={{ gap: u(10, 6) }}>
    {!(compact && compare) && <View style={[ui.row, { gap: 7 }]}>
      <Badge text={c.rarity[day.rarity]} color={rarity[day.rarity]} />
      <Badge text={day.timing} color={p.mint} />
      <Line size={u(15, 12)} style={{ flexShrink: 1 }} color={p.pale}>{hint}</Line>
    </View>}
    <View style={[ui.row, { gap: u(12, 7), alignItems: 'stretch' }]}>
      {[day, night].map((face, index) => {
        const current = !!held && !!held.night === !!index;
        const label = index ? '夜面' : '昼面';
        const accent = index ? p.lilac : p.gold;
        const result = current ? preview : preview?.flips?.[mask];
        const rule = face.text.replace(/^(.{1,10})，/, '$1\n');
        const score = !!compare && <View style={[ui.row, { height: compact ? 22 : u(32, 26),
          justifyContent: compact ? 'flex-start' : 'center', gap: 5 }]}>
            <Line id={'masque-side-' + index} size={u(21, 16)} color={result?.passes ? p.mint : accent}
              style={{ flexShrink: 1 }} label={result ? label + '预演 ' + exact(result.points) + ' 分' : undefined}>
              {result ? short(result.points, 10) + ' 分' : previewError ? '预演中断' : '正在预演'}</Line>
            {result?.passes && <Badge color={p.mint} text="过关" />}
          </View>;
        return <View key={face.name} testID={index ? 'masque-dusk' : 'masque-dawn'}
          style={[ui.fill, ui.outline, { gap: 7, padding: u(11, 7),
            borderColor: current || !held ? accent : p.dim, backgroundColor: current ? p.rail : p.ink }]}>
          <View style={[ui.row, { gap: u(13, 8) }]}>
            <MaskCard a={face} h={u(126, 84)} foil={finish} />
            <View style={[ui.fill, { gap: compact ? 3 : u(9, 6) }]}>
              <Line size={u(18, 14)} color={accent}>
                {label}{current ? ' · 生效中' : choice ? ' · 备选' : ''}</Line>
              {compact && score}
              <Text style={[ui.paragraph, { fontSize: u(16, 13), lineHeight: u(22, 18) }]}>{rule.replace(/(倍率|底分) /g, '$1\u00a0')}</Text>
            </View>
          </View>
          {!compact && score}
        </View>;
      })}
    </View>
    {!!finish && <Text style={ui.sub}>{c.finishes[finish].join('　')}，翻面保留加饰</Text>}
  </View>;
}
