import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ShieldCheck, X } from 'lucide-react';
import {
  protectionError,
  protectionMark,
  trailingPrice,
  limitReached,
  tradingFeeRate,
  slippageRate,
  type Snapshot,
  type Pair,
  type Position,
  type Protection,
} from '@fx/contracts';
import { price, signed } from '../lib/format';

type Props = {
  pair: Pair;
  side: Position['side'];
  snapshot: Snapshot;
  units: number;
  levels: Protection;
  busy: boolean;
  position?: Position;
  limitPrice?: number;
  error?: string;
  onSave: (next: Protection) => Promise<boolean> | boolean;
};

export function ProtectionControl(props: Props) {
  const [editing, setEditing] = useState(false);
  const { levels, position, busy } = props;
  const active = levels.stopLoss !== null || levels.takeProfit !== null || !!levels.trailingStopPct;
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className={position ? 'protection-position' : 'protection-order'}
        aria-haspopup="dialog"
        onClick={() => setEditing(true)}
      >
        {!position && <ShieldCheck size={14} />}
        <span>{position ? (active ? '修改' : '设置') : ''}止盈止损</span>
        {active ? (
          <span className="protection-values mono">
            {levels.takeProfit !== null && <span className="positive">盈 {levels.takeProfit}</span>}
            {levels.stopLoss !== null && <span className="negative">损 {levels.stopLoss}</span>}
            {!!levels.trailingStopPct && (
              <span className="accent">
                追踪 {levels.trailingStopPct}%
                {position?.trailingStopPrice
                  ? ' · ' + price(position.trailingStopPrice, position.pair)
                  : ''}
              </span>
            )}
          </span>
        ) : (
          !position && <span className="muted">可选</span>
        )}
        {!position && <ChevronRight size={14} />}
      </button>
      {editing &&
        createPortal(
          <ProtectionDialog {...props} dismiss={() => setEditing(false)} />,
          document.body,
        )}
    </>
  );
}

function parsePrice(value: string) {
  const raw = value.trim();
  if (!raw) return null;
  return /^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) : NaN;
}

function ProtectionDialog({
  pair,
  side,
  snapshot,
  units,
  levels,
  busy,
  position,
  limitPrice,
  onSave,
  error,
  dismiss,
}: Props & { dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState({
    takeProfit: String(levels.takeProfit ?? ''),
    stopLoss: String(levels.stopLoss ?? ''),
    trailingStopPct: String(levels.trailingStopPct ?? ''),
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const next = {
    takeProfit: parsePrice(draft.takeProfit),
    stopLoss: parsePrice(draft.stopLoss),
    trailingStopPct: parsePrice(draft.trailingStopPct),
  };
  const long = side === 'buy';
  const q = snapshot.quotes.find((q) => q.pair === pair)!;
  const mark = protectionMark(q, side, limitPrice);
  const pending = limitPrice !== undefined && !limitReached(q, side, limitPrice);
  const liveMark = long ? q.bid : q.ask;
  const trail =
    next.trailingStopPct &&
    (position?.trailingStopPct === next.trailingStopPct
      ? position.trailingStopPrice
      : trailingPrice(side, mark, next.trailingStopPct));
  const issue = protectionError(side, mark, next);
  const [base, counter] = pair.split('/');
  const counterUsd = snapshot.economies.find((e) => e.currency === counter)!.usdValue;
  const marketEntry = long ? q.ask + q.mid * slippageRate : q.bid - q.mid * slippageRate;
  const entry =
    position?.entry ??
    (limitPrice === undefined
      ? marketEntry
      : pending
        ? limitPrice
        : (long ? Math.min : Math.max)(marketEntry, limitPrice));
  const entryScale = base === 'USD' ? 1 : mark / liveMark;
  const entryFee = position?.entryFee ?? units * q.mid * counterUsd * entryScale * tradingFeeRate;
  // Hold the spread in bps constant and assume no gap. For cross pairs,
  // keep the counter currency's USD value fixed. USD itself always costs $1.
  function estimateNet(level: number) {
    const mid = q.mid * (level / liveMark);
    const conversion = base === 'USD' ? 1 / mid : counterUsd;
    const gross = (level - entry) * (long ? 1 : -1);
    return (gross - mid * (slippageRate + tradingFeeRate)) * units * conversion - entryFee;
  }
  const update = (key: keyof Protection, value: string) => {
    setDraft({ ...draft, [key]: value });
    setFailed(false);
  };
  return (
    <dialog
      ref={dialog}
      className="modal protection-dialog"
      aria-modal="true"
      aria-labelledby="protection-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) dismiss();
      }}
    >
      <button
        type="button"
        aria-label="关闭"
        className="modal-close"
        onClick={dismiss}
        disabled={busy}
      >
        <X size={18} />
      </button>
      <h2 id="protection-title">{position ? '持仓止盈止损' : '开仓止盈止损'}</h2>
      <div className="protection-quote">
        <div>
          <b>{pair}</b> <span className={'side-badge ' + side}>{long ? '做多' : '做空'}</span>
          {position && (
            <small>
              开仓 {price(position.entry, pair)} · {position.units.toLocaleString()} 单位
            </small>
          )}
        </div>
        <div>
          <span>
            {pending ? '预计开仓时平仓价' : '当前平仓价'} · {long ? 'BID' : 'ASK'}
          </span>
          <strong>{price(mark, pair)}</strong>
        </div>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          // This dialog can be launched from inside the order form.
          e.stopPropagation();
          if (issue || busy) return;
          if (await onSave(next)) dismiss();
          else setFailed(true);
        }}
      >
        {(['takeProfit', 'stopLoss'] as const).map((key) => {
          const profit = key === 'takeProfit';
          const up = profit === long;
          const name = profit ? '止盈' : '止损';
          const value = next[key];
          const distance = value !== null && value > 0 ? (value / mark - 1) * 100 : NaN;
          const net = value !== null && value > 0 && units ? estimateNet(value) : NaN;
          return (
            <div key={key} className="protection-field">
              <label htmlFor={key} className={profit ? 'positive' : 'negative'}>
                {name}价
              </label>
              <span>
                {up ? '高于' : '低于'}
                {pending ? '预计' : '当前'}平仓价
              </span>
              <div className="number-field">
                <input
                  id={key}
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="留空不设置"
                  value={draft[key]}
                  disabled={busy}
                  onChange={(e) => update(key, e.target.value)}
                />
                <span>
                  {Number.isFinite(distance) ? signed(distance, 3) + '%' : pair.split('/')[1]}
                </span>
              </div>
              <div className="protection-presets">
                {[0.1, 0.5, 1].map((pct) => (
                  <button
                    type="button"
                    key={pct}
                    disabled={busy}
                    aria-label={name + ' ' + pct + '%'}
                    onClick={() =>
                      update(key, price(mark * (1 + ((up ? 1 : -1) * pct) / 100), pair))
                    }
                  >
                    {up ? '+' : '−'}
                    {pct}%
                  </button>
                ))}
                <button
                  type="button"
                  disabled={busy || !draft[key]}
                  aria-label={'清除' + name}
                  onClick={() => update(key, '')}
                >
                  清除
                </button>
              </div>
              {Number.isFinite(net) && (
                <div className="protection-estimate">
                  <span>预估净盈亏 · USD</span>
                  <b className={net < 0 ? 'negative' : 'positive'}>{signed(net)}</b>
                </div>
              )}
            </div>
          );
        })}
        <div className="protection-field trail-field">
          <label htmlFor="trail-pct" className="accent">
            追踪止损
          </label>
          <span>距离最有利平仓价 0.01%–50%</span>
          <div className="number-field">
            <input
              id="trail-pct"
              inputMode="decimal"
              value={draft.trailingStopPct}
              placeholder="留空关闭"
              disabled={busy}
              onChange={(e) => update('trailingStopPct', e.target.value)}
            />
            <span>%</span>
          </div>
          <div className="protection-presets">
            {[0.1, 0.5, 1].map((n) => (
              <button
                type="button"
                key={n}
                aria-label={'追踪 ' + n + '%'}
                onClick={() => update('trailingStopPct', String(n))}
              >
                {n}%
              </button>
            ))}
            <button
              type="button"
              aria-label="清除追踪止损"
              disabled={!draft.trailingStopPct}
              onClick={() => update('trailingStopPct', '')}
            >
              清除
            </button>
          </div>
          {!!trail && !issue && (
            <span>
              当前追踪线{pending ? '预计' : ''} {price(trail, pair)} · 只向有利方向移动
            </span>
          )}
        </div>
        <p>
          固定止损和追踪线取更紧的一条。估算含点差、滑点和双边手续费。跳价时按市价整笔平仓，实际盈亏可能不同。
        </p>
        {(issue || (failed && error)) && (
          <p role="alert" className="negative">
            {issue || error}
          </p>
        )}
        <div className="modal-actions">
          <button type="button" onClick={dismiss} disabled={busy}>
            取消
          </button>
          <button type="submit" className="primary-button" disabled={busy || !!issue}>
            {position ? '保存设置' : '应用到本单'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
