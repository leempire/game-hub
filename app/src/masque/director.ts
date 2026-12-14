import { useCallback, createContext, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Platform, Vibration } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiFetch } from '../api';
import { defaults, moved, settings, type Geometry } from './format';
import { orchestra, type Cue } from './sound';
import type { Load, Move, Panel, Receipt, Run, Saved, Settings } from './types';

const path = '/api/masque', prefs = 'masque.options.v1';

function read(token: string, signal: AbortSignal) {
  return apiFetch<Load>(path + '?faces=2', { signal }, token);
}

function usePrefs() {
  const [opts, store] = useState<Settings>(defaults);
  const [reduced, reduce] = useState(false);
  const dirty = useRef(false);
  const [bank] = useState(orchestra);
  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(prefs).then(raw => {
      if (live && !dirty.current) store(settings(raw));
    }).catch(() => {});
    void AccessibilityInfo.isReduceMotionEnabled().then(v => { if (live) reduce(v); }).catch(() => {});
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce);
    const sound = AppState.addEventListener('change', state => { if (state !== 'active') bank.stop(); });
    return () => {
      live = false;
      motion.remove();
      sound.remove();
      bank.dispose();
    };
  }, [bank]);

  function change(value: Partial<Settings>) {
    const next = { ...opts, ...value };
    dirty.current = true;
    store(next);
    if (!next.sound) bank.stop();
    else bank.cue('glint');
    void AsyncStorage.setItem(prefs, JSON.stringify(next)).catch(() => {});
  }
  const cue = useCallback((name: Cue, rate = 1) => {
    if (opts.sound && AppState.currentState !== 'background') bank.cue(name, rate);
  }, [bank, opts.sound]);
  return { opts, change, cue, speed: reduced ? 0 : opts.speed, reduced };
}

function usePreview(data: Load | undefined, token: string, cards: number[], lead: string, blocked: boolean) {
  const [reply, setReply] = useState<{ key: string; result?: Receipt; error?: string }>();
  const [nonce, retry] = useState(0);
  const { run, revision } = data ?? {};
  const body = run?.phase === 'show' && cards.length > 0 && cards.length <= run.maxPlay
    ? JSON.stringify({ revision, cards, lead: lead || undefined }) : '';
  const key = nonce + body;
  useEffect(() => {
    if (!body || blocked) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      const params = { method: 'POST', body, signal: request.signal };
      void apiFetch<{ result: Receipt }>(path + '/preview', params, token).then(({ result }) => {
        if (!request.signal.aborted) setReply({ key, result });
      }).catch(() => {
        if (!request.signal.aborted) setReply({ key, error: '预演中断，点此重试' });
      });
    }, 36);
    const limit = setTimeout(() => {
      request.abort();
      setReply(old => old?.key === key && old.result ? old : { key, error: '预演超时，点此重试' });
    }, 7000);
    return () => { clearTimeout(timer); clearTimeout(limit); request.abort(); };
  }, [body, key, token, blocked]);
  return {
    preview: reply?.key === key ? reply.result : undefined,
    previewError: reply?.key === key ? reply.error : '',
    retryPreview: () => retry(n => n + 1),
  };
}

type Clip = { next: Load; receipt: Receipt; step: number; paused: boolean };

// 原生触屏可在一次提交前连续派发多次点击。事件读写同一份最新值，渲染仍只读 React 状态。
export function useImmediateInput<T>(initial: T) {
  const [value, set] = useState(initial);
  const latest = useRef(initial);
  const write = useCallback((next: T) => {
    latest.current = next;
    set(next);
  }, []);
  const read = useCallback(() => latest.current, []);
  return [value, write, read] as const;
}

export function useDirector(token: string, shape: Geometry) {
  const { opts, change, cue, speed, reduced } = usePrefs();
  const [data, set] = useState<Load>();
  const [stack, panels] = useState<Panel[]>([]);
  const [picks, pick, picked] = useImmediateInput<number[]>([]);
  const [lead, designate, leader] = useImmediateInput('');
  const [clip, animate] = useState<Clip>();
  const [busy, working] = useState(true);
  const [error, fail] = useState('');
  const [retryMove, remember] = useState<Move>();
  const [notice, toast] = useState('');
  const [reload, refresh] = useState(0);
  const lock = useRef(false);
  const live = useRef(true);
  const r = data?.run;
  const panel = stack.at(-1);
  const blocked = busy || !!clip;
  const prediction = usePreview(data, token, picks, lead, blocked);
  useEffect(() => {
    let active = true;
    live.current = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 14000);
    void read(token, abort.signal).then(state => {
      if (active && !abort.signal.aborted) {
        set(state);
        fail('');
        pick([]);
        designate('');
        panels([]);
      }
    }).catch(() => {
      if (active) fail('读取巡演失败，请检查网络');
    }).finally(() => {
      clearTimeout(timeout);
      if (active) working(false);
    });
    return () => {
      active = false;
      live.current = false;
      abort.abort();
    };
  }, [token, reload, pick, designate]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => toast(''), 2000);
    return () => clearTimeout(id);
  }, [notice]);

  function sync() {
    remember(undefined);
    fail('');
    working(true);
    refresh(n => n + 1);
  }

  function open(next: Panel) {
    if (lock.current) return;
    panels(old => [...old, next]);
  }
  function close() {
    panels(old => old.slice(0, -1));
  }
  function clear() {
    panels([]);
  }
  function toggle(id: number) {
    if (blocked || !data || error || lock.current) return;
    const picks = picked();
    const selected = picks.includes(id);
    if (!selected && picks.length >= data.catalog.rules.select) {
      toast('最多选 ' + data.catalog.rules.select + ' 张');
      return;
    }
    cue('flip', selected ? .87 : 1 + picks.length * .08);
    pick(selected ? picks.filter(k => k !== id) : [...picks, id]);
  }

  const finish = useCallback((next: Load) => {
    set(next);
    pick([]);
    designate('');
    animate(undefined);
    lock.current = false;
  }, [pick, designate]);

  function skip() {
    if (clip) finish(clip.next);
  }

  // 每步查看只移动本地游标，整手在播放前已经落盘。
  function stepClip(by: number) {
    animate(old => old && { ...old, paused: true,
      step: Math.min(old.receipt.events.length, Math.max(0, old.step + by)) });
  }
  function pauseClip() {
    animate(old => old && { ...old, paused: !old.paused });
  }

  useEffect(() => {
    if (!clip) return;
    const { next, receipt, step } = clip;
    if (!speed) {
      const clearClip = setTimeout(() => finish(next), 0);
      return () => clearTimeout(clearClip);
    }
    if (clip.paused) return;
    const events = receipt.events;
    const end = step >= events.length - 1;
    const stop = step >= events.length;
    // 长连锁至多播约 23 段，让每个显示出来的变化有可读时间。
    const duration = end ? stop ? 410 : 190 : Math.max(104, Math.min(192, 2580 / events.length));
    const timer = setTimeout(() => {
      if (stop) {
        cue(next.run?.phase === 'show' ? 'deal' : next.run?.phase === 'end' ? 'bow' : 'pass');
        finish(next);
        return;
      }
      const jump = Math.max(1, Math.ceil(events.length / 23));
      const index = end ? events.length : Math.min(events.length - 1, step + jump);
      cue(end ? 'chord' : events[index].key ? 'glint' : 'flip', Math.min(1.62, .88 + index * .066));
      animate({ ...clip, step: index });
    }, duration / Math.max(1, speed));
    return () => clearTimeout(timer);
  }, [clip, speed, cue, finish]);

  async function send(move: Move) {
    if (lock.current || busy || !data) return;
    lock.current = true;
    working(true);
    remember(undefined);
    fail('');
    toast('');
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 14000);
    try {
      const body = JSON.stringify({ revision: data.revision, ...move });
      const saved = await apiFetch<Saved>(path, { method: 'POST', body, signal: abort.signal }, token);
      if (!live.current) return;
      const next = { ...saved, catalog: data.catalog };
      const result = saved.run?.last;
      clear();
      if (move.op === 'play' && result && speed) {
        cue('chord');
        if (Platform.OS !== 'web') Vibration.vibrate(14);
        animate({ next, receipt: result, step: 0, paused: false });
      } else {
        if (move.op === 'flip') cue('glint', saved.run?.masks.find(m => m.key === move.key)?.night ? .85 : 1.25);
        else if (move.op === 'buy' || move.op === 'sell') cue('token');
        else if (move.op === 'play' && saved.run?.phase !== 'show') cue(saved.run?.phase === 'end' ? 'bow' : 'pass');
        else cue(move.op === 'reorder' || move.op === 'arrange' ? 'flip' : 'deal');
        if (move.op === 'start' || move.op === 'play' || move.op === 'discard' || move.op === 'enter') pick([]);
        if (move.op !== 'arrange' && move.op !== 'reorder' && move.op !== 'discard' && move.op !== 'flip') designate('');
        if (move.op === 'enter' && move.choice === 'road') toast('路演收入 +' + r?.road + '　回声已满');
        set(next);
        lock.current = false;
      }
    } catch (e) {
      lock.current = false;
      if (!live.current) return;
      remember(move);
      const message = e instanceof Error ? e.message : '';
      fail(/[\u4e00-\u9fff]/.test(message) ? message : '连接中断，重试不会重复结算');
    } finally {
      clearTimeout(timeout);
      if (live.current) working(false);
    }
  }

  function reorder(kind: 'mask' | 'card', from: number, to: number) {
    if (!r || from === to) return;
    const items = kind === 'mask' ? r.masks.map(m => m.key) : r.hand.map(c => c.id);
    void send({ op: 'reorder', kind, order: moved<string | number>(items, from, to) });
  }
  function setLead(key: string) {
    cue('glint');
    designate(leader() === key ? '' : key);
    clear();
  }
  const selectable = (cards: number[], max?: number) => !blocked && cards.length > 0 && cards.length <= (max ?? 0);
  const canPlay = selectable(picks, r?.maxPlay);
  const canDiscard = selectable(picks, r?.maxDiscard);
  function play() {
    const cards = picked();
    if (!selectable(cards, r?.maxPlay)) return false;
    void send({ op: 'play', cards, lead: leader() || undefined });
    return true;
  }
  function discard() {
    const cards = picked();
    if (selectable(cards, r?.maxDiscard)) void send({ op: 'discard', cards });
  }
  return { data, shape, opts, change, cue, speed, reduced, stack, panel, open, close, clear, picks,
    reset: () => pick([]), toggle, lead, setLead, clip, skip, pauseClip, stepClip, busy, blocked, error, notice, retryMove,
    sync, retry: () => retryMove ? void send(retryMove) : sync(), send, reorder,
    canPlay, canDiscard, play, discard, ...prediction };
}

export type Director = ReturnType<typeof useDirector>;
export const Stage = createContext<Director | null>(null);
export function useStage() {
  const director = useContext(Stage);
  if (!director?.data) throw Error('未加载巡演');
  return { ...director, c: director.data.catalog, book: director.data.book, r: director.data.run };
}
export function useRun() {
  const d = useStage();
  if (!d.r) throw Error('未开始巡演');
  return { ...d, r: d.r as Run };
}
