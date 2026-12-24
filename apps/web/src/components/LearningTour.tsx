import { useEffect, useRef, useState } from 'react';
import { entryPrice, lifeProfiles, tradingFeeRate, type Snapshot, type Pair } from '@fx/contracts';
import { startingUnits } from '../lib/story';
import { price, money } from '../lib/format';

type Destination = 'terminal' | 'economies' | 'events' | 'history';
const lessons = [
  { title: '读懂一组汇率', target: '.chart-panel', view: 'terminal' },
  { title: '看懂 K 线与时间', target: '.chart-panel', view: 'terminal' },
  { title: '先算敞口，再选杠杆', target: '.order-panel', view: 'terminal' },
  { title: '亲手开一笔小仓位', target: '.order-panel', view: 'terminal' },
  { title: '观察盈亏并平仓', target: '.positions-panel', view: 'terminal' },
  { title: '看事件如何进入经济', target: '.archive-panel', view: 'events' },
  { title: '分清现实数据与模拟', target: '.history-panel', view: 'history' },
] as const;
export function LearningTour({
  snapshot: s,
  pair,
  active,
  setActive,
  navigate,
}: {
  snapshot: Snapshot;
  pair: Pair;
  active: boolean;
  setActive: (v: boolean) => void;
  navigate: (v: Destination) => void;
}) {
  const [step, setStep] = useState(0),
    [answer, setAnswer] = useState('');
  const oldFills = useRef(new Set<string>());
  const session = useRef(s.sessionId);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (active) {
      oldFills.current = new Set(s.account.fills.map((f) => f.id));
      setStep(0);
      setAnswer('');
      navigate('terminal');
    }
    // Capture exactly when the player starts the guide, not every market tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  useEffect(() => {
    if (session.current !== s.sessionId) {
      session.current = s.sessionId;
      setActive(false);
    }
  }, [s.sessionId, setActive]);
  useEffect(() => {
    if (!active) return;
    const escape = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !document.querySelector('[aria-modal="true"]:not(dialog), dialog[open]')
      )
        setActive(false);
    };
    document.addEventListener('keydown', escape);
    const target = document.querySelector(lessons[step].target);
    target?.classList.add('tour-target');
    return () => {
      target?.classList.remove('tour-target');
      document.removeEventListener('keydown', escape);
    };
  }, [active, step, setActive]);
  if (!active) return null;
  const q = s.quotes.find((q) => q.pair === pair)!;
  const [base, quote] = pair.split('/');
  const baseEconomy = s.economies.find((e) => e.currency === base)!;
  // Use the ticket's suggested lot for this mode. Margin is denominated in USD
  // even when neither leg of the selected pair is USD.
  const units = s.life
    ? lifeProfiles[s.life.role].units
    : s.story
      ? startingUnits[s.story.role]
      : 1000;
  const quantity = units.toLocaleString('en-US');
  const exposure = baseEconomy.usdValue * units;
  const entryLoss = (exposure * (entryPrice(q, 'buy') - q.bid)) / q.mid;
  const affordable = exposure + exposure * tradingFeeRate + entryLoss <= s.account.freeMargin;
  const opened = s.account.fills.find((f) => !oldFills.current.has(f.id) && f.action === 'open');
  const closed =
    opened &&
    s.account.fills.some(
      (f) => f.positionId === opened.positionId && f.action !== 'open' && !f.remainingUnits,
    );
  const lesson = lessons[step];
  const go = (next: number) => {
    setStep(next);
    setAnswer('');
    navigate(lessons[next].view);
  };
  const locate = () => {
    navigate(lesson.view);
    setTimeout(
      () =>
        document
          .querySelector(lesson.target)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      60,
    );
  };
  const quiz = (question: string, correct: string, wrong: string, explanation: string) => (
    <div className="lesson-quiz">
      <strong>{question}</strong>
      <div>
        <button onClick={() => setAnswer(explanation)}>{correct}</button>
        <button onClick={() => setAnswer(`再想一下。${explanation}`)}>{wrong}</button>
      </div>
      {answer && <p role="status">{answer}</p>}
    </div>
  );
  return (
    <>
      <section ref={panel} className="panel learning-panel" aria-label="新手教程">
        <div className="context-heading">
          <span className="eyebrow">新手教程 · {step + 1} / 7</span>
          <button onClick={() => setActive(false)} aria-label="退出新手教程">
            退出 ×
          </button>
        </div>
        <div className="lesson-progress">
          {lessons.map((l, i) => (
            <button
              key={l.title}
              className={i === step ? 'active' : ''}
              aria-label={`教程第 ${i + 1} 步：${l.title}`}
              aria-current={i === step ? 'step' : undefined}
              onClick={() => go(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <h2>{lesson.title}</h2>
        {step === 0 && (
          <>
            <p>
              当前 {pair} = {price(q.mid, pair)}，意思是{' '}
              <b>
                1 {base} 可以兑换约 {price(q.mid, pair)} {quote}
              </b>
              。前面是基础货币，后面是计价货币。做多这组货币，期待前者相对后者升值；做空则相反。
            </p>
            {quiz(
              `做多 ${pair}，哪种方向通常有利？`,
              '这组报价上涨',
              '这组报价下跌',
              `做多持有 ${base} 对 ${quote} 的上涨敞口。盈利仍需覆盖点差和手续费。`,
            )}
          </>
        )}
        {step === 1 && (
          <>
            <p>
              每根蜡烛记录一段时间的开盘 O、最高 H、最低 L、收盘
              C。绿色代表收盘高于开盘，红色相反。试试「15
              分钟」、折线按钮、十字光标和展开图表；展开后按 Esc 收起。
            </p>
            <p>
              「5 分钟 K 线」是每根蜡烛的长度。顶部「1×」是游戏速度：现实 1 秒 = 游戏 1
              秒。暂停后价格不变；「推进一小时」会执行这段时间的行情、事件与强平检查。
            </p>
            {quiz(
              '把 K 线切成 1 小时，会让市场加速吗？',
              '不会，只改变图表聚合',
              '会，市场立即快 12 倍',
              '图表周期和模拟速度独立设置。',
            )}
          </>
        )}
        {step === 2 && (
          <>
            <p>
              以 {pair} 为例，买入 {quantity} {base} 的名义敞口约为 ${money(exposure)}。 选择 1×
              需要约 ${money(exposure)} 保证金，换成 10× 只需约 ${money(exposure / 10)}
              。交易数量相同时，杠杆不会改变这笔仓位的盈亏。
            </p>
            <p>
              净值 = 余额 + 浮动盈亏。可用保证金 = 净值 − 已用保证金。保证金水平 = 净值 ÷
              已用保证金，低于 50% 时系统会强平。
              {s.life && '生活费和交易资金分开记账，转入或转出的本金不计入交易盈亏。'}
            </p>
            {quiz(
              '同样 ' + quantity + ' 单位，从 1× 换成 10× 会怎样？',
              '占用更少保证金',
              '同一价格变化的盈亏再乘 10',
              '数量决定敞口；杠杆决定保证金。用释放的保证金继续加仓才会增大总敞口。',
            )}
          </>
        )}
        {step === 3 && (
          <>
            {!opened && (
              <p>
                {s.story?.status === 'finished' ? (
                  '本局已经收盘，可跳过练习，前往「交易复盘」查看结算。'
                ) : s.story?.status === 'choice' ? (
                  '请先答复来电，再继续开仓练习。'
                ) : !affordable ? (
                  <>
                    按 1× 买入 {quantity} {base} 的可用保证金不足。可以跳过这一步，继续观察行情。
                  </>
                ) : (
                  <>
                    在「下单」面板选择「市价单」和「做多 / 买入」，设置 <b>{quantity} 单位、1×</b>
                    。核对预计往返成本后，点击「买入做多 {base}
                    」。本局会保留这笔交易，也可以跳过练习。
                  </>
                )}
              </p>
            )}
            <p>
              买入按 ASK，平仓按
              BID，卖出相反。两者的差就是点差；另外还有手续费与滑点。因此即使暂停行情，刚开仓也通常显示小额亏损。
            </p>
            <div className="lesson-result" role="status">
              {opened
                ? `已记录练习开仓：${opened.pair} · ${opened.units} 单位。继续观察持仓。`
                : '等待你手动开仓，或选择下一步跳过。'}
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <p>
              在「当前持仓」找到刚才的交易，查看入场价、浮动盈亏和保证金。你可以运行或推进时间观察，再点击该行「平仓」。平仓将浮动盈亏结算到余额，并收取平仓手续费。
            </p>
            <p>
              当前净值 <b>${money(s.account.equity)}</b>，浮动盈亏{' '}
              <b>${money(s.account.unrealized)}</b>
              。教程不要求你盈利；平仓后可在「成交记录」核对两次成交和成本。
            </p>
            <div className="lesson-result" role="status">
              {closed
                ? '练习交易已平仓，可以去成交记录复盘。'
                : opened
                  ? '练习仓位尚未平仓；自动平仓也会计入本步。'
                  : '尚未记录教程中的开仓；可返回上一步，也可跳过。'}
            </div>
          </>
        )}
        {step === 5 && (
          <>
            <p>
              {s.story
                ? '剧情快讯在 09:00、10:00、12:00 和 14:00 发布。11:00 和 13:00 有来电，答复后才能继续推进。'
                : '开局有几条模拟背景。此后每 3 个游戏小时安排一份经济观察，另有随机突发事件。'}
              展开事件能看到市场预期、公布结果和传导链。高于预期的增长与高于预期的通胀，影响路径并不相同。
            </p>
            <p>
              在「经济体」查看内部状态、贸易联系和数据来源。
              {!s.story && '在「情景设置」可安排模拟事件，手动安排的情景会标明来源。'}
            </p>
            {quiz(
              '一个利好标题能保证汇率上涨吗？',
              '不能，要看预期差及其他因素',
              '能，消息好就买入',
              '市场同时受到估值、预期、资金流、风险与共同冲击影响。',
            )}
          </>
        )}
        {step === 6 && (
          <>
            <p>
              这里保存两年的日频参考汇率。新局用其中 18 种货币的历史收益估计波动和相关性。交易终端的
              K 线是本局合成行情。缺失币种不会用假曲线补齐。你可以选择货币对并下载日频 CSV。
            </p>
            <p>
              经济统计目前以 2023
              年为共同基准，之后由模型演化。压力指数与政策利率包含假设；「现实基准与扰动」能逐项查证。支持市价单、限价挂单、部分平仓和追踪止损。可通过「游戏存档」保存本局。
            </p>
          </>
        )}
        <div className="lesson-actions">
          <button onClick={locate}>定位本步操作区 ↗</button>
          <button disabled={step === 0} onClick={() => go(step - 1)}>
            上一步
          </button>
          <button
            className="primary-button"
            onClick={() => (step === 6 ? (setActive(false), navigate('terminal')) : go(step + 1))}
          >
            {step === 6 ? '完成教程，回到市场' : '下一步'}
          </button>
        </div>
      </section>
      <button
        className="back-to-lesson"
        onClick={() => panel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
      >
        返回教程 · {step + 1}/7 ↑
      </button>
    </>
  );
}
