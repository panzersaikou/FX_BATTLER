import { useCallback, useEffect, useRef, useState } from 'react';
import {
  expandSnapshot,
  storySettings,
  lifeProfiles,
  type LifeRole,
  type CompactSnapshot,
} from '@fx/contracts';
import type {
  BaselineMode,
  BaselineStatus,
  Pair,
  Snapshot,
  SaveInfo,
  StoryConfig,
} from '@fx/contracts';

function sessionKey(next?: string | null) {
  try {
    if (next === undefined) return sessionStorage.getItem('fx-session');
    if (next === null) sessionStorage.removeItem('fx-session');
    else sessionStorage.setItem('fx-session', next);
  } catch {
    // Private browsing or file origins may disallow storage. Play in memory.
  }
  return null;
}

class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  url: string,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json();
  if (!response.ok) throw new RequestError(data.error ?? '连接失败', response.status);
  return data as T;
}
export function useSession(pair: Pair, onPairChange?: (pair: Pair) => void) {
  const [home, setHome] = useState(
    () => location.hash === '#story' && (import.meta.env.MODE === 'offline' || !sessionKey()),
  );
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [baselineStatus, setBaselineStatus] = useState<BaselineStatus | null>(null),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(true),
    [notice, setNotice] = useState('');
  const sessionId = useRef<string | null>(null),
    latest = useRef<Snapshot | null>(null),
    activePair = useRef(pair),
    mounted = useRef(true),
    mutation = useRef(false);
  activePair.current = pair;
  const apply = useCallback((data: Snapshot) => {
    if (
      !mounted.current ||
      data.sessionId !== sessionId.current ||
      data.chartPair !== activePair.current
    )
      return;
    const old = latest.current;
    if (old?.sessionId === data.sessionId && old.revision > data.revision) return;
    if (old?.sessionId !== data.sessionId || old.chartPair !== data.chartPair) {
      try {
        sessionStorage.setItem('fx-chart', data.sessionId + '@' + data.chartPair);
      } catch {
        /* storage unavailable */
      }
    }
    latest.current = data;
    setSnapshot(data);
  }, []);
  const initialize = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const status = await request<BaselineStatus>('/api/baseline');
      if (mounted.current) setBaselineStatus(status);
      const saved = import.meta.env.MODE === 'offline' ? null : sessionKey();
      if (!saved && location.hash === '#story') {
        setHome(true);
        return;
      }
      let data: Snapshot;
      if (saved) {
        try {
          data = await request<Snapshot>(
            `/api/sessions/${saved}?pair=${encodeURIComponent(activePair.current)}`,
          );
        } catch (error) {
          if (!(error instanceof RequestError) || error.status !== 404) throw error;
          sessionKey(null);
          if (location.hash === '#story') {
            setHome(true);
            return;
          }
          data = await request<Snapshot>('/api/sessions', {});
        }
      } else data = await request<Snapshot>('/api/sessions', {});
      if (!mounted.current) return;
      let selected = data.story
        ? storySettings[data.story.setting].pair
        : data.life
          ? lifeProfiles[data.life.role].pair
          : data.chartPair;
      if (saved && saved === data.sessionId) {
        try {
          const stored = sessionStorage.getItem('fx-chart');
          selected =
            data.quotes.find((q) => stored === data.sessionId + '@' + q.pair)?.pair ?? selected;
        } catch {
          /* keep the initial pair */
        }
      }
      if (data.chartPair !== selected)
        data = await request<Snapshot>(
          `/api/sessions/${data.sessionId}?pair=${encodeURIComponent(selected)}`,
        );
      if (!mounted.current) return;
      sessionId.current = data.sessionId;
      sessionKey(data.sessionId);
      activePair.current = selected;
      onPairChange?.(selected);
      apply(data);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : '连接失败，请重试');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }, [apply, onPairChange]);
  useEffect(() => {
    mounted.current = true;
    void initialize();
    return () => {
      mounted.current = false;
    };
  }, [initialize]);
  useEffect(() => {
    let stopped = false,
      inFlight = false;
    const poll = async () => {
      const id = sessionId.current;
      if (!id || mutation.current || inFlight) return;
      inFlight = true;
      try {
        const cached = latest.current;
        const query = new URLSearchParams({ pair, compact: '1' });
        if (cached?.sessionId === id && cached.chartPair === pair)
          query.set('since', pair + '@' + cached.revision);
        const data = await request<Snapshot | CompactSnapshot | undefined>(
          '/api/sessions/' + id + '?' + query,
        );
        if (!stopped && data) apply('quoteVolatility' in data ? expandSnapshot(data) : data);
      } catch (e) {
        if (!stopped && sessionId.current === id)
          setError(e instanceof Error ? e.message : '行情连接失败');
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pair, apply]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4500);
    return () => clearTimeout(timer);
  }, [notice]);
  const previousLimits = useRef<{ sessionId: string; pending: Set<string> } | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const {
      sessionId,
      account: { limitOrders },
    } = snapshot;
    const last = previousLimits.current;
    previousLimits.current = {
      sessionId,
      pending: new Set(limitOrders.filter((o) => o.status === 'pending').map((o) => o.requestId)),
    };
    if (last?.sessionId !== sessionId) return;
    const changes = limitOrders.filter(
      (o) => last.pending.has(o.requestId) && (o.status === 'filled' || o.status === 'rejected'),
    );
    const latest = changes[0];
    if (latest)
      setNotice(
        changes.length > 1
          ? changes.length + ' 笔限价单已处理，请查看限价挂单'
          : latest.pair +
              (latest.status === 'filled' ? ' 限价单已成交' : ' 限价单未成交 · ' + latest.reason),
      );
  }, [snapshot]);
  const seenFills = useRef<{ sessionId: string; count: number } | null>(null);
  useEffect(() => {
    if (!snapshot) return;
    const {
      sessionId,
      account: { fills },
    } = snapshot;
    const prior = seenFills.current;
    seenFills.current = { sessionId, count: fills.length };
    if (prior?.sessionId !== sessionId || prior.count >= fills.length) return;
    const exits = fills.slice(0, fills.length - prior.count).filter((f) => f.trigger);
    if (!exits.length) return;
    const first = exits[0];
    setNotice(
      exits.length === 1
        ? first.pair +
            (first.trigger?.kind === 'takeProfit'
              ? ' 已止盈平仓'
              : first.trigger?.kind === 'trailingStop'
                ? ' 已追踪止损平仓'
                : ' 已止损平仓') +
            '，可在成交记录查看详情'
        : exits.length + ' 笔持仓触发止盈止损，已自动平仓',
    );
  }, [snapshot]);
  const act = async (path: string, body: unknown, message?: string) => {
    if (!sessionId.current || mutation.current) return false;
    mutation.current = true;
    setBusy(true);
    setError('');
    try {
      const data = await request<Snapshot>(
        `/api/sessions/${sessionId.current}/${path}?pair=${encodeURIComponent(activePair.current)}`,
        body,
      );
      apply(data);
      if (message) setNotice(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作失败');
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const save = async (key: string) => {
    if (!sessionId.current || mutation.current) throw new Error('操作进行中，请稍后再试');
    mutation.current = true;
    setBusy(true);
    setError('');
    try {
      return await request<SaveInfo>(
        `/api/sessions/${sessionId.current}/save?pair=${encodeURIComponent(activePair.current)}`,
        { key },
      );
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  const reset = async (
    baseline?: BaselineMode,
    saveKey?: string,
    story?: StoryConfig,
    life?: LifeRole,
  ) => {
    if (mutation.current) return false;
    mutation.current = true;
    setBusy(true);
    setError('');
    try {
      const newSession = saveKey
          ? await request<Snapshot>('/api/saves/load', { key: saveKey })
          : await request<Snapshot>('/api/sessions', { baseline, story, life }),
        oldId = sessionId.current;
      const selected =
        story || life || saveKey || !newSession.quotes.some((q) => q.pair === activePair.current)
          ? newSession.chartPair
          : activePair.current;
      const data =
        selected === newSession.chartPair
          ? newSession
          : await request<Snapshot>(
              `/api/sessions/${newSession.sessionId}?pair=${encodeURIComponent(selected)}`,
            );
      sessionKey(data.sessionId);
      sessionId.current = data.sessionId;
      activePair.current = selected;
      onPairChange?.(selected);
      apply(data);
      setHome(false);
      setNotice(
        saveKey
          ? '存档已载入，市场已暂停'
          : story || life || !oldId
            ? ''
            : '新一局已创建，初始虚拟资金 $10,000',
      );
      if (oldId) await request(`/api/sessions/${oldId}`, undefined, 'DELETE').catch(() => {});
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : '新建失败');
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  };
  return {
    home,
    setHome,
    snapshot,
    baselineStatus,
    error,
    busy,
    notice,
    act,
    reset,
    save,
    retry: initialize,
    clearError: () => setError(''),
  };
}
