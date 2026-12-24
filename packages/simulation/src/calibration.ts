import type { Currency } from '@fx/contracts';
import { fxHistory } from './context';
import { trainSize, observations, fit, symbols, pairVolatility } from './estimation';
export * from './estimation';
const series = observations(fxHistory);
export const trainingEnd = series.dates[trainSize];
export const model = fit(series.returns);

// Generate all 18 innovations even for a reduced roster. Reuse the first
// independent draws as common factors for currencies without observations.
export function sampleShocks(random: { normal: () => number }) {
  const z = symbols.map(() => random.normal());
  const shock: Partial<Record<Currency, number>> = {};
  for (let i = 0; i < symbols.length; i++) {
    const row = model.lower[i];
    let move = 0;
    for (let k = 0; k <= i; k++) move += row[k] * z[k];
    shock[symbols[i]] = move;
  }
  return { shock, dollar: -z[0], risk: z[1], europe: z[2] };
}
export function historicalVolatility(a: string, b: string) {
  return pairVolatility(model.matrix, a, b);
}
