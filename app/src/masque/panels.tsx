import React, { type ReactNode, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { GAME_HELP } from '../help';
import { masqueColors as p } from '../theme';
import { faceUp, Suit } from './cards';
import { useRun, useStage } from './director';
import { exact, short } from './format';
import { Setup } from './lobby';
import { Product } from './market';
import { AboutCard, AboutMask, Album, AlbumFilter, allMasks, Deck, Details, Hands } from './program';
import { Trials } from './Trials';
import { Button, Coin, Line, Note, Sheet, ui } from './ui';

type Callbacks = { exit: () => void; fullscreen: () => void; full: boolean };

function Confirm({ title, body, yes, press }: { title: string; body: string; yes: string; press: () => void }) {
  const { close } = useStage();
  return <Sheet title={title} actions={<>
    <Button id="masque-no" text="取消" onPress={close} />
    <Button id="masque-yes" tone="gold" text={yes} onPress={press} />
  </>}><Text style={ui.paragraph}>{body}</Text></Sheet>;
}

function Menu({ fullscreen, full }: Callbacks) {
  const { r, opts, reduced, open, close, change } = useStage();
  return <Sheet title="剧场菜单" wide actions={<>
    <Button id="masque-menu-leave" text="回游戏库" onPress={() => open('leave')} />
    <Button id="masque-new" text="新巡演" tone="teal" onPress={() => open('setup')} />
    <Button text="继续" tone="gold" onPress={close} style={{ minWidth: 108 }} />
  </>}>
    <View style={ui.wrap}>
      <Button text="手册" icon="help-circle-outline" onPress={() => open('rules')} />
      <Button text="图鉴" icon="book-outline" id="masque-menu-album" onPress={() => open('album')} />
      <Button text="一手试演" id="masque-menu-trials" icon="sparkles-outline" onPress={() => open('trials')} />
      <Button text="记录" icon="bar-chart-outline" onPress={() => open('stats')} />
      {r && <>
        <Button text="巡演" onPress={() => open('route')} />
        <Button text="道具" onPress={() => open('props')} />
        <Button text="牌库" onPress={() => open('deck')} />
      </>}
    </View>
    <View style={ui.wrap}>
      <Button text={opts.sound ? '声音开' : '声音关'} id="masque-sound"
        icon={opts.sound ? 'volume-high-outline' : 'volume-mute-outline'}
        tone={opts.sound ? 'teal' : 'dark'} onPress={() => change({ sound: !opts.sound })} />
      {Platform.OS === 'web' && <Button text={full ? '退出全屏' : '全屏'} icon="expand"
        id="masque-fullscreen" onPress={fullscreen} />}
      {([0, 1, 2] as const).map(speed => <Button key={speed} text={['即时结算', '正常', '快速'][speed]}
        tone={opts.speed === speed ? 'mint' : 'dark'} id={'masque-speed-' + speed}
        disabled={reduced} onPress={() => change({ speed })} />)}
    </View>
    {Platform.OS === 'web' && <View style={[ui.slot, ui.row, { gap: 12 }]}>
      <Button id="masque-keys" text={opts.keys ? '快捷键开' : '快捷键关'} tone={opts.keys ? 'teal' : 'dark'}
        onPress={() => change({ keys: !opts.keys })} />
      <Text style={[ui.sub, ui.fill]}>数字键选牌，0 选第 10 张。回车出牌，D 弃牌，Esc 清选。结算时 P 暂停，方向键左右单步，空格跳过。</Text>
    </View>}
    {reduced && <Text style={ui.sub}>已根据系统设置减少动态效果。</Text>}
    <Text style={[ui.sub, { textAlign: 'center' }]}>操作后自动保存{r ? '　·　场次码 ' + r.seed : ''}</Text>
  </Sheet>;
}

function Stats() {
  const { book, c } = useStage();
  return <Sheet title="巡演记录" wide>
    <View style={ui.slot}>
      <Line size={16} color={p.gold}>通关 {book.wins} 次　·　巡演 {book.games} 次　·　出牌 {book.plays} 手</Line>
      <Line>最远第 {book.farthest} 场　·　单手最高 {exact(book.best)}</Line>
    </View>
    {book.tours.length === 0 ? <Text style={ui.sub}>谢幕后会在这里保留最近十份演出记录。</Text> :
      book.tours.map((t, i) => <View key={i} style={ui.slot}>
        <Line color={t.won ? p.gold : p.pale}>
          {t.won ? '通关' : t.endless ? '加演' : '谢幕'}　{c.troupes[t.troupe][0]} · {c.difficulty[t.difficulty][0]}　
          第 {t.stage + 1} 场　{t.seed}</Line>
        <Line>总分 {short(t.total, 9)}　·　单手最高 {short(t.best, 9)}</Line>
        <Text style={ui.sub}>{t.masks.map(k => faceUp(c.masks[k], t.night?.includes(k)).name).join('　')}</Text>
      </View>)}
  </Sheet>;
}


function Light() {
  const { c, r } = useRun();
  return <Sheet title="脚灯与回声">
    <View style={[ui.row, ui.center, { gap: 9 }]}>
      {c.suits.map((name, i) => <View key={i} style={[ui.row, ui.slot, r.lamp === i && ui.outline]}>
        <Suit size={18} suit={i} /><Line color={r.lamp === i ? p.gold : p.pale}>{name}</Line>
      </View>)}
    </View>
    <Note title={r.lamp < 0 ? '本场熄灯' : '当前亮灯 · ' + c.suits[r.lamp]}
      text={'亮灯牌每次计分额外获得 ' + c.rules.lamp + ' 底分。出牌后向右走一格，弃牌后' +
        (r.discardStep === 2 ? '向右走两格' : '向左走一格') + '，到尽头后循环。'} />
    <Note title={'回声 ' + r.charge + ' / ' + c.rules.charge}
      text="出牌前点戏面设为领演，会消耗一次回声，重复它的计分效果。没有命中也会消耗。至少两张计分牌亮灯，结算后获得一次回声。" />
  </Sheet>;
}

function Props() {
  const { c, r } = useRun();
  return <Sheet title={'后台道具 · ' + r.props.length + ' 件'}>
    <View style={[ui.row, { gap: 6 }]}><Coin /><Line>{exact(r.money)} 金币</Line></View>
    <Text style={ui.sub}>每场剩余一次出牌多赚 1 金币。通常每 5 金币有 1 利息，最多 5 金币。</Text>
    {!r.props.length && <Text style={ui.paragraph}>夜市买到的道具会在整趟巡演里生效。</Text>}
    {r.props.map(k => <Note key={k} title={c.props[k][0]} text={c.props[k][1]} />)}
  </Sheet>;
}

function Route() {
  const { c, r, open } = useRun();
  const [name, , desc] = c.troupes[r.troupe];
  const [boss, limit] = c.bosses[r.finale];
  return <Sheet title={r.city + ' · ' + r.scene} actions={<>
    {!!r.last && <Button text="演出明细" onPress={() => open('details')} />}
    <Button text="道具" onPress={() => open('props')} />
    <Button text="巡演记录" onPress={() => open('stats')} />
  </>}>
    <Line color={p.mint}>第 {r.station} 站 · 第 {r.stage + 1} 场　{c.difficulty[r.difficulty][0]}　场次码 {r.seed}</Line>
    <Line>得分 {exact(r.score)} / {exact(r.target)}　·　奖金 {r.prize}</Line>
    <Note title={name} text={desc} />
    <Note title={(r.boss ? '首演限制 · ' : '本站首演 · ') + boss} color={p.pink} text={limit} />
    <Text style={ui.sub}>通过 {r.clears} 场，路演 {r.skips} 场。每站有彩排、夜场和首演，通过六站即可选择加演。</Text>
  </Sheet>;
}


export function Panels(props: Callbacks) {
  const { c, panel, send, r, stack } = useStage();
  const [page, setPage] = useState(0);
  const [filter, setFilter] = useState(allMasks);
  if (!panel) return null;
  if (stack.includes('trials')) return <Trials />;
  let body: ReactNode;
  if (typeof panel === 'string') {
    switch (panel) {
      case 'menu': body = <Menu {...props} />; break;
      case 'setup': body = <Setup />; break;
      case 'leave': body = <Confirm title="回到游戏库" body={r
        ? '巡演进度已保存。下次进入会从这里继续。' : '确定离开剧场吗？'}
        yes="回游戏库" press={props.exit} />; break;
      case 'pass': body = <Confirm title="放弃这次选择" body="礼匣将关闭，花掉的金币不会返还。"
        yes="放弃" press={() => void send({ op: 'pass' })} />; break;
      case 'rules': body = <Sheet wide title={GAME_HELP.masque.title}>
        {GAME_HELP.masque.sections.map(section =>
          <Note key={section.heading} title={section.heading} text={section.body} />)}
      </Sheet>; break;
      case 'album': body = <Album page={page} view={setPage} filter={filter} />; break;
      case 'albumFilter': body = <AlbumFilter filter={filter} change={value => { setFilter(value); setPage(0); }} />; break;
      case 'stats': body = <Stats />; break;
      case 'light': body = <Light />; break;
      case 'route': body = <Route />; break;
      case 'deck': body = <Deck />; break;
      case 'inspect': body = <Deck inspect />; break;
      case 'props': body = <Props />; break;
      case 'details': body = <Details />; break;
      case 'hands': body = <Hands />; break;
    }
  } else if ('mask' in panel) body = <AboutMask {...panel} />;
  else if ('card' in panel) body = <AboutCard id={panel.card} />;
  else if ('offer' in panel) body = <Product index={panel.offer} />;
  else if ('sell' in panel) body = <Confirm title={'出售' + faceUp(c.masks[panel.sell], r?.masks.find(m => m.key === panel.sell)?.night).name}
    body="出售后会腾出一个席位，这张戏面的成长和加饰也会消失。" yes="确认出售"
    press={() => void send({ op: 'sell', key: panel.sell })} />;
  else if ('restart' in panel) body = <Confirm title="开始新巡演" body="新巡演会覆盖这次进度。已收录的戏面和巡演记录会保留。"
    yes="重新开始" press={() => void send(panel.restart)} />;
  return <React.Fragment key={JSON.stringify(panel)}>{body}</React.Fragment>;
}
