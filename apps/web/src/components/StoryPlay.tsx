import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronRight,
  PhoneCall,
  Radio,
  RotateCcw,
  SkipForward,
  X,
} from 'lucide-react';
import {
  storyRoles,
  storySettings,
  type Snapshot,
  type StoryConfig,
  type StoryState,
} from '@fx/contracts';
import { clock, money, signed } from '../lib/format';
import { challenge, configOf, record } from '../lib/story';
import { Portrait } from './Portrait';
import { StoryArt } from './StoryArt';
import { CopyCode, StoryDialog } from './StoryDialog';

type SnapshotWithStory = { s: Snapshot; story: StoryState };
type Task = 'order' | 'positions' | 'time' | 'events' | 'review';

function goalRows(story: StoryState, change: number) {
  const profit = Math.round(change * 100) / 100;
  const loss = Math.round(story.drawdown * 100) / 100;
  return [
    { name: '净盈亏', value: signed(profit) + ' / +' + story.target, ok: profit >= story.target },
    { name: '最大回撤', value: money(loss) + ' / ' + story.risk, ok: loss <= story.risk },
    { name: '信誉', value: story.reputation + ' / 50', ok: story.reputation >= 50 },
    { name: '完整平仓', value: story.completed + ' / 1', ok: story.completed >= 1 },
  ];
}

function Goals({ story, s }: SnapshotWithStory) {
  const change = s.account.equity - s.account.initialBalance;
  return (
    <ul className="story-goals">
      {goalRows(story, change).map((g) => (
        <li className={g.ok ? 'ok' : ''} key={g.name}>
          <span>
            {g.ok ? <Check size={14} /> : <i />}
            {g.name}
          </span>
          <b>{g.value}</b>
        </li>
      ))}
    </ul>
  );
}

export function StoryLog({ story }: { story: StoryState }) {
  return (
    <section className="panel story-log">
      <div className="panel-title">
        <h2>交班手记</h2>
        <span className="muted">{challenge(story)}</span>
      </div>
      <p>{storyRoles[story.role].summary}</p>
      {[0, 1].map((i) => {
        const d = story.history[i];
        return (
          <div className="story-history" key={i}>
            <b>{i === 0 ? '11:00' : '13:00'}</b>
            <span>
              {d ? (
                <>
                  <strong>{d.label}</strong>
                  {d.effect}
                </>
              ) : story.choice?.stage === i + 1 ? (
                '来电等待答复'
              ) : (
                '等待来电'
              )}
            </span>
          </div>
        );
      })}
      <div className="story-history">
        <b>15:00</b>
        <span>{story.result?.title ?? '自动撤销挂单、平仓并结算'}</span>
      </div>
    </section>
  );
}

function nextLesson(s: Snapshot, story: StoryState): [string, string, Task] {
  const active = s.account.positions[0];
  if (!s.account.fills.length) {
    if (s.account.limitOrders.some((o) => o.status === 'pending'))
      return [
        '限价单要等价格触及才成交。推进一小时，到「限价挂单」查看结果。',
        '推进一小时',
        'time',
      ];
    return [
      '先读快讯。看涨选做多，看跌选做空。保留默认数量和 1×，下一笔市价单。',
      '去下单',
      'order',
    ];
  }
  if (active) {
    if (Math.abs(active.openedAt - s.minute) < 0.01)
      return [
        '已开仓。买卖价差和费用会让净值先减少。推进一小时，看看这笔交易怎样变化。',
        '推进一小时',
        'time',
      ];
    return [
      s.minute >= 300
        ? '收盘将自动平仓并扣费。现在可以手动平仓，也可以点 +1h 等待收盘。'
        : '价格已经变化。平仓可锁定盈亏，继续持有可设止损。点 +1h 等下一条消息。',
      '查看持仓',
      'positions',
    ];
  }
  if (story.completed)
    return [
      '已完成整笔平仓。复盘能查到扣费后赚了多少。点 +1h 继续，电话响起时行情会暂停。',
      '查看复盘',
      'review',
    ];
  return ['点击 +1h 观察市场变化，留意下一通来电。', '推进一小时', 'time'];
}

export function StoryPlay({
  s,
  story,
  busy,
  error,
  act,
  jump,
  coach,
  toggle,
  home,
  again,
  terminal,
}: SnapshotWithStory & {
  busy: boolean;
  error: string;
  act: (path: string, body: unknown, message?: string) => Promise<boolean>;
  jump: (task: Task) => void;
  coach: boolean;
  toggle: (v: boolean) => void;
  home: () => void;
  again: (config: StoryConfig) => void;
  terminal: boolean;
}) {
  const [display, set] = useState<'info' | 'call' | 'ending' | null>(null);
  const { choice, result, setting, role } = story;
  const [saved, setSaved] = useState<number>();
  const current = storySettings[setting];
  const person = storyRoles[role];
  const next = 120 * (story.history.length + 1);
  const [tip, action, task] = nextLesson(s, story);
  useEffect(() => {
    if (story.status === 'choice') set('call');
    if (story.status === 'finished') {
      set('ending');
      setSaved(record(story)?.score);
    }
  }, [story.status]);
  const close = () => set(null);
  const headline = s.events[0];
  const details = () => set(choice ? 'call' : result ? 'ending' : 'info');
  return (
    <section className={`story-live theme-${setting}`} aria-label="剧情进度">
      <div className="live-band">
        <span className="live-portrait">
          <Portrait role={role} />
        </span>
        <button onClick={details} className="live-title">
          <span>
            {person.name}　{current.title}
          </span>
          <small>
            {result
              ? '收盘成绩 ' + result.grade
              : choice
                ? '等待答复'
                : clock(next) + (next === 360 ? ' 收盘' : ' 来电')}{' '}
            <ChevronRight size={12} />
          </small>
        </button>
        <div className="session-track" aria-label="交易日时间线">
          <div>
            <b style={{ width: s.minute / 3.6 + '%' }} />
            {[0, 120, 240, 360].map((t) => (
              <i key={t} style={{ left: t / 3.6 + '%' }} className={t <= s.minute ? 'lit' : ''}>
                <span>{clock(t)}</span>
              </i>
            ))}
          </div>
        </div>
        <Goals s={s} story={story} />
        <button className="story-button live-open" onClick={details}>
          {choice ? (
            <>
              <PhoneCall size={15} />
              接听来电
            </>
          ) : result ? (
            '收盘战报'
          ) : (
            '任务手册'
          )}
        </button>
      </div>
      {terminal && !result && (
        <div className="story-wire">
          {headline && (
            <button
              onClick={() => jump('events')}
              className="wire-news"
              key={headline.id}
              title={headline.description}
            >
              <Radio size={15} />
              {clock(headline.minute)}　{headline.title}
              <ChevronRight size={14} />
            </button>
          )}
          {choice ? (
            <span>时间已暂停。接听来电并做出决定后才能继续。</span>
          ) : coach ? (
            <div className="wire-coach">
              <span>{tip}</span>
              <button className="coach-next" disabled={busy} onClick={() => jump(task)}>
                {action}
                {task === 'time' ? <SkipForward size={14} /> : <ArrowRight size={14} />}
              </button>
              <button aria-label="收起随行引导" onClick={() => toggle(false)}>
                <X size={14} />
              </button>
            </div>
          ) : (
            <button className="coach-next" onClick={() => toggle(true)}>
              <BookOpen size={14} />
              随行引导
            </button>
          )}
        </div>
      )}
      {display && (
        <StoryDialog
          title={display === 'call' ? '来电抉择' : display === 'ending' ? '收盘战报' : '任务手册'}
          blocked={busy}
          close={close}
        >
          <div className="dialog-scene">
            <StoryArt setting={setting} />
            <div>
              <small>
                {current.title}　/　{clock(s.minute)}
              </small>
              <h2>{choice ? '一通来电' : result ? '收盘战报' : '任务手册'}</h2>
            </div>
          </div>
          <div className="dialog-copy">
            {choice ? (
              <div className="call-dialog">
                <span className="caller">
                  <PhoneCall size={15} />
                  {choice.speaker} <small>{choice.stage} / 2</small>
                </span>
                <h2>{choice.title}</h2>
                <p>「{choice.text}」</p>
                <Goals s={s} story={story} />
                {choice.options.map((opt, i) => (
                  <button
                    key={i}
                    disabled={busy}
                    className="decision"
                    onClick={async () => {
                      if (
                        await act(
                          'story',
                          { stage: choice.stage, option: i },
                          opt.label + ' · ' + opt.effect,
                        )
                      )
                        close();
                    }}
                  >
                    <b>{i === 0 ? 'A' : 'B'}</b>
                    <span>
                      {opt.label}
                      <small>{opt.effect}</small>
                    </span>
                    <ChevronRight size={17} />
                  </button>
                ))}
                <button className="story-back" onClick={close}>
                  先看行情，暂不答复
                </button>
              </div>
            ) : result ? (
              <div className="story-ending">
                <div className="grade">
                  <b>{result.grade}</b>
                  <div>
                    <h2>{result.title}</h2>
                    <span>
                      {person.name} · {result.score} 分
                      {saved !== undefined ? '　生涯最佳 ' + saved + ' 分' : ''}
                    </span>
                  </div>
                </div>
                <p>{result.text}</p>
                <Goals story={story} s={s} />
                {story.history.map((d) => (
                  <div key={d.stage} className="debrief">
                    <b>{d.label}</b>
                    <span>{d.effect}</span>
                  </div>
                ))}
                <div className="code-read">
                  <strong>{challenge(story)}</strong>
                  <CopyCode
                    label="复制战报"
                    text={`FX BATTLER · ${challenge(story)} · ${current.title} / ${person.name} · ${result.grade} 级 ${result.score} 分 · 净盈亏 ${signed(result.profit)} USD · 最大回撤 ${money(story.drawdown)} USD · 信誉 ${story.reputation}`}
                  />
                </div>
                <div className="story-actions">
                  <button
                    className="story-button ghost"
                    onClick={() => {
                      close();
                      jump('review');
                    }}
                  >
                    复盘明细
                  </button>
                  <button
                    disabled={busy}
                    className="story-button ghost"
                    onClick={() => again(configOf(story))}
                  >
                    <RotateCcw size={14} />
                    同局重试
                  </button>
                  <button disabled={busy} className="story-button" onClick={home}>
                    换个故事
                  </button>
                </div>
              </div>
            ) : (
              <>
                <h2>
                  {person.name} · {person.title}
                </h2>
                <p>
                  {person.summary}
                  {role === 'reporter'
                    ? '第二通来电答复后，因公开记录两次选择，额外获得 10 点信誉。'
                    : ''}
                </p>
                <Goals story={story} s={s} />
                <p>
                  用 ${person.capital.toLocaleString('en-US')} 虚拟美元值班到 15:00。重点关注{' '}
                  {current.pair}。11:00 和 13:00 会有人向你求助，决定会改变目标或回撤上限。
                </p>
                <p>
                  交易日内至少完整平仓一次，扣费后净利润达到目标，信誉至少
                  50，最大回撤不超预算，才能获得 A。想拿 S，还要信誉至少 70，回撤不超过预算的一半。
                </p>
                <p>
                  回撤按净值从最高点到之后低点的最大跌幅计算，单位为美元。15:00
                  所有挂单撤销，持仓按当时的行情结算。
                </p>
                <div className="code-read">
                  <strong>{challenge(story)}</strong>
                  <CopyCode text={challenge(story)} />
                </div>
                <div className="story-actions">
                  <button className="story-button ghost" onClick={() => toggle(!coach)}>
                    {coach ? '关闭' : '开启'}随行引导
                  </button>
                  <button className="story-button" onClick={close}>
                    回到交易台
                  </button>
                </div>
              </>
            )}
            {error && (
              <p className="negative" role="alert">
                {error}
              </p>
            )}
          </div>
        </StoryDialog>
      )}
    </section>
  );
}
