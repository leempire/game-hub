/** At most three optional steps per complex game; local preference is per account. */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useIsFocused } from '@react-navigation/native';
import { AppModal } from './ui';
import { colors, fontSize, radius, spacing } from './theme';

const GUIDES: Record<string, { title: string; body: string }[]> = {
  ridge: [
    { title: '一起走进山水', body: '左手拖摇杆，右手转镜头。电脑用 WASD 移动。每个人发现的地点，全队都能从地图前往。' },
    { title: '到旅伴身旁', body: '在「旅伴」里发起集合，也可以直接走到队友身旁。选个开阔的位置，试试挥手和欢呼。' },
    { title: '把大家拍进风景里', body: '点相机，再切到合影。转动镜头，按下快门等三秒。大家的照片都在手记里，房主收队后可以在战绩里重看。' },
  ],
  harvest: [
    { title: '向前开就有收成', body: '从谷仓向前开进麦田。左手拖摇杆，右手拖动画面转向。在电脑上用 WASD 移动。点「巡航」会沿镜头方向前进。' },
    { title: '花谷币把收获车改得更强', body: '收割赚到的谷币在「工坊」里使用。先加宽收割台，再升级脱粒。发动顺风可以短时提速并让收成翻倍。' },
    { title: '分头行动，合力开动风车', body: '分开走能收获更多。分工交付订单，全队进入丰收期。完成订单和修复磨坊能获得图纸，点「研究」发展不同的技术。' },
  ],
  fish: [
    { title: '跟着自己的鱼走', body: '拖动水域控制游动。桌面也可以用 WASD 或方向键。绿圈野生鱼可以吃，红圈鱼会吃掉你。' },
    { title: '抢小鱼或躲大鱼', body: '点「冲刺」或按 Shift，可以沿当前方向短暂提速。按钮会显示下一次冲刺还要等多久。' },
    { title: '三条命，比谁游得好', body: '每次被吃掉一条命，复活有 3 秒无敌。玩家之间可以互相穿过。10 分钟内多吃鱼、提升体型拿高分。' },
  ],
  abyss: [
    { title: '拖动移动，武器自动开火', body: '在战场任意位置按住并拖动。电脑也可以用方向键或 WASD。边移动边和怪群保持距离。' },
    { title: '捡信标，选强化', body: '走近蓝色信标可为全队积攒经验。升级时有 10 秒选择。装备页会告诉你武器还缺什么才能用宝箱进化。' },
    { title: '躲开警示圈，打倒守卫', body: '守卫会在对局末段登场。看到十字落点或压强脉冲时，先离开警示圈。靠近倒地队友两秒可救起。击倒守卫并活到计时结束即可完成回收。' },
  ],
  stasis: [
    { title: '先找舱室躺下', body: '开局用摇杆进入空舱室，在休眠舱旁点「躺下」。躺下后开始产资源，整局不能起身。' },
    { title: '守住门，再扩建', body: '点击本舱空格建炮台，点击门和床升级。升床有门等级门槛，升级费用和可用操作都显示在面板中。' },
    { title: '和队友一起守站', body: '静默体靠砸门成长，炮台能把它打退。门快破时修补或升级，也可远程修补队友；打死静默体才算全队胜利。' },
  ],
  luzhanqi: [
    { title: '先确认阵型', body: '点击两枚己方棋子可交换，军旗在大本营、地雷在后两排、炸弹不能放前排。也可选预设，摆好再确认。' },
    { title: '看高亮走棋', body: '先选自己的棋子，再点高亮的落点。公路一步，铁路直走，工兵可沿铁路转弯；行营里的棋子受保护。' },
    { title: '夺旗取胜', body: '大子吃小子、同级同归于尽，炸弹与敌子同毁，工兵能挖地雷。吃掉军旗即胜；暗棋的敌子身份不会提前公开。' },
  ],
  battleship: [
    { title: '摆好舰队和武器', body: '先在自己的海域布阵，可拖动、旋转或重新随机。三种特殊武器分别挂在不同舰船上，携带舰被击沉后对应武器失效。' },
    { title: '命中就继续追击', body: '开战后切到敌方海域点格开炮。通常命中可继续射击，落空换手；先手的首发例外。击沉全部敌舰获胜。' },
    { title: '武器每局一次', body: '雷达探查区域、齐射点选三格、空袭覆盖九格。武器占用整回合，挂靠关系公开，可优先攻击对手武器舰。' },
  ],
  uno: [
    { title: '按颜色或牌面接牌', body: '高亮的手牌现在可以出，黑牌按提示先选颜色。没有合适的牌就摸牌，摸到后是否能出或过牌由按钮提示。' },
    { title: '留意房规与罚牌', body: '叠牌、抢出、换手等由房主在大厅设置。牌桌会显示当前颜色、待罚张数和轮到谁，别按另一套房规猜测。' },
    { title: '一张牌时喊 UNO', body: '只剩一张时点「喊 UNO」。开启抓罚时漏喊可能受罚；出完手牌的获胜方式取决于单局、组队或累计分赛制。' },
  ],
};
export default function GameIntro({ game, userId, practice, onPractice }: {
  game: string; userId?: number; practice?: boolean; onPractice?: () => Promise<void>;
}) {
  const focused = useIsFocused();
  const steps = GUIDES[game];
  const canPractice = !!onPractice && !practice;
  const key = `gamehub:guide:v1:${userId}:${game}`;
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  useEffect(() => {
    if (!steps || userId == null) return;
    let current = true;
    void AsyncStorage.getItem(key).then(value => { if (current && value == null) setVisible(true); })
      .catch(() => { if (current) setVisible(true); });
    return () => { current = false; };
  }, [key, steps, userId]);
  if (!steps) return null;
  const close = () => {
    setVisible(false);
    void AsyncStorage.setItem(key, 'seen').catch(() => {});
  };
  const start = async () => {
    if (!onPractice || lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    try { await onPractice(); close(); }
    catch (cause) { setError((cause as Error).message); }
    finally { lock.current = false; setBusy(false); }
  };
  return <View style={styles.wrap}>
    <View style={styles.row}>
      <TouchableOpacity style={styles.secondary} onPress={() => { setStep(0); setVisible(true); }}>
        <Text style={styles.secondaryText}>新手指引</Text>
      </TouchableOpacity>
      {canPractice && <TouchableOpacity style={styles.secondary} disabled={busy} testID="start-practice"
        onPress={() => void start()}><Text style={styles.secondaryText}>{busy ? '正在进入…' : '打一局人机练习'}</Text></TouchableOpacity>}
    </View>
    {practice && <Text style={styles.hint}>私人练习局 · 不计入历史战绩、统计和排行榜</Text>}
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    <AppModal visible={visible && focused} onClose={() => { if (!busy) close(); }} testID="game-intro">
      <Text style={styles.hint}>新手指引 · {step + 1} / {steps.length}</Text>
      <Text style={styles.title}>{steps[step].title}</Text>
      <Text style={styles.body}>{steps[step].body}</Text>
      <TouchableOpacity style={styles.primary} testID="guide-next" onPress={() => {
        if (step + 1 < steps.length) setStep(value => value + 1); else close();
      }}><Text style={styles.onPrimary}>{step + 1 < steps.length ? '下一步' : ['abyss', 'fish', 'harvest', 'ridge'].includes(game) ? '返回房间' : '开始游戏'}</Text></TouchableOpacity>
      <TouchableOpacity style={styles.secondary} testID="guide-skip" disabled={busy} onPress={close}><Text style={styles.secondaryText}>跳过</Text></TouchableOpacity>
      {canPractice && <TouchableOpacity style={styles.secondary} disabled={busy} onPress={() => void start()}>
        <Text style={styles.secondaryText}>{busy ? '正在进入…' : '打一局人机练习（不计战绩）'}</Text>
      </TouchableOpacity>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </AppModal>
  </View>;
}
const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginVertical: spacing.sm }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  secondary: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center', alignItems: 'center',
    backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md },
  secondaryText: { color: colors.textSecondary, fontSize: fontSize.sm, fontWeight: '600' },
  primary: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  onPrimary: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
  title: { color: colors.text, fontSize: fontSize.xl, fontWeight: '700' },
  body: { color: colors.textSecondary, fontSize: fontSize.md, lineHeight: 25, marginVertical: spacing.sm },
  hint: { color: colors.textMuted, fontSize: fontSize.sm }, error: { color: colors.danger, fontSize: fontSize.sm },
});
