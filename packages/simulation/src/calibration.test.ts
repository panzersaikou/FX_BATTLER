import { it, expect } from 'vitest';
import { fxHistory } from './context';
import {
  fit,
  observations,
  model,
  symbols,
  trainingEnd,
  trainSize,
  historicalVolatility,
  sampleShocks,
  covariance,
} from './calibration';
import { Random, createWorld, saveWorld, restoreWorld, advanceMarket, economy, mid } from './index';

it('keeps the final 124 observed returns out of the fit and keeps unsupported quotes explicit', () => {
  const history = observations(fxHistory);
  expect(trainingEnd).toBe('2026-04-27');
  expect(history.returns.length - trainSize).toBe(124);
  history.returns[trainSize].fill(1e6);
  expect(fit(history.returns)).toEqual(model);
  expect(historicalVolatility('EUR', 'JPY')).toBeCloseTo(historicalVolatility('JPY', 'EUR')!, 12);
  expect(historicalVolatility('DKK', 'EUR')).toBeNull();
  expect(historicalVolatility('TRY', 'USD')).toBeNull();
  const partial = structuredClone(fxHistory);
  partial.series.JPY.points.splice(10, 1);
  expect(observations(partial).dates).toHaveLength(494);
});
it('reconstructs all fitted covariances and samples daily shocks without rescaling managed currencies', () => {
  const rng = new Random(15);
  const sampled = covariance(
    Array.from({ length: 16000 }, () => {
      const { shock } = sampleShocks(rng);
      return symbols.map((s) => shock[s]!);
    }),
  );
  for (const [i, row] of model.matrix.entries())
    for (const [j, cov] of row.entries()) {
      const reconstructed = model.lower[i].reduce(
        (sum, x, k) => sum + x * (model.lower[j][k] ?? 0),
        0,
      );
      expect(reconstructed).toBeCloseTo(cov, 14);
      expect(Math.abs(sampled[i][j] - cov) / Math.sqrt(row[i] * model.matrix[j][j])).toBeLessThan(
        0.05,
      );
    }
});
it('bounds the next meeting, handles old saves and reproduces a calibrated path after reload', () => {
  const w = createWorld(2026, undefined, { roster: ['USD', 'EUR', 'TRY', 'CNY', 'DKK'] });
  const state = structuredClone(saveWorld(w));
  const restored = restoreWorld(structuredClone(state));
  const legacy = restoreWorld({ ...state, volatilityModel: undefined });
  expect(legacy.volatilityModel).toBeUndefined();
  advanceMarket(legacy, undefined, 600, 60);
  expect(Number.isFinite(mid(legacy, 'CNY/USD'))).toBe(true);
  for (const world of [w, restored]) {
    advanceMarket(world, undefined, 3 * 86400, 60);
    const tr = economy(world, 'TRY');
    expect(Math.abs(tr.expectedRate - tr.policyRate)).toBeLessThanOrEqual(0.50000001);
    expect(
      Math.abs(
        mid(world, 'DKK/EUR') /
          (economy(world, 'DKK').initialUsdValue / economy(world, 'EUR').initialUsdValue) -
          1,
      ),
    ).toBeLessThanOrEqual(0.02251);
  }
  expect(saveWorld(w)).toEqual(saveWorld(restored));
});
