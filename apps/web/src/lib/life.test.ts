import { it, expect } from 'vitest';
import {
  actionEntry,
  billEntry,
  lifeProfiles,
  maxWithdrawal,
  type LifeState,
  type Quote,
} from '@fx/contracts';
import { createWorld, createAccount, accountView } from '@fx/simulation';
import { forecast, cash, when, tradingResult } from './life';

const profile = (role: LifeState['role']): LifeState => ({
  role,
  wallet: lifeProfiles[role].wallet,
  netDeposits: 0,
  purchased: false,
  through: 0,
  entries: [],
});
const world = createWorld(918, undefined, { roster: ['USD', 'EUR', 'JPY'] });
const account = accountView(world, createAccount());
const fx: Quote = {
  pair: 'GBP/JPY',
  bid: 168.121,
  ask: 168.129,
  mid: 168.125,
  changePct: 0,
  spreadBps: 0.5,
};
it('forecasts through the inclusive seventh day without repeating an already posted meal', () => {
  const life = profile('rin');
  const plan = forecast(life, 0, []);
  expect(plan.entries).toHaveLength(10);
  expect(plan.entries.slice(0, 2).map((e) => e.balance)).toEqual([17380, 24980]);
  expect(plan.lowest).toBe(17380);
  expect(plan.balance).toBe(17960);
  expect(life.entries).toEqual([]);
  expect(life.wallet).toBe(18000);
  const noon = forecast({ ...life, wallet: 17380 }, 180, []);
  expect(noon.entries[0].minute).toBe(420);
  expect(noon.entries.at(-1)?.minute).toBe(180 + 7 * 1440);
  expect(when(1380, 180)).toBe('明天 08:00');
  expect(when(180, 1380)).toBe('昨天 12:00');
});
it('shows a temporary shortfall despite positive cash after payday and leaves the current wallet intact', () => {
  const life = { ...profile('rin'), wallet: 0 };
  const plan = forecast(life, 180 - 1 / 60, []);
  expect(plan.lowest).toBe(-620);
  expect(plan.entries[1].balance).toBe(6980);
  expect(cash(plan.lowest, 'JPY')).toBe('−¥620');
  expect(cash(10.1, 'EUR', true)).toBe('+€10.10');
  expect(cash(830, 'CHF')).toBe('CHF 830.00');
  expect(life.wallet).toBe(0);
});
it('uses executable bid for sterling fees received and ask for foreign purchases and subscriptions', () => {
  const life = profile('sora');
  const plan = forecast(life, 0, [fx]);
  const [, , , sub] = lifeProfiles.sora.bills;
  expect(plan.entries[1].change).toEqual(35305);
  expect(billEntry('sora', sub, 0, life.wallet, [fx]).change).toEqual(-2354);
  expect(actionEntry(life, { kind: 'purchase', requestId: 'example' }, 0, [fx]).change).toEqual(
    -22698,
  );
  expect(() => forecast(life, 0, [])).toThrow('换汇报价');
});
it('keeps transfers neutral and caps withdrawals at the lesser of available margin and cash', () => {
  const life = profile('rin');
  for (const n of [7.89, -1.13, 0.01, 100.99]) {
    const a = { ...account, initialBalance: 800, equity: 800 + n };
    expect(tradingResult(a, { ...life, netDeposits: n })).toBe(0);
    expect(
      tradingResult({ ...a, equity: a.equity - 2.812 }, { ...life, netDeposits: n }),
    ).toBeCloseTo(-2.812, 8);
  }
  for (const [freeMargin, balance, limit] of [
    [1.13, 10, 1.13],
    [7.889, 10, 7.88],
    [13, 1.13, 1.13],
    [-1, 2, 0],
    [1.12999, 6, 1.12],
  ]) {
    expect(maxWithdrawal({ ...account, freeMargin, balance })).toBe(limit);
  }
});
