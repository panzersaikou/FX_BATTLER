import { expect, it } from 'vitest';
import { type CrisisCommand, type Currency, type CrisisKind, ongoingCrisis } from '@fx/contracts';
import {
  advanceEconomy,
  advanceMarket,
  createWorld,
  crisisCommand,
  economy,
  saveWorld,
  restoreWorld,
  mid,
  createAccount,
  openPosition,
  quote,
  settlePositions,
  type World,
} from './index';

const small = () => createWorld(73, undefined, { roster: ['USD', 'EUR', 'JPY'] });
const send = (w: World, input: CrisisCommand) =>
  crisisCommand(w.financial, w.economies, w.affairs.relations, w.minute, input);
function plan(w: World, kind: CrisisKind, currency: Currency = 'EUR') {
  const requestId = crypto.randomUUID();
  expect(send(w, { type: 'schedule', kind, currency, requestId })).toBeUndefined();
  return w.financial.episodes[0];
}
const respond = (w: World, id: string, action: 'central' | 'aid') =>
  send(w, { type: 'respond', action, id, requestId: crypto.randomUUID() });
function hours(w: World, n: number) {
  for (let i = 0; i < n; i++) {
    w.minute += 60;
    advanceEconomy(w);
  }
}

it('bank run shrinks credit, widens spreads and propagates to importers with a one-hour lag', () => {
  const w = small(),
    control = small(),
    c = plan(w, 'bank');
  expect(w.economies).toEqual(control.economies);
  expect(w.financial.effects).toEqual({});
  expect(respond(w, c.id, 'aid')).toMatch(/阶段/);
  hours(w, 1);
  hours(control, 1);
  const eur = economy(w, 'EUR');
  expect(c.status).toBe('active');
  expect(eur.domestic.bankStress).toBeGreaterThan(economy(control, 'EUR').domestic.bankStress + 20);
  expect(eur.domestic.creditGrowth).toBeLessThan(economy(control, 'EUR').domestic.creditGrowth - 5);
  expect(quote(w, 'EUR/USD').spreadBps).toBeGreaterThan(quote(control, 'EUR/USD').spreadBps);
  expect(w.financial.effects.JPY).toBeUndefined();
  const previous = c.pressure;
  const link = w.tradeLinks.find((l) => l.importer === 'JPY' && l.partner === 'EUR')!;
  expect(respond(w, c.id, 'central')).toBeUndefined();
  expect(respond(w, c.id, 'central')).toMatch(/待执行/);
  hours(w, 1);
  hours(control, 1);
  expect(w.financial.effects.JPY?.sources.EUR).toBeCloseTo(((40 * previous) / 100) * link.weight);
  expect(economy(w, 'JPY').growth).toBeLessThan(economy(control, 'JPY').growth);
  expect(c.interventionAt).toBe(120);
  expect(eur.domestic.reserveBuffer).toBeCloseTo(90, 0);
  expect(respond(w, c.id, 'central')).toMatch(/已干预/);
  expect(c.pressure).toBeLessThan(previous - 20);
  expect(eur.domestic.history.at(-1)!.bankStress).toBe(eur.domestic.bankStress);
});

it('sovereign crisis increases debt, premium and capital flight before emergency bond purchases', () => {
  const w = small(),
    ref = small();
  const c = plan(w, 'debt');
  hours(w, 1);
  hours(ref, 1);
  const a = economy(w, 'EUR'),
    b = economy(ref, 'EUR');
  expect(a.domestic.governmentDebtGDP).toBeGreaterThan(b.domestic.governmentDebtGDP + 2);
  expect(a.macro.riskPremium).toBeGreaterThan(b.macro.riskPremium);
  expect(a.macro.capitalFlowIndex).toBeLessThan(b.macro.capitalFlowIndex);
  hours(w, 2);
  expect(c.interventionAt).toBe(180);
  expect(c.timeline.at(-1)!.detail).toContain('紧急购债');
  expect(a.policyRate).toBe(b.policyRate);
});

it.each([
  ['EUR', 'EUR/USD', -1],
  ['USD', 'EUR/USD', 1],
] as const)(
  'currency crash in %s reprices the dollar cross, closes the candle and keeps triangles consistent',
  (code, pair, sign) => {
    const w = small(),
      control = small();
    advanceMarket(w, undefined, 3599);
    const c = plan(w, 'fx', code);
    expect(c.startsAt).toBe(60);
    advanceMarket(control, undefined, 3600);
    expect(mid(w, pair)).toEqual(w.candles[pair].at(-1)!.close);
    advanceMarket(w, undefined, 1);
    expect((mid(w, pair) / mid(control, pair) - 1) * sign).toBeGreaterThan(0.08);
    expect(economy(w, 'USD').usdValue).toBe(1);
    expect(mid(w, 'EUR/JPY') * mid(w, 'JPY/USD')).toBeCloseTo(mid(w, pair), 12);
    expect(w.random.checkpoint()).toBe(control.random.checkpoint());
    expect(economy(w, code).domestic.reserveBuffer).toBeLessThan(90);
    for (const [p] of w.pairLegs) {
      const bar = w.candles[p].at(-1)!;
      expect(bar.close).toBe(mid(w, p));
      expect(bar.high).toBeGreaterThanOrEqual(bar.close);
      expect(bar.low).toBeLessThanOrEqual(bar.close);
    }
  },
);
it('a euro crash carries DKK without breaking its currency band', () => {
  const w = createWorld(46, undefined, { roster: ['USD', 'DKK', 'EUR'] });
  const original = mid(w, 'DKK/EUR');
  plan(w, 'fx');
  advanceMarket(w, undefined, 3600, 60);
  expect(Math.abs(mid(w, 'DKK/EUR') / original - 1)).toBeLessThan(0.02251);
  expect(economy(w, 'DKK').usdValue).toBeLessThan(economy(w, 'DKK').initialUsdValue * 0.94);
});
it.each([1000, 100000])(
  'settles a crisis gap at executable quotes and prioritizes liquidation for %i units',
  (units) => {
    const w = small(),
      a = createAccount();
    advanceMarket(w, undefined, 3599);
    const stopLoss = mid(w, 'EUR/USD') * 0.98;
    openPosition(w, a, {
      requestId: crypto.randomUUID(),
      pair: 'EUR/USD',
      side: 'buy',
      units,
      leverage: 20,
      stopLoss,
    });
    plan(w, 'fx');
    advanceMarket(w, () => settlePositions(w, a), 1);
    expect(a.positions).toHaveLength(0);
    const fill = a.fills[0];
    expect(fill.minute).toBe(60);
    expect(fill.price).toBeLessThan(stopLoss);
    if (units === 1000) {
      expect(fill.trigger?.kind).toBe('stopLoss');
      expect(fill.trigger?.mark).toBe(quote(w, 'EUR/USD').bid);
    } else expect(fill.action).toBe('liquidation');
  },
);

it('requires persistent high pressure, intervenes automatically, recovers and observes the cooldown', () => {
  const w = small(),
    e = economy(w, 'EUR');
  e.domestic.bankStress = 94;
  hours(w, 1);
  expect(w.financial.episodes).toHaveLength(0);
  e.domestic.bankStress = 20;
  hours(w, 1);
  expect(w.financial.episodes).toHaveLength(0);
  e.domestic.bankStress = 94;
  hours(w, 2);
  const c = w.financial.episodes[0];
  expect(c).toMatchObject({
    kind: 'bank',
    currency: 'EUR',
    origin: 'auto',
    status: 'active',
    startsAt: 240,
  });
  hours(w, 16);
  expect(c.status).toBe('resolved');
  expect(w.financial.cooldowns.EUR).toBeGreaterThan(w.minute);
  e.domestic.bankStress = 94;
  hours(w, 2);
  expect(w.financial.episodes.filter((x) => x.currency === 'EUR')).toHaveLength(1);
});

it('checks reserves and partners, then transfers, services and repays the loan exactly once', () => {
  const w = small(),
    s = w.financial;
  const c = plan(w, 'debt');
  hours(w, 1);
  const eur = economy(w, 'EUR');
  eur.domestic.reserveBuffer = 31;
  expect(respond(w, c.id, 'central')).toMatch(/外储/);
  w.affairs.relations['EUR/JPY'] = 10;
  w.affairs.relations['EUR/USD'] = 20;
  expect(respond(w, c.id, 'aid')).toMatch(/伙伴/);
  w.affairs.relations['EUR/USD'] = 90;
  eur.domestic.reserveBuffer = 80;
  expect(respond(w, c.id, 'aid')).toBeUndefined();
  hours(w, 1);
  expect(s.loans[0]).toMatchObject({ lender: 'USD', borrower: 'EUR', dueAt: 26 * 60 });
  expect(s.effects.USD?.reserve).toBe(-8);
  expect(s.effects.EUR).toMatchObject({ debt: 1.5, reserve: 8 });
  expect(respond(w, c.id, 'aid')).toMatch(/未结清/);
  hours(w, 23);
  expect(c.status).toBe('resolved');
  expect(s.loans).toHaveLength(1);
  expect(s.effects.EUR?.fiscal).toBe(0.7);
  const copy = restoreWorld(structuredClone(saveWorld(w)));
  hours(w, 1);
  expect(s.loans).toHaveLength(0);
  expect(s.effects.USD?.reserve).toBe(8);
  expect(s.effects.EUR).toMatchObject({ debt: -1.5, reserve: -8, fiscal: 0 });
  hours(w, 1);
  expect(s.effects.EUR?.reserve ?? 0).toBe(0);
  expect(c.timeline.filter((t) => t.title === '救助贷款结清')).toHaveLength(1);
  economy(copy, 'EUR').domestic.reserveBuffer = 30;
  hours(copy, 1);
  expect(copy.financial.loans[0].dueAt).toBe(32 * 60);
  expect(copy.financial.effects.USD?.reserve ?? 0).toBe(0);
  economy(copy, 'EUR').domestic.reserveBuffer = 70;
  hours(copy, 6);
  expect(copy.financial.loans).toHaveLength(0);
});
it('rechecks simultaneous requests and never lends the same facility twice', () => {
  const w = small();
  w.affairs.relations['EUR/USD'] = 95;
  w.affairs.relations['JPY/USD'] = 95;
  const a = plan(w, 'bank', 'EUR'),
    b = plan(w, 'fx', 'JPY');
  hours(w, 1);
  expect(respond(w, a.id, 'aid')).toBeUndefined();
  expect(respond(w, b.id, 'aid')).toBeUndefined();
  const copy = restoreWorld(structuredClone(saveWorld(w)));
  copy.economies.reverse();
  copy.financial.episodes.reverse();
  hours(w, 1);
  hours(copy, 1);
  expect(w.financial.loans).toEqual(copy.financial.loans);
  expect(w.financial.loans).toHaveLength(1);
  expect(w.financial.effects.USD?.reserve).toBe(-8);
  expect(b.timeline.at(-1)?.title).toBe('救助未获批');
});

it('keeps histories, scores, crisis count and balances bounded under repeated shocks', () => {
  const w = small();
  for (let i = 0; i < 60; i++) {
    const kind = (['bank', 'fx', 'debt'] as const)[i % 3];
    if (!w.financial.episodes.some((c) => c.currency === 'EUR' && ongoingCrisis(c))) plan(w, kind);
    hours(w, 12);
    expect(w.financial.episodes.length).toBeLessThanOrEqual(24 + 3 + w.financial.loans.length);
    expect(w.financial.episodes.filter(ongoingCrisis).length).toBeLessThanOrEqual(3);
    for (const e of w.economies) {
      expect(e.domestic.reserveBuffer).toBeGreaterThanOrEqual(25);
      expect(e.domestic.reserveBuffer).toBeLessThanOrEqual(140);
      expect(e.domestic.governmentDebtGDP).toBeLessThanOrEqual(350);
      expect(Number.isFinite(e.macro.riskPremium)).toBe(true);
    }
  }
  for (const r of w.financial.readings) {
    expect(r.history).toHaveLength(25);
    expect(
      r.history.every(
        (p) => p.intensity >= 0 && p.intensity <= 100 && p.pressure >= 0 && p.pressure <= 100,
      ),
    ).toBe(true);
  }
});

it('does not turn a continuing vulnerability into repeated crashes after each cooldown', () => {
  const w = small(),
    e = economy(w, 'EUR');
  for (let i = 0; i < 88; i++) {
    e.domestic.bankStress = 97;
    hours(w, 1);
  }
  const count = () => w.financial.episodes.filter((x) => x.currency === 'EUR').length;
  expect(count()).toBe(1);
  expect(w.financial.cooldowns.EUR).toBeLessThan(w.minute);
  e.domestic.bankStress = 12;
  hours(w, 1);
  expect(w.financial.cooldowns.EUR).toBeUndefined();
  e.domestic.bankStress = 97;
  hours(w, 2);
  expect(count()).toBe(2);
});
