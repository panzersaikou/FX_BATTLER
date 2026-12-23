import { useState, useRef } from 'react';
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Clock3,
  Landmark,
  LifeBuoy,
  ShieldAlert,
  Siren,
  SkipForward,
  TrendingDown,
} from 'lucide-react';
import {
  crisisKinds,
  crisisLabels,
  crisisThreshold,
  interventionCost,
  loanDebt,
  loanReserves,
  maxCrises,
  ongoingCrisis,
  rescuePartner,
  type CrisisKind,
  type CrisisEpisode,
  type Currency,
  type Pair,
  type Snapshot,
  type RiskReading,
} from '@fx/contracts';
import { clock, day, price, signed } from '../lib/format';
import './crisis.css';

type Act = (path: string, body: unknown, message?: string) => Promise<boolean>;
const when = (minute: number) => '第 ' + day(minute) + ' 天 ' + clock(minute);
const title = (episode: CrisisEpisode) => episode.currency + ' · ' + crisisLabels[episode.kind];
const statuses = {
  queued: '待生效',
  active: '危机中',
  recovering: '修复中',
  resolved: '已解除',
  cancelled: '已撤回',
};
const captions = {
  bank: '存款外流，银行收紧信贷',
  debt: '再融资受阻，政府借款成本上升',
  fx: '资本外逃，本币承压，外储下降',
};
const actions = { bank: '紧急流动性支持', debt: '紧急购债', fx: '回购本币' };
const icons = { bank: Building2, debt: Landmark, fx: TrendingDown };
const color = (n: number) =>
  n >= crisisThreshold ? 'var(--red)' : n >= 50 ? 'var(--amber)' : 'var(--blue)';
const rank = (r: RiskReading) => r.scores[r.highest];
const riskRanking = (s: Snapshot) => [...s.financial.readings].sort((a, b) => rank(b) - rank(a));
const latest = (s: Snapshot) => s.financial.episodes.find(ongoingCrisis) ?? s.financial.episodes[0];

export function CrisisNews({ snapshot: s, open }: { snapshot: Snapshot; open: () => void }) {
  const c = s.financial.episodes.find(ongoingCrisis);
  const highest = riskRanking(s)[0];
  if (!c && rank(highest) < crisisThreshold) return null;
  return (
    <button className="crisis-news" onClick={open}>
      <Siren size={15} />
      <span>
        {c
          ? title(c) + ' · ' + c.timeline.at(-1)!.title
          : highest.currency + ' · ' + crisisLabels[highest.highest] + '风险预警'}
      </span>
      <ArrowRight size={14} />
    </button>
  );
}

function RiskDial({ value }: { value: number }) {
  const angle = (n: number) => ((150 + 2.4 * n) * Math.PI) / 180;
  const point = (n: number, r: number) => [
    98 + r * Math.cos(angle(n)),
    94 + r * Math.sin(angle(n)),
  ];
  return (
    <svg
      viewBox="0 0 196 154"
      className="crisis-dial"
      role="img"
      aria-label={'最高风险 ' + value + ' 分'}
    >
      {Array.from({ length: 51 }, (_, i) => {
        const n = i * 2,
          [x1, y1] = point(n, i % 5 === 0 ? 60 : 67),
          [x2, y2] = point(n, 78);
        return (
          <line
            key={n}
            x1={x1}
            x2={x2}
            y1={y1}
            y2={y2}
            stroke={color(n)}
            strokeWidth="3"
            opacity={n <= value ? 1 : 0.24}
          />
        );
      })}
      <circle cx={point(value, 84)[0]} cy={point(value, 84)[1]} r="4" fill={color(value)} />
      <text x="98" y="97" textAnchor="middle" fill={color(value)} fontSize="44" fontWeight="500">
        {value}
      </text>
      <text x="98" y="118" textAnchor="middle" fill="var(--secondary)" fontSize="12">
        基础风险
      </text>
      <text x="34" y="149" textAnchor="middle" fill="var(--muted)" fontSize="11">
        0
      </text>
      <text x="163" y="149" textAnchor="middle" fill="var(--muted)" fontSize="11">
        100
      </text>
    </svg>
  );
}
function RiskHistory({ r }: { r: RiskReading }) {
  if (r.history.length < 2) return null;
  const points = r.history.map((p, i) => [
    4 + (i * 462) / (r.history.length - 1),
    83 - 0.76 * p.pressure,
  ]);
  const intensity = r.history
    .map((p, i) => points[i][0] + ',' + (83 - 0.76 * p.intensity))
    .join(' ');
  const showIntensity = r.history.some((p) => p.intensity > 0);
  const line = points.map((p) => p.join(',')).join(' ');
  const end = points.at(-1)!;
  return (
    <div className="crisis-history">
      <div>
        <span>
          基础风险 {showIntensity && <b className="accent">　┄ 危机强度</b>} · 最近{' '}
          {r.history.length - 1} 小时
        </span>
        <span>预警线 {crisisThreshold}</span>
      </div>
      <svg
        viewBox="0 0 470 88"
        role="img"
        aria-label={r.currency + ' 风险变化曲线'}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="crisis-ink" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color(rank(r))} stopOpacity=".26" />
            <stop offset="1" stopColor={color(rank(r))} stopOpacity=".01" />
          </linearGradient>
        </defs>
        <line x1="0" x2="470" y1="26" y2="26" stroke="#98564c" strokeDasharray="5 5" />
        <polygon points={'4,85 ' + line + ' 466,85'} fill="url(#crisis-ink)" />
        <polyline
          points={line}
          fill="none"
          stroke={color(rank(r))}
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
        {showIntensity && (
          <polyline
            points={intensity}
            fill="none"
            stroke="var(--amber)"
            strokeDasharray="5 3"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <circle cx={end[0]} cy={end[1]} r="3" fill={color(rank(r))} />
      </svg>
      <div>
        <span>{clock(r.history[0].minute)}</span>
        <span>{clock(r.history.at(-1)!.minute)}</span>
      </div>
    </div>
  );
}
function Scenario({
  currency,
  s,
  act,
  busy,
  onSchedule,
}: {
  currency: Currency;
  s: Snapshot;
  act: Act;
  busy: boolean;
  onSchedule: (id: string) => void;
}) {
  const [kind, setKind] = useState<CrisisKind>('bank');
  const full = s.financial.episodes.filter(ongoingCrisis).length >= maxCrises;
  return (
    <div className="crisis-controls">
      <div className="panel-title">
        <h2>危机推演</h2>
        <span className="subtle-badge">手动情景</span>
      </div>
      {crisisKinds.map((k) => {
        const Icon = icons[k];
        return (
          <button
            key={k}
            className="crisis-choice"
            aria-label={crisisLabels[k]}
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
          >
            <Icon size={19} />
            <span>
              {crisisLabels[k]}
              <small>{captions[k]}</small>
            </span>
            <i />
          </button>
        );
      })}
      <p>
        {full
          ? '已达到三场危机的上限。请等待一场危机结束。'
          : when((Math.floor(s.minute / 60) + 1) * 60) + ' 触发。持仓可能因跳价而止损或强平。'}
      </p>
      <button
        className="primary-button"
        disabled={busy || full}
        onClick={async () => {
          const requestId = crypto.randomUUID();
          if (await act('crisis', { type: 'schedule', requestId, currency, kind }))
            onSchedule(requestId);
        }}
      >
        安排{crisisLabels[kind]} <ArrowRight size={15} />
      </button>
    </div>
  );
}
function Response({
  s,
  c,
  busy,
  act,
  reset,
}: {
  s: Snapshot;
  c: CrisisEpisode;
  busy: boolean;
  act: Act;
  reset: () => void;
}) {
  const { financial: f } = s;
  const d = s.economies.find((e) => e.currency === c.currency)!.domestic;
  const lender = rescuePartner(f, s.economies, s.affairs.relations, c.currency);
  const loan = f.loans.find((l) => l.episode === c.id);
  const used = f.loans.some((l) => l.borrower === c.currency || l.lender === c.currency);
  const canIntervene = c.interventionAt === null && d.reserveBuffer >= 25 + interventionCost;
  const canBorrow =
    !used &&
    !c.aidFrom &&
    !!lender &&
    d.governmentDebtGDP + loanDebt <= 350 &&
    d.reserveBuffer + loanReserves <= 140;
  const respond = (action: 'central' | 'aid') =>
    void act('crisis', { type: 'respond', requestId: crypto.randomUUID(), action, id: c.id });
  return (
    <div className="crisis-controls">
      <div className="panel-title">
        <h2>{title(c)}</h2>
        <span className="crisis-tag">{statuses[c.status]}</span>
      </div>
      {c.status === 'queued' ? (
        <div className="crisis-pending">
          <Clock3 size={28} />
          <strong>{when(c.startsAt)} 触发</strong>
          <p>{captions[c.kind]}。可在生效前撤回，触发后可选择央行干预或国际救助。</p>
          <button
            className="text-button"
            disabled={busy}
            onClick={() =>
              void act('crisis', { type: 'cancel', id: c.id, requestId: crypto.randomUUID() })
            }
          >
            撤回危机排期
          </button>
        </div>
      ) : (
        <>
          {c.status !== 'cancelled' && (
            <div className="crisis-intensity">
              当前危机强度 <strong>{c.pressure}</strong> / 100 <span>峰值 {c.peak}</span>
            </div>
          )}
          {c.status === 'active' ? (
            <>
              <button
                aria-label="央行紧急干预"
                className="crisis-choice"
                disabled={!canIntervene || busy || !!c.pending}
                onClick={() => respond('central')}
              >
                <Landmark size={19} />
                <span>
                  央行紧急干预
                  <small>
                    {c.interventionAt !== null
                      ? '本轮已执行'
                      : canIntervene
                        ? actions[c.kind] + ' · 外储 −10，强度最多 −26'
                        : '外储不足 35 点'}
                  </small>
                </span>
              </button>
              <button
                aria-label="申请国际救助"
                className="crisis-choice"
                disabled={!canBorrow || busy || !!c.pending}
                onClick={() => respond('aid')}
              >
                <LifeBuoy size={19} />
                <span>
                  申请国际救助
                  <small>
                    {c.aidFrom
                      ? '已获 ' + c.aidFrom + ' 支持'
                      : used
                        ? '有贷款尚未结清'
                        : !lender
                          ? '暂无合格伙伴'
                          : canBorrow
                            ? '预计由 ' + lender + ' 出资 · 外储 +8，强度最多 −24'
                            : '超出外储或债务上限'}
                  </small>
                </span>
              </button>
              <p>
                {c.pending ? (
                  <b className="accent">
                    {c.pending === 'aid' ? '救助申请' : '央行干预'}将在下个整点复核执行。
                  </b>
                ) : (
                  '操作在下个整点执行。央行在爆发 2 小时后自动评估，4 小时后强度仍达 40 则评估国际救助。'
                )}
              </p>
              {canBorrow && (
                <p>救助会使债务占 GDP 比例增加 1.5 个百分点，24 小时后还款，期间压缩支出。</p>
              )}
            </>
          ) : (
            <p>
              {c.status === 'recovering'
                ? '危机强度已降至 30 点以内，每小时继续下降 15 点。'
                : c.timeline.at(-1)!.detail}
            </p>
          )}
        </>
      )}
      {loan && (
        <div className="crisis-loan">
          <Banknote size={16} /> {loan.lender} 出资 · {when(loan.dueAt)} 还款
        </div>
      )}
      {ongoingCrisis(c) ? (
        <button
          className="primary-button"
          disabled={busy}
          onClick={() => void act('control', { step: 60 })}
        >
          <SkipForward size={15} />
          推进危机 1 小时并暂停
        </button>
      ) : (
        <button className="primary-button" onClick={reset}>
          返回危机推演 <ArrowRight size={15} />
        </button>
      )}
    </div>
  );
}

export function CrisisPanel({
  snapshot: s,
  busy,
  act,
  trade,
}: {
  snapshot: Snapshot;
  busy: boolean;
  act: Act;
  trade: (p: Pair) => void;
}) {
  const f = s.financial,
    active = f.episodes.filter(ongoingCrisis);
  const sorted = riskRanking(s);
  const root = useRef<HTMLDivElement>(null);
  const first = latest(s);
  const [currency, setCurrency] = useState<Currency>(first?.currency ?? sorted[0].currency);
  const [id, setId] = useState<string | undefined>(first?.id);
  const current =
    f.episodes.find((c) => c.id === id && c.currency === currency) ??
    active.find((c) => c.currency === currency);
  const e = s.economies.find((e) => e.currency === currency)!;
  const r = sorted.find((r) => r.currency === currency)!;
  const pick = (code: Currency, episode?: string) => {
    setCurrency(code);
    setId(episode);
    root.current?.scrollIntoView({ block: 'start' });
  };
  const pair: Pair =
    currency === 'USD'
      ? ((s.economies.find((e) => e.currency !== 'USD')!.currency + '/USD') as Pair)
      : ((currency + '/USD') as Pair);
  const quote = s.quotes.find((q) => q.pair === pair)!;
  const exposed = s.tradeLinks
    .filter((l) => l.partner === currency)
    .map((l) => ({ code: l.importer, weight: l.weight }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 5);
  const incoming = f.effects[currency]?.spillover ?? 0;
  const spill = (code: Currency) => f.effects[code]?.sources[currency] ?? 0;
  const cooldown = f.cooldowns[currency] ?? 0;
  return (
    <div className="crisis-view" ref={root}>
      <div className="crisis-status">
        <span>
          <i className="dot" />
          {s.economies.length} 个经济体　{active.length} 场推演中　{f.loans.length} 笔救助贷款
        </span>
        {active.map((c) => (
          <button key={c.id} onClick={() => pick(c.currency, c.id)}>
            {title(c)} · {statuses[c.status]}
          </button>
        ))}
      </div>
      <div className="crisis-grid">
        <section className="panel crisis-overview" aria-label="金融风险监测">
          <div className="panel-title">
            <select
              aria-label="风险监测经济体"
              value={currency}
              disabled={busy}
              onChange={(ev) => pick(ev.target.value as Currency)}
            >
              {s.economies.map((item) => (
                <option key={item.currency} value={item.currency}>
                  {item.name} · {item.currency}
                </option>
              ))}
            </select>
            <button
              className="text-button"
              aria-label={'交易 ' + pair}
              disabled={busy}
              onClick={() => trade(pair)}
            >
              {pair} {price(quote.mid, pair)}
              <ArrowUpRight size={14} />
            </button>
          </div>
          <div className="crisis-visual">
            <RiskDial value={rank(r)} />
            <div className="risk-bars">
              {crisisKinds.map((k) => (
                <div key={k}>
                  <div>
                    {crisisLabels[k]}
                    <b style={{ color: color(r.scores[k]) }}>{r.scores[k]}</b>
                  </div>
                  <div className="risk-track">
                    <span style={{ width: r.scores[k] + '%', background: color(r.scores[k]) }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="crisis-stats">
            <div>
              银行压力<b>{e.domestic.bankStress.toFixed(1)}</b>
            </div>
            <div>
              政府债务 / GDP<b>{e.domestic.governmentDebtGDP.toFixed(1)}%</b>
            </div>
            <div>
              外储缓冲<b>{e.domestic.reserveBuffer.toFixed(1)}</b>
            </div>
            <div>
              资金流向<b>{signed(e.macro.capitalFlowIndex, 3)}</b>
            </div>
          </div>
          <RiskHistory r={r} />
          <p className="risk-note">
            <ShieldAlert size={16} />
            <span>
              {cooldown > s.minute
                ? '自动触发暂停至 ' + when(cooldown) + '。'
                : cooldown
                  ? '需等风险回落至 65 分以下，才会重新监测下一次自动触发。'
                  : r.alerts === 1
                    ? '已达预警线，下一次整点复核。'
                    : '每个整点评估。同一主导风险连续两次达到 75 分，可自动触发危机。'}
              {incoming > 0 ? ' 当前受外部冲击 +' + incoming.toFixed(1) + ' 分。' : ''}
              {currency === 'DKK' && s.economies.some((e) => e.currency === 'EUR')
                ? ' 丹麦克朗相对欧元的波动受联系汇率限制。'
                : ''}{' '}
              风险分数不代表概率。
            </span>
          </p>
        </section>
        <section className="panel" aria-label="危机决策">
          {current ? (
            <Response s={s} c={current} act={act} busy={busy} reset={() => setId(undefined)} />
          ) : (
            <Scenario currency={currency} s={s} act={act} busy={busy} onSchedule={setId} />
          )}
        </section>
        <section className="panel crisis-log" aria-label="危机记录">
          <div className="panel-title">
            <div className="heading-with-icon">
              <Activity size={16} />
              <h2>危机记录</h2>
            </div>
            {f.episodes.length > 0 && (
              <select
                aria-label="查看危机记录"
                value={current?.id ?? ''}
                onChange={(ev) => {
                  const selected = f.episodes.find((item) => item.id === ev.target.value);
                  if (selected) pick(selected.currency, selected.id);
                }}
              >
                <option disabled value="">
                  选择记录
                </option>
                {f.episodes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {when(c.startsAt)} · {title(c)} · {statuses[c.status]}
                  </option>
                ))}
              </select>
            )}
          </div>
          {current ? (
            <ol>
              {current.timeline.map((t, i) => (
                <li key={i}>
                  <b>
                    <time>{when(t.minute)}</time>
                    {t.title}
                  </b>
                  <p>{t.detail}</p>
                </li>
              ))}
            </ol>
          ) : (
            <p>
              选择危机情景，再推进 1 小时。这里会按时间记录危机爆发、跨国影响、干预和贷款偿还。
              {!f.episodes.length ? '' : '也可以从上方查看历史记录。'}
            </p>
          )}
        </section>
        <section className="panel crisis-partners" aria-label="风险传导">
          <div className="panel-title">
            <h2>风险传导</h2>
            <span>风险增量与进口依赖度 · 前 5 名</span>
          </div>
          {exposed.length ? (
            <>
              {exposed.map((x) => (
                <button key={x.code} onClick={() => pick(x.code)}>
                  <b>{x.code}</b>
                  <small>{spill(x.code) > 0 ? '+' + spill(x.code).toFixed(1) + ' 分' : ''}</small>
                  <span>
                    <i style={{ width: x.weight * 100 + '%' }} />
                  </span>
                  {(x.weight * 100).toFixed(1)}% <ArrowRight size={13} />
                </button>
              ))}
              <p>危机爆发一小时后，越依赖 {currency} 供货的进口方承受的冲击越大。</p>
            </>
          ) : (
            <p>当前贸易网络中，没有其他经济体将 {currency} 列为主要供应方。</p>
          )}
        </section>
      </div>
      <section className="panel global-risk" aria-label="全球风险排序">
        <div className="panel-title">
          <h2>全球风险排序</h2>
          <span>按最高风险降序 · 点击查看</span>
        </div>
        <div>
          {sorted.map((item) => (
            <button
              key={item.currency}
              aria-pressed={item.currency === currency}
              onClick={() => pick(item.currency)}
            >
              <span>
                {item.currency}
                <b style={{ color: color(rank(item)) }}>{rank(item)}</b>
              </span>
              <small>
                {active.some((c) => c.currency === item.currency) ? (
                  <b className="accent">推演中</b>
                ) : (
                  crisisLabels[item.highest]
                )}
              </small>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
