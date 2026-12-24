import type { Fill } from '@fx/contracts';

// Each opening has one fill and any number of exits. Reconstruct the journal
// from the immutable fills, including saves created before net P&L reporting.
export function tradeJournal(fills: Fill[]) {
  const entries = new Map<string, Fill>();
  const exits = [];
  let realized = 0,
    wins = 0,
    gross = 0,
    costs = 0;
  for (let i = fills.length - 1; i >= 0; i--) {
    const fill = fills[i];
    if (fill.action === 'open') {
      entries.set(fill.positionId, fill);
      continue;
    }
    const entry = entries.get(fill.positionId);
    if (!entry) continue;
    const openingFee = (entry.fee * fill.units) / entry.units;
    const net = fill.pnl - fill.fee - openingFee;
    realized += net;
    costs += fill.fee + openingFee;
    gross += fill.pnl;
    if (net > 0) wins++;
    exits.push({ fill, entry, openingFee, net });
  }
  return { realized, wins, costs, gross, exits: exits.reverse() };
}
export type Journal = ReturnType<typeof tradeJournal>;
export function journalCsv(journal: Journal) {
  const rows = [
    'position_id,pair,direction,opened_second,closed_second,units,entry,exit,gross_usd,opening_fee_usd,closing_fee_usd,net_usd,reason',
  ];
  for (const { entry, fill, openingFee, net } of journal.exits) {
    rows.push(
      [
        entry.positionId,
        entry.pair,
        entry.side,
        Math.round(entry.minute * 60),
        Math.round(fill.minute * 60),
        fill.units,
        entry.price,
        fill.price,
        fill.pnl,
        openingFee,
        fill.fee,
        net,
        fill.storyClose ? 'storyClose' : (fill.trigger?.kind ?? fill.action),
      ].join(','),
    );
  }
  return rows.join('\r\n');
}
