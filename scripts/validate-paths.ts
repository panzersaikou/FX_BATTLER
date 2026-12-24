/** A stress check, not a replay. Run in minute steps without the event director. */
import { advanceMarket, createWorld, economy, mid } from '../packages/simulation/src/index';
import {
  symbols,
  observations,
  trainSize,
  covariance,
} from '../packages/simulation/src/calibration';
import { fxHistory } from '../packages/simulation/src/context';
import assert from 'node:assert/strict';

const data = observations(fxHistory);
const heldout = covariance(data.returns.slice(trainSize));
const pooled: number[][] = [];
for (const seed of [7, 42, 2026, 90210]) {
  const w = createWorld(seed, undefined, { jitter: true });
  const baseline = w.economies.map((e) => e.usdValue);
  const episodes = new Set<string>();
  let previous = symbols.map((code) => economy(w, code).usdValue);
  let min = 1,
    max = 1;
  for (let d = 0; d < 31; d++) {
    advanceMarket(w, undefined, 86400, 60);
    const current = symbols.map((code) => economy(w, code).usdValue);
    pooled.push(current.map((v, i) => Math.log(v / previous[i])));
    previous = current;
    w.economies.forEach((e, i) => {
      const ratio = e.usdValue / baseline[i];
      assert.ok(ratio > 0 && Number.isFinite(ratio));
      assert.ok(Math.abs(e.expectedRate - e.policyRate) < 0.50001);
      min = Math.min(min, ratio);
      max = Math.max(max, ratio);
    });
    assert.equal(economy(w, 'USD').usdValue, 1);
    assert.ok(Math.abs(mid(w, 'EUR/USD') * mid(w, 'USD/JPY') - mid(w, 'EUR/JPY')) < 1e-9);
    const peg =
      mid(w, 'DKK/EUR') / (economy(w, 'DKK').initialUsdValue / economy(w, 'EUR').initialUsdValue);
    assert.ok(Math.abs(peg - 1) < 0.022501);
    for (const e of w.financial.episodes) episodes.add(e.id);
  }
  console.log({ seed, min, max, episodes: episodes.size });
}
const actual = covariance(pooled);
let usd = 0,
  cross = 0,
  cor = 0,
  n = 0;
for (let i = 0; i < symbols.length; i++) {
  usd += Math.abs(Math.sqrt(actual[i][i]) - Math.sqrt(heldout[i][i])) * 1e4;
  for (let j = 0; j < i; j++) {
    const sigma = (c: number[][]) => Math.sqrt(c[i][i] + c[j][j] - 2 * c[i][j]);
    const rho = (c: number[][]) => c[i][j] / Math.sqrt(c[i][i] * c[j][j]);
    cross += Math.abs(sigma(actual) - sigma(heldout)) * 1e4;
    cor += Math.abs(rho(actual) - rho(heldout));
    n++;
  }
}
console.log('Pooled daily movements, including macro feedback, policy meetings and crises', {
  observations: pooled.length,
  usdVolMAEbp: usd / symbols.length,
  crossVolMAEbp: cross / n,
  correlationMAE: cor / n,
});
