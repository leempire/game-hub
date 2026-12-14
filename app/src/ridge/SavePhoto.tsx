import React, { useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { ridgeColors as c } from '../theme';
import { savePhoto } from './photo';
import { Key, s } from './ui';
import type { Shot } from './world';

// 界面状态跟随当前照片。快速切到下一张后，上一张的回执不会盖到新照片上。
export function SavePhoto({ game, shot }: { game: object; shot: Shot }) {
  const saving = useRef(false);
  const nextSave = useRef(0);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  if (Platform.OS !== 'web' && Platform.OS !== 'android') return null;
  async function save() {
    if (saving.current || Date.now() < nextSave.current) return;
    saving.current = true;
    setFailed(false);
    setMessage('保存中');
    try {
      setMessage(await savePhoto(game, shot));
      nextSave.current = Date.now() + 750;
    } catch {
      setFailed(true);
      setMessage('重新保存');
    } finally {
      saving.current = false;
    }
  }
  const waiting = message === '保存中';
  const done = !!message && !waiting && !failed && message !== '已取消';
  return (
    <View>
      <Key
        small
        label={message || '保存照片'}
        testID="ridge-save-photo"
        icon={done ? 'checkmark-circle-outline' : failed ? 'refresh' : 'download-outline'}
        main={!done}
        disabled={waiting}
        style={{ width: 116, paddingHorizontal: 6 }}
        press={() => void save()}
      />
      {failed && (
        <View
          style={{
            position: 'absolute',
            top: 52,
            right: 0,
            width: 202,
            backgroundColor: c.shade,
            borderRadius: 12,
            padding: 9,
          }}
        >
          <Text accessibilityRole="alert" style={s.note}>
            保存失败，请检查剩余空间或切换流畅画质后重试。
          </Text>
        </View>
      )}
    </View>
  );
}
