import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { apiFetch } from '../api';
import { useAuth } from '../auth';
import { useWebKeys } from '../backGuard';
import { masqueColors as p } from '../theme';
import { MaskCard, PlayingCard, Portrait, Suit } from './cards';
import { useImmediateInput, useStage } from './director';
import { exact, moved, short, title } from './format';
import { ScoreDetail } from './program';
import type { Face, Receipt, Value } from './types';
import { Badge, Button, Coin, Line, Note, Sheet, Star, ui } from './ui';

const url = '/api/masque/trials';

type Puzzle = {
  key: string;
  name: string;
  act: string;
  hand: Face[];
  masks: string[];
  lamp: number;
  stars: Value[];
  hint: string;
  boss: string;
  charge: number;
  money: number;
  plays: number;
  limits: number;
  leads: string[];
  sealed: number[];
};
type Choice = { cards: number[]; masks: string[]; lead?: string };
type Best = Choice & { points: Value; stars: number };
type List = { items: Puzzle[]; best: Record<string, Best | undefined> };
type Scored = { result: Receipt; stars: number; nextGap: Value; best: Best };

function Lights({ count, total, size }: { count: number; total: number; size: number }) {
  return (
    <View style={[ui.row, { gap: 2 }]} accessible accessibilityLabel={count + ' 星'}>
      {Array.from({ length: total }, (_, i) => (
        <Star key={i} size={size} color={i < count ? p.gold : p.dim} />
      ))}
    </View>
  );
}

function Repertoire({
  list,
  page,
  enter,
  show,
}: {
  list: List;
  page: string;
  enter: (i: number) => void;
  show: (act: string) => void;
}) {
  const {
    c,
    shape: { u, h },
  } = useStage();
  const { items, best } = list;
  const acts = [...new Set(items.map((q) => q.act))];
  const act = page || acts[0];
  const lights = items.reduce((sum, q) => sum + (best[q.key]?.stars ?? 0), 0);
  const possible = items.reduce((sum, q) => sum + q.stars.length, 0);
  const row = Math.max(
    56,
    Math.min(u(112, 62), Math.floor((h - 19 - u(50, 44) - u(32, 22) - 44 - u(12, 8) - 8) / 2)),
  );
  const small = row < 79;
  return (
    <Sheet full wide title={'一手试演　' + lights + ' / ' + possible + ' 星'}>
      <View style={[ui.row, { gap: 7 }]}>
        {acts.map((key, i) => (
          <Button
            key={key}
            id={'trial-act-' + i}
            style={{ flex: 1 }}
            tone={act === key ? 'gold' : 'dark'}
            size={u(16, 13)}
            text={'第' + (i + 1) + '幕 · ' + key}
            onPress={() => show(key)}
          />
        ))}
      </View>
      <View style={[ui.row, { flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }]}>
        {items.map((q, i) => {
          if (q.act !== act) return null;
          const record = best[q.key],
            count = record?.stars ?? 0;
          return (
            <Pressable
              key={q.key}
              testID={'trial-' + q.key}
              onPress={() => enter(i)}
              accessibilityLabel={q.name + '，' + count + ' 星'}
              accessibilityRole="button"
              style={({ pressed }) => [
                ui.row,
                ui.outline,
                {
                  width: '32.45%',
                  height: row,
                  gap: u(8, 5),
                  paddingHorizontal: u(8, 5),
                  borderColor: count === q.stars.length ? p.gold : p.dim,
                },
                pressed && ui.down,
              ]}
            >
              <Portrait a={c.masks[q.masks[0]]} size={Math.min(row - 12, u(69, 39))} />
              <View style={[ui.fill, { gap: small ? 2 : u(4) }]}>
                <Line color={p.ivory} style={ui.heading} size={u(15, 12)}>
                  {String(i + 1).padStart(2, '0')} {q.name}
                </Line>
                <Lights count={count} total={q.stars.length} size={u(16, 12)} />
                <Line color={record ? p.mint : p.pale} size={u(13, 11)}>
                  {record ? '最佳 ' + short(record.points) : '目标 ' + short(q.stars[0])}
                </Line>
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

export function Trials() {
  const { token } = useAuth();
  const { open, panel, cue } = useStage();
  const [list, set] = useState<List>();
  const [failed, fail] = useState(false);
  const [nonce, reload] = useState(0);
  const [act, page] = useState('');
  const [index, switchTo] = useState(0);
  useEffect(() => {
    let alive = true;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 12000);
    void apiFetch<List>(url, { signal: abort.signal }, token ?? '')
      .then((l) => {
        if (alive) set(l);
      })
      .catch(() => {
        if (alive) fail(true);
      })
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      clearTimeout(timer);
      abort.abort();
    };
  }, [nonce, token]);
  if (!list)
    return (
      <Sheet title="一手试演">
        {failed ? (
          <Button
            text="读取失败，点此重试"
            onPress={() => {
              fail(false);
              reload((n) => n + 1);
            }}
          />
        ) : (
          <Line>正在取回试演记录…</Line>
        )}
      </Sheet>
    );
  const select = (i: number) => {
    switchTo(i);
    page(list.items[i].act);
    cue('deal');
  };
  if (panel === 'trials')
    return (
      <Repertoire
        list={list}
        page={act}
        show={page}
        enter={(i) => {
          select(i);
          open('exercise');
        }}
      />
    );
  const q = list.items[index];
  return (
    <Exercise
      q={q}
      key={q.key}
      index={index}
      total={list.items.length}
      best={list.best[q.key]}
      save={(best) => set((prev) => prev && { ...prev, best: { ...prev.best, [q.key]: best } })}
      next={() => select(index + 1)}
    />
  );
}

function TrialRules({ q }: { q: Puzzle }) {
  const { c } = useStage();
  const marks = [...new Set(q.hand.map((card) => card.mark).filter(Boolean))];
  return (
    <Sheet title="试演说明" wide full>
      <Note
        title={'挑选 1 至 ' + q.limits + ' 张手牌'}
        text="每道题只演一手，可以反复尝试。按点选次序从左到右上台，再点一次取消。点上排的戏面能查看效果、调整座次。金币和剩余手数只用来判断戏面效果。只保存最佳解法，巡演进度与图鉴都不受影响。"
      />
      <View style={ui.slot}>
        {q.stars.map((score, i) => (
          <View key={i} style={ui.between}>
            <Lights count={i + 1} total={i + 1} size={16} />
            <Line color={p.gold}>{exact(score)} 分</Line>
          </View>
        ))}
      </View>
      <Note
        title={'脚灯 · ' + c.suits[q.lamp] + '　　回声 ' + q.charge}
        color={p.mint}
        text={
          '亮灯牌每次计分加 ' +
          c.rules.lamp +
          ' 底分。' +
          (q.leads.length ? '点可领演的戏面，再点「设为领演」来重复它的效果。' : '这道试演不能领演。')
        }
      />
      {!!q.boss && <Note title={c.bosses[q.boss][0]} text={c.bosses[q.boss][1]} color={p.pink} />}
      {marks.map((key) => (
        <Note key={key} title={c.marks[key][0]} text={c.marks[key][1]} color={p.lilac} />
      ))}
      <Line size={17} color={p.gold}>
        一级牌型
      </Line>
      {Object.values(c.hands).map(([name, base, mult, , , example]) => (
        <View key={name} style={[ui.slot, ui.row]}>
          <Line style={{ width: '25%' }}>{name}</Line>
          <Line color={p.mint} style={{ width: '25%' }}>
            {base} × {mult}
          </Line>
          <Text style={[ui.sub, ui.fill]}>{example}</Text>
        </View>
      ))}
    </Sheet>
  );
}

function TrialMask({
  q,
  id,
  choice,
  adjust,
}: {
  q: Puzzle;
  id: string;
  choice: Choice;
  adjust: (value: Choice) => void;
}) {
  const {
    c,
    close,
    shape: { u },
  } = useStage();
  const a = c.masks[id];
  const { masks, lead } = choice;
  const index = masks.indexOf(id);
  const canLead = q.leads.includes(id);
  const swap = (delta: number) => adjust({ ...choice, masks: moved(masks, index, index + delta) });
  return (
    <Sheet
      title={'第 ' + (index + 1) + ' 席 · ' + a.name}
      actions={
        <>
          {masks.length > 1 && (
            <>
              <Button
                icon="arrow-back"
                text="左移"
                id="trial-left"
                disabled={index === 0}
                onPress={() => swap(-1)}
              />
              <Button
                icon="arrow-forward"
                text="右移"
                id="trial-right"
                disabled={index === masks.length - 1}
                onPress={() => swap(1)}
              />
            </>
          )}
          {canLead && (
            <Button
              text={lead === id ? '取消领演' : '设为领演'}
              id="trial-lead"
              tone="teal"
              onPress={() => adjust({ ...choice, lead: lead === id ? undefined : id })}
            />
          )}
          <Button text="完成" tone="gold" onPress={close} id="trial-mask-ok" />
        </>
      }
    >
      <View style={[ui.row, { gap: 16 }]}>
        <MaskCard a={a} h={u(141, 104)} chosen={lead === id} />
        <View style={[ui.fill, { gap: 8 }]}>
          <View style={[ui.row, { gap: 6 }]}>
            <Badge text={c.rarity[a.rarity]} />
            <Badge text={a.timing} color={p.mint} />
          </View>
          <Text style={ui.paragraph}>{a.text}</Text>
          {canLead && <Text style={ui.sub}>本题可选一位领演，重复它的计分效果。</Text>}
        </View>
      </View>
      {masks.length > 1 && (
        <Line id="trial-order" color={p.gold}>
          {masks.map((k) => c.masks[k].name).join('　→　')}
        </Line>
      )}
    </Sheet>
  );
}

type ExerciseProps = {
  q: Puzzle;
  best?: Best;
  save: (record: Best) => void;
  index: number;
  total: number;
  next: () => void;
};

function Exercise({ q, best, index, total, save, next }: ExerciseProps) {
  const { token } = useAuth();
  const {
    c,
    cue,
    close,
    open,
    panel,
    opts,
    shape: { area, h, u },
  } = useStage();
  const [choice, change, choiceNow] = useImmediateInput<Choice>({ cards: [], masks: q.masks });
  const [reply, report] = useState<Scored>();
  const [error, fail] = useState('');
  const [busy, pending] = useState(false);
  const live = useRef<AbortController | null>(null);
  const { cards, masks, lead } = choice;
  useEffect(
    () => () => {
      const req = live.current;
      live.current = null;
      req?.abort();
    },
    [],
  );
  function adjust(value: Choice, play = true) {
    if (live.current) return;
    if (play) cue('glint');
    change(value);
    fail('');
    report(undefined);
  }
  function toggle(id: number) {
    if (live.current) return;
    const choice = choiceNow(),
      cards = choice.cards;
    const selected = cards.includes(id);
    if (!selected && cards.length >= q.limits) {
      fail('最多选 ' + q.limits + ' 张，再点已选牌可取消');
      return;
    }
    cue('flip', selected ? 0.9 : 1 + cards.length * 0.07);
    adjust({ ...choice, cards: selected ? cards.filter((k) => k !== id) : [...cards, id] }, false);
  }
  async function perform() {
    const { cards, masks, lead } = choiceNow();
    if (live.current || !cards.length) return;
    const req = new AbortController();
    live.current = req;
    const timer = setTimeout(() => req.abort(), 11000);
    fail('');
    pending(true);
    try {
      const body = JSON.stringify({ key: q.key, cards, masks, lead });
      const scored = await apiFetch<Scored>(
        url,
        { method: 'POST', body, signal: req.signal },
        token ?? '',
      );
      if (live.current !== req) return;
      report(scored);
      save(scored.best);
      cue(scored.stars === q.stars.length ? 'pass' : scored.stars ? 'chord' : 'bow');
    } catch {
      if (live.current === req) fail('未能收到结果，保留了选择，可以重试');
    } finally {
      clearTimeout(timer);
      if (live.current === req) {
        live.current = null;
        pending(false);
      }
    }
  }
  useWebKeys((key, event) => {
    if (
      !opts.keys ||
      panel !== 'exercise' ||
      event.defaultPrevented ||
      event.repeat ||
      event.isComposing ||
      busy
    )
      return;
    if (key === 'Enter') void perform();
    else if (/^[1-9]$/.test(key) && q.hand[Number(key) - 1]) toggle(q.hand[Number(key) - 1].id);
    else return;
    return true;
  });
  if (panel === 'trialGuide') return <TrialRules q={q} />;
  if (panel === 'trialLog' && reply)
    return (
      <Sheet full wide title="本次试演">
        <ScoreDetail result={reply.result} />
      </Sheet>
    );
  if (panel === 'trialHelp')
    return (
      <Sheet
        title={q.name + ' · 提示'}
        actions={
          <>
            {!!best && (
              <Button
                id="trial-restore"
                text="还原最高解"
                tone="teal"
                onPress={() => {
                  adjust({ cards: best.cards, masks: best.masks, lead: best.lead });
                  close();
                }}
              />
            )}
            <Button text="再试试" tone="gold" onPress={close} />
          </>
        }
      >
        <Text style={ui.paragraph}>{q.hint}</Text>
        {best && (
          <Note
            title={'个人最佳　' + exact(best.points)}
            color={p.mint}
            text={best.cards.map((id) => title(c, q.hand.find((card) => card.id === id)!)).join('　→　')}
          />
        )}
      </Sheet>
    );
  if (panel && typeof panel === 'object' && 'trialMask' in panel) {
    return <TrialMask id={panel.trialMask} q={q} choice={choice} adjust={adjust} />;
  }

  // 顶栏、结果条、操作条均为定高。短屏优先给牌角和点击区留空间。
  const width = Math.max(280, area - 12),
    height = Math.min(h - 8, u(488, 276));
  const top = u(50, 44),
    footer = u(60, 48),
    line = u(44, 32);
  const rest = Math.max(90, height - top - footer - line - 4);
  const upper = Math.floor(rest * 0.46);
  const maskH = Math.min(upper - 10, Math.floor(((width * 0.48) / masks.length - u(10)) / 0.76));
  const gap = u(10, 4);
  const cardH = Math.floor(Math.min(rest - upper - u(25, 18), (width / q.hand.length - gap - 3) / 0.704));
  const item = u(15, 12),
    digit = u(17, 12),
    topSize = u(18, 13);
  const narrow = width < 508;
  const clear = () => adjust({ cards: [], masks: q.masks });
  const last = index + 1 === total;
  const hits = reply?.stars ?? 0;
  return (
    <View style={ui.veil} accessibilityViewIsModal>
      <View
        testID="trial-stage"
        style={[ui.outline, { width, height, overflow: 'hidden', backgroundColor: p.night }]}
      >
        <View style={[ui.between, s.bar, { height: top }]}>
          <Button
            icon="chevron-back"
            text={narrow ? undefined : '选题'}
            label="选题"
            tone="plain"
            size={item}
            id="trial-back"
            onPress={close}
          />
          <Line size={topSize} style={[ui.heading, ui.fill]}>
            {narrow ? index + 1 : index + 1 + ' / ' + total}　{q.name}
          </Line>
          <Line size={item} id="trial-best" color={p.mint} style={{ marginRight: gap }}>
            {best ? '最佳 ' + (narrow ? short(best.points, 7) : exact(best.points)) : '尚未试演'}
          </Line>
          <Button
            icon="book-outline"
            size={item}
            id="trial-guide"
            text={narrow ? undefined : '说明'}
            label="说明"
            tone="plain"
            onPress={() => open('trialGuide')}
          />
          <Button
            text={narrow ? undefined : '提示'}
            label="提示"
            size={item}
            icon="bulb-outline"
            tone="teal"
            id="trial-help"
            disabled={busy}
            onPress={() => open('trialHelp')}
          />
        </View>
        <View style={[ui.between, { height: upper, paddingHorizontal: gap }]}>
          <View style={{ width: '25%', gap: u(3) }} testID="trial-goals">
            {q.stars.map((points, i) => (
              <View key={i} style={ui.between}>
                <Lights count={i + 1} total={i + 1} size={u(14, 10)} />
                <Line label={exact(points)} size={digit} color={hits > i ? p.mint : p.ivory}>
                  {narrow ? short(points) : exact(points)}
                </Line>
              </View>
            ))}
          </View>
          <View style={[ui.row, ui.fill, ui.center, { gap }]}>
            {masks.map((key, i) => (
              <Pressable
                key={key}
                testID={'trial-mask-' + key}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={
                  '第' + (i + 1) + '席 ' + c.masks[key].name + (lead === key ? ' 领演' : '')
                }
                onPress={() => open({ trialMask: key })}
                style={[ui.center, { minWidth: 44, minHeight: 44 }]}
              >
                <MaskCard a={c.masks[key]} h={maskH} chosen={key === lead} />
              </Pressable>
            ))}
          </View>
          <View style={{ width: '25%', alignItems: 'flex-end', gap: u(3) }}>
            <View style={[ui.row, { gap: 5 }]}>
              <Suit suit={q.lamp} size={digit} />
              <Line size={item}>脚灯 · {c.suits[q.lamp]}</Line>
            </View>
            <Line size={item} color={q.charge ? p.mint : p.pale}>
              {q.charge ? '回声 ' + q.charge + (lead ? ' · 已领演' : ' · 可领演') : '没有回声'}
            </Line>
            <View style={[ui.row, { gap: 4 }]}>
              {!!q.boss && (
                <Line size={item} color={p.pink}>
                  {c.bosses[q.boss][0]}
                </Line>
              )}
              <Coin size={item} />
              <Line size={item} color={p.gold}>
                {q.money}　余{q.plays}手
              </Line>
            </View>
          </View>
        </View>

        <View
          style={[ui.row, ui.center, { height: line, gap: gap * 1.5, backgroundColor: p.rail }]}
          testID="trial-result"
        >
          {busy ? (
            <Line size={item}>试演中…</Line>
          ) : error ? (
            <Line color={p.pink} size={item}>
              {error}
            </Line>
          ) : reply ? (
            <>
              <Lights count={hits} total={q.stars.length} size={u(20, 14)} />
              <Line size={digit}>{c.hands[reply.result.hand][0]}</Line>
              <Line id="trial-score" color={p.gold} size={u(23, 17)}>
                {exact(reply.result.points)}
              </Line>
              <Line color={p.mint} size={item}>
                {hits === q.stars.length
                  ? '满星谢幕'
                  : '再得 ' + (narrow ? short(reply.nextGap, 7) : exact(reply.nextGap)) + ' 分升星'}
              </Line>
            </>
          ) : (
            <Line color={p.pale} size={item}>
              按点选顺序上台　·　点戏面查看效果{masks.length > 1 ? '、换位' : ''}
              {q.leads.length > 0 ? '或领演' : ''}
            </Line>
          )}
        </View>
        <View style={[ui.row, ui.center, { height: rest - upper, gap }]}>
          {q.hand.map((card) => {
            const rank = cards.indexOf(card.id),
              selected = rank >= 0;
            const counted = reply?.result.cards.includes(card.id);
            return (
              <Pressable
                key={card.id}
                testID={'trial-card-' + card.id}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: busy }}
                accessibilityLabel={title(c, card) + (selected ? ' 第' + (rank + 1) + '张' : '')}
                disabled={busy}
                onPress={() => toggle(card.id)}
                style={[ui.center, { minWidth: 44, height: '100%' }]}
              >
                <View style={{ transform: [{ translateY: selected ? -u(4, 2) : u(4, 2) }] }}>
                  <PlayingCard
                    card={card}
                    rank={c.ranks[card.rank]}
                    h={cardH}
                    active={selected}
                    sealed={q.sealed.includes(card.id)}
                    mark={card.mark && c.marks[card.mark][0]}
                  />
                  {selected && (
                    <View
                      style={[
                        ui.center,
                        s.ordinal,
                        {
                          backgroundColor: counted ? p.mint : p.gold,
                          width: u(26, 18),
                          height: u(26, 18),
                        },
                      ]}
                    >
                      <Line size={item} color={p.ink}>
                        {rank + 1}
                      </Line>
                    </View>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={[ui.row, ui.center, s.bar, { height: footer, gap }]}>
          <Button
            id="trial-reset"
            text={narrow ? undefined : '重置'}
            label="重置"
            icon="refresh"
            size={item}
            disabled={busy}
            onPress={clear}
          />
          <Button
            id="trial-log"
            text={narrow ? undefined : '明细'}
            label="明细"
            icon="receipt-outline"
            size={item}
            disabled={busy || !reply}
            tone={reply ? 'teal' : 'dark'}
            onPress={() => open('trialLog')}
          />
          <Button
            id="trial-play"
            text={'试演　' + cards.length + ' / ' + q.limits}
            icon="play"
            size={digit}
            disabled={busy || !cards.length}
            tone="gold"
            style={{ width: Math.max(120, width * 0.26) }}
            onPress={() => void perform()}
          />
          <Button
            id="trial-next"
            text={last ? '选题' : '下一题'}
            icon={last ? 'list' : 'chevron-forward'}
            size={item}
            tone={hits ? 'mint' : 'dark'}
            disabled={busy}
            onPress={last ? close : next}
          />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { backgroundColor: p.ink, paddingHorizontal: 6 },
  ordinal: {
    position: 'absolute',
    right: -2,
    top: -4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: p.ink,
  },
});
