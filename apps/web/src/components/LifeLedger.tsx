import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  FastForward,
  Pause,
  X,
} from 'lucide-react';
import {
  actionEntry,
  lifeCommandSchema,
  lifeProfiles,
  maxWithdrawal,
  type LifeCommand,
  type LifeEntry,
  type LifeState,
  type Pair,
  type Snapshot,
} from '@fx/contracts';
import { Avatar } from './Identity';
import { newId } from '../lib/id';
import { cash, forecast, when, wishNotes } from '../lib/life';
import { clock, day } from '../lib/format';
import { identities } from '../lib/traders';

type Props = {
  life: LifeState;
  s: Snapshot;
  chart: (pair: Pair) => void;
  busy: boolean;
  error: string;
  clearError: () => void;
  act: (path: string, body: unknown) => Promise<boolean>;
};
type Panel = 'history' | 'future' | LifeCommand['kind'];
const sections = [
  ['history', '最近收支'],
  ['future', '未来 7 天'],
  ['purchase', '想买的东西'],
] as const;
const directions = { deposit: '转入交易账户', withdraw: '转回生活费' };
const exchange = (src: LifeEntry['source']) =>
  src ? cash(src.amount, src.currency) + ' × ' + src.rate.toFixed(5) : '';

export function LifeLedger(props: Props) {
  const [open, setOpen] = useState(false);
  const { role, wallet } = props.life;
  return (
    <>
      <button
        className="identity-trigger ledger-trigger"
        aria-label="生活账本"
        aria-haspopup="dialog"
        title={identities[role].name + ' · 生活账本'}
        onClick={() => {
          props.clearError();
          setOpen(true);
        }}
      >
        <Avatar id={role} />
        <span>
          <span className="ledger-wide">生活</span>账本
        </span>
        <span className={wallet < 0 ? 'negative' : ''}>
          {cash(wallet, lifeProfiles[role].currency)}
        </span>
        <ChevronDown size={13} />
      </button>
      {open && <LedgerDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}

function LedgerDialog({
  s,
  life,
  busy,
  act,
  close,
  error,
  clearError,
  chart,
}: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stop = useRef(false);
  const [advancing, advance] = useState(false);
  const [panel, view] = useState<Panel>('history');
  const [usd, input] = useState('');
  const [requestId, renew] = useState(newId);
  const { wallet, role, entries, purchased } = life;
  const { wish, currency, wallet: initial } = lifeProfiles[role];
  const local = (amount: number, sign = false) => cash(amount, currency, sign);
  const plan = forecast(life, s.minute, s.quotes);
  const next = plan.entries[0];
  const locked = busy || advancing;
  const transfer = panel === 'deposit' || panel === 'withdraw';
  const future = panel === 'future';
  const available = maxWithdrawal(s.account);
  const result = lifeCommandSchema.safeParse({
    kind: panel,
    requestId,
    ...(transfer ? { usd: Number(usd) } : {}),
  });
  const preview = result.success ? actionEntry(life, result.data, s.minute, s.quotes) : null;
  const warning = !preview
    ? usd
      ? '请输入 1 至 1,000,000 美元，最多两位小数。'
      : ''
    : panel === 'withdraw'
      ? Number(usd) > available
        ? '超过当前可转出金额。'
        : ''
      : preview.balance < 0
        ? '生活费不足。'
        : '';
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => {
      stop.current = true;
      node.close();
    };
  }, []);
  function select(nextPanel: Panel) {
    if (locked) return;
    clearError();
    input('');
    renew(newId());
    view(nextPanel);
  }
  async function confirm() {
    if (locked || s.running || warning || !result.success) return;
    if (await act('life', result.data)) {
      view('history');
      input('');
      renew(newId());
    }
  }
  async function skip() {
    if (locked || s.running) return;
    advance(true);
    stop.current = false;
    // Include just the remainder of the current hour, even after a mid-hour pause.
    const hours = next.minute / 60 - Math.floor(s.minute / 60);
    try {
      for (let i = 0; i < hours && !stop.current; i++) {
        if (!(await act('control', { step: 'nextHour' }))) break;
        // Give the single-file build a paint and input window between CPU-bound hours.
        if (i + 1 < hours) await new Promise((resolve) => setTimeout(resolve, 65));
      }
    } finally {
      advance(false);
    }
  }
  const paused = !s.running;
  const pastOrFuture = future ? plan.entries : entries;
  const source = future ? plan.entries.find((row) => row.source)?.source : preview?.source;
  const pair = source && s.quotes.find((q) => q.pair === source.currency + '/' + currency)?.pair;
  const seePair = pair && (
    <button
      className="life-chart"
      disabled={locked}
      onClick={() => {
        close();
        chart(pair);
      }}
    >
      查看 {pair} 行情 <ArrowUpRight size={13} />
    </button>
  );
  return (
    <dialog
      ref={dialog}
      aria-label="生活账本"
      className="identity-picker ledger"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <header>
        <div className="life-intro">
          <Avatar id={role} />
          <div>
            <h2>{identities[role].name}的生活账本</h2>
            <span>
              第 {day(s.minute)} 天 · {clock(s.minute, true)} ·{' '}
              {advancing ? '快进中' : paused ? '已暂停' : '行情运行中'}
            </span>
          </div>
        </div>
        <button autoFocus aria-label="关闭账本" onClick={close}>
          <X size={18} />
        </button>
      </header>
      <div className="life-capital">
        <div>
          生活费 · {currency}
          <strong className={wallet < 0 ? 'negative' : ''} data-testid="wallet-balance">
            {local(wallet)}
          </strong>
          <small>
            7 天内最低约 <b className={plan.lowest < 0 ? 'negative' : ''}>{local(plan.lowest)}</b>
          </small>
          <button className="life-secondary" disabled={locked} onClick={() => select('deposit')}>
            <ArrowUpRight size={14} />
            {directions.deposit}
          </button>
        </div>
        <div>
          交易净值 · USD
          <strong>{cash(s.account.equity, 'USD')}</strong>
          <small>
            净入金 <b>{cash(life.netDeposits, 'USD', true)}</b>
          </small>
          <button className="life-secondary" disabled={locked} onClick={() => select('withdraw')}>
            <ArrowDownLeft size={14} />
            {directions.withdraw}
          </button>
        </div>
      </div>
      {plan.lowest < 0 && (
        <p className="life-caution">
          {wallet < 0 ? '生活费已欠款，后续收入会先抵扣。' : '按当前汇率，未来 7 天可能出现缺口。'}
          不会自动划走交易资金。
        </p>
      )}
      <div className="life-next">
        <div>
          <small>下一笔 · {when(next.minute, s.minute)}</small>
          <span>
            {next.label}{' '}
            <b className={next.change > 0 ? 'positive' : ''}>
              {next.source ? '约 ' : ''}
              {local(next.change, true)}
            </b>
          </span>
        </div>
        {!paused ? (
          <button
            className="life-secondary"
            disabled={busy}
            onClick={() => void act('control', { running: false })}
          >
            <Pause size={13} />
            暂停行情
          </button>
        ) : advancing ? (
          <button
            className="life-secondary"
            onClick={() => {
              stop.current = true;
            }}
          >
            停止快进
          </button>
        ) : (
          <button className="life-secondary" disabled={busy} onClick={() => void skip()}>
            <FastForward size={14} />
            快进到下一笔
          </button>
        )}
      </div>
      <p className="life-hint">
        {!paused
          ? '收支按模拟时间入账。暂停后可以转账、购买或快进。'
          : '快进时行情逐秒推进，挂单、止损和强平照常执行。'}
      </p>
      {error && (
        <p role="alert" className="life-error">
          {error}
        </p>
      )}
      {transfer ? (
        <div className="life-subhead">
          <h3>{directions[panel]}</h3>
          <button className="text-button" disabled={locked} onClick={() => select('history')}>
            返回账本
          </button>
        </div>
      ) : (
        <div className="life-tabs">
          {sections.map(([id, label]) => (
            <button
              aria-pressed={panel === id}
              key={id}
              disabled={locked}
              onClick={() => select(id)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {transfer || panel === 'purchase' ? (
        <div className="life-action">
          {transfer ? (
            <>
              <label className="life-input">
                转账金额（美元）
                <input
                  type="number"
                  inputMode="decimal"
                  min="1"
                  max="1000000"
                  step="0.01"
                  placeholder="0.00"
                  value={usd}
                  disabled={locked}
                  onChange={(e) => {
                    input(e.target.value);
                    renew(newId());
                    clearError();
                  }}
                />
              </label>
              <p>
                {panel === 'withdraw'
                  ? '当前可转出 ' + cash(available, 'USD') + '。转出会减少可用保证金。'
                  : '从生活费换入美元，按当前卖方报价结算。'}{' '}
                转账不计入本局盈亏。
              </p>
            </>
          ) : (
            <>
              <div className="life-item">
                <h3>{wish.label}</h3>
                <b>{cash(wish.amount, wish.currency)}</b>
              </div>
              <p>{wishNotes[role]}</p>
              {seePair}
            </>
          )}
          {panel === 'purchase' && purchased ? (
            <span className="life-owned">
              <Check size={15} />
              已购入
            </span>
          ) : (
            <>
              {preview && (
                <>
                  <div className="life-item">
                    <span>{exchange(preview.source)}</span>
                    <b>{local(preview.change, true)}</b>
                  </div>
                  <div className="life-item">
                    剩余生活费<b>{local(preview.balance)}</b>
                  </div>
                  {transfer && (
                    <div className="life-item">
                      转账后可用保证金
                      <b>
                        {cash(
                          s.account.freeMargin + (panel === 'deposit' ? 1 : -1) * Number(usd),
                          'USD',
                        )}
                      </b>
                    </div>
                  )}
                  <div className="life-item">
                    未来 7 天最低约
                    <b className={plan.lowest + preview.change < 0 ? 'negative' : ''}>
                      {local(plan.lowest + preview.change)}
                    </b>
                  </div>
                </>
              )}
              {warning && <p className="life-caution">{warning}</p>}
              <button
                className="primary-button"
                disabled={!paused || locked || !preview || !!warning}
                onClick={() => void confirm()}
              >
                {paused ? (transfer ? '确认转账' : '确认购买') : '请先暂停行情'}
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          {future && (
            <p className="life-hint">
              按当前汇率估算，7 天后余额约为 {local(plan.balance)}。实际以入账时的买卖价为准。
              {seePair}
            </p>
          )}
          <div className="life-rows" key={panel}>
            {pastOrFuture.map((row, i) => (
              <div className="life-row" key={i}>
                <div>
                  {row.label}
                  <small>
                    {when(row.minute, s.minute)}
                    {row.source && ' · ' + exchange(row.source)}
                  </small>
                </div>
                <div>
                  <b className={row.change > 0 ? 'positive' : ''}>{local(row.change, true)}</b>
                  <small>余额 {local(row.balance)}</small>
                </div>
              </div>
            ))}
            {!future && entries.length < 80 && (
              <div className="life-row">
                <div>
                  期初生活费<small>第 1 天 09:00</small>
                </div>
                <div>
                  <b>{local(initial)}</b>
                </div>
              </div>
            )}
          </div>
          {!future && (
            <p className="life-hint">
              保留最近 80 笔收支。生活费不足时记为欠款，交易账户独立结算。
            </p>
          )}
        </>
      )}
    </dialog>
  );
}
