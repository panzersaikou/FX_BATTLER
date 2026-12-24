import { expect, it } from 'vitest';
import { orderSchema, type OrderRequest } from '@fx/contracts';
import {
  accountView,
  cancelLimit,
  closePosition,
  createAccount,
  createWorld,
  economy,
  quote,
  openPosition,
  setProtection,
  settlePositions,
  submitOrder,
} from './index';

function setup() {
  const w = createWorld(482, undefined, { roster: ['USD', 'EUR', 'JPY'] });
  const a = createAccount();
  const base = economy(w, 'EUR');
  const q = () => quote(w, 'EUR/USD');
  const order = (patch: Partial<OrderRequest> = {}): OrderRequest => ({
    requestId: crypto.randomUUID(),
    pair: 'EUR/USD',
    side: 'buy',
    units: 1000,
    leverage: 5,
    ...patch,
  });
  return { w, a, base, q, order };
}

it.each(['buy', 'sell'] as const)(
  'rests a %s limit and fills at a better quote after a gap',
  (side) => {
    const { w, a, base, q, order } = setup();
    const dir = side === 'buy' ? 1 : -1;
    const limitPrice = q().mid * (1 - dir * 0.01);
    submitOrder(w, a, order({ side, limitPrice, trailingStopPct: 1 }));
    settlePositions(w, a);
    expect(a.limitOrders[0].status).toBe('pending');
    expect(accountView(w, a).freeMargin).toBe(10000);
    expect(a.fills).toHaveLength(0);
    base.usdValue *= 1 - dir * 0.02;
    settlePositions(w, a);
    settlePositions(w, a);
    expect(a.fills).toHaveLength(1);
    expect((limitPrice - a.fills[0].price) * dir).toBeGreaterThan(0);
    expect(a.fills[0].limitPrice).toBe(limitPrice);
    expect(a.limitOrders[0]).toMatchObject({ status: 'filled', positionId: a.positions[0].id });
    expect(a.positions[0].trailingStopPct).toBe(1);
  },
);

it('never slips beyond a touched limit and checks the executable side', () => {
  const { w, a, order, q } = setup();
  submitOrder(w, a, order({ limitPrice: q().ask }));
  submitOrder(w, a, order({ side: 'sell', limitPrice: q().bid }));
  submitOrder(w, a, order({ side: 'sell', limitPrice: q().mid }));
  submitOrder(w, a, order({ side: 'buy', limitPrice: q().mid }));
  settlePositions(w, a);
  expect(a.fills.map((f) => f.price)).toEqual([q().bid, q().ask]);
  expect(a.limitOrders.filter((o) => o.status === 'pending')).toHaveLength(2);
});

it('cancels, prioritizes the oldest order and rejects invalidated protection or insufficient margin once', () => {
  const { w, a, base, q, order } = setup();
  const limitPrice = q().mid * 0.99;
  const cancel = order({ limitPrice });
  submitOrder(w, a, cancel);
  cancelLimit(w, a, cancel.requestId);
  submitOrder(w, a, order({ limitPrice, units: 7000, leverage: 1 }));
  submitOrder(w, a, order({ limitPrice, units: 7000, leverage: 1 }));
  submitOrder(w, a, order({ limitPrice, stopLoss: limitPrice * 0.999 }));
  base.usdValue *= 0.98;
  settlePositions(w, a);
  expect(a.limitOrders.map((o) => o.status)).toEqual([
    'rejected',
    'rejected',
    'filled',
    'cancelled',
  ]);
  expect(a.limitOrders[0].reason).toContain('止损');
  expect(a.limitOrders[1].reason).toContain('保证金');
  closePosition(w, a, a.positions[0].id);
  settlePositions(w, a);
  expect(a.positions).toHaveLength(0);
});

it.each(['buy', 'sell'] as const)(
  'ratchets %s only in the favorable direction, retains protection on partial exit',
  (side) => {
    const { w, a, base, q, order } = setup();
    const dir = side === 'buy' ? 1 : -1;
    const p = openPosition(
      w,
      a,
      order({ side, trailingStopPct: 1, stopLoss: q().mid * (1 - dir * 0.05) }),
    );
    const { margin, entryFee, trailingStopPrice } = p;
    base.usdValue *= 1 + dir * 0.03;
    settlePositions(w, a);
    const best = p.trailingStopPrice!;
    expect((best - trailingStopPrice!) * dir).toBeGreaterThan(0);
    base.usdValue *= 1 - dir * 0.005;
    settlePositions(w, a);
    setProtection(w, a, p.id, { stopLoss: p.stopLoss, takeProfit: null, trailingStopPct: 1 });
    expect(p.trailingStopPrice).toBe(best);
    closePosition(w, a, p.id, undefined, 400);
    expect(p.margin).toBeCloseTo(margin * 0.6, 10);
    expect(p.entryFee).toBeCloseTo(entryFee * 0.6, 10);
    expect(a.fills[0]).toMatchObject({ units: 400, remainingUnits: 600 });
    base.usdValue *= 1 - dir * 0.02;
    settlePositions(w, a);
    expect(a.positions).toHaveLength(0);
    expect(a.fills[0]).toMatchObject({
      units: 600,
      remainingUnits: 0,
      trigger: { kind: 'trailingStop', level: best },
    });
    expect(a.balance).toBeCloseTo(10000 + a.fills.reduce((sum, f) => sum + f.pnl - f.fee, 0), 9);
  },
);

it('uses the tighter fixed stop and supports disabling a trail', () => {
  const { w, a, q, order, base } = setup();
  const p = openPosition(w, a, order({ trailingStopPct: 2 }));
  const stopLoss = q().bid * 0.995;
  setProtection(w, a, p.id, { stopLoss, takeProfit: null, trailingStopPct: null });
  expect(p.trailingStopPrice).toBeNull();
  setProtection(w, a, p.id, { stopLoss, takeProfit: null, trailingStopPct: 2 });
  base.usdValue *= 0.97;
  settlePositions(w, a);
  expect(a.fills[0].trigger?.kind).toBe('stopLoss');
});

it('checks price and size before mutation and accounts for partial JPY P&L in USD', () => {
  const { w, a, order } = setup();
  for (const patch of [
    { limitPrice: 0 },
    { limitPrice: Infinity },
    { trailingStopPct: -1 },
    { trailingStopPct: 51 },
  ]) {
    expect(orderSchema.safeParse(order(patch)).success).toBe(false);
  }
  const p = openPosition(w, a, order({ side: 'sell', pair: 'USD/JPY' }));
  const before = structuredClone(a);
  for (const size of [0, -2, 1001, 0.5, NaN])
    expect(() => closePosition(w, a, p.id, undefined, size)).toThrow();
  expect(a).toEqual(before);
  const jpy = economy(w, 'JPY');
  jpy.usdValue *= 1.01;
  closePosition(w, a, p.id, undefined, 300);
  expect(a.fills[0].pnl).toBeCloseTo((p.entry - a.fills[0].price) * 300 * jpy.usdValue, 10);
});

it('keeps failed orders atomic and all trading ids separate from economic events', () => {
  const { w, a, order } = setup();
  const before = structuredClone(a),
    seq = w.sequence;
  expect(() => openPosition(w, a, order({ units: 100000, leverage: 1 }))).toThrow('保证金');
  expect(a).toEqual(before);
  expect(w.sequence).toBe(seq);
  const p = openPosition(w, a, order());
  closePosition(w, a, p.id);
  const next = openPosition(w, a, order());
  expect(next.id).not.toBe(p.id);
  expect(w.sequence).toBe(seq);
  expect(new Set(a.fills.map((f) => f.id)).size).toBe(3);
});

it('keeps the newest 40 resolutions when a long resting limit fills late', () => {
  const { w, a, q, order, base } = setup();
  const waiting = order({ limitPrice: q().mid * 0.9 });
  submitOrder(w, a, waiting);
  for (let i = 0; i < 45; i++) {
    const o = order({ limitPrice: q().mid * 0.8 });
    submitOrder(w, a, o);
    cancelLimit(w, a, o.requestId);
    w.minute++;
  }
  expect(a.limitOrders.length).toBe(41);
  base.usdValue *= 0.85;
  settlePositions(w, a);
  expect(a.limitOrders).toHaveLength(40);
  expect(a.limitOrders.find((o) => o.requestId === waiting.requestId)?.status).toBe('filled');
});

it('validates optional journal text and attribution without changing execution or copying notes onto exits', () => {
  const { w, a, order } = setup();
  const plain = createAccount();
  const request = order();
  const note = '我'.repeat(120);
  for (const trader of ['self', 'rin', 'sora', 'kei']) {
    expect(orderSchema.parse({ ...request, trader, note: '  ' + note + '  ' })).toMatchObject({
      trader,
      note,
    });
  }
  for (const patch of [{ trader: 'other' }, { note: note + '!' }, { note: 22 }]) {
    expect(orderSchema.safeParse({ ...request, ...patch }).success).toBe(false);
  }
  const baseline = submitOrder(w, plain, request)!;
  expect(baseline).not.toHaveProperty('trader');
  expect(plain.fills[0]).not.toHaveProperty('note');
  const position = submitOrder(w, a, { ...request, note: '  ' + note + '  ', trader: 'rin' })!;
  expect(position).toEqual({ ...baseline, note, trader: 'rin' });
  expect(a.fills[0]).toEqual({ ...plain.fills[0], note, trader: 'rin' });
  expect(a.balance).toBe(plain.balance);
  closePosition(w, a, position.id, undefined, 500);
  closePosition(w, plain, baseline.id, undefined, 500);
  expect(a.positions[0]).toMatchObject({ note, trader: 'rin' });
  expect(a.fills[0]).toEqual(plain.fills[0]);
  expect(a.fills[0]).not.toHaveProperty('note');
  expect(a.fills[0]).not.toHaveProperty('trader');
  closePosition(w, a, position.id);
  expect(a.fills.at(-1)).toMatchObject({ note, trader: 'rin' });
  const blank = submitOrder(w, a, order({ note: '  ', limitPrice: 2 }))!;
  expect(blank).not.toHaveProperty('note');
  expect(a.fills[0]).not.toHaveProperty('note');
  expect(a.limitOrders[0]).not.toHaveProperty('note');
});
