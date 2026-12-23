import { expect, it } from 'vitest';
import { relationKey, tradeTerms, type TradeCommand } from '@fx/contracts';
import {
  advanceEconomy,
  advanceMarket,
  createWorld,
  economy,
  mid,
  restoreWorld,
  saveWorld,
  tradeCommand,
  type World,
} from './index';

const measure = (action: 'sanction' | 'pact' = 'sanction'): TradeCommand => ({
  type: 'schedule',
  requestId: crypto.randomUUID(),
  importer: 'EUR',
  partner: 'USD',
  action,
  intensity: 25,
});
const queue = (w: World, input: TradeCommand = measure()) =>
  tradeCommand(w.affairs, w.tradeLinks, w.minute, input);
function hours(w: World, n: number) {
  for (let i = 0; i < n; i++) {
    w.minute += 60;
    advanceEconomy(w);
  }
}
const small = () => createWorld(10, undefined, { roster: ['USD', 'EUR', 'JPY'] });

it('stages a sanction, redirects only after one hour, retaliates, then releases the targets without resetting the macro state', () => {
  const w = small(),
    control = small(),
    s = w.affairs;
  s.relations['EUR/USD'] = 38;
  expect(queue(w)).toBeUndefined();
  const current = s.measures[0];
  const terms = tradeTerms(current.weight, 'sanction', 25);
  expect(s.effects).toEqual({});
  expect(w.economies).toEqual(control.economies);
  hours(w, 1);
  hours(control, 1);
  expect(current.status).toBe('active');
  expect(s.relations['EUR/USD']).toBe(23);
  expect(s.effects.EUR?.costPct).toBeCloseTo(terms.costPct);
  expect(s.effects.USD?.demand).toBeCloseTo(terms.demand);
  expect(s.effects.JPY).toBeUndefined();
  expect(economy(w, 'EUR').macro.importCostIndex).toBeGreaterThan(
    economy(control, 'EUR').macro.importCostIndex,
  );
  expect(economy(w, 'USD').growth).toBeLessThan(economy(control, 'USD').growth);
  expect(economy(w, 'USD').macro.riskPremium).toBeGreaterThan(
    economy(control, 'USD').macro.riskPremium,
  );
  expect(economy(w, 'USD').macro.capitalFlowIndex).toBeLessThan(
    economy(control, 'USD').macro.capitalFlowIndex,
  );
  hours(w, 1);
  expect(current.alternative).toBe('JPY');
  expect(s.effects.JPY?.demand).toBeCloseTo(-terms.demand * 0.6);
  expect(s.effects.EUR?.costPct).toBeCloseTo(terms.costPct * 0.7);
  hours(w, 1);
  expect(current.response).toBe('counter');
  expect(s.effects.EUR?.demand).toBeLessThan(0);
  expect(s.relations['EUR/USD']).toBe(18);
  hours(w, 3);
  expect(s.effects.EUR?.costPct).toBeCloseTo(terms.costPct * 0.7);
  hours(w, 1);
  expect(current.status).toBe('expired');
  expect(s.effects.EUR?.costPct ?? 0).toBe(0);
  expect(economy(w, 'EUR').macro.importCostIndex).toBeGreaterThan(100);
  expect(current.timeline.map((t) => t.minute)).toEqual([0, 60, 120, 180, 420]);
});

it('keeps the market RNG independent, uses no instantaneous spot jump and feeds lagged changes into subsequent FX ticks', () => {
  const w = small(),
    control = small();
  advanceMarket(w, undefined, 3599);
  expect(queue(w)).toBeUndefined();
  expect(w.affairs.measures[0].startsAt).toBe(60);
  advanceMarket(w, undefined, 1);
  advanceMarket(control, undefined, 3600);
  expect(mid(w, 'EUR/USD')).toEqual(mid(control, 'EUR/USD'));
  for (const game of [w, control]) advanceMarket(game, undefined, 120);
  expect(mid(w, 'EUR/USD')).not.toEqual(mid(control, 'EUR/USD'));
  expect(w.random.checkpoint()).toBe(control.random.checkpoint());
  expect(w.eventRandom.checkpoint()).toBe(control.eventRandom.checkpoint());
  expect(mid(w, 'EUR/JPY') * mid(w, 'JPY/USD')).toBeCloseTo(mid(w, 'EUR/USD'), 12);
});

it('supports negotiated exemptions and a two-country roster with no substitute', () => {
  const w = createWorld(2, undefined, { roster: ['USD', 'EUR'] });
  w.affairs.relations['EUR/USD'] = 75;
  queue(w);
  hours(w, 1);
  const first = w.affairs.effects.EUR!.costPct;
  hours(w, 2);
  const m = w.affairs.measures[0];
  expect(m.response).toBe('negotiate');
  expect(m.alternative).toBeNull();
  expect(w.affairs.effects.EUR?.costPct).toBeCloseTo(first / 2);
  expect(Object.keys(w.affairs.relations)).toEqual(['EUR/USD']);
});

it('a pact lowers costs, diverts demand from the third country and costs public money', () => {
  const w = small(),
    control = small();
  queue(w, measure('pact'));
  hours(w, 1);
  const first = w.affairs.effects.USD!.demand;
  expect(first).toBeGreaterThan(0);
  expect(w.affairs.effects.EUR!.costPct).toBeLessThan(0);
  hours(w, 2);
  hours(control, 3);
  expect(w.affairs.effects.JPY!.demand).toBeCloseTo(-first * 0.4);
  expect(w.affairs.effects.USD!.demand).toBeCloseTo(first * 1.25);
  expect(w.affairs.measures[0].response).toBe('invest');
  expect(economy(w, 'USD').domestic.fiscalBalanceGDP).toBeLessThan(
    economy(control, 'USD').domestic.fiscalBalanceGDP,
  );
});
it('reviews fiscal choices against the pre-update economy at six hours, separately from interest-rate meetings', () => {
  const w = small();
  hours(w, 5);
  const [a, b, c] = w.economies;
  for (const e of w.economies) {
    e.domestic.governmentDebtGDP = 50;
    e.domestic.fiscalBalanceGDP = -3;
    e.macro.inflationExpectation = e.macro.inflationTarget;
  }
  a.domestic.governmentDebtGDP = 120;
  b.macro.inflationExpectation += 3;
  c.macro.growthExpectation = -2;
  const rates = w.economies.map((e) => e.policyRate);
  expect(w.affairs.policies.every((p) => p.reviewedAt === 0)).toBe(true);
  hours(w, 1);
  const policies = w.affairs.policies;
  expect(policies.every((p) => p.reviewedAt === 360)).toBe(true);
  expect(policies.find((p) => p.currency === a.currency)).toMatchObject({
    stance: 'discipline',
    fiscal: 1.2,
  });
  expect(policies.find((p) => p.currency === b.currency)).toMatchObject({
    stance: 'prices',
    inflation: -0.45,
  });
  expect(policies.find((p) => p.currency === c.currency)).toMatchObject({
    stance: 'stimulus',
    growth: 0.65,
  });
  expect(w.economies.map((e) => e.policyRate)).toEqual(rates);
});
it('keeps automatic politics diverse, bounded and reproducible across saves, iteration order and trading sequence', () => {
  const a = createWorld(2026);
  let b = createWorld(2026);
  b.economies.reverse();
  b.tradeLinks.reverse();
  b.sequence += 100;
  const last = new Map<string, number>();
  for (let i = 0; i < 40; i++) {
    hours(a, 6);
    hours(b, 6);
    if (i === 4) b = restoreWorld(structuredClone(saveWorld(b)));
    expect(b.affairs).toEqual(a.affairs);
    const m = a.affairs.measures[0];
    if (m?.startsAt !== a.minute) continue;
    const key = relationKey(m.importer, m.partner);
    expect(m.origin).toBe('auto');
    expect(m.startsAt - (last.get(key) ?? -Infinity)).toBeGreaterThanOrEqual(72 * 60);
    last.set(key, m.startsAt);
  }
  expect(last.size).toBeGreaterThan(12);
  expect(a.affairs.measures.length).toBeLessThanOrEqual(25);
  expect(Object.values(a.affairs.relations)).toHaveLength(435);
  expect(Object.values(a.affairs.relations).every((n) => n >= 0 && n <= 100)).toBe(true);
});
