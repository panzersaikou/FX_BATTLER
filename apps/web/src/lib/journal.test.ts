import { it, expect } from 'vitest';
import {
  createAccount,
  createWorld,
  accountView,
  openPosition,
  closePosition,
  economy,
} from '@fx/simulation';
import { tradeJournal, journalCsv } from './journal';
it('reconciles partial cross-currency exits and liquidation to the last cent without counting entry costs twice', () => {
  const world = createWorld(31, undefined, { roster: ['USD', 'EUR', 'JPY'] });
  const account = createAccount();
  const p = openPosition(world, account, {
    pair: 'EUR/JPY',
    requestId: crypto.randomUUID(),
    leverage: 5,
    units: 1301,
    side: 'sell',
  });
  const firstFee = p.entryFee;
  economy(world, 'JPY').usdValue *= 1.04;
  closePosition(world, account, p.id, undefined, 317);
  const view = accountView(world, account);
  const partial = tradeJournal(view.fills);
  expect(partial.exits).toHaveLength(1);
  expect(partial.exits[0].openingFee).toBeCloseTo((firstFee * 317) / 1301, 12);
  expect(partial.realized + view.unrealized - p.entryFee).toBeCloseTo(
    view.equity - view.initialBalance,
    9,
  );
  economy(world, 'JPY').usdValue *= 0.9;
  closePosition(world, account, p.id, 'liquidation');
  const journal = tradeJournal(account.fills);
  expect(journal.wins).toBe(1);
  expect(journal.costs).toBeCloseTo(accountView(world, account).feesPaid, 12);
  expect(journal.realized).toBeCloseTo(account.balance - account.initialBalance, 9);
  expect(journalCsv(journal).split('\r\n')).toHaveLength(3);
  expect(journalCsv(journal)).toContain('liquidation');
});
