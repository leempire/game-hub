import React, { useState } from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { packLayout } from './PackGate';
import { AppLogo } from './icons';
import { useExitBackGuard } from './backGuard';
import { useAuth } from './auth';
import AuthScreen from './screens/AuthScreen';
import GamesTab from './screens/GamesTab';
import { rememberGame } from './homeLibrary';
import RoomsTab from './screens/RoomsTab';
import RoomScreen from './screens/RoomScreen';
import GomokuScreen from './screens/GomokuScreen';
import ReversiScreen from './screens/ReversiScreen';
import BattleshipScreen from './screens/BattleshipScreen';
import DotsScreen from './screens/DotsScreen';
import Game2048Screen from './screens/Game2048Screen';
import SpiderScreen from './screens/SpiderScreen';
import MineScreen from './screens/MineScreen';
import LudoScreen from './screens/LudoScreen';
import XiangqiScreen from './screens/XiangqiScreen';
import LuzhanqiScreen from './screens/LuzhanqiScreen';
import ConnectFourScreen from './screens/ConnectFourScreen';
import UltimateTicTacToeScreen from './screens/UltimateTicTacToeScreen';
import TetrisScreen from './screens/TetrisScreen';
import UnoScreen from './screens/UnoScreen';
import DoudizhuScreen from './screens/DoudizhuScreen';
import GuandanScreen from './screens/GuandanScreen';
import IslePackScreen from './screens/IslePackScreen';
import ColorDuelScreen from './screens/ColorDuelScreen';
import ConcentrationScreen from './screens/ConcentrationScreen';
import FruitBellScreen from './screens/FruitBellScreen';
import GoldMinerScreen from './screens/GoldMinerScreen';
import UndercoverScreen from './screens/UndercoverScreen';
import TurtleSoupScreen from './screens/TurtleSoupScreen';
import StasisScreen from './screens/StasisScreen';
import StarfallScreen from './screens/StarfallScreen';
import HarvestScreen from './screens/HarvestScreen';
import FishScreen from './screens/FishScreen';
import AbyssScreen from './screens/AbyssScreen';
import ProfileTab from './screens/ProfileTab';
import SocialTab from './screens/SocialTab';
import ChatScreen from './screens/ChatScreen';
import { getSocialSummary } from './contacts';
import useForegroundPolling from './useForegroundPolling';
import AdminScreen from './screens/AdminScreen';
import HistoryScreen from './screens/HistoryScreen';
import PaperwingScreenWrapper from './screens/PaperwingScreen';
import MasqueScreenWrapper from './screens/MasqueScreen';
import WildScreenWrapper from './screens/WildScreen';
import RidgeScreenWrapper from './screens/RidgeScreen';
import RidgePartyScreen from './screens/RidgePartyScreen';
import CapeScreenWrapper from './screens/CapeScreen';
import RevolutionScreen from './screens/RevolutionScreen';
import LighthouseScreen from './screens/LighthouseScreen';
import CompetitionScreen from './screens/CompetitionScreen';
import SharedReplayScreen from './screens/SharedReplayScreen';
import SpectatorScreen from './screens/SpectatorScreen';
// 对局页标题也取目录表（`games.tsx`）—— 标题写第二遍就是「改名漏一处」的来源
import { gameTitle } from './games';
import { abyssColors, colors, fishColors } from './theme';

// Navigation types
export type RootStackParamList = {
  Auth: undefined;
  MainTabs: undefined;
  Cape: undefined;
  Paperwing: undefined;
  Masque: undefined;
  Wild: undefined;
  Ridge: undefined;
  RidgeParty: { code: string };
  Revolution: undefined;
  Lighthouse: undefined;
  Room: { code: string };
  Gomoku: { code: string };
  Reversi: { code: string };
  Battleship: { code: string };
  Dots: { code: string };
  Game2048: { code: string };
  Spider: { code: string };
  Minesweeper: { code: string };
  Ludo: { code: string };
  Xiangqi: { code: string };
  Luzhanqi: { code: string };
  ConnectFour: { code: string };
  UltimateTicTacToe: { code: string };
  Tetris: { code: string };
  Uno: { code: string };
  Doudizhu: { code: string };
  Guandan: { code: string };
  IslePack: { code: string };
  ColorDuel: { code: string };
  Concentration: { code: string };
  FruitBell: { code: string };
  GoldMiner: { code: string };
  Undercover: { code: string };
  TurtleSoup: { code: string };
  Stasis: { code: string };
  Abyss: { code: string };
  Starfall: { code: string };
  Harvest: { code: string };
  Fish: { code: string };
  Admin: undefined;
  History: undefined;
  /** 每日挑战与排行榜是两个入口（游戏页只展示每日挑战，我的页各一条）。 */
  Competition: { tab?: 'daily' | 'boards' } | undefined;
  SharedReplay: { token: string };
  Watch: { code: string };
  Chat: { userId: number };
};

export type TabParamList = {
  Games: undefined;
  Rooms: undefined;
  Social: undefined;
  Profile: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<TabParamList>();

// Tab icons using Ionicons. 键为英文路由名（route.name），只渲染图标；
// 中文标签由 Screen 的 title 经 tabBarLabel 渲染，此处不输出任何文字，避免重影。
function TabIcon({ label, focused }: { label: string; focused: boolean }) {
  const iconMap: Record<string, { name: keyof typeof Ionicons.glyphMap; filled: keyof typeof Ionicons.glyphMap }> = {
    Games: { name: 'game-controller-outline', filled: 'game-controller' },
    Rooms: { name: 'home-outline', filled: 'home' },
    Social: { name: 'people-outline', filled: 'people' },
    Profile: { name: 'person-outline', filled: 'person' },
  };
  const entry = iconMap[label];
  const iconName = focused ? (entry?.filled || 'ellipse') : (entry?.name || 'ellipse-outline');
  return (
    <View style={tabIconStyles.wrap}>
      <Ionicons
        name={iconName as any}
        size={22}
        color={focused ? colors.primary : colors.textMuted}
      />
    </View>
  );
}

const tabIconStyles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingTop: 4 },
});

// Navigation ref for programmatic navigation from outside React components
let navigationRef: React.MutableRefObject<any> | null = null;
export function setNavigationRef(ref: React.MutableRefObject<any>): void {
  navigationRef = ref;
}

export function navigateToRoom(code: string): void {
  navigationRef?.current?.navigate('Room', { code });
}

export function navigateToGomoku(code: string): void {
  navigationRef?.current?.navigate('Gomoku', { code });
}

export function navigateToReversi(code: string): void {
  navigationRef?.current?.navigate('Reversi', { code });
}

export function navigateToMinesweeper(code: string): void {
  navigationRef?.current?.navigate('Minesweeper', { code });
}

export function navigateToBattleship(code: string): void {
  navigationRef?.current?.navigate('Battleship', { code });
}

export function navigateToDots(code: string): void {
  navigationRef?.current?.navigate('Dots', { code });
}

export function navigateToLudo(code: string): void {
  navigationRef?.current?.navigate('Ludo', { code });
}

export function navigateToGame2048(code: string): void {
  navigationRef?.current?.navigate('Game2048', { code });
}

export function navigateToXiangqi(code: string): void {
  navigationRef?.current?.navigate('Xiangqi', { code });
}

export function navigateToConnectFour(code: string): void {
  navigationRef?.current?.navigate('ConnectFour', { code });
}

export function navigateToTetris(code: string): void {
  navigationRef?.current?.navigate('Tetris', { code });
}

export function navigateToUno(code: string): void {
  navigationRef?.current?.navigate('Uno', { code });
}

export function navigateToAdmin(): void {
  navigationRef?.current?.navigate('Admin');
}

export function navigateToHistory(): void {
  navigationRef?.current?.navigate('History');
}

export function navigateToTabs(): void {
  navigationRef?.current?.navigate('MainTabs');
}

// Inner tabs navigator - needs access to navigation
function MainTabs() {
  const { token } = useAuth();
  const [badge, setBadge] = useState<{ token: string | null; count: number; stale: boolean }>({ token: null, count: 0, stale: false });
  useForegroundPolling(`social-badge:${token}`, async valid => {
    if (!token) return;
    const summary = await getSocialSummary(token);
    if (valid()) setBadge({
      token,
      count: summary.unread_total + summary.incoming_total + summary.invite_total,
      stale: false,
    });
  }, () => {
    // Retain the last known count on transient errors; the social page supplies retry UI.
    setBadge(value => ({ token, count: value.token === token ? value.count : 0, stale: true }));
  }, 5000);
  const unread = badge.token === token ? badge.count : 0;
  const insets = useSafeAreaInsets();
  useExitBackGuard(useIsFocused());
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        // 原生端避开状态栏（Web 上 insets 为 0，无影响）
        sceneStyle: { paddingTop: insets.top },
        tabBarIcon: ({ focused }) => <TabIcon label={route.name} focused={focused} />,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 12 },
        tabBarStyle: {
          borderTopColor: colors.border,
          backgroundColor: colors.card,
          // 56 是内容高度；底部安全区要另加（iPhone home indicator /
          // Android 手势条），否则标签会被系统条压住。
          paddingBottom: insets.bottom + 4,
          height: 56 + insets.bottom,
        },
      })}
    >
      <Tab.Screen
        name="Games"
        component={GamesTabWrapper}
        options={{ title: '游戏' }}
      />
      <Tab.Screen
        name="Rooms"
        component={RoomsTabWrapper}
        options={{ title: '房间' }}
      />
      <Tab.Screen name="Social" component={SocialTab}
        options={{ title: '社交', tabBarBadge: unread ? (unread > 99 ? '99+' : unread) : undefined,
          tabBarAccessibilityLabel: badge.stale ? '社交，未读数量暂未更新' : `社交${unread ? `，${unread}条未读、申请或房间邀请` : ''}` }} />
      <Tab.Screen
        name="Profile"
        component={ProfileTabWrapper}
        options={{ title: '我的' }}
      />
    </Tab.Navigator>
  );
}

// Wrapper to pass navigation props to screens that need them
import { useNavigation } from '@react-navigation/native';

function GamesTabWrapper() {
  const nav = useNavigation<any>();
  return (
    <GamesTab
      onNavigateToRooms={() => nav.navigate('Rooms')}
      onNavigateToRoom={(code: string) => nav.navigate('Room', { code })}
    />
  );
}

function RoomsTabWrapper() {
  const nav = useNavigation<any>();
  return (
    <RoomsTab onNavigateToRoom={(code: string) => nav.navigate('Room', { code })}
      onNavigateToWatch={(code: string) => nav.navigate('Watch', { code })} />
  );
}

function ProfileTabWrapper() {
  const nav = useNavigation<any>();
  return (
    <ProfileTab
      onNavigateToAdmin={() => nav.navigate('Admin')}
      onNavigateToHistory={() => nav.navigate('History')}
    />
  );
}

// Room screen wrapper
function RoomScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { user } = useAuth();
  const { code } = route.params;
  return (
    <RoomScreen
      code={code}
      onLeave={() => navigation.goBack()}
      onGameStart={(c: string, game?: string) => {
        if (game && user) rememberGame(user.id,game);
        if (game === 'minesweeper') {
          navigation.navigate('Minesweeper', { code: c });
        } else if (game === 'reversi') {
          navigation.navigate('Reversi', { code: c });
        } else if (game === 'battleship') {
          navigation.navigate('Battleship', { code: c });
        } else if (game === 'dots') {
          navigation.navigate('Dots', { code: c });
        } else if (game === 'ludo') {
          navigation.navigate('Ludo', { code: c });
        } else if (game === 'spider') {
          navigation.navigate('Spider', { code: c });
        } else if (game === '2048') {
          navigation.navigate('Game2048', { code: c });
        } else if (game === 'xiangqi') {
          navigation.navigate('Xiangqi', { code: c });
        } else if (game === 'luzhanqi') {
          navigation.navigate('Luzhanqi', { code: c });
        } else if (game === 'connect4') {
          navigation.navigate('ConnectFour', { code: c });
        } else if (game === 'uttt') {
          navigation.navigate('UltimateTicTacToe', { code: c });
        } else if (game === 'tetris') {
          navigation.navigate('Tetris', { code: c });
        } else if (game === 'uno') {
          navigation.navigate('Uno', { code: c });
        } else if (game === 'doudizhu') {
          navigation.navigate('Doudizhu', { code: c });
        } else if (game === 'guandan') {
          navigation.navigate('Guandan', { code: c });
        } else if (game === 'isle_pack') {
          navigation.navigate('IslePack', { code: c });
        } else if (game === 'color_duel') {
          navigation.navigate('ColorDuel', { code: c });
        } else if (game === 'concentration') {
          navigation.navigate('Concentration', { code: c });
        } else if (game === 'fruit_bell') {
          navigation.navigate('FruitBell', { code: c });
        } else if (game === 'gold_miner') {
          navigation.navigate('GoldMiner', { code: c });
        } else if (game === 'turtle_soup') {
          navigation.navigate('TurtleSoup', { code: c });
        } else if (game === 'undercover') {
          navigation.navigate('Undercover', { code: c });
        } else if (game === 'starfall') {
          navigation.navigate('Starfall', { code: c });
        } else if (game === 'ridge') {
          navigation.navigate('RidgeParty', { code: c });
        } else if (game === 'harvest') {
          navigation.navigate('Harvest', { code: c });
        } else if (game === 'fish') {
          navigation.navigate('Fish', { code: c });
        } else if (game === 'abyss') {
          navigation.navigate('Abyss', { code: c });
        } else if (game === 'stasis') {
          navigation.navigate('Stasis', { code: c });
        } else {
          navigation.navigate('Gomoku', { code: c });
        }
      }}
    />
  );
}

// Gomoku screen wrapper
function GomokuScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <GomokuScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Reversi screen wrapper
function ReversiScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <ReversiScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Luzhanqi screen wrapper
function LuzhanqiScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <LuzhanqiScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Xiangqi screen wrapper
function XiangqiScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <XiangqiScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Connect Four screen wrapper
function ConnectFourScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <ConnectFourScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Tetris screen wrapper
function TetrisScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <TetrisScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Uno screen wrapper
function UnoScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <UnoScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

function DoudizhuScreenWrapper({ route }: { route: { params: RootStackParamList['Doudizhu'] } }) {
  return <DoudizhuScreen key={route.params.code} code={route.params.code} />;
}

function GuandanScreenWrapper({ route }: { route: { params: RootStackParamList['Guandan'] } }) {
  return <GuandanScreen key={route.params.code} code={route.params.code} />;
}

function IslePackScreenWrapper({ route }: { route: { params: RootStackParamList['IslePack'] } }) {
  return <IslePackScreen key={route.params.code} code={route.params.code} />;
}

function ColorDuelScreenWrapper({ route }: { route: { params: RootStackParamList['ColorDuel'] } }) {
  return <ColorDuelScreen key={route.params.code} code={route.params.code} />;
}

function ConcentrationScreenWrapper({ route }: { route: { params: RootStackParamList['Concentration'] } }) {
  return <ConcentrationScreen key={route.params.code} code={route.params.code} />;
}

function FruitBellScreenWrapper({ route }: { route: { params: RootStackParamList['FruitBell'] } }) {
  const code = route.params.code.toUpperCase();
  return <FruitBellScreen key={code} code={code} />;
}

function GoldMinerScreenWrapper({ route }: { route: { params: RootStackParamList['GoldMiner'] } }) {
  const code = route.params.code.toUpperCase();
  return <GoldMinerScreen key={code} code={code} />;
}

function TurtleSoupScreenWrapper({ route }: { route: { params: RootStackParamList['TurtleSoup'] } }) {
  return <TurtleSoupScreen key={route.params.code} code={route.params.code} />;
}

function UndercoverScreenWrapper({ route }: { route: { params: RootStackParamList['Undercover'] } }) {
  return <UndercoverScreen key={route.params.code} code={route.params.code} />;
}

function StarfallScreenWrapper({ route }: { route: { params: RootStackParamList['Starfall'] } }) {
  return <StarfallScreen key={route.params.code} code={route.params.code} />;
}

function RidgePartyScreenWrapper({ route }: { route: { params: RootStackParamList['RidgeParty'] } }) {
  return <RidgePartyScreen key={route.params.code} code={route.params.code} />;
}
function HarvestScreenWrapper({ route }: { route: { params: RootStackParamList['Harvest'] } }) {
  return <HarvestScreen key={route.params.code} code={route.params.code} />;
}

function FishScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  const backToRoom = () => {
    const state = navigation.getState();
    const prior = state.routes[state.index - 1];
    if (prior?.name === 'Room' && prior.params?.code === code) navigation.goBack();
    else navigation.replace('Room', { code });
  };
  return <FishScreen code={code} onBack={backToRoom}
    onExit={() => navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] })} />;
}

function AbyssScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  const backToRoom = () => {
    const state = navigation.getState();
    const prior = state.routes[state.index - 1];
    if (prior?.name === 'Room' && prior.params?.code === code) navigation.goBack();
    else navigation.replace('Room', { code });
  };
  return <AbyssScreen code={code} onBack={backToRoom}
    onExit={() => navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] })} />;
}

// Stasis screen wrapper
function StasisScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <StasisScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Battleship screen wrapper
function BattleshipScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <BattleshipScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Dots screen wrapper
function DotsScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <DotsScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

function SpiderScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  return <SpiderScreen code={route.params.code}
    onLeave={() => navigation.popTo('Room', { code: route.params.code })} />;
}

// Game2048 screen wrapper
function Game2048ScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <Game2048Screen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

// Mine screen wrapper
function MineScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <MineScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

function LudoScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  const { code } = route.params;
  return (
    <LudoScreen
      code={code}
      onLeave={() => navigation.goBack()}
    />
  );
}

function UltimateTicTacToeScreenWrapper({ route, navigation }: { route: any; navigation: any }) {
  return <UltimateTicTacToeScreen code={route.params.code} onLeave={() => navigation.popTo('MainTabs')} />;
}

export default function AppNavigation() {
  const { token, loading } = useAuth();

  if (loading) {
    return (
      <View style={loadingStyles.container}>
        <AppLogo size={72} />
        <Text style={loadingStyles.subtext}>GameHub</Text>
      </View>
    );
  }

  return (
    <Stack.Navigator screenLayout={packLayout} screenOptions={{ headerShown: false, orientation: 'portrait' }}>
      {!token ? (
        <Stack.Screen name="Auth" component={AuthScreen} />
      ) : (
        <>
          <Stack.Screen name="MainTabs" component={MainTabs} />
          <Stack.Screen
            name="Paperwing"
            component={PaperwingScreenWrapper}
            options={{ headerShown: false, title: '沪上纸翼', orientation: 'landscape',
              navigationBarHidden: true, gestureEnabled: false }}
          />
          <Stack.Screen
            name="Masque"
            component={MasqueScreenWrapper}
            options={{ headerShown: false, title: '奇面剧场', orientation: 'landscape',
              navigationBarHidden: true, gestureEnabled: false }}
          />
          <Stack.Screen
            name="Wild"
            component={WildScreenWrapper}
            options={{ headerShown: false, title: '野境追踪', orientation: 'landscape',
              navigationBarHidden: true, gestureEnabled: false }}
          />
          <Stack.Screen
            name="RidgeParty"
            component={RidgePartyScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'landscape', navigationBarHidden: true, title: gameTitle('ridge') }}
          />
          <Stack.Screen
            name="Ridge"
            component={RidgeScreenWrapper}
            options={{ headerShown: false, title: '雾岭行记', orientation: 'landscape',
              navigationBarHidden: true, gestureEnabled: false }}
          />
          <Stack.Screen
            name="Cape"
            component={CapeScreenWrapper}
            options={{ headerShown: false, title: '岬湾航线', orientation: 'landscape',
              navigationBarHidden: true, gestureEnabled: false }}
          />
          <Stack.Screen name="Revolution" component={RevolutionScreen}
            options={{ headerShown: false, title: '数衍', orientation: 'default' }} />
          <Stack.Screen name="Lighthouse" component={LighthouseScreen}
            options={({ navigation }) => ({
              headerShown: true,
              title: '潮汐灯塔',
              headerStyle: { backgroundColor: colors.card },
              headerLeft: () => <Pressable accessibilityRole="button" accessibilityLabel="返回游戏大厅"
                style={loadingStyles.lighthouseBack} onPress={() => navigation.popTo('MainTabs')}>
                <Ionicons name="chevron-back" size={24} color={colors.primary} />
              </Pressable>,
            })} />
          <Stack.Screen
            name="Room"
            component={RoomScreenWrapper}
            options={{ headerShown: true, title: '房间', headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Gomoku"
            component={GomokuScreenWrapper}
            options={{ headerShown: true, title: gameTitle('gomoku'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Reversi"
            component={ReversiScreenWrapper}
            options={{ headerShown: true, title: gameTitle('reversi'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Battleship"
            component={BattleshipScreenWrapper}
            options={{ headerShown: true, title: gameTitle('battleship'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="UltimateTicTacToe"
            component={UltimateTicTacToeScreenWrapper}
            options={{ headerShown: true, title: gameTitle('uttt'), headerStyle: { backgroundColor: colors.card } }} />
          <Stack.Screen
            name="Dots"
            component={DotsScreenWrapper}
            options={{ headerShown: true, title: gameTitle('dots'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Game2048"
            component={Game2048ScreenWrapper}
            options={{ headerShown: true, title: gameTitle('2048'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Spider"
            component={SpiderScreenWrapper}
            options={{ headerShown: true, title: gameTitle('spider'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Minesweeper"
            component={MineScreenWrapper}
            options={{ headerShown: true, title: gameTitle('minesweeper'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Ludo"
            component={LudoScreenWrapper}
            options={{ headerShown: true, title: gameTitle('ludo'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Luzhanqi"
            component={LuzhanqiScreenWrapper}
            options={{ headerShown: true, title: gameTitle('luzhanqi'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Xiangqi"
            component={XiangqiScreenWrapper}
            options={{ headerShown: true, title: gameTitle('xiangqi'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="ConnectFour"
            component={ConnectFourScreenWrapper}
            options={{ headerShown: true, title: gameTitle('connect4'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Tetris"
            component={TetrisScreenWrapper}
            options={{ headerShown: true, title: gameTitle('tetris'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Uno"
            component={UnoScreenWrapper}
            options={{ headerShown: true, title: gameTitle('uno'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Doudizhu"
            component={DoudizhuScreenWrapper}
            options={{ orientation: 'default', title: gameTitle('doudizhu') }}
          />
          <Stack.Screen
            name="Guandan"
            component={GuandanScreenWrapper}
            options={{ orientation: 'default', title: gameTitle('guandan') }}
          />
          <Stack.Screen
            name="IslePack"
            component={IslePackScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'default', title: gameTitle('isle_pack') }}
          />
          <Stack.Screen
            name="ColorDuel"
            component={ColorDuelScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'default', title: gameTitle('color_duel') }}
          />
          <Stack.Screen
            name="Concentration"
            component={ConcentrationScreenWrapper}
            options={{ orientation: 'default', title: gameTitle('concentration') }}
          />
          <Stack.Screen
            name="FruitBell"
            component={FruitBellScreenWrapper}
            options={{ headerShown: false, orientation: 'default', title: gameTitle('fruit_bell') }}
          />
          <Stack.Screen
            name="GoldMiner"
            component={GoldMinerScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'default', title: gameTitle('gold_miner') }}
          />
          <Stack.Screen
            name="TurtleSoup"
            component={TurtleSoupScreenWrapper}
            options={{ title: gameTitle('turtle_soup'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Undercover"
            component={UndercoverScreenWrapper}
            options={{ headerShown: true, title: gameTitle('undercover'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Starfall"
            component={StarfallScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'default', title: gameTitle('starfall') }}
          />
          <Stack.Screen
            name="Harvest"
            component={HarvestScreenWrapper}
            options={{ headerShown: false, gestureEnabled: false, orientation: 'landscape', navigationBarHidden: true, title: gameTitle('harvest') }}
          />
          <Stack.Screen
            name="Fish"
            component={FishScreenWrapper}
            options={{ title: gameTitle('fish'), headerTintColor: fishColors.text, headerStyle: { backgroundColor: fishColors.deep } }}
          />
          <Stack.Screen
            name="Abyss"
            component={AbyssScreenWrapper}
            options={{ headerShown: true, title: gameTitle('abyss'), headerTintColor: abyssColors.text, headerStyle: { backgroundColor: abyssColors.deep } }}
          />
          <Stack.Screen
            name="Stasis"
            component={StasisScreenWrapper}
            options={{ headerShown: true, title: gameTitle('stasis'), headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen
            name="Admin"
            component={AdminScreen}
            options={{ headerShown: true, title: '用户管理', headerStyle: { backgroundColor: colors.card } }}
          />
          <Stack.Screen name="Chat" component={ChatScreen}
            options={{ headerShown: true, title: '好友聊天', headerStyle: { backgroundColor: colors.card } }} />
          <Stack.Screen name="Watch" component={SpectatorScreen}
            options={{ headerShown: true, title: '只读观战', headerStyle: { backgroundColor: colors.card } }} />
          <Stack.Screen name="Competition" component={CompetitionScreen}
            options={{ headerShown: true, title: '挑战与排行榜', headerStyle: { backgroundColor: colors.card } }} />
          <Stack.Screen
            name="History"
            component={HistoryScreen}
            options={{ headerShown: true, title: '历史战绩', headerStyle: { backgroundColor: colors.card } }}
          />
        </>
      )}
      <Stack.Screen name="SharedReplay" component={SharedReplayScreen}
        options={{ headerShown: true, title: '分享回放', headerStyle: { backgroundColor: colors.card } }} />
    </Stack.Navigator>
  );
}

const loadingStyles = StyleSheet.create({
  lighthouseBack: { minWidth: 48, minHeight: 48, justifyContent: 'center' },
  container: {
    flex: 1,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subtext: { color: colors.white, fontSize: 24, fontWeight: '800', marginTop: 8 },
});
