import React, { useCallback, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Keyboard } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { AppModal, FormInput } from '../ui';
import { useAuth } from '../auth';
import { createRoom, joinRoom } from '../api';
import { colors, spacing, radius, fontSize } from '../theme';
import { CreateRoomModal } from '../roomForms';
import { HomeDirectory } from '../HomeDirectory';
import { rememberGame } from '../homeLibrary';
import type { HomeGameEntry, GameEntry, GameKey } from '../games';

interface Props {
  onNavigateToRooms: () => void;
  onNavigateToRoom: (code: string) => void;
}

export default function GamesTab({ onNavigateToRooms, onNavigateToRoom }: Props) {
  const navigation = useNavigation<any>();
  const { token, user } = useAuth();
  // 当前打开的是哪个游戏的「创建 / 加入」弹窗（null = 关着）。
  const [picked, setPicked] = useState<GameEntry | null>(null);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinPwd, setJoinPwd] = useState('');
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  // 弹窗内错误：toast 在原生端会被 Modal 盖住（Modal 是独立窗口）
  const [modalError, setModalError] = useState<string | null>(null);
  // 提交中点取消后，已在路上的请求回来时不能再导航
  const createCancelledRef = useRef(false);
  const joinCancelledRef = useRef(false);
  // 快速创建
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickGame, setQuickGame] = useState<GameKey>('gomoku');
  const [quickName, setQuickName] = useState('');
  const [quickPwd, setQuickPwd] = useState('');
  const [quickCreating, setQuickCreating] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const quickCancelledRef = useRef(false);
  const open = useCallback((g: HomeGameEntry) => {
    Keyboard.dismiss();
    if (g.key === 'lighthouse' || g.key === 'revolution' || g.key === 'cape' || g.key === 'ridge' || g.key === 'wild' || g.key === 'masque' || g.key === 'paperwing') {
      if (user) rememberGame(user.id, g.key);
      navigation.navigate(({ lighthouse: 'Lighthouse', revolution: 'Revolution', cape: 'Cape', ridge: 'Ridge', wild: 'Wild', masque: 'Masque', paperwing: 'Paperwing' } as const)[g.key]);
    } else {
      setPicked({ ...g, key: g.key });
    }
  }, [navigation, user]);

  const closePicked = () => {
    createCancelledRef.current = true;
    setPicked(null);
    setModalError(null);
  };
  const closeJoin = () => {
    joinCancelledRef.current = true;
    setShowJoinModal(false);
    setJoinCode('');
    setJoinPwd('');
    setModalError(null);
  };
  const closeQuickCreate = () => {
    quickCancelledRef.current = true;
    setShowQuickCreate(false);
    setQuickName('');
    setQuickPwd('');
    setQuickError(null);
  };

  const handleQuickCreate = async () => {
    if (!token) return;
    quickCancelledRef.current = false;
    setQuickError(null);
    setQuickCreating(true);
    try {
      const room = await createRoom(token, quickGame, quickName || null, quickPwd || null);
      if (quickCancelledRef.current) return;
      setShowQuickCreate(false);
      setQuickName('');
      setQuickPwd('');
      onNavigateToRoom(room.code);
    } catch (err) {
      if (!quickCancelledRef.current) setQuickError((err as Error).message);
    } finally {
      setQuickCreating(false);
    }
  };

  const handleCreateRoom = async () => {
    if (!token || !picked) return;
    createCancelledRef.current = false;
    setModalError(null);
    setCreating(true);
    try {
      // 游戏级设置（扫雷难度 / 军棋玩法 / 深空休眠地图 / 海战棋尺寸 / UNO 房规）
      // **一律不在建房时选**，房主进房之后在等待大厅里挑（v1.15 起统一走
      // `room_setting` 一条消息）。建房只负责挑游戏类型。
      const room = await createRoom(token, picked.key);
      if (createCancelledRef.current) return;
      setPicked(null);
      onNavigateToRoom(room.code);
    } catch (err) {
      if (!createCancelledRef.current) setModalError((err as Error).message);
    } finally {
      setCreating(false);
    }
  };

  const handleJoinRoom = async () => {
    if (!token) return;
    const code = joinCode.trim().toUpperCase();
    setModalError(null);
    if (!code) {
      setModalError('请输入房间号');
      return;
    }
    joinCancelledRef.current = false;
    setJoining(true);
    try {
      const room = await joinRoom(token, code, joinPwd || null);
      if (joinCancelledRef.current) return;
      setShowJoinModal(false);
      setJoinCode('');
      setJoinPwd('');
      onNavigateToRoom(room.code);
    } catch (err) {
      if (!joinCancelledRef.current) setModalError((err as Error).message);
    } finally {
      setJoining(false);
    }
  };

  return (
    <View style={styles.container}>
      <HomeDirectory
        onPick={open}
        create={() => {
          setQuickGame('gomoku');
          setQuickError(null);
          setShowQuickCreate(true);
        }}
        join={() => setShowJoinModal(true)}
        browse={onNavigateToRooms}
        daily={() => navigation.navigate('Competition', { tab: 'daily' })}
      />

      <CreateRoomModal
        visible={showQuickCreate}
        game={quickGame}
        name={quickName}
        password={quickPwd}
        error={quickError}
        submitting={quickCreating}
        onPickGame={setQuickGame}
        onChangeName={setQuickName}
        onChangePassword={setQuickPwd}
        onSubmit={() => void handleQuickCreate()}
        onClose={closeQuickCreate}
      />

      {/* 建房 / 加入 */}
      <AppModal visible={picked !== null} onClose={closePicked}>
        <Text style={styles.modalTitle}>{picked?.title}</Text>
        {modalError ? <Text style={styles.modalError} accessibilityRole="alert">{modalError}</Text> : null}
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnPrimary, creating && styles.modalBtnDisabled]}
          onPress={handleCreateRoom}
          disabled={creating}
        >
          <Text style={styles.modalBtnPrimaryText}>
            {creating ? '创建中...' : '创建房间'}
          </Text>
        </TouchableOpacity>
          <TouchableOpacity
            style={styles.modalBtn}
            onPress={() => {
              setPicked(null);
              setModalError(null);
              setShowJoinModal(true);
            }}
          >
            <Text style={styles.modalBtnText}>加入房间</Text>
          </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnSecondary]}
          onPress={closePicked}
        >
          <Text style={styles.modalBtnSecondaryText}>取消</Text>
        </TouchableOpacity>
      </AppModal>

      {/* Join room modal */}
      <AppModal visible={showJoinModal} onClose={closeJoin}>
        <Text style={styles.modalTitle}>加入房间</Text>
        <FormInput
          style={styles.modalInput}
          label="房间号" value={joinCode}
          onChangeText={setJoinCode}
          placeholder="输入6位房间号"
          placeholderTextColor={colors.textFaint}
          autoCapitalize="characters"
          maxLength={6}
          returnKeyType="next"
        />
        <FormInput
          style={styles.modalInput}
          label="房间密码" value={joinPwd}
          onChangeText={setJoinPwd}
          placeholder="密码（如有）"
          placeholderTextColor={colors.textFaint}
          secureTextEntry
          returnKeyType="go"
          onSubmitEditing={() => void handleJoinRoom()}
        />
        {modalError ? <Text style={styles.modalError} accessibilityRole="alert">{modalError}</Text> : null}
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnPrimary, joining && styles.modalBtnDisabled]}
          onPress={handleJoinRoom}
          disabled={joining}
        >
          <Text style={styles.modalBtnPrimaryText}>
            {joining ? '加入中...' : '加入'}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnSecondary]}
          onPress={closeJoin}
        >
          <Text style={styles.modalBtnSecondaryText}>取消</Text>
        </TouchableOpacity>
      </AppModal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  modalTitle: {
    fontSize: fontSize.lg,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: fontSize.md,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  modalBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    marginTop: spacing.sm,
  },
  modalBtnText: { fontSize: fontSize.md, color: colors.text, fontWeight: '600' },
  modalBtnPrimary: { backgroundColor: colors.primary, borderColor: colors.primary },
  modalBtnPrimaryText: { fontSize: fontSize.md, color: colors.white, fontWeight: '700' },
  modalBtnSecondary: { borderColor: 'transparent' },
  modalBtnSecondaryText: { fontSize: fontSize.md, color: colors.textMuted },
  modalBtnDisabled: { opacity: 0.5 },
  modalError: {
    fontSize: fontSize.sm,
    color: colors.danger,
    textAlign: 'center',
    marginBottom: spacing.sm,
    lineHeight: 20,
  },
});
