import React, { memo, useEffect, useId, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { goldMinerHookPose, goldMinerObjectX } from './goldMiner';
import type { GoldMinerClock, GoldMinerKind, GoldMinerObject, GoldMinerPending, GoldMinerSeatHook, GoldMinerView } from './goldMiner';
import { goldMinerColors as c, radius } from './theme';

const MineBackdrop = memo(function MineBackdrop({ gameWidth, gameHeight, stage, hooks }: {
  gameWidth: number; gameHeight: number; stage: number; hooks: GoldMinerSeatHook[];
}) {
  const glow = useId();
  const stratum = stage === 3 ? c.quartz : stage === 2 ? c.slate : c.seam;
  return <Svg width="100%" height="100%" viewBox={`0 0 ${gameWidth} ${gameHeight}`} aria-hidden>
    <Defs>
      <LinearGradient id={glow} x1="0%" y1="0%" x2="32%" y2="100%">
        <Stop offset="0%" stopColor={stratum} />
        <Stop offset="100%" stopColor={c.deep} />
      </LinearGradient>
    </Defs>
    <Rect width={gameWidth} height={gameHeight} fill={`url(#${glow})`} />
    <G scaleX={gameWidth / 480} scaleY={gameHeight / 640}>
      <Path d="M0 88 L60 106 137 91 238 112 353 91 429 102 480 85 V0 H0Z" fill={c.deep} opacity={.55} />
      <Path d="M0 177 L54 151 136 184 198 176 287 202 371 167 480 187 V231 L423 222 348 243 246 226 133 239 58 203 0 213Z"
        fill={c.face} opacity={.64} />
      <Path d="M0 300 L66 318 145 283 255 319 361 296 438 313 480 293 V331 L440 350 353 334 265 350 147 318 70 353 0 339Z"
        fill={stratum} opacity={.43} />
      <Path d="M0 488 L55 509 121 476 224 476 322 505 414 466 480 476 V640 H0Z" fill={c.deep} opacity={.45} />
      <Path d="M0 10 L21 54 33 132 18 198 43 244 36 299 19 343 32 387 24 432 41 495 27 542 52 640 H0Z
        M480 4 L458 51 443 138 459 204 437 267 454 339 449 399 466 454 441 504 457 566 435 640 H480Z"
        fill={c.deep} opacity={.86} />
      <Path d="M16 102 L61 126 125 110 M356 111 L410 117 467 91 M37 255 L78 268 121 248 163 265
        M318 391 L381 369 424 381 464 360 M20 447 L88 466 130 445 182 452 M90 582 L164 556 223 563 265 588
        M299 582 L354 562 404 564 460 528" fill="none" stroke={c.crest} strokeWidth={2} opacity={.56} />
      <Path d="M1 24 H479 V31 H1Z M0 55 H70 L95 31 H83 L61 49 H0Z M480 55 H410 L385 31 H397 L419 49 H480Z"
        fill={c.bronze} />
      <Path d="M1 22 H479 M5 35 H58 M420 35 H474" stroke={c.brass} strokeWidth={2} opacity={.77} />
      <Path d="M87 32 V52 H69 V32 M411 32 V52 H393 V32" stroke={c.bronze} strokeWidth={4} fill={c.gold} />
      <Path d="M70 55 L38 124 H115 L87 55 M394 55 L366 124 H445 L410 55" fill={c.gold} opacity={.06} />
    </G>
    {hooks.map(({ seat, pivot: [x, y] }) => <G key={seat} x={x} y={y} scaleX={hooks.length > 1 ? .55 : 1}>
      <Path d="M-74 -4 L-60 -27 H60 L74 -4 59 10 H-59Z" fill={c.bronze} stroke={c.brass} strokeWidth={2} />
      <Rect x={-49} y={-36} width={98} height={40} rx={9} fill={c.face} stroke={c.steel} strokeWidth={3} />
      <Rect x={-30} y={-29} width={60} height={25} rx={4} fill={c.bronze} stroke={c.brass} strokeWidth={2} />
      <Path d="M-23 -27 V-7 M-15 -27 V-7 M-7 -27 V-7 M1 -27 V-7 M9 -27 V-7 M17 -27 V-7" stroke={c.goldFacet} strokeWidth={2} />
      <Circle cx={-39} cy={-16} r={3} fill={c.cable} />
      <Circle cx={39} cy={-16} r={3} fill={c.cable} />
      <Circle r={12} fill={c.deep} stroke={c.brass} strokeWidth={3} />
      <Circle r={4} fill={c.gold} />
    </G>)}
  </Svg>;
});

function Mineral({ kind }: { kind: GoldMinerKind }) {
  if (kind === 'mouse') return <>
    <Path d="M-12 7 Q-26 11 -23 20 Q-20 25 -12 19" fill="none" stroke={c.warning} strokeWidth={3} strokeLinecap="round" />
    <Path d="M-19 5 Q-22 -8 -8 -13 Q5 -17 15 -7 L24 2 Q23 10 8 14 Q-12 19 -19 5Z"
      fill={c.cable} stroke={c.deep} strokeWidth={2} />
    <Circle cx={5} cy={-10} r={7} fill={c.warning} stroke={c.deep} strokeWidth={2} />
    <Circle cx={15} cy={-2} r={2.5} fill={c.deep} />
    <Circle cx={22} cy={4} r={2.5} fill={c.warning} />
  </>;
  if (kind === 'barrel') return <>
    <Path d="M-17 -16 Q0 -23 17 -16 L20 14 Q0 23 -20 14Z" fill={c.bronze} stroke={c.deep} strokeWidth={2} />
    <Path d="M-18 -12 Q0 -5 18 -12 M-19 13 Q0 19 19 13" fill="none" stroke={c.warning} strokeWidth={4} />
    <Path d="M3 -20 Q13 -29 18 -22 M0 -5 L-6 5 H0 L-3 12 7 1 H1Z" fill={c.goldPressed}
      stroke={c.goldPressed} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
  </>;
  if (kind === 'crystal') return <>
    <Path d="M-23 -3 L-12 -17 5 -25 21 -9 20 8 6 23 -12 16Z" fill={c.crystal} stroke={c.deep} strokeWidth={2} />
    <Path d="M5 -25 L1 -5 6 23 20 8 21 -9Z" fill={c.crystalFacet} />
    <Path d="M-12 -12 L1 -5 12 -10 M1 -5 L-10 13" stroke={c.text} strokeWidth={2} fill="none" />
  </>;
  if (kind === 'rock') return <>
    <Path d="M-23 10 L-18 -12 -7 -22 13 -21 23 -7 21 12 10 20 -14 19Z" fill={c.stone} stroke={c.deep} strokeWidth={2} />
    <Path d="M-23 10 L-7 8 5 14 21 12 10 20 -14 19Z" fill={c.stoneFacet} />
    <Path d="M-6 -17 L2 -8 -5 -1 5 8 1 16 M2 -8 L13 -11" fill="none" stroke={c.face} strokeWidth={2.5} />
  </>;
  if (kind === 'small_gold') return <>
    <Path d="M-22 3 Q-21 -9 -11 -16 Q0 -24 11 -16 L21 -5 Q25 5 17 14 Q10 22 -3 20 L-16 15Z"
      fill={c.gold} stroke={c.deep} strokeWidth={2} />
    <Path d="M-19 7 L-6 11 6 8 19 3 16 14 7 19 -4 19 -16 14Z" fill={c.goldFacet} />
    <Path d="M-13 -6 Q-6 -15 3 -13" fill="none" stroke={c.goldPressed} strokeWidth={3} strokeLinecap="round" />
  </>;
  if (kind === 'medium_gold') return <>
    <Path d="M-23 6 L-17 -11 -3 -20 11 -18 21 -7 23 7 12 19 -10 20 -20 15Z"
      fill={c.gold} stroke={c.deep} strokeWidth={2} />
    <Path d="M-17 -11 L-8 -6 4 -9 11 -18 -3 -20Z M-22 7 L-10 10 0 6 11 11 22 5 12 19 -10 20 -20 15Z" fill={c.goldFacet} />
    <Path d="M-14 0 L-7 -3 0 -1 M7 -13 L13 -7" stroke={c.goldPressed} strokeWidth={3} strokeLinecap="round" fill="none" />
  </>;
  return <>
    <Path d="M-24 5 L-19 -9 -10 -15 1 -22 12 -17 19 -10 24 -1 21 11 10 18 -8 19 -21 12Z"
      fill={c.gold} stroke={c.deep} strokeWidth={2} />
    <Path d="M-23 5 L-8 7 0 3 10 7 23 -1 21 11 10 18 -8 19 -21 12Z" fill={c.goldFacet} />
    <Path d="M-19 -7 L-10 -9 -4 -15 6 -11 12 -14 M-8 7 L-10 -9 M11 2 L17 -3" fill="none"
      stroke={c.goldPressed} strokeWidth={2.5} strokeLinecap="round" />
  </>;
}

const Minerals = memo(function Minerals({ objects, width, height }: {
  objects: GoldMinerObject[]; width: number; height: number;
}) {
  return <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} aria-hidden>
    {objects.filter(object => !object.patrol_span).map(object => (
      <G key={object.id} testID={object.kind === 'barrel' ? 'gold-miner-barrel' : undefined}
        x={object.x} y={object.y} scale={object.radius / 25}>
        <Ellipse cx={1} cy={20} rx={23} ry={7} fill={c.deep} opacity={.76} />
        <Mineral kind={object.kind} />
      </G>
    ))}
  </Svg>;
});

function MineHazards({ game, clock, scale, active }: {
  game: GoldMinerView; clock: GoldMinerClock; scale: number; active: boolean;
}) {
  const mouse = game.objects.find(object => object.kind === 'mouse' && object.patrol_span);
  const blast = game.last_blast;
  const blastAt = blast?.at_ms;
  const blastKey = blastAt == null ? null : `${game.match_id}:${blastAt}`;
  const [position] = useState(() => new Animated.Value(0));
  const [expiredBlast, setExpiredBlast] = useState<string | null>(null);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      if (!mouse) return;
      const elapsed = Math.min(game.phase_end_ms ?? game.elapsed_ms, clock.read(performance.now()));
      position.setValue(goldMinerObjectX(mouse, game.phase === 'mining' ? elapsed : game.elapsed_ms) * scale);
      if (active && game.phase === 'mining' && !game.paused) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [active, clock, game, mouse, position, scale]);
  useEffect(() => {
    if (blastAt == null) return;
    const timeout = setTimeout(() => setExpiredBlast(blastKey), Math.max(0, blastAt + 600 - clock.read(performance.now())));
    return () => clearTimeout(timeout);
  }, [blastAt, blastKey, clock]);
  const size = (mouse?.radius ?? 0) * scale * 2;
  return <>
    {mouse && <Animated.View testID="gold-miner-mouse" style={[styles.cargo, {
      top: mouse.y * scale - size / 2, left: -size / 2, transform: [{ translateX: position }],
    }]}>
      <Svg width={size} height={size} viewBox="-25 -25 50 50"><Mineral kind="mouse" /></Svg>
    </Animated.View>}
    {blast && blastKey !== expiredBlast && game.elapsed_ms < blast.at_ms + 600 &&
      <Svg style={styles.layer} width="100%" height="100%" viewBox={`0 0 ${game.width} ${game.height}`}>
      <Circle cx={blast.x} cy={blast.y} r={blast.radius - 2} fill={c.warning} fillOpacity={.16}
        stroke={c.warning} strokeWidth={4} />
      <Path x={blast.x} y={blast.y} d="M0 -36 L8 -9 34 -17 17 4 39 23 10 17 0 39 -8 17 -35 24 -18 3 -31 -18 -8 -9Z"
        fill={c.goldPressed} stroke={c.deep} strokeWidth={3} />
    </Svg>}
  </>;
}

function HookLayer({ game, seatHook, clock, scale, pending, active }: {
  game: GoldMinerView; seatHook: GoldMinerSeatHook; clock: GoldMinerClock; scale: number;
  pending: GoldMinerPending | null; active: boolean;
}) {
  const { seat, pivot, hook } = seatHook;
  const own = seat === game.your_seat;
  const accent = own ? c.goldPressed : c.crystal;
  const [angle] = useState(() => new Animated.Value(hook.angle));
  const [reach] = useState(() => new Animated.Value(hook.from_length * scale));
  const rotation = angle.interpolate({ inputRange: [-180, 180], outputRange: ['180deg', '-180deg'] });
  const preview = pending?.preview;
  const cargo = hook.cargo;
  const aiming = own && !preview && hook.phase === 'swing' && game.phase === 'mining' && game.can_cast;

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const now = performance.now();
      const pose = goldMinerHookPose(game, clock.read(now) + (aiming ? clock.castLead(now) : 0), hook);
      // Show the first part of the cast while the server decides its full path.
      angle.setValue(preview?.angle ?? pose.angle);
      reach.setValue(scale * (preview
        ? hook.from_length + 7 + Math.min(66, Math.max(0, now - preview.startedAt) * .52)
        : pose.length));
      if (active && game.phase === 'mining' && !game.paused) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [active, aiming, angle, clock, game, hook, preview, reach, scale]);

  const clawSize = Math.max(23, 44 * scale);
  const cargoSize = cargo ? cargo.radius * 2 * scale : 0;
  const jaws = cargo ? 'M14 10 L7 15 5 23 10 28 M18 10 L25 15 27 23 22 28'
    : 'M14 10 L6 13 3 21 9 28 M18 10 L26 13 29 21 23 28';
  return <Animated.View importantForAccessibility="no-hide-descendants" aria-hidden
    style={[styles.origin, { top: pivot[1] * scale, left: pivot[0] * scale, transform: [{ rotate: rotation }] }]}>
    <Animated.View style={[styles.rope, { backgroundColor: own ? c.cable : c.crystal, transform: [{ scaleY: reach }] }]} />
    <Animated.View style={[styles.claw, { left: -clawSize / 2, top: -clawSize * .27, transform: [{ translateY: reach }] }]}>
      {cargo && <View style={[styles.cargo, { width: cargoSize, left: (clawSize - cargoSize) / 2, top: clawSize * .53 }]}>
        <Svg width={cargoSize} height={cargoSize} viewBox="-25 -25 50 50"><Mineral kind={cargo.kind} /></Svg>
      </View>}
      <Svg testID={`gold-miner-claw-${seat}`} width={clawSize} height={clawSize} viewBox="-2 -2 36 36">
        <Path d="M16 2 V10" fill="none" stroke={c.text} strokeWidth={3.5} strokeLinecap="round" />
        <Path d={jaws} fill="none" stroke={c.deep} strokeWidth={8} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={jaws} fill="none" stroke={cargo ? c.text : accent}
          strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={16} cy={10} r={4.5} fill={accent} stroke={c.deep} strokeWidth={2} />
      </Svg>
    </Animated.View>
  </Animated.View>;
}

export default function GoldMinerBoard({ game, clock, pending, active, children }: {
  game: GoldMinerView; clock: GoldMinerClock; pending: GoldMinerPending | null; active: boolean; children?: React.ReactNode;
}) {
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const hooks = game.hooks ?? [{ seat: game.your_seat, pivot: game.pivot, hook: game.hook }];
  const ownerHeight = hooks.length ? 30 : 0;
  const scale = Math.max(0, Math.min(space.width / game.width, (space.height - ownerHeight) / game.height));
  const boardWidth = game.width * scale;
  const boardHeight = game.height * scale;
  const totalWidth = Math.min(space.width, Math.max(boardWidth, hooks.length * 100));
  const boardLeft = (totalWidth - boardWidth) / 2;
  const columnWidth = totalWidth / Math.max(1, hooks.length);
  const owners = hooks.map(({ seat, pivot }, index) => {
    const standing = game.standings.find(item => item.seat === seat);
    const name = standing?.nickname || standing?.username || `${seat + 1} 号玩家`;
    const duplicate = game.standings.some(item => item.seat !== seat && (item.nickname || item.username) === name);
    const displayName = duplicate ? standing?.username || name : name;
    return { seat, pivot, displayName, own: seat === game.your_seat, center: columnWidth * (index + .5) };
  });
  return <View style={styles.slot} onLayout={({ nativeEvent: { layout: { width, height } } }) =>
    setSpace(current => current.width === width && current.height === height ? current : { width, height })}>
    <View testID="gold-miner-board" style={{ width: totalWidth, height: boardHeight + ownerHeight }}>
      {scale > 0 && <>
        <View style={[styles.board, { left: boardLeft, top: ownerHeight, width: boardWidth, height: boardHeight }]}>
          <View style={styles.layer} accessibilityRole="image" accessible accessibilityLabel={`矿井，剩余 ${game.objects.length} 个可抓物件`}>
            <MineBackdrop gameWidth={game.width} gameHeight={game.height} stage={game.stage} hooks={hooks} />
          </View>
          <View style={styles.layer} pointerEvents="none" aria-hidden>
            <Minerals objects={game.objects} width={game.width} height={game.height} />
            <MineHazards game={game} clock={clock} scale={scale} active={active} />
            {hooks.map(seatHook => <HookLayer key={seatHook.seat} game={game} seatHook={seatHook} clock={clock}
              scale={scale} pending={seatHook.seat === game.your_seat ? pending : null} active={active} />)}
            <View style={styles.frame} />
          </View>
          {children}
        </View>
        {!!owners.length && <View style={styles.layer} pointerEvents="none">
          <Svg width={totalWidth} height={ownerHeight + boardHeight} aria-hidden>
            {owners.map(({ seat, pivot: [x, y], own, center }) => <Line key={seat}
              x1={center} y1={26} x2={boardLeft + x * scale} y2={ownerHeight + y * scale - 5}
              stroke={own ? c.goldPressed : c.cable} strokeWidth={1} opacity={.75} />)}
          </Svg>
          {owners.map(({ seat, displayName, own, center }) => <Text key={seat}
            testID={`gold-miner-hook-owner-${seat}`} numberOfLines={2}
            accessibilityLabel={`${displayName}${own ? '（自己）' : ''}的钩爪`}
            style={[styles.owner, { left: center - columnWidth / 2 + 2, width: columnWidth - 4,
              color: own ? c.goldPressed : c.text }]}>{displayName}</Text>)}
        </View>}
      </>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  slot: { flex: 1, minHeight: 0, minWidth: 0, alignItems: 'center', justifyContent: 'center' },
  board: { position: 'absolute', backgroundColor: c.deep, borderRadius: radius.lg, overflow: 'hidden' },
  layer: StyleSheet.absoluteFill,
  frame: { ...StyleSheet.absoluteFill, borderWidth: 1, borderColor: c.steel, borderRadius: radius.lg },
  origin: { position: 'absolute', width: 0, height: 0, overflow: 'visible' },
  rope: { position: 'absolute', top: 0, left: -1, width: 2, height: 1, transformOrigin: 'top center' },
  claw: { position: 'absolute' },
  cargo: { position: 'absolute' },
  owner: { position: 'absolute', top: 0, textAlign: 'center', lineHeight: 12, fontSize: 10, fontWeight: '800',
    borderRadius: radius.sm, backgroundColor: c.deep, paddingHorizontal: 2 },
});
