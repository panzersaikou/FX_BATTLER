import { newId } from '../lib/id';
import { useState, useRef } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Clock3,
  Handshake,
  Landmark,
  Network,
  ShieldOff,
  SkipForward,
  Waypoints,
} from 'lucide-react';
import {
  measureLabels,
  pendingMeasure,
  policyLabels,
  relationKey,
  tradeConflict,
  tradeTerms,
  type Currency,
  type Pair,
  type Snapshot,
  type TradeMeasure,
  type TradePlan,
} from '@fx/contracts';
import { clock, day, price, signed } from '../lib/format';
import { lazy, Suspense } from 'react';
import './world.css';
const TradeMap = lazy(async () => ({ default: (await import('./TradeMap')).TradeMap }));

type Act = (path: string, body: unknown, message?: string) => Promise<boolean>;
type Route = Pick<TradePlan, 'importer' | 'partner'>;
const when = (minute: number) => '第 ' + day(minute) + ' 天 ' + clock(minute);
const tone = (score: number) => (score < 40 ? 'negative' : score >= 60 ? 'positive' : 'accent');
const relation = (score: number) => (score < 40 ? '紧张' : score >= 60 ? '友好' : '中性');
const statusLabels = { queued: '待生效', active: '执行中', expired: '已到期', cancelled: '已撤回' };
const summary = (m: TradeMeasure) =>
  m.importer + ' → ' + m.partner + ' · ' + measureLabels[m.action];

const featured = (measures: TradeMeasure[]) => measures.find(pendingMeasure) ?? measures[0];
export function WorldNews({ snapshot: s, open }: { snapshot: Snapshot; open: () => void }) {
  const m = featured(s.affairs.measures);
  return (
    <button className="world-news" onClick={open}>
      <Network size={15} />
      <span>
        {m ? summary(m) + ' · ' + m.timeline.at(-1)!.title : '国际局势 · 推演制裁与贸易协定'}
      </span>
      <ArrowRight size={14} />
    </button>
  );
}

function Policy({ snapshot: s, code }: { snapshot: Snapshot; code: Currency }) {
  const p = s.affairs.policies.find((p) => p.currency === code)!;
  const economic = s.economies.find((e) => e.currency === code)!;
  const effect = s.affairs.effects[code];
  return (
    <article className="state-policy">
      <h3>
        {economic.name} <small>{code}</small>
        <span>{policyLabels[p.stance]}</span>
      </h3>
      <p>{p.reason}</p>
      <div>
        增长目标 <b>{signed(p.growth)}</b>　通胀 <b>{signed(p.inflation)}</b>　预算{' '}
        <b>{signed(p.fiscal)}</b>
      </div>
      {effect && (
        <div className="trade-effect">
          贸易影响 · 成本 {signed(effect.costPct)}%　外需 {signed(effect.demand)}　风险溢价{' '}
          {signed(effect.risk)}
          {effect.fiscal ? '　预算 ' + signed(effect.fiscal) : ''}
        </div>
      )}
    </article>
  );
}
function Timeline({ m, busy, act }: { m: TradeMeasure; busy: boolean; act: Act }) {
  const age = m.timeline.length;
  return (
    <div className="trade-timeline">
      <div className="measure-heading">
        <strong>{summary(m)}</strong>
        <span>
          {m.intensity}% · {statusLabels[m.status]}
        </span>
      </div>
      <ol>
        {m.timeline.map((t, i) => (
          <li key={i}>
            <b>
              <time>
                {day(t.minute) !== day(m.timeline[0].minute) ? when(t.minute) : clock(t.minute)}
              </time>
              {t.title}
            </b>
            <p>{t.detail}</p>
          </li>
        ))}
      </ol>
      {pendingMeasure(m) && (
        <div className="measure-next">
          <Clock3 size={14} />
          {m.status === 'queued'
            ? when(m.startsAt) + ' 生效'
            : age === 2
              ? when(m.startsAt + 60) + ' 评估订单转移'
              : age === 3
                ? when(m.startsAt + 120) + ' 出口方回应'
                : when(m.expiresAt) + ' 到期'}
          {m.status === 'queued' && (
            <button
              className="text-button"
              disabled={busy}
              onClick={() => void act('trade', { type: 'cancel', id: m.id })}
            >
              撤回排期
            </button>
          )}
        </div>
      )}
      {pendingMeasure(m) && (
        <button
          className="advance-trade"
          disabled={busy}
          onClick={() => void act('control', { step: 60 })}
        >
          <SkipForward size={15} />
          推进 1 小时并暂停
        </button>
      )}
    </div>
  );
}
function Scenario({
  route,
  weight,
  busy,
  act,
  minute,
  afterSchedule,
  score,
}: {
  route: Route;
  weight: number;
  score: number;
  busy: boolean;
  act: Act;
  minute: number;
  afterSchedule: (id: string) => void;
}) {
  const [action, setAction] = useState<TradePlan['action']>('sanction');
  const [intensity, setIntensity] = useState<TradePlan['intensity']>(25);
  const changes = tradeTerms(weight, action, intensity);
  return (
    <form
      className="trade-form"
      onSubmit={async (e) => {
        e.preventDefault();
        const requestId = newId();
        if (await act('trade', { type: 'schedule', requestId, ...route, action, intensity }))
          afterSchedule(requestId);
      }}
    >
      <div className="trade-form-label">措施类型</div>
      <div className="trade-toggle trade-type">
        <button
          type="button"
          aria-pressed={action === 'sanction'}
          onClick={() => setAction('sanction')}
        >
          <ShieldOff size={15} />
          贸易制裁
        </button>
        <button type="button" aria-pressed={action === 'pact'} onClick={() => setAction('pact')}>
          <Handshake size={16} />
          贸易协定
        </button>
      </div>
      <div className="trade-form-label">涉及该路线的订单比例</div>
      <div className="trade-toggle">
        {([25, 50] as const).map((n) => (
          <button
            type="button"
            key={n}
            aria-pressed={intensity === n}
            onClick={() => setIntensity(n)}
          >
            {n}%
          </button>
        ))}
      </div>
      <div className="trade-preview">
        <div>
          {route.importer} 进口成本目标 <b>{signed(changes.costPct)}%</b>
        </div>
        <div>
          {route.partner} 外需指数 <b>{signed(changes.demand)}</b>
        </div>
        <div>
          双边关系{' '}
          <b className={action === 'sanction' ? 'negative' : 'positive'}>
            {score} → {Math.min(100, Math.max(0, score + changes.relation))}
          </b>
        </div>
      </div>
      <p>以上为生效时的模型调整值。转单和回应可能改变影响，汇率由市场决定。</p>
      <button className="primary-button" disabled={busy}>
        安排{measureLabels[action]} <ArrowRight size={15} />
      </button>
      <small>{when((Math.floor(minute / 60) + 1) * 60)} 生效 · 持续 6 小时</small>
    </form>
  );
}

export function WorldPanel({
  snapshot: s,
  busy,
  act,
  trade,
}: {
  snapshot: Snapshot;
  busy: boolean;
  act: Act;
  trade: (pair: Pair) => void;
}) {
  const { measures, relations, nextReview } = s.affairs;
  const top = useRef<HTMLDivElement>(null);
  const first =
    featured(measures) ?? s.tradeLinks.find((l) => l.importer === 'EUR') ?? s.tradeLinks[0];
  const [route, setRoute] = useState<Route>({ importer: first.importer, partner: first.partner });
  const [history, setHistory] = useState<string | undefined>(featured(measures)?.id);
  const { importer, partner } = route;
  const pair: Pair = (importer + '/' + partner) as Pair;
  const quote = s.quotes.find((q) => q.pair === pair)!;
  const links = s.tradeLinks.filter((l) => l.importer === importer);
  const link = links.find((l) => l.partner === partner);
  const score = relations[relationKey(importer, partner)];
  const conflict = tradeConflict(measures, importer, partner);
  const selected =
    measures.find((m) => m.id === history && m.importer === importer && m.partner === partner) ??
    (conflict?.importer === importer && conflict.partner === partner ? conflict : undefined);
  const pick = (a: Currency, b: Currency, id?: string, scroll = false) => {
    setRoute({ importer: a, partner: b });
    setHistory(id);
    if (scroll) top.current?.scrollIntoView({ block: 'start' });
  };
  const selectMeasure = (m: TradeMeasure) => pick(m.importer, m.partner, m.id, true);
  const others = s.economies.filter((e) => e.currency !== importer);
  const option = (c: Currency) => {
    const e = s.economies.find((e) => e.currency === c)!;
    return (
      <option key={c} value={c}>
        {e.name} · {c}
      </option>
    );
  };
  return (
    <div className="world-view" ref={top}>
      <div className="world-status">
        <span>
          <i className="dot" /> {s.economies.length} 个经济体　{Object.keys(relations).length}{' '}
          组双边关系
        </span>
        <span>
          <Clock3 size={14} />
          下次政策评估　{when(nextReview)}
        </span>
      </div>
      <div className="world-grid">
        <section className="panel route-panel" aria-label="双边关系">
          <div className="route-options">
            <label>
              发起方 · 进口方
              <select
                aria-label="发起方"
                value={importer}
                onChange={(e) => {
                  const code = e.target.value as Currency;
                  pick(code, s.tradeLinks.find((l) => l.importer === code)!.partner);
                }}
              >
                {s.economies.map((e) => option(e.currency))}
              </select>
            </label>
            <ArrowRight size={18} />
            <label>
              对象 · 供应方
              <select
                aria-label="关系对象"
                value={partner}
                onChange={(e) => pick(importer, e.target.value as Currency)}
              >
                <optgroup label="主要供应方">{links.map((l) => option(l.partner))}</optgroup>
                <optgroup label="其他经济体">
                  {others
                    .filter((e) => !links.some((l) => l.partner === e.currency))
                    .map((e) => option(e.currency))}
                </optgroup>
              </select>
            </label>
          </div>
          <div className="route-map">
            <Suspense fallback={<p className="muted">正在载入地图…</p>}>
              <TradeMap importer={importer} partner={partner} links={links} measure={selected} />
            </Suspense>
          </div>
          <div className="route-metrics">
            <div>
              双边关系
              <strong className={tone(score)}>
                {score} <small>/ 100　{relation(score)}</small>
              </strong>
            </div>
            <div>
              进口篮子权重<strong>{link ? (link.weight * 100).toFixed(1) + '%' : '未建模'}</strong>
            </div>
            <button disabled={busy} aria-label={'交易 ' + pair} onClick={() => trade(pair)}>
              {pair} <ArrowUpRight size={13} />
              <strong>{price(quote.mid, pair)}</strong>
            </button>
          </div>
        </section>
        <section className="panel trade-control" aria-label="贸易推演">
          <div className="panel-title">
            <div className="heading-with-icon">
              <Waypoints size={17} />
              <h2>{selected ? '跨国传导' : '贸易推演'}</h2>
            </div>
            {selected && !pendingMeasure(selected) ? (
              <button className="text-button" onClick={() => setHistory(undefined)}>
                返回推演 <ArrowRight size={14} />
              </button>
            ) : (
              <span className="subtle-badge">
                {selected?.origin === 'auto' ? '政府决策' : '手动情景'}
              </span>
            )}
          </div>
          {selected ? (
            <Timeline m={selected} busy={busy} act={act} />
          ) : !link ? (
            <p className="trade-unavailable">
              这组经济体没有直接进口路线，可查看关系和政策。选择「主要供应方」即可推演贸易措施。
            </p>
          ) : conflict ? (
            <div className="trade-unavailable">
              发起方或这条双边路线已有措施，结束后可以重新安排。
              <button className="text-button" onClick={() => selectMeasure(conflict)}>
                查看{summary(conflict)} <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <Scenario
              route={route}
              weight={link.weight}
              busy={busy}
              act={act}
              minute={s.minute}
              afterSchedule={setHistory}
              score={score}
            />
          )}
        </section>
        <section className="panel policy-panel" aria-label="政府政策">
          <div className="panel-title">
            <div className="heading-with-icon">
              <Landmark size={16} />
              <h2>政府政策</h2>
            </div>
            <span>每 6 小时评估</span>
          </div>
          <div className="policy-grid">
            {[importer, partner, ...(selected?.alternative ? [selected.alternative] : [])].map(
              (code) => (
                <Policy key={code} snapshot={s} code={code} />
              ),
            )}
          </div>
          <p>
            增长、通胀、预算余额占 GDP
            比例和风险溢价均显示目标调整值，单位为百分点。贸易影响汇总当前全部生效措施。
          </p>
        </section>
        <section className="panel measure-log" aria-label="外交记录">
          <div className="panel-title">
            <h2>外交记录</h2>
            <span>{measures.filter(pendingMeasure).length} 项待执行或生效中</span>
          </div>
          {measures.length ? (
            <div>
              {measures.map((m) => (
                <button
                  key={m.id}
                  aria-pressed={selected?.id === m.id}
                  onClick={() => selectMeasure(m)}
                >
                  <span>
                    {summary(m)}
                    <small>
                      {when(m.timeline[0].minute)} · {m.origin === 'player' ? '手动' : '政府'} ·{' '}
                      {m.intensity}%
                    </small>
                  </span>
                  <span>
                    {statusLabels[m.status]} <ArrowRight size={13} />
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p>
              暂无措施。各国会根据关系和经济压力决定是否行动。也可以先手动安排一项措施，再推进三次，每次一小时，观察订单转移和出口方回应。
            </p>
          )}
        </section>
      </div>
      <section className="panel relation-panel" aria-label="关系一览">
        <div className="panel-title">
          <h2>{importer} · 关系一览</h2>
          <span>低于 40 紧张　60 起友好　● 主要供应方</span>
        </div>
        <div className="relation-grid">
          {others.map((e) => {
            const value = relations[relationKey(importer, e.currency)];
            return (
              <button
                key={e.currency}
                title={e.name}
                onClick={() => pick(importer, e.currency, undefined, true)}
                aria-pressed={e.currency === partner}
              >
                <span>
                  {e.currency}
                  {links.some((l) => l.partner === e.currency) && ' •'}
                </span>
                <b className={tone(value)}>{value}</b>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
