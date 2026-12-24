import { newId } from '../lib/id';
import { useRef, useState } from 'react';
import { Save, X, Archive } from 'lucide-react';
import { storySettings, storyRoles } from '@fx/contracts';
import type { SaveInfo } from '@fx/contracts';
import { day, clock, money } from '../lib/format';
import { identities } from '../lib/traders';

type Slot = SaveInfo & { key: string };
const offline = import.meta.env.MODE === 'offline';
const slotName = (n: number) => `fx-battler-${offline ? 'offline' : 'server'}-slot-${n}`;

export function GameSaves({
  busy,
  error,
  save,
  load,
  readOnly = false,
}: {
  readOnly?: boolean;
  busy: boolean;
  error: string;
  save: (key: string) => Promise<SaveInfo>;
  load: (key: string) => Promise<boolean>;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [slots, setSlots] = useState<(Slot | null)[]>([]);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState('');
  const [confirm, setConfirm] = useState<{ index: number; action: 'load' | 'save' } | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  function show() {
    setConfirm(null);
    setMessage('');
    setFailure('');
    setLoadFailed(false);
    try {
      setSlots([0, 1, 2].map((n) => JSON.parse(localStorage.getItem(slotName(n)) ?? 'null')));
    } catch {
      setSlots([]);
      setFailure('无法读取存档目录，请检查浏览器的本地存储权限。');
    }
    modal.current?.showModal();
  }
  async function perform(index: number, action: 'save' | 'load') {
    const existing = slots[index];
    setConfirm(null);
    setFailure('');
    setMessage('');
    setLoadFailed(false);
    try {
      if (action === 'load' && existing) {
        if (await load(existing.key)) modal.current?.close();
        else setLoadFailed(true);
      } else {
        const key = existing?.key ?? newId();
        const slot = { ...(await save(key)), key };
        localStorage.setItem(slotName(index), JSON.stringify(slot));
        setSlots(slots.map((prev, i) => (index === i ? slot : prev)));
        setMessage('进度已保存至存档 ' + (index + 1));
      }
    } catch (e) {
      setFailure(e instanceof Error ? e.message : '存档失败，请检查剩余空间。');
    }
  }
  return (
    <>
      <button className="new-session" disabled={busy} onClick={show}>
        <Archive size={15} />
        游戏存档
      </button>
      <dialog
        className="modal save-dialog"
        aria-modal="true"
        aria-labelledby="save-title"
        ref={modal}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <button
          className="modal-close"
          aria-label="关闭存档"
          disabled={busy}
          onClick={() => modal.current?.close()}
        >
          <X size={18} />
        </button>
        <h2 id="save-title">游戏存档</h2>
        <p>
          {offline
            ? '存档保存在本浏览器，建议使用同一文件打开。'
            : '进度保存在服务器磁盘，请用同一浏览器和网址读档。'}
          清除浏览器数据会失去存档入口。
        </p>
        {slots.map((slot, index) => (
          <section key={index} className="save-slot" aria-label={'存档 ' + (index + 1)}>
            <div>
              <b>存档 {index + 1}</b>
              <span>{slot ? new Date(slot.savedAt).toLocaleString('zh-CN') : '空位'}</span>
            </div>
            {slot && (
              <>
                <strong>
                  第 {day(slot.minute)} 天 · {clock(slot.minute, true)}　{slot.pair}
                </strong>
                {slot.story && (
                  <p className="accent">
                    {storySettings[slot.story.setting]?.title} · {storyRoles[slot.story.role]?.name}{' '}
                    · {slot.story.code}
                  </p>
                )}
                {slot.life && <p className="accent">{identities[slot.life]?.name} · 生活账户</p>}
                <p>
                  净值 ${money(slot.equity)} · {slot.positions} 笔持仓 · {slot.pending} 笔挂单
                </p>
              </>
            )}
            {confirm?.index === index ? (
              <>
                <p className="accent">
                  {confirm.action === 'load'
                    ? '读档会替换未保存的进度。读档后暂停，使用本地导演。'
                    : '将用当前进度覆盖这份存档。'}
                </p>
                <div className="save-buttons">
                  <button onClick={() => setConfirm(null)}>取消</button>
                  <button
                    className="primary-button"
                    disabled={busy}
                    onClick={() => void perform(index, confirm.action)}
                  >
                    {confirm.action === 'load' ? '确认读档' : '确认覆盖'}
                  </button>
                </div>
              </>
            ) : (
              <div className="save-buttons">
                {slot && (
                  <button disabled={busy} onClick={() => setConfirm({ index, action: 'load' })}>
                    读档
                  </button>
                )}
                {!readOnly && (
                  <button
                    disabled={busy}
                    className="save-write"
                    onClick={() =>
                      slot ? setConfirm({ index, action: 'save' }) : void perform(index, 'save')
                    }
                  >
                    <Save size={13} />
                    {slot ? '覆盖存档' : '保存进度'}
                  </button>
                )}
              </div>
            )}
          </section>
        ))}
        {(failure || loadFailed) && (
          <p role="alert" className="negative">
            {failure || error}
          </p>
        )}
        <p role="status">{busy ? '正在处理…' : message}</p>
      </dialog>
    </>
  );
}
