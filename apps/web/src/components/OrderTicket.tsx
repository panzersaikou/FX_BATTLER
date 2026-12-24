import { startingUnits } from '../lib/story';
import { identities, type Trader } from '../lib/traders';
import { newId } from '../lib/id';
import { useState } from 'react';
import { Info, NotebookPen } from 'lucide-react';
import { ProtectionControl } from './ProtectionControl';
import {
  lifeProfiles,
  protectionError,
  protectionMark,
  limitReached,
  entryPrice,
  tradingFeeRate,
  slippageRate,
  type Protection,
  type Snapshot,
  type Pair,
  type OrderRequest,
} from '@fx/contracts';
import { money, price } from '../lib/format';
const estimateUsd = (value: number) => (value > 0 && value < 0.005 ? '<$0.01' : '$' + money(value));
const noProtection: Protection = { takeProfit: null, stopLoss: null, trailingStopPct: null };
export function OrderTicket({
  snapshot,
  trader,
  guided,
  pair,
  busy,
  onOrder,
}: {
  snapshot: Snapshot;
  trader: Trader;
  guided: boolean;
  pair: Pair;
  busy: boolean;
  onOrder: (order: OrderRequest) => Promise<boolean>;
}) {
  const [side, setSide] = useState<'buy' | 'sell'>('buy'),
    [units, setUnits] = useState(
      snapshot.story
        ? String(startingUnits[snapshot.story.role])
        : snapshot.life
          ? String(lifeProfiles[snapshot.life.role].units)
          : '1000',
    ),
    [leverage, setLeverage] = useState<1 | 5 | 10 | 20>(1);
  const [levels, setLevels] = useState(noProtection);
  const [limitMode, setLimitMode] = useState(false);
  const [limit, setLimit] = useState('');
  const [notes, setNotes] = useState<Partial<Record<Trader, string>>>({});
  const note = notes[trader] ?? '';
  const quotePrice = (side: 'buy' | 'sell') => (side === 'buy' ? q.ask : q.bid);
  function defaultLimit(side: 'buy' | 'sell') {
    return price(quotePrice(side) * (side === 'buy' ? 0.999 : 1.001), pair);
  }
  const chooseSide = (next: 'buy' | 'sell') => {
    if (side !== next) {
      setLevels(noProtection);
      if (limitMode) setLimit(defaultLimit(next));
    }
    setSide(next);
  };
  const q = snapshot.quotes.find((q) => q.pair === pair)!,
    base = snapshot.economies.find((e) => e.currency === pair.split('/')[0])!;
  const limitPrice = limitMode ? Number(limit) : undefined;
  const validLimit = limitPrice === undefined || (Number.isFinite(limitPrice) && limitPrice > 0);
  const pending = limitPrice !== undefined && validLimit && !limitReached(q, side, limitPrice);
  const mark = protectionMark(q, side, validLimit ? limitPrice : undefined);
  const issue = protectionError(side, mark, levels);
  const amount = Number(units),
    valid = Number.isInteger(amount) && amount >= 100 && amount <= 100000;
  const scale = pending && base.currency !== 'USD' ? limitPrice / quotePrice(side) : 1;
  const notional = valid ? amount * base.usdValue * scale : 0,
    margin = notional / leverage,
    fee = notional * tradingFeeRate,
    entry = entryPrice(q, side, validLimit ? limitPrice : undefined),
    entryLoss = pending
      ? (notional * q.spreadBps) / 10000
      : (notional * Math.abs(entry - mark)) / q.mid,
    roundTrip = entryLoss + notional * slippageRate + 2 * fee;
  const sufficient = pending || margin + fee + entryLoss <= snapshot.account.freeMargin;
  return (
    <section className="panel order-panel">
      <div className="panel-title">
        <h2>
          下单 <small>{pair}</small>
        </h2>
        <div className="order-modes" role="group" aria-label="订单类型">
          {[false, true].map((isLimit) => (
            <button
              key={String(isLimit)}
              aria-pressed={limitMode === isLimit}
              onClick={() => {
                if (isLimit === limitMode) return;
                setLimitMode(isLimit);
                setLimit(isLimit ? defaultLimit(side) : '');
                setLevels(noProtection);
              }}
            >
              {isLimit ? '限价单' : '市价单'}
            </button>
          ))}
        </div>
      </div>
      <div className="direction-tabs" role="group" aria-label="交易方向">
        {(['sell', 'buy'] as const).map((direction) => (
          <button
            key={direction}
            onClick={() => chooseSide(direction)}
            aria-pressed={side === direction}
            className={direction}
          >
            <span>
              {direction === 'buy' ? '做多 / 买入' : '做空 / 卖出'}{' '}
              <small>{direction === 'buy' ? 'ASK' : 'BID'}</small>
            </span>
            <strong>{price(quotePrice(direction), pair)}</strong>
          </button>
        ))}
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (valid && validLimit && sufficient && !busy && !issue) {
            const ok = await onOrder({
              requestId: newId(),
              pair,
              side,
              units: amount,
              leverage,
              ...levels,
              limitPrice,
              ...(!snapshot.story && (trader !== 'self' || note.trim())
                ? { trader, note: note.trim() || undefined }
                : {}),
            });
            if (ok) {
              setLevels(noProtection);
              setNotes((prev) => ({ ...prev, [trader]: '' }));
            }
          }
        }}
      >
        <div className="ticket-sizing">
          <div>
            <label className="field-label" htmlFor="order-units">
              交易数量 <span>{pair.split('/')[0]}</span>
            </label>
            <div className="number-field">
              <input
                id="order-units"
                type="number"
                min="100"
                max="100000"
                step="1"
                value={units}
                onChange={(e) => setUnits(e.target.value)}
                required
              />
              <span>单位</span>
            </div>
          </div>
          <div>
            <div className="field-label">
              杠杆倍数 <span>最高 20×</span>
            </div>
            <div className="leverage-options">
              {([1, 5, 10, 20] as const).map((n) => (
                <button
                  type="button"
                  key={n}
                  aria-pressed={leverage === n}
                  className={leverage === n ? 'selected' : ''}
                  onClick={() => setLeverage(n)}
                >
                  {n}×
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="order-protection">
          {limitMode && (
            <div className="limit-entry">
              <label htmlFor="limit-price">
                委托限价{' '}
                <span className="muted">{side === 'buy' ? '最高买入价' : '最低卖出价'}</span>
              </label>
              <div className="number-field">
                <input
                  id="limit-price"
                  aria-label="委托限价"
                  type="number"
                  inputMode="decimal"
                  value={limit}
                  step="any"
                  min="0"
                  required
                  onChange={(e) => setLimit(e.target.value)}
                />
                <span>{pair.split('/')[1]}</span>
              </div>
              <p className={!validLimit ? 'negative' : pending ? 'muted' : 'accent'}>
                {!validLimit
                  ? '请输入有效的正数限价'
                  : pending
                    ? (side === 'buy' ? 'ASK ≤ 限价时买入' : 'BID ≥ 限价时卖出') +
                      '，挂单不冻结保证金。'
                    : '当前报价可成交，提交后可能立即开仓。'}
              </p>
            </div>
          )}
          <ProtectionControl
            limitPrice={validLimit ? limitPrice : undefined}
            pair={pair}
            side={side}
            snapshot={snapshot}
            units={valid ? amount : 0}
            levels={levels}
            busy={busy || !validLimit}
            onSave={(next) => {
              setLevels(next);
              return true;
            }}
          />
          {issue && (
            <p className="negative" role="alert">
              {issue}
            </p>
          )}
        </div>
        {!snapshot.story && (
          <label className="ticket-memo">
            <NotebookPen size={14} aria-hidden="true" />
            <input
              aria-label="交易笔记"
              title="交易笔记（选填，最多 120 字）。随委托保存，平仓后可在交易复盘查看。"
              placeholder={
                trader === 'rin' && !pair.includes('JPY')
                  ? '还有哪些报价能验证我的想法？'
                  : identities[trader].prompt
              }
              maxLength={120}
              value={note}
              disabled={busy}
              autoComplete="off"
              onKeyDown={(event) => {
                // Finishing a sentence or accepting an IME suggestion must never place an order.
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
              }}
              onChange={(event) => setNotes({ ...notes, [trader]: event.currentTarget.value })}
            />
            <span>{note ? note.length + '/120' : '选填'}</span>
          </label>
        )}
        <dl className="order-summary">
          <div>
            <dt>名义敞口（约）</dt>
            <dd>{estimateUsd(notional)}</dd>
          </div>
          <div>
            <dt>预计保证金</dt>
            <dd>{estimateUsd(margin)}</dd>
          </div>
          <div>
            <dt>开仓手续费</dt>
            <dd>{estimateUsd(fee)}</dd>
          </div>
          <div title="假设点差与汇率不变，含点差、双边手续费及适用滑点">
            <dt>预计往返成本</dt>
            <dd>{estimateUsd(roundTrip)}</dd>
          </div>
          <div>
            <dt>可用保证金</dt>
            <dd>${money(snapshot.account.freeMargin)}</dd>
          </div>
        </dl>
        <button
          className={`submit-order ${side === 'sell' ? 'short' : ''}`}
          disabled={busy || !valid || !sufficient || !validLimit || !!issue}
          type="submit"
        >
          {snapshot.story?.status === 'finished'
            ? '已收盘'
            : snapshot.story?.status === 'choice'
              ? '请先答复来电'
              : !valid
                ? '输入 100–100,000 单位'
                : !sufficient
                  ? '可用保证金不足'
                  : busy
                    ? '处理中…'
                    : limitMode
                      ? side === 'buy'
                        ? '提交限价买单'
                        : '提交限价卖单'
                      : `${side === 'buy' ? '买入做多' : '卖出做空'} ${pair.split('/')[0]}`}
        </button>
        {guided && valid && !limitMode && (
          <div className="direction-coach" aria-live="polite">
            {side === 'buy' ? '报价上涨' : '报价下跌'} 0.5% 时，这笔{side === 'buy' ? '多' : '空'}
            单约赚 {estimateUsd(notional * 0.005)}，反向约亏同额。按当前汇率估算，未扣成本。
          </div>
        )}
        <p className="order-note">
          <Info size={12} />{' '}
          {limitMode
            ? '到价时复核保证金和保护价，不满足则拒单。'
            : '成交包含点差与滑点，报价可能发生变化。'}
        </p>
        <details className="order-learning">
          <summary>杠杆与成本怎么理解？</summary>
          <p>
            这单持有 {valid ? amount.toLocaleString() : '—'} {pair.split('/')[0]}，名义敞口约 $
            {money(notional)}。保证金 = 敞口 ÷ {leverage}
            。固定数量下，提高杠杆只减少保证金，不会把盈亏再次乘以杠杆。
          </p>
          <p>
            按当前美元折算近似，价格变化 1% 对应约 ${money(notional * 0.01)}{' '}
            盈亏（未扣成本）。点差、滑点和开平仓手续费使刚开仓通常亏损；其他货币折算汇率也可能变化。
          </p>
        </details>
      </form>
    </section>
  );
}
