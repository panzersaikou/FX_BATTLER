import { useState } from 'react';
import { storySettings, type StoryState } from '@fx/contracts';
import { clock, money, price, signed } from '../lib/format';

// Each point is taken after the dispatch and automatic orders, before the
// player makes another decision. At 15:00 it includes automatic closing costs.
export function StoryReplay({ story, capital }: { story: StoryState; capital: number }) {
  const [selected, select] = useState<number | null>(null);
  const { moments, history } = story;
  const pair = storySettings[story.setting].pair;
  const i = selected ?? moments.length - 1;
  const current = moments[i];
  if (!current) return null;
  const decision = history.find((d) => d.stage * 120 === current.minute);
  const changes = moments.map((m) => m.equity - capital);
  const lo = Math.min(-0.02, ...changes),
    hi = Math.max(0.02, ...changes);
  const level = (num: number) => 90 - ((num - lo) / (hi - lo)) * 80;
  const x = (n: number) => 100 * (n + 0.5);
  const coords = changes.map((m, n) => x(n) + ',' + level(m)).join(' ');
  return (
    <section className="panel day-review" aria-label="交易日回放">
      <div className="panel-title">
        <h2>交易日回放</h2>
        <span className="muted">选择整点查看净值与当时的消息</span>
      </div>
      <div className="replay-body">
        <div className="replay-plot">
          <svg viewBox="0 0 700 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="equity-area" x2="0" y2="1">
                <stop stopColor="var(--story)" stopOpacity=".22" />
                <stop offset="1" stopColor="var(--story)" stopOpacity="0" />
              </linearGradient>
            </defs>
            <line
              x1="0"
              y1={level(0)}
              x2="700"
              y2={level(0)}
              stroke="var(--outline)"
              strokeDasharray="3 4"
            />
            <polygon
              points={`50,100 ${coords} ${x(changes.length - 1)},100`}
              fill="url(#equity-area)"
            />
            <polyline
              points={coords}
              stroke="var(--story)"
              fill="none"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {Array.from({ length: 7 }, (_, n) => (
            <button
              key={n}
              disabled={!moments[n]}
              onClick={() => select(n)}
              aria-pressed={n === i}
              aria-label={clock(n * 60) + ' 整点净值'}
            >
              {moments[n] && <i style={{ top: level(changes[n]) + '%' }} />}
              <span>{clock(n * 60)}</span>
            </button>
          ))}
        </div>
        <div className="replay-note" aria-live="polite">
          <div>
            <time>{clock(current.minute)}</time>　{pair}　{price(current.mid, pair)}
          </div>
          <h3>
            {current.headline ??
              decision?.title ??
              (current.minute === 360 ? '收盘结算' : '等待答复')}
          </h3>
          {decision && (
            <p>
              {decision.label} · {decision.effect}
            </p>
          )}
          <span>
            账户净值　${money(current.equity)}　
            <b className={changes[i] < 0 ? 'negative' : changes[i] > 0 ? 'positive' : ''}>
              {signed(changes[i])}
            </b>
          </span>
        </div>
      </div>
      <p className="muted">
        整点快照包含当时浮动盈亏，虚线代表起始资金。最大回撤按逐秒行情和成交计算，可能发生在两个整点之间。
      </p>
    </section>
  );
}
