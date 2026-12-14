import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView,
  Linking,
} from 'react-native';
import { AppModal, FormInput } from '../ui';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../auth';
import { getMe, updateNickname, changePassword, fetchMyStats, MyStats } from '../api';
import { colors, spacing, radius, fontSize, shadow } from '../theme';
import { notify, formatDate } from '../utils';
import { isNative, isMobileWeb } from '../platform';
import {
  checkLatestVersion, downloadApk, installApk, getCurrentVersion,
  describeDownloadError, DownloadCancelledError, DownloadProgress, VersionInfo,
} from '../appUpdate';
import { PackLibrary } from '../PackLibrary';
import { ProfileStatsCard } from '../profileStats';
import { API_BASE } from '../config';

interface Props {
  onNavigateToAdmin: () => void;
  onNavigateToHistory: () => void;
}

export default function ProfileTab({ onNavigateToAdmin, onNavigateToHistory }: Props) {
  const navigation = useNavigation<any>();
  const { token, user, logout, updateUser } = useAuth();
  const [showNickname, setShowNickname] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  // 弹窗内的错误：**不能只靠 toast** —— 原生端 Modal 是独立窗口，根部的
  // ToastHost 会被它盖住，用户看到的是「点了保存没反应」。
  const [modalError, setModalError] = useState<string | null>(null);
  const [newNickname, setNewNickname] = useState('');
  const [oldPwd, setOldPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [updateInfo, setUpdateInfo] = useState<VersionInfo | null>(null);
  const downloadHandleRef = useRef<ReturnType<typeof downloadApk> | null>(null);
  const [stats, setStats] = useState<MyStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const autoCheckedRef = useRef(false);

  // 战绩卡：回到「我的」时刷新一次（打完一局回来就能看到新数字）
  useFocusEffect(useCallback(() => {
    if (!token) return;
    let current = true;
    void Promise.all([fetchMyStats(token), getMe(token)])
      .then(([nextStats, currentUser]) => {
        if (!current) return;
        setStats(nextStats);
        updateUser(currentUser);
      })
      .catch(() => {}) // 网络失败时保留原有数据
      .finally(() => { if (current) setStatsLoading(false); });
    return () => { current = false; };
  }, [token, updateUser]));

  // Auto-check for update on native mount (silent - only notify if update available)
  useEffect(() => {
    if (!isNative || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    (async () => {
      try {
        const info = await checkLatestVersion();
        const current = getCurrentVersion();
        if (info.has_update && info.version_code > current.versionCode) {
          notify('发现新版本', `v${info.version_name} 可用，请到"我的"页面更新`);
        }
      } catch {
        // silent fail on auto-check
      }
    })();
  }, []);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await checkLatestVersion();
      const current = getCurrentVersion();
      if (!info.has_update || info.version_code <= current.versionCode) {
        notify('已是最新', `当前版本 v${current.versionName}`);
        return;
      }
      // 更新弹窗打开前清掉上一次的下载错误与进度
      setDownloadError(null);
      setDownloadProgress(null);
      setUpdateInfo(info);
    } catch (err) {
      notify('检查更新失败', (err as Error).message);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleDownloadUpdate = async () => {
    if (!updateInfo || downloading) return;
    setDownloadError(null);
    setDownloadProgress(null);
    setDownloading(true);
    const handle = downloadApk(updateInfo.download_url, updateInfo.version_code, setDownloadProgress, updateInfo.installer);
    downloadHandleRef.current = handle;
    try {
      const fileUri = await handle.promise;
      // 包已到手：先收起弹窗再拉起安装器，安装界面不被弹窗压住
      setUpdateInfo(null);
      setDownloading(false);
      setDownloadProgress(null);
      try {
        await installApk(fileUri);
      } catch (err) {
        notify('安装失败', (err as Error).message || '无法拉起系统安装器');
      }
    } catch (err) {
      if (err instanceof DownloadCancelledError) {
        setDownloadError('已取消下载。已下载的部分会保留，点「继续下载」从断点继续。');
      } else {
        setDownloadError(describeDownloadError(err));
      }
    } finally {
      downloadHandleRef.current = null;
      setDownloading(false);
    }
  };

  const handleCancelDownload = () => {
    downloadHandleRef.current?.cancel();
  };

  // 兜底：应用内下载屡次失败时，交给系统浏览器/下载管理器（它支持断点与重试）
  const handleDownloadInBrowser = () => {
    if (!updateInfo?.download_url) return;
    void Linking.openURL(updateInfo.download_url);
  };

  const handleDownloadApp = () => {
    Linking.openURL(`${API_BASE}/api/app/latest`);
  };

  // 页面卸载时停掉下载（已下载的部分保留，下次续传）
  useEffect(() => () => { downloadHandleRef.current?.cancel(); }, []);

  const downloadLabel = (() => {
    if (!downloading) return '立即下载';
    const percent = downloadProgress?.percent ?? -1;
    return percent >= 0 ? `下载中 ${percent}%` : '下载中...';
  })();

  const progressLabel = (() => {
    if (!downloadProgress) return '正在连接服务器…';
    const written = (downloadProgress.written / 1024 / 1024).toFixed(1);
    if (downloadProgress.total > 0) {
      const total = (downloadProgress.total / 1024 / 1024).toFixed(1);
      return `${written} / ${total} MiB（${downloadProgress.percent}%）`;
    }
    return `已下载 ${written} MiB`;
  })();

  if (!user || !token) {
    return (
      <View style={styles.center}>
        <Text style={styles.errorText}>未登录</Text>
      </View>
    );
  }

  const handleNickname = async () => {
    setModalError(null);
    setSubmitting(true);
    try {
      const u = await updateNickname(token, newNickname.trim() || null);
      updateUser(u);
      setShowNickname(false);
      setNewNickname('');
      notify('成功', '昵称已更新');
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePassword = async () => {
    setModalError(null);
    if (!oldPwd || !newPwd) {
      setModalError('请填写完整');
      return;
    }
    if (newPwd.length < 6) {
      setModalError('新密码至少6位');
      return;
    }
    setSubmitting(true);
    try {
      await changePassword(token, oldPwd, newPwd);
      setShowPassword(false);
      setOldPwd('');
      setNewPwd('');
      // 密码改了，手里这张 token 就不该再继续用——退出到登录页，用新密码重新登。
      // 登录页会预填用户名，并显示这句原因。
      await logout('密码已修改，请用新密码重新登录');
    } catch (err) {
      setModalError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setShowLogout(false);
    await logout();
  };

  // 关闭弹窗：提交中不允许关闭（否则请求成功后界面状态与已关闭的弹窗打架）
  const closeNickname = () => {
    if (submitting) return;
    setShowNickname(false);
    setModalError(null);
  };
  const closePassword = () => {
    if (submitting) return;
    setShowPassword(false);
    setModalError(null);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      {/* Avatar placeholder */}
      <View style={styles.avatarWrap}>
        <Text style={styles.avatarText}>
          {(user.nickname || user.username || '?').charAt(0).toUpperCase()}
        </Text>
      </View>

      {/* User info card */}
      <View style={styles.infoCard}>
        <Text style={styles.displayName}>{user.nickname || user.username}</Text>
        <Text style={styles.username}>@{user.username}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>{user.role === 'admin' ? '管理员' : '用户'}</Text>
        </View>
        <Text style={styles.joinDate}>AI 积分：{Math.floor(user.ai_credits ?? 0)}</Text>
        <Text style={styles.joinDate}>注册于 {formatDate(user.created_at)}</Text>
      </View>

      {/* 战绩卡：总场次 / 胜率 / 当前连胜 + 近 7 天与常玩游戏 */}
      <ProfileStatsCard
        stats={stats}
        loading={statsLoading}
        onOpenHistory={onNavigateToHistory}
      />

      {/* Actions */}
      <View style={styles.actions}>
        {/* 每日挑战与排行榜拆成两个入口（游戏页只展示每日挑战）。 */}
        <TouchableOpacity style={styles.actionItem}
          onPress={() => navigation.navigate('Competition', { tab: 'daily' })}>
          <Ionicons name="flash-outline" size={20} color={colors.text} style={styles.actionIcon} />
          <Text style={styles.actionText}>每日挑战</Text><Text style={styles.actionArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionItem}
          onPress={() => navigation.navigate('Competition', { tab: 'boards' })}>
          <Ionicons name="podium-outline" size={20} color={colors.text} style={styles.actionIcon} />
          <Text style={styles.actionText}>排行榜</Text><Text style={styles.actionArrow}>›</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.actionItem} onPress={onNavigateToHistory}>
          <Ionicons name="time-outline" size={20} color={colors.text} style={styles.actionIcon} />
          <Text style={styles.actionText}>历史战绩</Text>
          <Text style={styles.actionArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionItem} onPress={() => { setNewNickname(user.nickname || ''); setModalError(null); setShowNickname(true); }}>
          <Ionicons name="create-outline" size={20} color={colors.text} style={styles.actionIcon} />
          <Text style={styles.actionText}>修改昵称</Text>
          <Text style={styles.actionArrow}>›</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionItem} onPress={() => { setOldPwd(''); setNewPwd(''); setModalError(null); setShowPassword(true); }}>
          <Ionicons name="lock-closed-outline" size={20} color={colors.text} style={styles.actionIcon} />
          <Text style={styles.actionText}>修改密码</Text>
          <Text style={styles.actionArrow}>›</Text>
        </TouchableOpacity>

        {user.role === 'admin' && (
          <TouchableOpacity style={styles.actionItem} onPress={onNavigateToAdmin}>
            <Ionicons name="people-outline" size={20} color={colors.text} style={styles.actionIcon} />
            <Text style={styles.actionText}>用户管理</Text>
            <Text style={styles.actionArrow}>›</Text>
          </TouchableOpacity>
        )}

        {/* Mobile web: download app */}
        {isMobileWeb && (
          <TouchableOpacity style={styles.actionItem} onPress={handleDownloadApp}>
            <Ionicons name="download-outline" size={20} color={colors.primary} style={styles.actionIcon} />
            <Text style={[styles.actionText, { color: colors.primary }]}>下载 APP</Text>
            <Text style={styles.actionArrow}>›</Text>
          </TouchableOpacity>
        )}

        <PackLibrary />

        {/* Native Android: check update */}
        {isNative && (
          <TouchableOpacity
            style={styles.actionItem}
            onPress={handleCheckUpdate}
            disabled={checkingUpdate || downloading}
          >
            <Ionicons name="cloud-download-outline" size={20} color={colors.text} style={styles.actionIcon} />
            <Text style={styles.actionText}>
              {downloading ? downloadLabel : checkingUpdate ? '检查中...' : '检查更新'}
            </Text>
            <Text style={styles.actionArrow}>›</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={[styles.actionItem, styles.logoutItem]} onPress={() => setShowLogout(true)}>
          <Ionicons name="log-out-outline" size={20} color={colors.danger} style={styles.actionIcon} />
          <Text style={[styles.actionText, styles.logoutText]}>退出登录</Text>
          <Text style={styles.actionArrow} />
        </TouchableOpacity>
      </View>

      {/* Nickname modal */}
      <AppModal visible={showNickname} onClose={closeNickname}>
        <Text style={styles.modalTitle}>修改昵称</Text>
        <FormInput
          style={styles.modalInput}
          label="昵称" value={newNickname}
          onChangeText={setNewNickname}
          placeholder="输入新昵称（留空清除）"
          maxLength={16}
          placeholderTextColor={colors.textFaint}
          returnKeyType="done"
          onSubmitEditing={() => void handleNickname()}
        />
        {modalError ? <Text style={styles.modalError} accessibilityRole="alert">{modalError}</Text> : null}
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnPrimary, submitting && styles.modalBtnDisabled]}
          onPress={handleNickname}
          disabled={submitting}
        >
          <Text style={styles.modalBtnPrimaryText}>{submitting ? '保存中...' : '保存'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnSecondary, submitting && styles.modalBtnDisabled]}
          onPress={closeNickname}
          disabled={submitting}
        >
          <Text style={styles.modalBtnSecondaryText}>取消</Text>
        </TouchableOpacity>
      </AppModal>

      {/* Password modal */}
      <AppModal visible={showPassword} onClose={closePassword}>
        <Text style={styles.modalTitle}>修改密码</Text>
        <FormInput
          style={styles.modalInput}
          label="当前密码" value={oldPwd}
          onChangeText={setOldPwd}
          placeholder="当前密码"
          placeholderTextColor={colors.textFaint}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
        />
        <FormInput
          style={styles.modalInput}
          label="新密码" value={newPwd}
          onChangeText={setNewPwd}
          placeholder="新密码（至少6位）"
          maxLength={32}
          placeholderTextColor={colors.textFaint}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={() => void handlePassword()}
        />
        {modalError ? <Text style={styles.modalError} accessibilityRole="alert">{modalError}</Text> : null}
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnPrimary, submitting && styles.modalBtnDisabled]}
          onPress={handlePassword}
          disabled={submitting}
        >
          <Text style={styles.modalBtnPrimaryText}>{submitting ? '修改中...' : '修改'}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modalBtn, styles.modalBtnSecondary, submitting && styles.modalBtnDisabled]}
          onPress={closePassword}
          disabled={submitting}
        >
          <Text style={styles.modalBtnSecondaryText}>取消</Text>
        </TouchableOpacity>
      </AppModal>

      {/* Update confirm modal */}
      <AppModal visible={!!updateInfo} onClose={() => {
        if (downloading) {
          notify('正在下载', '下载完成前请先点「取消下载」');
          return;
        }
        setUpdateInfo(null);
      }}>
      <Text style={styles.modalTitle}>发现新版本</Text>
      <Text style={styles.updateVersionText}>
        v{updateInfo?.version_name}
      </Text>
      <Text style={styles.updateTip} numberOfLines={1} adjustsFontSizeToFit>
        当前版本 v{getCurrentVersion().versionName}
      </Text>
      {updateInfo?.installer && (
        <View style={styles.packageInfo}>
          <Text numberOfLines={1} adjustsFontSizeToFit testID="update-package-size" style={styles.packageSize}>
            {updateInfo.installer.abi === 'universal' ? '通用安装包' : '适配本机的安装包'}
            {'　'}{(updateInfo.installer.size / 1048576).toFixed(2)} MiB
          </Text>
          <Text style={styles.progressHint}>保留本机游戏资源。进入游戏时只补新增或改动的文件。</Text>
        </View>
      )}
      {downloading ? (
        <View style={styles.progressBlock}>
          <View
            testID="update-download-progress"
            style={styles.progressTrack}
            accessibilityRole="progressbar"
            accessibilityValue={{
              min: 0,
              max: 100,
              now: Math.max(0, downloadProgress?.percent ?? 0),
            }}
          >
            <View style={[styles.progressFill, { width: `${Math.max(2, downloadProgress?.percent ?? 0)}%` }]} />
          </View>
          <Text style={styles.progressText} numberOfLines={1} adjustsFontSizeToFit>{progressLabel}</Text>
          <Text style={styles.progressHint}>下载中断会自动续传，请保持网络连接</Text>
        </View>
      ) : null}
      {downloadError ? <Text style={styles.modalError} accessibilityRole="alert">{downloadError}</Text> : null}
      {downloading ? (
        <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSecondary]} onPress={handleCancelDownload}>
          <Text style={styles.modalBtnSecondaryText}>取消下载</Text>
        </TouchableOpacity>
      ) : (
        <>
          <TouchableOpacity style={[styles.modalBtn, styles.modalBtnPrimary]} onPress={handleDownloadUpdate}>
            <Text style={styles.modalBtnPrimaryText}>{downloadError ? '继续下载' : '立即下载'}</Text>
          </TouchableOpacity>
          {downloadError ? (
            <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSecondary]} onPress={handleDownloadInBrowser}>
              <Text style={styles.modalBtnSecondaryText}>用浏览器下载通用包</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={[styles.modalBtn, styles.modalBtnSecondary]} onPress={() => setUpdateInfo(null)}>
            <Text style={styles.modalBtnSecondaryText}>稍后再说</Text>
          </TouchableOpacity>
        </>
      )}
          </AppModal>

      {/* Logout confirm modal */}
      <AppModal visible={showLogout} onClose={() => setShowLogout(false)}>
      <Text style={styles.modalTitle}>退出登录</Text>
      <Text style={styles.updateTip}>退出后需要重新输入密码才能继续游戏。</Text>
      <TouchableOpacity
        style={[styles.modalBtn, styles.modalBtnDanger]}
        onPress={handleLogout}
      >
        <Text style={styles.modalBtnPrimaryText}>退出登录</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.modalBtn, styles.modalBtnSecondary]}
        onPress={() => setShowLogout(false)}
      >
        <Text style={styles.modalBtnSecondaryText}>取消</Text>
      </TouchableOpacity>
          </AppModal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.md, paddingBottom: spacing.xxl, alignItems: 'center' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg },
  errorText: { color: colors.danger, fontSize: fontSize.lg },
  avatarWrap: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg,
    marginBottom: spacing.md,
  },
  avatarText: { fontSize: 36, fontWeight: '800', color: colors.white },
  infoCard: {
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    width: '100%',
    maxWidth: 400,
    marginBottom: spacing.lg,
    ...shadow.card,
  },
  displayName: { fontSize: fontSize.xl, fontWeight: '800', color: colors.text },
  username: { fontSize: fontSize.sm, color: colors.textSecondary, marginTop: 2 },
  roleBadge: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
    borderRadius: radius.full,
    marginTop: spacing.sm,
  },
  roleText: { color: colors.white, fontSize: fontSize.xs, fontWeight: '600' },
  joinDate: { fontSize: fontSize.xs, color: colors.textMuted, marginTop: spacing.sm },
  actions: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    overflow: 'hidden',
    ...shadow.card,
  },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  logoutItem: { borderBottomWidth: 0 },
  actionIcon: { marginRight: spacing.md },
  actionText: { flex: 1, fontSize: fontSize.md, color: colors.text, fontWeight: '500' },
  logoutText: { color: colors.danger },
  actionArrow: { fontSize: fontSize.xl, color: colors.textFaint },
  modalTitle: {
    fontSize: fontSize.xl, fontWeight: '700', color: colors.text, textAlign: 'center', marginBottom: spacing.md,
  },
  modalInput: {
    borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2,
    fontSize: fontSize.md, color: colors.text, backgroundColor: colors.bg, marginBottom: spacing.sm,
  },
  modalBtn: { borderRadius: radius.md, paddingVertical: spacing.sm + 4, alignItems: 'center', marginTop: spacing.sm },
  modalBtnPrimary: { backgroundColor: colors.primary },
  modalBtnDanger: { backgroundColor: colors.danger },
  modalBtnDisabled: { opacity: 0.5 },
  modalError: {
    fontSize: fontSize.sm, color: colors.danger, textAlign: 'center',
    marginBottom: spacing.sm, lineHeight: 20,
  },
  modalBtnPrimaryText: { color: colors.white, fontSize: fontSize.md, fontWeight: '700' },
  modalBtnSecondary: { backgroundColor: colors.bg },
  modalBtnSecondaryText: { color: colors.textSecondary, fontSize: fontSize.md, fontWeight: '600' },
  updateVersionText: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primary,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  packageInfo: { marginBottom: 12, gap: 4 },
  packageSize: { fontSize: 15, fontVariant: ['tabular-nums'], textAlign: 'center', color: colors.text, fontWeight: '700' },
  progressBlock: { alignSelf: 'stretch', gap: spacing.xs, marginTop: spacing.xs },
  progressTrack: {
    height: 6, borderRadius: 3, backgroundColor: colors.disabled, overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: colors.primary },
  progressText: { fontVariant: ['tabular-nums'], fontSize: fontSize.sm, color: colors.textSecondary, textAlign: 'center' },
  progressHint: { fontSize: fontSize.xs, color: colors.textMuted, textAlign: 'center' },
  updateTip: {
    fontSize: fontSize.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
});
