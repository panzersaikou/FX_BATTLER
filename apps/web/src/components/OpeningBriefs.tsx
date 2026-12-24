import type { OpeningBrief } from '@fx/contracts';
export function OpeningBriefs({
  briefs,
  compact = false,
}: {
  briefs: OpeningBrief[];
  compact?: boolean;
}) {
  return (
    <section className="opening-briefs" aria-label="开局背景">
      <div className="context-heading">
        <h3>盘前简报</h3>
        <span className="subtle-badge">模拟背景</span>
      </div>
      <p className="muted">根据初始经济数据模拟，影响已计入开盘价。内容仅供模拟交易使用。</p>
      {(compact ? briefs.slice(0, 2) : briefs).map((b) => (
        <details key={b.id} className="opening-story">
          <summary>
            <span>
              {b.economy} · 开盘前 {b.hoursBeforeStart} 小时
            </span>
            <strong>{b.title}</strong>
          </summary>
          <p>{b.description}</p>
          <p className="watch-prompt">{b.watch}</p>
        </details>
      ))}
    </section>
  );
}
