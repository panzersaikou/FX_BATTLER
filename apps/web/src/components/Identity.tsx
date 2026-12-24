import type { OrderJournal } from '@fx/contracts';
import { identities, characters, traderOf, type Trader } from '../lib/traders';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, UserRound, X } from 'lucide-react';
import { lifeProfiles, type LifeRole } from '@fx/contracts';
import { cash, frequency } from '../lib/life';

export function Avatar({ id }: { id: Trader }) {
  return (
    <span aria-hidden="true" className={`trader-face face-${id}`}>
      {id === 'self' && <UserRound size={17} />}
    </span>
  );
}

export function IdentityButton({ trader, open }: { trader: Trader; open: () => void }) {
  return (
    <button
      className="identity-trigger"
      aria-label="我的身份"
      aria-haspopup="dialog"
      title="我的身份与生活账户"
      onClick={open}
    >
      {trader === 'self' ? (
        <span className="face-stack">
          {characters.map((id) => (
            <Avatar id={id} key={id} />
          ))}
        </span>
      ) : (
        <Avatar id={trader} />
      )}
      <span className="identity-name">
        {trader === 'self' ? '我的身份' : identities[trader].name}
      </span>
      <ChevronDown size={13} />
    </button>
  );
}

function OpeningTerms({ id }: { id: LifeRole }) {
  const profile = lifeProfiles[id];
  return (
    <div className="life-terms">
      <div className="life-intro">
        <Avatar id={id} />
        <div>
          <h3>{identities[id].name}</h3>
          <span>
            {identities[id].line} · {profile.pair}
          </span>
        </div>
      </div>
      <div className="life-capital">
        <div>
          交易本金<strong>{cash(profile.capital, 'USD')}</strong>
        </div>
        <div>
          日常生活费<strong>{cash(profile.wallet, profile.currency)}</strong>
        </div>
      </div>
      <h3>我的固定收支</h3>
      {profile.bills.map((b) => (
        <div key={b.label} className="life-term">
          <span>{b.label}</span>
          <small>
            {frequency(b)} · 第 {b.firstDay} 天起
          </small>
          <b className={b.kind === 'income' ? 'positive' : ''}>
            {cash(b.kind === 'income' ? b.amount : -b.amount, b.currency, true)}
          </b>
        </div>
      ))}
      <p>
        两笔资金分开记账。外币按到账时的模拟报价兑换，生活费不足只记欠款。日常收支不会暂停行情，也不会动用保证金。
      </p>
      <p className="opening-warning">
        确认会开始新一局，替换当前账户和持仓。需要保留进度请先存档。
      </p>
    </div>
  );
}

export function IdentityPicker({
  trader,
  choose,
  begin,
  close,
  busy,
  error,
}: {
  trader: Trader;
  choose?: (id: Trader) => void;
  begin: (role: LifeRole) => Promise<boolean>;
  close: () => void;
  busy: boolean;
  error: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, select] = useState<Trader>(trader === 'self' && !choose ? 'rin' : trader);
  const [opening, setOpening] = useState(false);
  const [creating, setCreating] = useState(false);
  const profile = identities[draft];
  const budget = draft !== 'self' ? lifeProfiles[draft] : null;
  const intro = opening && draft !== 'self';
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => {
    dialog.current?.scrollTo(0, 0);
  }, [opening]);
  return (
    <dialog
      className="identity-picker"
      ref={dialog}
      aria-label="我的身份"
      onCancel={(event) => {
        event.preventDefault();
        if (!creating) close();
      }}
    >
      <header>
        <h2>{intro ? '开立生活账户' : choose ? '我的身份' : '选择生活账户'}</h2>
        <button autoFocus disabled={creating} aria-label="关闭身份选择" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {intro ? (
        <OpeningTerms id={draft} />
      ) : (
        <>
          <div className="identity-options">
            {choose && (
              <button
                className="identity-self"
                aria-pressed={draft === 'self'}
                onClick={() => select('self')}
              >
                <Avatar id="self" />
                <b>自己</b>
                <span>{identities.self.line}</span>
                {draft === 'self' && <Check size={16} />}
              </button>
            )}
            {characters.map((id) => (
              <button
                className="identity-card"
                key={id}
                aria-pressed={draft === id}
                onClick={() => select(id)}
              >
                <Avatar id={id} />
                <strong>{identities[id].name}</strong>
                <small>{identities[id].line}</small>
                {draft === id && (
                  <i>
                    <Check size={14} />
                  </i>
                )}
              </button>
            ))}
          </div>
          <div className="identity-diary" aria-live="polite">
            <p>{profile.bio}</p>
            <div>
              <span>我常看</span>
              {profile.focus.map((pair) => (
                <b key={pair}>{pair}</b>
              ))}
            </div>
          </div>
          {budget && (
            <div className="life-preview">
              <span>新开生活账户</span>
              <span>
                交易本金 <b>{cash(budget.capital, 'USD')}</b>
              </span>
              <span>
                生活费 <b>{cash(budget.wallet, budget.currency)}</b>
              </span>
            </div>
          )}
        </>
      )}
      {error && (
        <div role="alert" className="life-error">
          {error}
        </div>
      )}
      <footer className="identity-choice">
        {intro ? (
          <>
            <button
              className="life-secondary"
              disabled={creating}
              onClick={() => setOpening(false)}
            >
              返回选择
            </button>
            <button
              className="primary-button"
              disabled={busy || creating}
              onClick={async () => {
                setCreating(true);
                if (!(await begin(draft))) setCreating(false);
              }}
            >
              {creating ? '准备中…' : '确认开户'}
            </button>
          </>
        ) : (
          <>
            <p>
              {!budget
                ? '用自己交易，或选一位人物体验生活账户。'
                : choose
                  ? '只换身份会保留账户。生活账户需要另开一局。'
                  : '每个角色有自己的本金和收支。'}
            </p>
            <div className="identity-actions">
              {choose && (
                <button
                  className={budget ? 'life-secondary' : 'primary-button'}
                  onClick={() => {
                    choose(draft);
                    close();
                  }}
                >
                  使用这个身份
                </button>
              )}
              {budget && (
                <button className="primary-button" disabled={busy} onClick={() => setOpening(true)}>
                  开启生活账户
                </button>
              )}
            </div>
          </>
        )}
      </footer>
    </dialog>
  );
}

// Read the author from the original instruction even after a profile switch or a partial exit.
export function EntryNote({ order, review = false }: { order: OrderJournal; review?: boolean }) {
  const id = traderOf(order.trader);
  const note = typeof order.note === 'string' ? order.note.trim() : '';
  if (!note && id === 'self') return null;
  return (
    <span className={review ? 'entry-note full-note' : 'entry-note'}>
      <span className="note-author">
        <Avatar id={id} />
        {identities[id].name}
      </span>
      {note && <span dir="auto">{note}</span>}
    </span>
  );
}
