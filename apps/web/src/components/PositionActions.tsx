import { newId } from '../lib/id';
import { EntryNote } from './Identity';
import { useRef, useState } from 'react';
import type { AccountView, ValuedPosition } from '@fx/contracts';
import { money, price, day, clock } from '../lib/format';

type Act = (path: string, body: unknown, message?: string) => Promise<boolean>;

export function PartialClose({
  position: p,
  busy,
  error,
  act,
}: {
  position: ValuedPosition;
  busy: boolean;
  error: string;
  act: Act;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [amount, setAmount] = useState('');
  const [failed, setFailed] = useState(false);
  const units = Number(amount);
  const valid = Number.isInteger(units) && units > 0 && units < p.units;
  const fraction = (pct: number) =>
    String(Math.max(1, Math.min(p.units - 1, Math.floor((p.units * pct) / 100))));
  return (
    <>
      <button
        disabled={busy || p.units < 2}
        className="close-position partial-close"
        onClick={() => {
          setFailed(false);
          setAmount(fraction(50));
          modal.current?.showModal();
        }}
      >
        部分平仓
      </button>
      <dialog
        className="modal partial-dialog"
        aria-labelledby={'partial-' + p.id}
        aria-modal="true"
        ref={modal}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2 id={'partial-' + p.id}>部分平仓 · {p.pair}</h2>
        <p>
          {p.side === 'buy' ? '多仓' : '空仓'} {p.units.toLocaleString()} 单位 · 当前平仓价{' '}
          {price(p.mark, p.pair)}
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!valid || busy) return;
            const ok = await act(
              'positions/' + p.id + '/close',
              { units, requestId: newId() },
              '已平仓 ' + units + ' 单位，剩余仓位继续生效',
            );
            if (ok) modal.current?.close();
            else setFailed(true);
          }}
        >
          <label className="field-label" htmlFor={'amount-' + p.id}>
            平仓数量
          </label>
          <div className="number-field">
            <input
              id={'amount-' + p.id}
              type="number"
              min={1}
              max={p.units - 1}
              required
              step={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <span>{p.pair.split('/')[0]}</span>
          </div>
          <div className="protection-presets">
            {[25, 50, 75].map((n) => (
              <button type="button" key={n} onClick={() => setAmount(fraction(n))}>
                {n}%
              </button>
            ))}
          </div>
          {valid ? (
            <p>
              剩余 {(p.units - units).toLocaleString()} 单位 · 释放保证金 $
              {money((p.margin * units) / p.units)}
            </p>
          ) : (
            <p className="negative">请输入 1 到 {p.units - 1} 之间的整数。</p>
          )}
          <p>剩余仓位保留原开仓价和全部止盈止损设置。</p>
          {failed && (
            <p role="alert" className="negative">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" disabled={busy} onClick={() => modal.current?.close()}>
              取消
            </button>
            <button className="primary-button" type="submit" disabled={busy || !valid}>
              确认部分平仓
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

const labels = { pending: '等待成交', filled: '已成交', rejected: '已拒绝', cancelled: '已撤销' };
export function LimitOrders({
  account,
  busy,
  act,
}: {
  account: AccountView;
  busy: boolean;
  act: Act;
}) {
  const orders = account.limitOrders;
  if (!orders.length)
    return <div className="empty-positions">暂无限价单，可在交易指令中切换到限价单。</div>;
  return (
    <table>
      <thead>
        <tr>
          {[
            '货币对 / 方向',
            '状态',
            '委托限价',
            '数量',
            '杠杆',
            '止盈 / 止损 / 追踪',
            '委托时间',
          ].map((t) => (
            <th key={t}>{t}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {[...orders]
          .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'))
          .map((o) => (
            <tr key={o.requestId}>
              <td>
                <b>{o.pair}</b>{' '}
                <span className={'side-badge ' + o.side}>{o.side === 'buy' ? '买入' : '卖出'}</span>
                <EntryNote order={o} />
              </td>
              <td>
                <span
                  className={
                    o.status === 'rejected' ? 'negative' : o.status === 'filled' ? 'positive' : ''
                  }
                >
                  {labels[o.status]}
                </span>
                {o.status === 'pending' && (
                  <button
                    className="close-position cancel-limit"
                    disabled={busy}
                    onClick={() =>
                      void act('orders/' + o.requestId + '/cancel', {}, '限价挂单已撤销')
                    }
                  >
                    撤单
                  </button>
                )}
                {o.reason && <small className="trigger-detail">{o.reason}</small>}
              </td>
              <td>{o.limitPrice}</td>
              <td>{o.units.toLocaleString()}</td>
              <td>{o.leverage}×</td>
              <td>
                {o.takeProfit ?? '—'} / {o.stopLoss ?? '—'} /{' '}
                {o.trailingStopPct ? o.trailingStopPct + '%' : '—'}
              </td>
              <td>
                D{day(o.createdAt)} · {clock(o.createdAt, true)}
              </td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}
