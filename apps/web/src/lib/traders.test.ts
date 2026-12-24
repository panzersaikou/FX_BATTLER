import { afterEach, it, expect, vi } from 'vitest';
import { characters, identities, preferredTrader, rememberTrader, watchPairs } from './traders';
import { compareQuote } from './compareQuote';
import { createWorld, quote } from '@fx/simulation';

afterEach(() => vi.unstubAllGlobals());

it('keeps the selected currency available and prioritizes the three interests without duplicates', () => {
  for (const id of characters) {
    const list = watchPairs(id, 'EUR/ZAR');
    expect(list.slice(0, 3)).toEqual(identities[id].focus);
    expect(list).toContain('EUR/ZAR');
    expect(list.length).toBe(new Set(list).size);
    expect(watchPairs(id, 'EUR/USD').filter((p) => p === 'EUR/USD')).toHaveLength(1);
  }
});

it('uses self on missing or corrupt storage; switching a preference does not require storage', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(preferredTrader()).toBe('self');
  rememberTrader('kei');
  let saved = 'constructor';
  vi.stubGlobal('localStorage', {
    getItem: () => saved,
    setItem: (_: string, v: string) => {
      saved = v;
    },
  });
  expect(preferredTrader()).toBe('self');
  rememberTrader('rin');
  expect(preferredTrader()).toBe('rin');
});

it('derives rolling changes for direct, reciprocal and cross quotes without changing entry prices', () => {
  const w = createWorld(982);
  const anchor = { minute: -60, usd: { USD: 1, EUR: 1.23, JPY: 1 / 112 } };
  for (const [pair, reference] of [
    ['USD/JPY', 112],
    ['JPY/USD', 1 / 112],
    ['EUR/JPY', 1.23 * 112],
    ['JPY/EUR', 1 / (1.23 * 112)],
  ] as const) {
    const q = quote(w, pair);
    const displayed = compareQuote(q, anchor);
    expect(displayed.changePct).toBeCloseTo((q.mid / reference - 1) * 100, 10);
    expect({ ...displayed, changePct: 0 }).toEqual(q);
    expect(compareQuote(q)).toBe(q);
  }
});
