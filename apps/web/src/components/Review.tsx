import { Download } from 'lucide-react';
import { EntryNote } from './Identity';
import { journalCsv, type Journal } from '../lib/journal';
import { clock, day, price, signed } from '../lib/format';

export function Review({ journal }: { journal: Journal }) {
  const { realized, gross, exits, costs, wins } = journal;
  function download() {
    const url = URL.createObjectURL(
      new Blob([journalCsv(journal)], { type: 'text/csv;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fx-battler-exits.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel review-panel" aria-label="平仓复盘">
      <div className="panel-title">
        <h2>
          平仓复盘 <small>USD</small>
        </h2>
        <button className="new-session" disabled={!exits.length} onClick={download}>
          <Download size={14} />
          导出平仓 CSV
        </button>
      </div>
      <div className="review-stats">
        <div>
          已实现净盈亏
          <strong className={realized > 0 ? 'positive' : realized < 0 ? 'negative' : ''}>
            {signed(realized, 4)}
          </strong>
        </div>
        <div>
          毛盈亏<strong>{signed(gross, 4)}</strong>
        </div>
        <div>
          已平仓双边手续费<strong>${costs.toFixed(4)}</strong>
        </div>
        <div>
          盈利平仓次数
          <strong>
            {wins} / {exits.length}
          </strong>
        </div>
      </div>
      <p className="muted">
        按每次平仓统计。净盈亏已扣除按数量分摊的开仓费和平仓费。点差和滑点已体现在成交价中。
      </p>
      {exits.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {[
                  '平仓时间',
                  '货币对 / 方向',
                  '数量',
                  '入场 → 出场',
                  '持有时长',
                  '平仓原因',
                  '双边费用',
                  '净盈亏',
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {exits.map(({ entry, fill, openingFee, net }) => {
                const seconds = Math.round((fill.minute - entry.minute) * 60);
                return (
                  <tr key={fill.id}>
                    <td>
                      D{day(fill.minute)} · {clock(fill.minute, true)}
                    </td>
                    <td>
                      {entry.pair} {entry.side === 'buy' ? '多' : '空'}
                      <EntryNote order={entry} review />
                    </td>
                    <td data-label="数量">{fill.units.toLocaleString()}</td>
                    <td>
                      {price(entry.price, entry.pair)} → {price(fill.price, entry.pair)}
                    </td>
                    <td>
                      {seconds < 60
                        ? seconds + ' 秒'
                        : Math.floor(seconds / 60) + ' 分 ' + (seconds % 60) + ' 秒'}
                    </td>
                    <td>
                      {fill.storyClose
                        ? '收盘结算'
                        : fill.action === 'liquidation'
                          ? '保证金强平'
                          : fill.trigger
                            ? { stopLoss: '止损', takeProfit: '止盈', trailingStop: '追踪止损' }[
                                fill.trigger.kind
                              ]
                            : fill.remainingUnits
                              ? '部分平仓'
                              : '手动平仓'}
                    </td>
                    <td data-label="费用">{(openingFee + fill.fee).toFixed(4)}</td>
                    <td data-label="净盈亏" className={net >= 0 ? 'positive' : 'negative'}>
                      {signed(net, 4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="empty-positions">平仓后可在此核对成交和费用。</div>
      )}
    </section>
  );
}
