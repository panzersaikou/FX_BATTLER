import { useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Check,
  Dices,
  Users,
  Landmark,
  Radio,
  BookOpen,
  Ticket,
  RotateCcw,
  ChevronRight,
} from 'lucide-react';
import { storySettings, storyRoles, type StoryConfig, type StorySetting } from '@fx/contracts';
import { best, settings, roles, challenge, configOf, parseChallenge, rollCode } from '../lib/story';
import { Portrait } from './Portrait';
import { StoryArt } from './StoryArt';
import { StoryDialog, CopyCode } from './StoryDialog';

const scenes: Record<StorySetting, string> = { harbor: '鹿特丹', energy: '伦敦', quake: '横滨' };
export function Launch({
  busy,
  error,
  previous,
  active,
  confirmReplace,
  saves,
  play,
  resume,
  coach,
  toggle,
}: {
  busy: boolean;
  error: string;
  previous?: StoryConfig;
  active: boolean;
  confirmReplace: boolean;
  saves: ReactNode;
  play: (s?: StoryConfig) => Promise<boolean>;
  resume: () => void;
  coach: boolean;
  toggle: (v: boolean) => void;
}) {
  const [game, set] = useState<StoryConfig>(() =>
    previous ? configOf(previous) : { setting: 'harbor', role: 'clerk', code: '202612' },
  );
  const [mode, show] = useState<'challenge' | 'story' | 'sandbox' | 'records' | null>(null);
  const [input, change] = useState('');
  const [problem, warn] = useState(false);
  const place = storySettings[game.setting],
    person = storyRoles[game.role];
  const collection = settings
    .flatMap((setting) => roles.map((role) => ({ setting, role, code: '' })))
    .filter((x) => best(x)).length;
  const go = (sandbox = false) => {
    if (active && confirmReplace) show(sandbox ? 'sandbox' : 'story');
    else void play(sandbox ? undefined : game);
  };
  return (
    <main className={`launch theme-${game.setting}`}>
      <header className="launch-top">
        <div className="wordmark">
          <svg width="29" height="29" viewBox="0 0 28 28" aria-hidden="true">
            <path d="M2 4H26L22 9H8V13H18L14 18H8V24H2Z" fill="currentColor" />
            <path d="M13 24L23 12H27L17 24Z" fill="var(--story)" />
          </svg>
          <span>
            FX <b>BATTLER</b>
          </span>
          <i />
          收盘之前
        </div>
        <div className="launch-menu">
          <button onClick={() => show('records')} aria-label="生涯记录">
            <Ticket size={16} />
            生涯记录 <span>{collection}/9</span>
          </button>
          {saves}
          <button onClick={() => go(true)} disabled={busy}>
            <Landmark size={15} />
            自由模式
          </button>
        </div>
      </header>
      {active && (
        <div className="resume-strip">
          当前一局已暂停，可先存档再换剧本。
          <button onClick={resume}>
            <RotateCcw size={14} />
            继续当前游戏
          </button>
        </div>
      )}
      <section className="prologue" aria-label="选择社会背景">
        <div className="launch-art" key={game.setting}>
          <StoryArt setting={game.setting} />
        </div>
        <div className="prologue-body" aria-live="polite">
          <div className="scene-eyebrow">
            <Radio size={16} /> {scenes[game.setting]} <i /> <time>09:00</time> 开盘
          </div>
          <h1>{place.title}</h1>
          <p>{place.summary}</p>
          <div className="scene-pair">
            {place.pair}
            <i />
            六小时
            <i />
            两次抉择
          </div>
        </div>
        <div className="scene-options">
          {settings.map((setting, i) => (
            <button
              key={setting}
              className={setting === game.setting ? 'selected' : ''}
              aria-pressed={game.setting === setting}
              onClick={() => set({ ...game, setting })}
            >
              <span>0{i + 1}</span>
              {storySettings[setting].title}
            </button>
          ))}
        </div>
      </section>
      <section className="casting" aria-label="人物背景">
        <div className="role-heading">
          <h2>选择你的角色</h2>
          <button onClick={() => show('challenge')}>
            <Users size={16} />
            好友挑战 <ChevronRight size={14} />
          </button>
        </div>
        <div className="roles">
          {roles.map((role) => {
            const p = storyRoles[role],
              selected = role === game.role;
            return (
              <button
                key={role}
                className="role-card"
                aria-pressed={selected}
                onClick={() => set({ ...game, role })}
              >
                <span className="portrait">
                  <Portrait role={role} />
                </span>
                <span className="role-text">
                  <b>
                    {p.name} <small>{p.title}</small>
                  </b>
                  <span>{p.summary}</span>
                  <strong>{p.capital.toLocaleString('en-US')} USD</strong>
                </span>
                {selected && (
                  <i>
                    <Check size={13} strokeWidth={3} />
                  </i>
                )}
              </button>
            );
          })}
        </div>
        <p className="mobile-bio">{person.summary}</p>
        <div className="contract-line">
          <span>{person.name}的约定</span>
          <div>
            盈利目标 <b>+${person.target}</b>
          </div>
          <div>
            最大回撤 <b>≤ ${person.risk}</b>
          </div>
          <div>
            信誉 <b>≥ 50</b>
          </div>
          <div>
            完整平仓 <b>≥ 1 笔</b>
          </div>
          {game.role === 'reporter' && (
            <div className="record-bonus">
              记录两通来电 <b>信誉 +10</b>
            </div>
          )}
        </div>
      </section>
      <footer className="launch-footer">
        <div className="code-pair">
          <button onClick={() => show('challenge')} title="输入好友的挑战码">
            挑战码 <b>{challenge(game)}</b>
          </button>
          <button
            aria-label="换个局号"
            title="随机生成另一条市场路径"
            onClick={() => set({ ...game, code: rollCode() })}
          >
            <Dices size={17} />
          </button>
        </div>
        <label className="guide-toggle">
          <input type="checkbox" checked={coach} onChange={(e) => toggle(e.target.checked)} />
          <BookOpen size={16} />
          新手引导
        </label>
        <button className="start-shift" disabled={busy} onClick={() => go()}>
          {busy ? '准备中…' : '开始交易日'} <ArrowRight size={20} />
        </button>
      </footer>
      {error && (
        <p role="alert" className="launch-error">
          {error}
        </p>
      )}
      <div className="launch-notes">
        <span>虚拟资金 · 模拟行情 · 单人剧情</span>
        <span>{import.meta.env.MODE === 'offline' ? '离线版 · ' : ''}V 1.0.1</span>
      </div>
      {mode && (
        <StoryDialog
          title={mode === 'challenge' ? '好友挑战' : mode === 'records' ? '生涯记录' : '开始新游戏'}
          blocked={busy}
          close={() => show(null)}
        >
          {mode === 'challenge' ? (
            <div className="dialog-copy">
              <h2>好友挑战</h2>
              <p>
                把挑战码发给朋友。两个人在各自设备上选择相同的市场和角色，各玩一局，收盘后比较成绩。
              </p>
              <div className="code-read">
                <strong>{challenge(game)}</strong>
                <CopyCode text={challenge(game)} />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const next = parseChallenge(input);
                  if (!next) {
                    warn(true);
                    return;
                  }
                  set(next);
                  change('');
                  show(null);
                }}
              >
                <label>
                  输入朋友的挑战码或粘贴战报
                  <input
                    type="text"
                    autoComplete="off"
                    placeholder="H1-202610"
                    value={input}
                    onChange={(e) => {
                      change(e.target.value);
                      warn(false);
                    }}
                    maxLength={500}
                  />
                </label>
                {problem && (
                  <p role="alert" className="negative">
                    找不到有效挑战码，请检查字母、角色编号和六位局号。
                  </p>
                )}
                <button className="story-button">应用挑战码</button>
              </form>
            </div>
          ) : mode === 'records' ? (
            <div className="dialog-copy">
              <h2>生涯记录　{collection} / 9</h2>
              <p>
                每个角色在三个剧本各留一份最高分。点一格可载入对应挑战码。成绩只保存在此浏览器。
              </p>
              <div className="career-grid">
                <span />
                {roles.map((r) => (
                  <b key={r}>{storyRoles[r].name}</b>
                ))}
                {settings.map((setting) => (
                  <div className="record-row" key={setting}>
                    <b>{storySettings[setting].title}</b>
                    {roles.map((role) => {
                      const data = best({ setting, role, code: '' });
                      return (
                        <button
                          key={role}
                          onClick={() => {
                            set({ setting, role, code: data?.code ?? game.code });
                            show(null);
                          }}
                          aria-label={storySettings[setting].title + ' ' + storyRoles[role].name}
                        >
                          {data ? (
                            <>
                              <strong>{data.grade}</strong> {data.score} 分
                            </>
                          ) : (
                            '未完成'
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="dialog-copy">
              <h2>替换当前游戏？</h2>
              <p>未保存的进度会丢失。可先关闭这个窗口，点「游戏存档」保存。</p>
              {error && (
                <p role="alert" className="negative">
                  {error}
                </p>
              )}
              <div className="story-actions">
                <button className="story-button ghost" disabled={busy} onClick={() => show(null)}>
                  取消
                </button>
                <button
                  className="story-button"
                  disabled={busy}
                  onClick={() => void play(mode === 'story' ? game : undefined)}
                >
                  确认开始
                </button>
              </div>
            </div>
          )}
        </StoryDialog>
      )}
    </main>
  );
}
