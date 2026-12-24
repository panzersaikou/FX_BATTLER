import { useEffect, useState } from 'react';
import {
  Activity,
  CircleHelp,
  Globe2,
  ShieldCheck,
  ArrowRight,
  Check,
  Clock3,
  Layers3,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  SkipForward,
  X,
} from 'lucide-react';
import { Launch } from './components/Launch';
import { IdentityButton, IdentityPicker, EntryNote } from './components/Identity';
import { LifeLedger } from './components/LifeLedger';
import { tradingResult } from './lib/life';
import { preferredTrader, rememberTrader, watchPairs } from './lib/traders';
import { compareQuote } from './lib/compareQuote';
import { StoryReplay } from './components/StoryReplay';
import { StoryPlay, StoryLog } from './components/StoryPlay';
import { guided } from './lib/story';
import type { BaselineMode, Pair, StoryConfig, LifeRole } from '@fx/contracts';
import { simulationSpeeds, type SimulationSpeed } from '@fx/contracts';
import { Review } from './components/Review';
import { tradeJournal } from './lib/journal';
import { EventList } from './components/EventList';
import { CrisisNews, CrisisPanel } from './components/CrisisPanel';
import { WorldNews, WorldPanel } from './components/WorldPanel';
import { EconomyDashboard } from './components/EconomyDashboard';
import { MarketChart } from './components/Chart';
import { GameSaves } from './components/GameSaves';
import { LimitOrders, PartialClose } from './components/PositionActions';
import { ProtectionControl } from './components/ProtectionControl';
import { OrderTicket } from './components/OrderTicket';
import { BaselinePanel } from './components/BaselinePanel';
import { OpeningBriefs } from './components/OpeningBriefs';
import { AgentPanel } from './components/AgentPanel';
import { EventDirector } from './components/EventDirector';
import { HistoryPanel } from './components/HistoryPanel';
import { LearningTour } from './components/LearningTour';
import { useSession } from './lib/useSession';
import { clock, day, money, price, signed } from './lib/format';

const navItems = [
  { id: 'terminal', label: '交易终端' },
  { id: 'economies', label: '经济体' },
  { id: 'world', label: '国际局势' },
  { id: 'crisis', label: '金融危机' },
  { id: 'events', label: '事件档案' },
  { id: 'history', label: '历史数据' },
  { id: 'review', label: '交易复盘' },
] as const;
type View = (typeof navItems)[number]['id'];

export default function App() {
  const [view, setView] = useState<View>('terminal'),
    [preference, setTrader] = useState(preferredTrader),
    [identity, setIdentity] = useState<'both' | 'life' | null>(null),
    [fromOpen, setFromOpen] = useState(false),
    [coach, setCoach] = useState(() => guided()),
    [pair, setPair] = useState<Pair>('EUR/USD'),
    [search, setSearch] = useState(''),
    [tab, setTab] = useState<'positions' | 'fills' | 'limits'>('positions'),
    [modal, setModal] = useState<'help' | 'reset' | null>(null),
    [newBaseline, setNewBaseline] = useState<BaselineMode>('historical'),
    [eventFilter, setEventFilter] = useState('all'),
    [tutorial, setTutorial] = useState(false);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const root = document.querySelector<HTMLElement>('.modal-backdrop .modal');
    const focusable = () =>
      Array.from(
        root?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input, select, [tabindex="0"]',
        ) ?? [],
      );
    focusable()[0]?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModal(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusable(),
        first = items[0],
        last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', keydown);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [modal]);
  const {
    snapshot: s,
    home,
    setHome,
    baselineStatus,
    error,
    busy,
    notice,
    act,
    reset,
    save,
    retry,
    clearError,
  } = useSession(pair, setPair);
  useEffect(() => {
    if (!tutorial) window.scrollTo(0, 0);
  }, [view, s?.sessionId]);
  const SimulationPanel = view === 'world' ? WorldPanel : CrisisPanel;
  const q = s?.quotes.find((q) => q.pair === pair);
  const trader = s?.life?.role ?? preference;
  const change = s ? tradingResult(s.account, s.life) : 0;
  const watch = s
    ? search
      ? s.quotes.filter((q) =>
          q.pair
            .toLowerCase()
            .replace('/', '')
            .includes(search.toLowerCase().replace(/[^a-z]/g, '')),
        )
      : watchPairs(s.story ? 'self' : trader, pair).flatMap((p) => {
          const q = s.quotes.find((q) => q.pair === p);
          return q ? [q] : [];
        })
    : [];
  const story = s?.story;
  const anchor = fromOpen ? undefined : s?.quoteAnchor;
  const comparison = anchor
    ? '较' + (s && day(s.minute) !== day(anchor.minute) ? '昨' : '') + clock(anchor.minute)
    : '本局';
  const changeBasis = s?.quoteAnchor ? () => setFromOpen((value) => !value) : undefined;
  const locked = busy || !!(story && story.status !== 'playing');
  const toggleCoach = (value: boolean) => {
    guided(value);
    setCoach(value);
  };
  const start = async (
    config?: StoryConfig,
    key?: string,
    baseline: BaselineMode = 'historical',
    life?: LifeRole,
  ) => {
    const ok = await reset(baseline, key, config, life);
    if (ok) {
      setIdentity(null);
      setTab('positions');
      setView('terminal');
      setSearch('');
      setEventFilter('all');
      setTutorial(false);
      setModal(null);
      window.scrollTo(0, 0);
    }
    return ok;
  };
  const saves = (
    <GameSaves
      busy={busy}
      readOnly={!s}
      save={save}
      error={error}
      load={(key) => start(undefined, key)}
    />
  );
  const menu = async () => {
    if (s?.running && !(await act('control', { running: false }))) return;
    setTutorial(false);
    setModal(null);
    clearError();
    setHome(true);
    window.scrollTo(0, 0);
  };
  const spotlight = (selector: string) => {
    window.requestAnimationFrame(() =>
      window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(selector);
        if (!el) return;
        el.scrollIntoView({
          block: 'center',
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        });
        el.classList.add('guide-point');
        window.setTimeout(() => el.classList.remove('guide-point'), 2500);
      }),
    );
  };
  if (home)
    return (
      <Launch
        busy={busy}
        error={error}
        previous={story}
        active={!!s && !story?.result}
        confirmReplace={
          !!s &&
          (!!story ||
            !!s.life ||
            s.revision !== 0 ||
            s.minute !== 0 ||
            !!s.account.fills.length ||
            !!s.account.limitOrders.length)
        }
        saves={saves}
        play={start}
        resume={() => {
          clearError();
          setHome(false);
        }}
        coach={coach}
        toggle={toggleCoach}
      />
    );
  return (
    <div className={story ? 'app-shell playing-story' : 'app-shell'}>
      <div className="workspace">
        <header className="topbar">
          <button
            className="wordmark"
            aria-label="返回交易终端"
            onClick={() => setView('terminal')}
          >
            <svg width="27" height="27" viewBox="0 0 28 28" aria-hidden="true">
              <path d="M2 4H26L22 9H8V13H18L14 18H8V24H2Z" fill="currentColor" />
              <path d="M13 24L23 12H27L17 24Z" fill="var(--blue)" />
            </svg>
            <span>
              FX <b>BATTLER</b>
            </span>
          </button>
          <nav className="side-navigation" aria-label="主导航">
            {navItems
              .filter((n) => !story || (n.id !== 'world' && n.id !== 'crisis'))
              .map((n) => (
                <button
                  key={n.id}
                  className={view === n.id ? 'active' : ''}
                  aria-current={view === n.id ? 'page' : undefined}
                  aria-label={n.label}
                  onClick={() => {
                    setView(n.id);
                  }}
                >
                  <span>{n.label}</span>
                  <small>
                    {
                      {
                        terminal: '交易',
                        economies: '经济体',
                        world: '国际',
                        crisis: '危机',
                        events: '事件',
                        history: '历史',
                        review: '复盘',
                      }[n.id]
                    }
                  </small>
                </button>
              ))}
          </nav>
          <div className="topbar-right">
            {!story &&
              (s?.life ? (
                <LifeLedger
                  key={s.sessionId}
                  s={s}
                  life={s.life}
                  chart={(p) => {
                    setView('terminal');
                    setPair(p);
                    setSearch('');
                  }}
                  act={act}
                  busy={busy}
                  error={error}
                  clearError={clearError}
                />
              ) : (
                <IdentityButton
                  trader={trader}
                  open={() => {
                    clearError();
                    setIdentity('both');
                  }}
                />
              ))}
            <button
              className="side-help"
              onClick={() => setModal('help')}
              title="玩法说明"
              aria-label="玩法说明"
            >
              <CircleHelp size={17} />
            </button>
            <div className="game-actions">
              {saves}
              <button
                className="new-session"
                onClick={() => {
                  if (story) {
                    void menu();
                    return;
                  }
                  setNewBaseline(baselineStatus?.defaultMode ?? 'historical');
                  setModal('reset');
                }}
                disabled={!s || busy}
              >
                <Plus size={16} /> {story ? '换剧本' : '新的一局'}
              </button>
            </div>
          </div>
        </header>
        <main>
          <h1 className="sr-only">{navItems.find((n) => n.id === view)?.label}</h1>
          {!s ? (
            <section className="panel loading-state">
              <Activity size={30} />
              <h2>{error ? '暂时无法进入市场' : '正在建立模拟世界'}</h2>
              <p>{error || '加载经济体、开局基准与虚拟账户…'}</p>
              {error && (
                <button className="primary-button" onClick={() => void retry()} disabled={busy}>
                  重新连接
                </button>
              )}
              {error && baselineStatus?.referenceAvailable && (
                <button
                  className="text-button"
                  onClick={() => void reset('historical')}
                  disabled={busy}
                >
                  改用历史基准开始
                </button>
              )}
            </section>
          ) : (
            <>
              <div className="session-strip">
                <div className="session-name">
                  <span className="simulation-label">
                    {import.meta.env.MODE === 'offline' ? '离线模拟' : '模拟交易'}
                  </span>
                  <span className="sim-day">
                    <span>第 </span>
                    {String(day(s.minute)).padStart(2, '0')} 天
                  </span>
                  <strong className="mono">{clock(s.minute, true)}</strong>
                  <span className="muted">模拟时间</span>
                </div>
                <div className="playback">
                  <button
                    className="tutorial-link"
                    aria-label="开始新手教程 →"
                    onClick={() => {
                      setView('terminal');
                      setTutorial(true);
                    }}
                  >
                    <span>新手</span>教程
                  </button>
                  <span className="playback-state">{s.running ? '市场运行中' : '市场已暂停'}</span>
                  <button
                    title="推进 1 个游戏小时并暂停"
                    aria-label="推进一小时"
                    disabled={locked}
                    onClick={() => void act('control', { step: 60 })}
                  >
                    <SkipForward size={16} />
                    <span>+1h</span>
                  </button>
                  <select
                    className="speed-select"
                    aria-label="模拟速度"
                    title={`现实 1 秒 = 模拟 ${s.speed} 秒；K 线周期不会改变时间速度`}
                    disabled={locked}
                    value={s.speed}
                    onChange={(event) =>
                      void act('control', { speed: Number(event.target.value) as SimulationSpeed })
                    }
                  >
                    {simulationSpeeds.map((speed) => (
                      <option key={speed} value={speed}>
                        {speed}×
                      </option>
                    ))}
                  </select>
                  <button
                    className="play-button"
                    disabled={locked}
                    onClick={() => void act('control', { running: !s.running })}
                  >
                    {s.running ? <Pause size={14} /> : <Play size={14} />}
                    <span>{s.running ? '暂停' : '开始模拟'}</span>
                  </button>
                </div>
              </div>
              {story && (
                <StoryPlay
                  key={'story-' + s.sessionId}
                  s={s}
                  story={story}
                  terminal={view === 'terminal' && !tutorial}
                  busy={busy}
                  error={error}
                  act={act}
                  home={() => void menu()}
                  again={(config) => void start(config)}
                  coach={coach}
                  toggle={toggleCoach}
                  jump={(task) => {
                    if (task === 'time') {
                      void act('control', { step: 60 });
                      return;
                    }
                    if (task === 'events' || task === 'review') {
                      setEventFilter('all');
                      setView(task);
                      return;
                    }
                    setView('terminal');
                    if (task === 'positions') setTab('positions');
                    spotlight(task === 'order' ? '.order-panel' : '.positions-panel');
                  }}
                />
              )}
              <LearningTour
                snapshot={s}
                pair={pair}
                active={tutorial}
                setActive={setTutorial}
                navigate={setView}
              />
              {s.source.kind === 'reference' && (
                <BaselinePanel source={s.source} status={baselineStatus} />
              )}
              {view === 'world' || view === 'crisis' ? (
                <SimulationPanel
                  key={s.sessionId}
                  snapshot={s}
                  busy={busy}
                  act={act}
                  trade={(p) => {
                    setPair(p);
                    setView('terminal');
                    setSearch('');
                  }}
                />
              ) : (
                (view === 'terminal' || view === 'review') && (
                  <section className="metrics-grid" aria-label="模拟账户">
                    <div className="metric">
                      <span>
                        账户净值 <small>USD</small>
                      </span>
                      <strong>${money(s.account.equity)}</strong>
                    </div>
                    <div className="metric">
                      <span>浮动盈亏</span>
                      <strong
                        className={
                          s.account.unrealized === 0
                            ? ''
                            : s.account.unrealized > 0
                              ? 'positive'
                              : 'negative'
                        }
                      >
                        {signed(s.account.unrealized)}
                      </strong>
                    </div>
                    <div className="metric">
                      <span>可用保证金</span>
                      <strong>${money(s.account.freeMargin)}</strong>
                    </div>
                    <div className="metric">
                      <span>已用保证金</span>
                      <strong>${money(s.account.usedMargin)}</strong>
                    </div>
                    <div className="metric">
                      <span>本局总盈亏</span>
                      <strong className={change === 0 ? '' : change > 0 ? 'positive' : 'negative'}>
                        {signed(change)}
                      </strong>
                    </div>
                    <div className="metric">
                      <span>累计手续费</span>
                      <strong>${money(s.account.feesPaid)}</strong>
                    </div>
                  </section>
                )
              )}
              {view === 'terminal' && q && (
                <>
                  <div className="trading-grid">
                    <section className="panel watchlist">
                      <div className="panel-title">
                        <h2>市场行情</h2>
                        <span className="muted">
                          {s.economies.length} 种货币 · {s.quotes.length / 2} 组
                        </span>
                      </div>
                      <div className="search-field">
                        <Search size={13} />
                        <input
                          aria-label="搜索货币对"
                          placeholder="搜索货币对"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      <div className="watch-label">
                        <span>货币对</span>
                        <span>中间价</span>
                        <span>{comparison}</span>
                      </div>
                      <div className="watch-items">
                        {watch.length ? (
                          watch
                            .map((item) => compareQuote(item, anchor))
                            .map((item) => (
                              <button
                                key={item.pair}
                                className={`watch-item ${pair === item.pair ? 'selected' : ''}`}
                                aria-pressed={pair === item.pair}
                                onClick={() => setPair(item.pair)}
                              >
                                <b>{item.pair}</b>
                                <span>{price(item.mid, item.pair)}</span>
                                <small
                                  className={
                                    Math.abs(item.changePct) < 0.005
                                      ? 'muted'
                                      : item.changePct > 0
                                        ? 'positive'
                                        : 'negative'
                                  }
                                >
                                  {signed(item.changePct)}%
                                </small>
                              </button>
                            ))
                        ) : (
                          <p className="search-empty">没有匹配的货币对</p>
                        )}
                      </div>
                      <div className="watch-footer">
                        <Layers3 size={12} /> 搜索全部货币对及反向报价
                      </div>
                    </section>
                    <MarketChart
                      position={s.account.positions.find((p) => p.pair === pair)}
                      candles={s.candles}
                      quote={compareQuote(q, anchor)}
                      comparison={comparison}
                      changeBasis={changeBasis}
                      pair={pair}
                      loading={s.chartPair !== pair}
                    />
                    <OrderTicket
                      trader={trader}
                      guided={!!(story && coach && !tutorial && story.status === 'playing')}
                      key={s.sessionId + pair}
                      snapshot={s}
                      pair={pair}
                      busy={locked || s.chartPair !== pair}
                      onOrder={async (order) => {
                        const ok = await act(
                          'orders',
                          order,
                          order.limitPrice
                            ? order.pair + ' 限价单已提交，请查看限价挂单'
                            : `${order.pair} ${order.side === 'buy' ? '做多' : '做空'}订单已成交`,
                        );
                        if (ok) {
                          setTab(order.limitPrice ? 'limits' : 'positions');
                          if (
                            story &&
                            coach &&
                            !tutorial &&
                            matchMedia('(max-width: 740px)').matches
                          )
                            spotlight('.story-live');
                        }
                        return ok;
                      }}
                    />
                  </div>
                </>
              )}
              {view === 'economies' && (
                <>
                  <div className="section-intro">
                    <h2>
                      经济体观察 <span>{s.economies.length} 个经济体</span>
                    </h2>
                    <span>
                      <i className="dot" /> 历史基准 · 模拟经济状态
                    </span>
                  </div>
                  <EconomyDashboard snapshot={s} />
                  <div className="info-banner">
                    <InfoSymbol />
                    事件覆盖权重影响被选择的频率，不代表事件发生概率或货币强弱。事件覆盖权重仍为模型假设。
                  </div>
                </>
              )}
              {view === 'events' && (
                <section className="panel archive-panel">
                  <div className="panel-title">
                    <h2>
                      事件时间线 <span className="counter">{s.events.length}</span>
                    </h2>
                    <select
                      aria-label="筛选事件"
                      value={eventFilter}
                      onChange={(e) => setEventFilter(e.target.value)}
                    >
                      <option value="all">全部事件</option>
                      <option value="report">经济报告</option>
                      <option value="surprise">突发事件</option>
                      <option value="policy">央行决议</option>
                    </select>
                  </div>
                  {!story && <CrisisNews snapshot={s} open={() => setView('crisis')} />}
                  {!story && <WorldNews snapshot={s} open={() => setView('world')} />}
                  <EventList
                    events={s.events.filter((e) => eventFilter === 'all' || e.kind === eventFilter)}
                  />
                  <OpeningBriefs briefs={s.openingBriefs} />
                </section>
              )}
              {view === 'history' && <HistoryPanel volatilityModel={s.volatilityModel} />}
              {view === 'review' && story && (
                <StoryReplay
                  key={'replay-' + s.sessionId}
                  story={story}
                  capital={s.account.initialBalance}
                />
              )}
              {view === 'review' && <Review journal={tradeJournal(s.account.fills)} />}
              {(view === 'terminal' || view === 'review') && (
                <section className="panel positions-panel" id="orders">
                  <div className="positions-heading">
                    <div className="position-tabs">
                      <button
                        className={tab === 'positions' ? 'active' : ''}
                        onClick={() => setTab('positions')}
                      >
                        当前持仓 <span>{s.account.positions.length}</span>
                      </button>
                      <button
                        className={tab === 'limits' ? 'active' : ''}
                        onClick={() => setTab('limits')}
                      >
                        限价挂单{' '}
                        <span>
                          {s.account.limitOrders.filter((o) => o.status === 'pending').length}
                        </span>
                      </button>
                      <button
                        className={tab === 'fills' ? 'active' : ''}
                        onClick={() => setTab('fills')}
                      >
                        成交记录 <span>{s.account.fills.length}</span>
                      </button>
                    </div>
                    <span className="muted">
                      保证金水平{' '}
                      <b
                        className={
                          s.account.marginLevel !== null && s.account.marginLevel < 100
                            ? 'negative'
                            : ''
                        }
                      >
                        {s.account.marginLevel === null
                          ? '—'
                          : `${s.account.marginLevel.toFixed(1)}%`}
                      </b>
                    </span>
                  </div>
                  <div className="table-scroll">
                    {tab === 'limits' ? (
                      <LimitOrders account={s.account} busy={locked} act={act} />
                    ) : (
                      <>
                        <table
                          className={tab === 'positions' ? 'open-positions' : 'execution-history'}
                        >
                          <thead>
                            <tr>
                              {(tab === 'positions'
                                ? [
                                    '货币对 / 方向',
                                    '止盈 / 止损',
                                    '数量',
                                    '开仓价格',
                                    '当前价格',
                                    '保证金',
                                    '浮动盈亏',
                                    '操作',
                                  ]
                                : [
                                    '时间',
                                    '货币对',
                                    '类型 / 方向',
                                    '数量',
                                    '成交价格',
                                    '手续费',
                                    '已实现毛盈亏',
                                  ]
                              ).map((t) => (
                                <th key={t}>{t}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {tab === 'positions'
                              ? s.account.positions.map((p) => (
                                  <tr key={p.id}>
                                    <td>
                                      <b>{p.pair}</b>{' '}
                                      <span className={`side-badge ${p.side}`}>
                                        {p.side === 'buy' ? '多' : '空'}
                                      </span>
                                      <EntryNote order={p} />
                                    </td>
                                    <td>
                                      <ProtectionControl
                                        pair={p.pair}
                                        side={p.side}
                                        position={p}
                                        levels={p}
                                        snapshot={s}
                                        units={p.units}
                                        busy={locked}
                                        error={error}
                                        onSave={(levels) =>
                                          act(
                                            `positions/${p.id}/protection`,
                                            levels,
                                            levels.stopLoss === null &&
                                              levels.takeProfit === null &&
                                              !levels.trailingStopPct
                                              ? '止盈止损已取消'
                                              : '止盈止损已更新',
                                          )
                                        }
                                      />
                                    </td>
                                    <td data-label="数量">{p.units.toLocaleString()}</td>
                                    <td data-label="开仓价格">{price(p.entry, p.pair)}</td>
                                    <td data-label="当前价格">{price(p.mark, p.pair)}</td>
                                    <td data-label="保证金">${money(p.margin)}</td>
                                    <td
                                      data-label="浮动盈亏"
                                      className={p.pnl >= 0 ? 'positive' : 'negative'}
                                    >
                                      {signed(p.pnl)}
                                    </td>
                                    <td>
                                      <PartialClose
                                        position={p}
                                        busy={locked}
                                        act={act}
                                        error={error}
                                      />
                                      <button
                                        className="close-position"
                                        disabled={locked}
                                        onClick={() =>
                                          void act(
                                            `positions/${p.id}/close`,
                                            {},
                                            '仓位已平仓，盈亏已结算',
                                          )
                                        }
                                      >
                                        平仓
                                      </button>
                                    </td>
                                  </tr>
                                ))
                              : s.account.fills.map((f) => (
                                  <tr key={f.id}>
                                    <td>
                                      D{day(f.minute)} · {clock(f.minute, true)}
                                    </td>
                                    <td>
                                      <b>{f.pair}</b>
                                      <EntryNote order={f} />
                                    </td>
                                    <td>
                                      {f.storyClose
                                        ? '收盘结算'
                                        : f.remainingUnits
                                          ? '部分平仓'
                                          : f.trigger
                                            ? f.trigger.kind === 'takeProfit'
                                              ? '止盈平仓'
                                              : f.trigger.kind === 'trailingStop'
                                                ? '追踪止损平仓'
                                                : '止损平仓'
                                            : f.action === 'open'
                                              ? f.limitPrice
                                                ? '限价开仓'
                                                : '开仓'
                                              : f.action === 'close'
                                                ? '平仓'
                                                : '强平'}{' '}
                                      · {f.side === 'buy' ? '买入' : '卖出'}
                                      {f.limitPrice !== undefined && (
                                        <small className="trigger-detail">
                                          限价 {f.limitPrice}
                                        </small>
                                      )}
                                      {!!f.remainingUnits && (
                                        <small className="trigger-detail">
                                          剩余 {f.remainingUnits.toLocaleString()} 单位
                                        </small>
                                      )}
                                      {f.trigger && (
                                        <small className="trigger-detail">
                                          设定 {f.trigger.level} · 触发{' '}
                                          {price(f.trigger.mark, f.pair)}
                                        </small>
                                      )}
                                    </td>
                                    <td>{f.units.toLocaleString()}</td>
                                    <td>{price(f.price, f.pair)}</td>
                                    <td>${money(f.fee)}</td>
                                    <td className={f.pnl >= 0 ? 'positive' : 'negative'}>
                                      {f.action === 'open' ? '—' : signed(f.pnl)}
                                    </td>
                                  </tr>
                                ))}
                          </tbody>
                        </table>
                        {(tab === 'positions'
                          ? s.account.positions.length
                          : s.account.fills.length) === 0 && (
                          <div className="empty-positions">
                            <Layers3 size={21} />
                            <span>{tab === 'positions' ? '暂无持仓' : '暂无成交记录'}</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </section>
              )}
              {view === 'terminal' && (
                <div className="intelligence-grid">
                  <section className="panel event-panel">
                    <div className="panel-title">
                      <div className="heading-with-icon">
                        <Radio size={16} />
                        <h2>世界动态</h2>
                        <span className="counter">
                          {s.events.length
                            ? `${s.events.length} 条事件`
                            : `${s.openingBriefs.length} 条背景`}
                        </span>
                      </div>
                      <button className="text-button" onClick={() => setView('events')}>
                        全部事件 <ArrowRight size={13} />
                      </button>
                    </div>
                    {!story && (
                      <div className="next-report">
                        <Clock3 size={14} />
                        <span>下一份经济观察</span>
                        <b>{clock(s.agent.nextReport)}</b>
                        <span className="muted">
                          还有 {Math.ceil(s.agent.nextReport - s.minute)} 分钟
                        </span>
                        <span className="report-label">游戏时间</span>
                      </div>
                    )}
                    {!story && <CrisisNews snapshot={s} open={() => setView('crisis')} />}
                    {!story && <WorldNews snapshot={s} open={() => setView('world')} />}
                    {s.events.length > 0 && <EventList events={s.events} compact />}
                    <OpeningBriefs briefs={s.openingBriefs} compact />
                  </section>
                  {story ? (
                    <StoryLog story={story} />
                  ) : (
                    <section className="panel director-panel">
                      <div className="panel-title">
                        <div className="heading-with-icon">
                          <h2>情景设置</h2>
                        </div>
                        <span className="subtle-badge">
                          {s.agent.mode === 'external' ? '外部 Agent' : '本地情景'}
                        </span>
                      </div>
                      <div className="director-status">
                        <div>
                          <h3>
                            {
                              {
                                observing: '等待下一次经济报告',
                                generating: '正在后台生成',
                                ready: '情景已就绪',
                                published: '新的事件已发布',
                                fallback: '本次使用本地降级',
                                rejected: '情景未被采纳',
                              }[s.agent.phase]
                            }
                          </h3>
                        </div>
                      </div>
                      <p className="director-summary">{s.agent.summary}</p>
                      <AgentPanel agent={s.agent} busy={busy} act={act} />
                      <EventDirector snapshot={s} busy={busy} act={act} />
                      <div className="director-footer">
                        <span>
                          <i className="dot" /> 已发布 {s.agent.accepted} 个事件
                        </span>
                        <button className="text-button" onClick={() => setView('economies')}>
                          经济体观察 <ArrowRight size={12} />
                        </button>
                      </div>
                    </section>
                  )}
                </div>
              )}
              {s.source.kind !== 'reference' && (
                <BaselinePanel source={s.source} status={baselineStatus} />
              )}
              <footer className="page-footer">
                <span>
                  <i className="dot" /> {s.source.label}
                </span>
                <span>
                  虚拟资金 ·{' '}
                  {import.meta.env.MODE === 'offline' ? '刷新前请保存进度' : '非实时行情'} · V 1.1
                </span>
              </footer>
            </>
          )}
        </main>
      </div>
      {(error || notice) && s && (
        <div className={`toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>
          {error ? <Activity size={17} /> : <Check size={17} />}
          <span>{error || notice}</span>
          {error && (
            <button aria-label="关闭提示" onClick={clearError}>
              <X size={15} />
            </button>
          )}
        </div>
      )}
      {identity && (
        <IdentityPicker
          trader={trader}
          busy={busy}
          error={error}
          choose={
            identity === 'both'
              ? (id) => {
                  rememberTrader(id);
                  setTrader(id);
                }
              : undefined
          }
          close={() => setIdentity(null)}
          begin={(role) => start(undefined, undefined, 'historical', role)}
        />
      )}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button className="modal-close" onClick={() => setModal(null)} aria-label="关闭">
              <X size={18} />
            </button>
            <span className="modal-icon">
              {modal === 'reset' ? <RotateCcw size={25} /> : <Globe2 size={25} />}
            </span>
            <h2 id="modal-title">{modal === 'reset' ? '重新开始模拟交易？' : '外汇模拟交易'}</h2>
            {modal === 'reset' ? (
              <>
                <p>
                  自由交易从 $10,000
                  虚拟资金开始。新一局会替换当前账户和交易记录，请先保存需要的进度。
                </p>
                <div className="reset-alternates">
                  <button
                    disabled={busy}
                    onClick={() => {
                      clearError();
                      setModal(null);
                      setIdentity('life');
                    }}
                  >
                    选择生活账户
                  </button>
                  <button disabled={busy} onClick={() => void menu()}>
                    改玩「收盘之前」剧情模式 →
                  </button>
                </div>
                <label className="baseline-choice">
                  开局汇率来源
                  <select
                    aria-label="开局汇率来源"
                    value={newBaseline}
                    onChange={(e) => setNewBaseline(e.target.value as BaselineMode)}
                    disabled={busy}
                  >
                    <option value="historical">30 币种 · 2023 历史基准 + 开局扰动</option>
                    <option value="reference" disabled={!baselineStatus?.referenceAvailable}>
                      Twelve Data · 9 币种参考起点
                      {!baselineStatus?.referenceAvailable ? '（未配置）' : ''}
                    </option>
                  </select>
                </label>
                <p>
                  {newBaseline === 'reference'
                    ? '使用最近完整参考快照，报价时间可能早于今天。更新失败时会标明缓存来源；没有合格快照时保留当前游戏。'
                    : '使用带来源的 2023 年历史统计，加入相关小幅扰动。无需 API，不是今日市价。'}
                </p>
                {error && (
                  <p className="baseline-warning" role="alert">
                    {error}
                  </p>
                )}
                <div className="modal-actions">
                  <button onClick={() => setModal(null)}>继续当前游戏</button>
                  <button
                    className="primary-button"
                    onClick={() => {
                      void start(undefined, undefined, newBaseline);
                    }}
                    disabled={busy}
                  >
                    开启新的一局
                  </button>
                </div>
              </>
            ) : (
              <>
                <p>
                  观察经济报告与预期差，选择货币对交易。当前
                  {s?.source.kind === 'reference'
                    ? '以 Twelve Data 的参考汇率开局，之后独立模拟。可在「开局基准」查看原始报价时间。'
                    : '以 2023 年历史基准加受约束的扰动开局，不是当天真实汇率。'}
                </p>
                <ul>
                  {!story && (
                    <li>
                      {s?.life
                        ? '生活账本按模拟时间收支。暂停时可在两个账户之间换汇转账，净入金不计交易盈亏。点「新的一局」可以回到自由交易。'
                        : '在「我的身份」里可以只换自选排序和交易笔记署名，也可以另开生活账户，体验角色的日常收支。'}
                    </li>
                  )}
                  <li>
                    默认 1×：现实 1 秒等于游戏 1 秒。可以选择 5×、15×、60×、300×
                    加速，暂停期间不推进时间。
                  </li>
                  <li>
                    K 线的「5 分钟」表示一根蜡烛覆盖 5
                    个游戏分钟，与运行速度分开设置；当前蜡烛会逐秒更新。
                  </li>
                  <li>
                    {story
                      ? '11:00 和 13:00 处理来电。15:00 收盘后自动结算。'
                      : '每 3 个游戏小时有一份经济报告，期间可能出现突发事件。'}
                  </li>
                  <li>做多按买价开仓、卖价平仓；做空相反。成交另有滑点和手续费。</li>
                  <li>
                    限价买入看 ASK，卖出看
                    BID。挂单不冻结保证金，到价后重新检查资金和保护价。部分平仓按数量释放保证金。
                  </li>
                  <li>
                    追踪止损按最有利平仓价的百分比移动，与固定止损同时使用时以更紧的一条为准。
                  </li>
                  <li>保证金水平低于 50% 时会自动强平，极端行情可能出现负余额。</li>
                  <li>
                    开仓或持仓时可设止盈止损。多仓看 BID，空仓看
                    ASK，触发后按市价整笔平仓，成交价可能偏离设定价。
                  </li>
                </ul>
                <div className="modal-disclosure">
                  {story
                    ? '剧情模式采用固定局号和本地事件。'
                    : s?.agent.mode === 'external'
                      ? '外部 Agent 已启用，事件后台生成并校验，异常时可降级为本地情景。'
                      : '当前使用本地导演。外部 Agent 代码已接通，配置后可在「情景设置」切换。'}
                  图表为合成行情，内部经济是基于历史统计的模型推演。
                  {import.meta.env.MODE === 'offline'
                    ? '离线版请先手动保存，刷新后可在本浏览器读档。'
                    : '可手动存档，重启后从同一浏览器读档。'}
                </div>
                <button className="primary-button" onClick={() => setModal(null)}>
                  进入我的市场 <ArrowRight size={16} />
                </button>
                <button
                  className="text-button"
                  onClick={() => {
                    setModal(null);
                    setTutorial(true);
                  }}
                >
                  从新手教程开始 →
                </button>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function InfoSymbol() {
  return <ShieldCheck size={16} />;
}
