import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from './api';
import useForegroundPolling from './useForegroundPolling';
import { notify } from './utils';

export type Supply = {
  tab: string; label: string; name: string; art: string; value: string; compact: string; rate: string | null; locked: boolean;
};
export type Offer = {
  key: string; label: string; verb: string; batchable: boolean; summary: string; confirm: string; effect: string; enabled: boolean;
  costs: { art: string; label: string; need: string; have: string; short: boolean; missing?: string }[];
};
export type Price = Offer & {
  revision: number; count: string; amount: string; maximum: string; maxLabel: string;
  position: number; excess: boolean;
};
export type Unit = { art: string; title: string; value: string; status: string; intro: string; stats: string; offers: Offer[] };
export type Rank = { place: number; me: boolean; tier: number; title: string; count: string; name: string };
export type Report = { seconds: number; capped: boolean; gains: { name: string; value: string }[] };
export type Progress = {
  revision: number; backup_at: number | null; offline: Report | null;
  panel: string; batch: string; batches: { id: string; label: string; step: number }[];
  resources: Supply[]; cards: Unit[];
  goal: { title: string; detail: string; ratio: number };
};

const root = '/api/revolution';

export function getPrice(token: string, panel: string, action: string, choice: string, signal: AbortSignal) {
  const path = '/quote?panel=' + encodeURIComponent(panel) + '&action=' + encodeURIComponent(action);
  return apiFetch<Price>(root + path + '&' + choice, { signal }, token);
}

export async function ranking(token: string) {
  return (await apiFetch<{ items: Rank[] }>(root + '/rank', {}, token)).items;
}

async function request(token: string, query: string, body?: string) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 10000);
  try {
    return await apiFetch<Progress>(root + (body ? '/actions' : '') + query,
      { method: body ? 'POST' : 'GET', body, signal: timeout.signal }, token);
  } finally {
    clearTimeout(timer);
  }
}

export function useRevolution(token: string | null) {
  const [panel, setPanel] = useState('items');
  const [data, setData] = useState<Progress>();
  const [offline, setOffline] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [posting, setPosting] = useState('');
  const lock = useRef(false);
  const generation = useRef(0);
  const mounted = useRef(true);
  const query = '?panel=' + encodeURIComponent(panel);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const accept = useCallback((next: Progress) => {
    setError('');
    if (next.offline) setOffline(next.offline);
    setData(next);
  }, []);
  const reload = useForegroundPolling('revolution/' + token + query, async valid => {
    if (!token || lock.current) return;
    const id = generation.current;
    try {
      const next = await request(token, query);
      if (valid() && generation.current === id) accept(next);
    } catch (err) {
      if (generation.current === id && valid()) throw err;
    }
  }, err => setError(err instanceof Error ? err.message : '无法读取存档'), 1000);

  const loading = data?.panel !== panel;
  const submit = async (action: string, confirm = false, revision = data?.revision, count?: string) => {
    if (!data || !token || lock.current || loading || revision == null) return false;
    if (revision !== data.revision) {
      notify('进度已更新，请重新确认');
      return false;
    }
    lock.current = true;
    generation.current++;
    setPosting(action);
    const operation_id = 'evo-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
    const body = JSON.stringify({ action, confirm, revision, operation_id, count });
    try {
      let next: Progress;
      try {
        next = await request(token, query, body);
      } catch (err) {
        if (!mounted.current || !(err instanceof TypeError || (err as Error)?.name === 'AbortError')) throw err;
        // Ambiguous network failure. Repeat the exact operation ID for the server's retry cache.
        next = await request(token, query, body);
      }
      if (mounted.current) accept(next);
      return mounted.current ? next : false;
    } catch (err) {
      if (mounted.current) {
        notify('操作未确认', err instanceof Error ? err.message : '正在核对最新存档');
        reload();
      }
      return false;
    } finally {
      lock.current = false;
      if (mounted.current) setPosting('');
    }
  };

  return { data, offline, clearOffline: () => setOffline(null), error, reload, posting, submit,
    panel, setPanel, loading };
}
