import { useRef, useState } from 'react';
import { Check, ChevronDown, UserRound, X } from 'lucide-react';
import type { OrderJournal } from '@fx/contracts';
import { identities, characters, traderOf, type Trader } from '../lib/traders';

function Avatar({ id }: { id: Trader }) {
  return (
    <span aria-hidden="true" className={`trader-face face-${id}`}>
      {id === 'self' && <UserRound size={17} />}
    </span>
  );
}

export function IdentityPicker({
  trader,
  choose,
}: {
  trader: Trader;
  choose: (id: Trader) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, select] = useState(trader);
  const profile = identities[draft];
  return (
    <>
      <button
        className="identity-trigger"
        aria-label="我的身份"
        aria-haspopup="dialog"
        title={trader === 'self' ? '我的身份' : '我的身份 · ' + identities[trader].name}
        onClick={() => {
          select(trader);
          dialog.current?.showModal();
        }}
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
      <dialog className="identity-picker" ref={dialog} aria-label="我的身份">
        <header>
          <h2>我的身份</h2>
          <button autoFocus aria-label="关闭身份选择" onClick={() => dialog.current?.close()}>
            <X size={18} />
          </button>
        </header>
        <div className="identity-options">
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
        <footer>
          <p>
            调整自选排序和笔记提示，给新订单署名。
            <br />
            模拟账户、当前图表和持仓保持不变。
          </p>
          <button
            className="primary-button"
            onClick={() => {
              choose(draft);
              dialog.current?.close();
            }}
          >
            使用这个身份
          </button>
        </footer>
      </dialog>
    </>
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
