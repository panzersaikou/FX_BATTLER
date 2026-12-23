import { fxHistory } from '../packages/simulation/src/context';
import { catalog } from '../packages/simulation/src/catalog';
import { Random } from '../packages/simulation/src/index';
import {
  symbols,
  trainSize,
  observations,
  model,
  modelId,
  covariance,
  shrinkage,
  sampleShocks,
} from '../packages/simulation/src/calibration';

const { dates, returns } = observations(fxHistory);
const test = returns.slice(trainSize);
// Exact covariance implied by v0.8 coefficients at volatility=1. No drift or event shocks.
const factors = symbols.map((code) => {
  const c = catalog[code];
  const scale = c.dailyVol * (c.regime === 'managed' ? 0.7 : 1);
  return [
    -0.4,
    0.3 * c.riskLoading,
    c.region === '欧洲' ? 0.25 : 0,
    ...symbols.map((other) => (code === other ? 0.75 : 0)),
  ].map((v) => v * scale);
});
const legacy = factors.map((a) => factors.map((b) => a.reduce((sum, v, i) => sum + v * b[i], 0)));
const random = new Random(2026);
const sampled = covariance(
  Array.from({ length: 25000 }, () => {
    const { shock } = sampleShocks(random);
    return symbols.map((c) => shock[c]!);
  }),
);
const single = symbols.map((_, i) => [i, i]);
const pairs = symbols.flatMap((_, i) => symbols.slice(0, i).map((_, j) => [i, j]));
const fxVol = (c: number[][], i: number, j: number) =>
  1e4 * Math.sqrt(i === j ? c[i][i] : c[i][i] + c[j][j] - 2 * c[i][j]);
const correlation = (c: number[][], i: number, j: number) => c[i][j] / Math.sqrt(c[i][i] * c[j][j]);
function score(actual: number[][], prediction: number[][]) {
  const mae = (indices: number[][], metric: typeof fxVol) =>
    indices.reduce(
      (sum, [i, j]) => sum + Math.abs(metric(prediction, i, j) - metric(actual, i, j)),
      0,
    ) / indices.length;
  return {
    usdVolMAEbp: mae(single, fxVol),
    crossVolMAEbp: mae(pairs, fxVol),
    correlationMAE: mae(pairs, correlation),
  };
}
console.log(modelId, {
  dates: dates.length,
  training: [dates[0], dates[trainSize], trainSize],
  holdout: [dates[trainSize + 1], dates.at(-1), test.length],
  shrinkage,
  usd: single.length,
  crosses: pairs.length,
});
const actual = covariance(test);
for (const [name, segment] of [
  ['holdout', test],
  ['first half', test.slice(0, 62)],
  ['second half', test.slice(62)],
] as const) {
  const validation = covariance(segment);
  console.log(name);
  console.table({
    legacy: score(validation, legacy),
    calibrated: score(validation, model.matrix),
    sampled: score(validation, sampled),
  });
}
console.table(
  symbols.map((currency, i) => {
    const [prior, fit, observed] = [legacy, model.matrix, actual].map(
      (c) => +fxVol(c, i, i).toFixed(2),
    );
    return {
      currency,
      prior,
      fit,
      observed,
      improved: Math.abs(fit - observed) < Math.abs(prior - observed),
    };
  }),
);
console.log('Simulation sampler vs fitted targets (25,000 draws)', score(model.matrix, sampled));
