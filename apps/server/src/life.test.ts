import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
  lifeProfiles,
  maxWithdrawal,
  type LifeRole,
  type Snapshot,
  type AgentProvider,
} from '@fx/contracts';
import { accountView, economy, historicalBaseline, quote } from '@fx/simulation';
import { createApp } from './app';
import { Session, type GameSave } from './session';

function game(life?: LifeRole, now = () => 0) {
  const baseline = {
    ...historicalBaseline(),
    roster: ['USD', 'JPY', 'GBP', 'EUR', 'CHF'] as const,
  };
  return new Session(undefined, baseline, { life, now, seed: 73 });
}
const transfer = (kind: 'deposit' | 'withdraw', usd: number) => ({
  kind,
  usd,
  requestId: randomUUID(),
});
const purchase = () => ({ kind: 'purchase', requestId: randomUUID() }) as const;
const trade = () =>
  ({ requestId: randomUUID(), pair: 'USD/JPY', side: 'buy', units: 100, leverage: 1 }) as const;
function reload(saved: GameSave) {
  return new Session(undefined, undefined, { restore: JSON.parse(JSON.stringify(saved)) });
}

it('uses profile capital and pair, attributes market and pending orders and leaves unselected sessions unchanged', async () => {
  const sandbox = game();
  expect(sandbox.account.initialBalance).toBe(10000);
  expect(sandbox.snapshot('USD/JPY').life).toBeUndefined();
  expect(() => sandbox.lifeAction(purchase())).toThrow('生活');
  await expect(sandbox.control({ step: 'nextHour' })).rejects.toThrow();
  expect(sandbox.world.minute).toBe(0);
  for (const role of ['rin', 'sora', 'kei'] as const) {
    const s = game(role);
    const p = lifeProfiles[role];
    expect(s.initialPair).toBe(p.pair);
    expect(s.account.initialBalance).toBe(p.capital);
    expect(s.account.balance).toBe(p.capital);
    expect(s.compactSnapshot(p.pair).life).toMatchObject({
      role,
      wallet: p.wallet,
      through: 0,
      purchased: false,
      netDeposits: 0,
      entries: [],
    });
    expect(s.world.economies).toEqual(sandbox.world.economies);
    expect(() => s.order({ ...trade(), trader: 'self' })).toThrow('角色');
    const request = trade();
    s.order(request);
    s.order({ ...request, trader: role });
    s.order({ ...trade(), limitPrice: 1 });
    expect(s.account.positions).toHaveLength(1);
    expect(s.account.positions[0].trader).toBe(role);
    expect(s.account.fills[0].trader).toBe(role);
    expect(s.account.limitOrders[0].trader).toBe(role);
    expect(s.capture(p.pair).info.life).toBe(role);
  }
});

it('settles on simulated hours only, including partial-hour jumps, arrears and save boundaries', async () => {
  let now = 0;
  const s = game('rin', () => now);
  const ask = quote(s.world, 'USD/JPY').ask;
  const deposit = transfer('deposit', Math.floor((18000 - 50) / ask));
  s.lifeAction(deposit);
  const startingWallet = s.life!.wallet;
  const cash = s.account.balance;
  expect(startingWallet).toBeGreaterThanOrEqual(0);
  await s.control({ running: true, speed: 300 });
  expect(() => s.lifeAction(transfer('withdraw', 50))).toThrow('暂停');
  await expect(s.control({ step: 'nextHour' })).rejects.toThrow();
  now += 30123;
  await s.control({ running: false });
  expect(s.world.minute).toBeGreaterThan(120);
  expect(s.life!.through).toBe(120);
  expect(s.life!.wallet).toBe(startingWallet);
  const copy = reload(s.capture('USD/JPY'));
  await copy.control({ step: 'nextHour' });
  expect(copy.world.minute).toBe(180);
  expect(copy.life!.wallet).toBe(startingWallet - 620);
  expect(copy.life!.wallet).toBeLessThan(0);
  expect(copy.account.balance).toBe(cash);
  expect(() => copy.lifeAction(transfer('deposit', 1))).toThrow('不足');
  const afterLunch = reload(copy.capture('USD/JPY'));
  afterLunch.lifeAction(deposit);
  await afterLunch.control({ step: 'nextHour' });
  expect(afterLunch.world.minute).toBe(240);
  await afterLunch.advanceSeconds(3 * 3600);
  expect(afterLunch.life!.wallet).toBe(startingWallet - 620 + 7600);
  expect(afterLunch.life!.entries.map((e) => e.kind)).toEqual(['income', 'expense', 'deposit']);
  expect(afterLunch.account.balance).toBe(cash);
});

it('converts foreign receipts on the final bid of an event hour and charges purchases on ask', async () => {
  const s = game('kei');
  await s.advanceSeconds(6 * 3600);
  const q = quote(s.world, 'CHF/EUR');
  const receipt = s.life!.entries[0];
  expect(receipt).toMatchObject({
    minute: 360,
    kind: 'income',
    source: { currency: 'CHF', amount: 830, rate: q.bid },
  });
  expect(receipt.change).toBe(Math.floor(830 * q.bid * 100) / 100);
  const cmd = purchase();
  s.lifeAction(cmd);
  expect(s.life!.entries[0]).toMatchObject({
    kind: 'purchase',
    change: -Math.ceil(320 * q.ask * 100) / 100,
    source: { amount: 320, currency: 'CHF', rate: q.ask },
  });
  const restored = reload(s.capture(s.initialPair));
  restored.lifeAction(cmd);
  expect(() => restored.lifeAction(purchase())).toThrow('已经购买');
  expect(restored.life).toEqual(s.life);
  expect(restored.account.balance).toBe(8100);
});

it('prevents unaffordable purchases and unbacked transfers, preserving receipt keys past the journal limit', () => {
  const s = game('rin');
  const cmd = transfer('deposit', 100);
  const first = purchase();
  const rate = quote(s.world, 'USD/JPY');
  s.lifeAction(cmd);
  const remaining = 18000 - Math.ceil(100 * rate.ask);
  expect(s.life!.wallet).toBe(remaining);
  expect(() => s.lifeAction(first)).toThrow('不足');
  expect(() => s.lifeAction(transfer('deposit', 1000))).toThrow('不足');
  expect(() => s.lifeAction({ ...cmd, usd: 1 })).toThrow('重复');
  expect(s.life!.purchased).toBe(false);
  expect(s.life!.entries).toHaveLength(1);
  s.lifeAction(transfer('withdraw', 100));
  expect(s.life!.wallet).toBe(remaining + Math.floor(100 * rate.bid));
  s.lifeAction(first);
  for (let i = 0; i < 45; i++) {
    s.lifeAction(transfer('deposit', 1.23));
    s.lifeAction(transfer('withdraw', 1.23));
  }
  expect(s.life!.entries).toHaveLength(80);
  expect(s.life!.netDeposits).toBe(0);
  const restored = reload(s.capture('USD/JPY'));
  restored.lifeAction(cmd);
  restored.lifeAction(first);
  expect(restored.life).toEqual(s.life);
  expect(() => restored.lifeAction(purchase())).toThrow();
});

it('cannot withdraw margin or unrealized profits, and revalues an identical amount after every withdrawal', () => {
  const s = game('rin');
  s.order({ ...trade(), units: 700 });
  const max = maxWithdrawal(accountView(s.world, s.account));
  expect(max).toBeLessThan(100);
  expect(() => s.lifeAction(transfer('withdraw', Number((max + 0.01).toFixed(2))))).toThrow(
    '保证金',
  );
  s.lifeAction(transfer('withdraw', max));
  expect(() => s.lifeAction(transfer('withdraw', 1))).toThrow();
  const exact = game('rin');
  exact.lifeAction(transfer('withdraw', 792.12));
  expect(exact.account.balance).toBe(7.88);
  exact.lifeAction(transfer('withdraw', 7.88));
  expect(exact.account.balance).toBe(0);
  expect(exact.life!.netDeposits).toBe(-800);
  const cents = game('rin');
  cents.lifeAction(transfer('withdraw', 798.87));
  expect(cents.account.balance).toBe(1.13);
  cents.lifeAction(transfer('withdraw', 1.13));
  expect(cents.account.balance).toBe(0);
  const second = game('rin');
  second.order({ ...trade(), leverage: 20 });
  economy(second.world, 'JPY').usdValue *= 0.5;
  expect(accountView(second.world, second.account).freeMargin).toBeGreaterThan(800);
  expect(() => second.lifeAction(transfer('withdraw', 800))).toThrow();
});

it('refuses inconsistent saved profiles, clocks, broker totals, entries and receipt amounts', () => {
  const s = game('sora');
  s.lifeAction(transfer('deposit', 10));
  const save = s.capture(s.initialPair);
  expect(reload(save).life).toEqual(s.life);
  for (const damage of [
    (f: GameSave) => {
      f.info.life = 'kei';
    },
    (f: GameSave) => {
      f.life!.through = 60;
    },
    (f: GameSave) => {
      f.account.balance += 1;
    },
    (f: GameSave) => {
      f.life!.netDeposits += 1;
    },
    (f: GameSave) => {
      f.life!.wallet = -1;
    },
    (f: GameSave) => {
      f.life!.entries[0].source!.amount = 11;
    },
    (f: GameSave) => {
      f.life!.purchased = true;
    },
    (f: GameSave) => {
      f.requests = [];
    },
  ]) {
    const broken = structuredClone(save);
    damage(broken);
    expect(() => reload(broken)).toThrow('生活');
  }
});

it('isolates personal finance from the external event provider', async () => {
  const generate = vi.fn<AgentProvider['generate']>(async () => ({
    decision: 'reject',
    reason: '没有新信息',
    event: null,
  }));
  const s = new Session(undefined, undefined, {
    life: 'sora',
    externalProvider: { generate },
    agentMode: 'external',
  });
  try {
    s.lifeAction(purchase());
    await s.direct('report');
    expect(generate).toHaveBeenCalledOnce();
    const data = JSON.stringify(generate.mock.calls[0]);
    for (const field of ['"life"', '"wallet"', '"netDeposits"', lifeProfiles.sora.wish.label])
      expect(data).not.toContain(field);
  } finally {
    s.dispose();
  }
});

it('rejects mixed modes and forged fields, serializes competing HTTP transfers and returns compact state', async () => {
  const app = createApp({ timer: false });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    for (const payload of [
      { life: 'self' },
      { life: 'rin', baseline: 'reference' },
      { life: 'sora', story: { code: '202612', setting: 'harbor', role: 'clerk' } },
    ]) {
      expect((await post('/api/sessions', payload)).statusCode).toBe(400);
    }
    const opened = (await post('/api/sessions', { life: 'rin' })).json<Snapshot>();
    expect(opened.chartPair).toBe('USD/JPY');
    const base = '/api/sessions/' + opened.sessionId;
    const call = (x: object) => post(base + '/life', x);
    const request = transfer('withdraw', 500);
    for (const bad of [
      { ...request, usd: 1.001 },
      { ...request, usd: -1 },
      { ...request, rate: 1 },
      { ...purchase(), usd: 1 },
    ]) {
      expect((await call(bad)).statusCode).toBe(400);
    }
    const requests = [request, { ...request, requestId: randomUUID() }];
    const responses = await Promise.all(requests.map(call));
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    const winner = requests[responses.findIndex((r) => r.statusCode === 200)];
    expect((await call(winner)).statusCode).toBe(200);
    const compact = (await app.inject(base + '?compact=1')).json<Snapshot>();
    expect(compact.life?.netDeposits).toBe(-500);
    expect(compact.life?.entries).toHaveLength(1);
    expect(compact.account.balance).toBe(300);
    expect((await app.inject(base + '?since=USD%2FJPY@' + compact.revision)).statusCode).toBe(204);
  } finally {
    await app.close();
  }
});
