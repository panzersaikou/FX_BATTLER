import type { Currency, FxHistory } from '@fx/contracts';

// Freeze the order and split for this model version. DKK keeps its EUR band.
export const symbols: Currency[] = [
  'EUR',
  'AUD',
  'GBP',
  'BRL',
  'CAD',
  'CHF',
  'CNY',
  'INR',
  'JPY',
  'KRW',
  'MXN',
  'MYR',
  'NOK',
  'NZD',
  'SEK',
  'SGD',
  'THB',
  'ZAR',
];
export const trainSize = 370;
export const shrinkage = 0.05;
export const modelId = 'h10-2026-10-v1' as const;

export function observations(history: FxHistory) {
  const series = symbols.map((code) => {
    const points = history.series[code].points;
    if (
      points.some(
        ([date, value], i) =>
          !(value > 0 && Number.isFinite(value)) || (i > 0 && points[i - 1][0] >= date),
      )
    )
      throw Error('Invalid FX observation for ' + code);
    return new Map(points);
  });
  const dates = [...series[0].keys()].filter((date) => series.every((row) => row.has(date)));
  return {
    dates,
    returns: dates
      .slice(1)
      .map((date, i) => series.map((row) => Math.log(row.get(date)! / row.get(dates[i])!))),
  };
}

export function covariance(rows: number[][]) {
  if (rows.length < 2) throw Error('Insufficient observations');
  const mean = symbols.map((_, i) => rows.reduce((sum, r) => sum + r[i], 0) / rows.length);
  return mean.map((a, i) =>
    mean.map(
      (b, j) => rows.reduce((sum, r) => sum + (r[i] - a) * (r[j] - b), 0) / (rows.length - 1),
    ),
  );
}
export function fit(returns: number[][]) {
  if (returns.length < trainSize) throw Error('Insufficient FX history for ' + modelId);
  const matrix = covariance(returns.slice(0, trainSize)).map((row, i) =>
    row.map((value, j) => (i === j ? value : value * (1 - shrinkage))),
  );
  const lower: number[][] = [];
  for (const [i, row] of matrix.entries()) {
    lower[i] = [];
    for (let j = 0; j <= i; j++) {
      let v = row[j];
      for (let k = 0; k < j; k++) v -= lower[i][k] * lower[j][k];
      if (i === j && !(v > 0)) throw Error('Degenerate covariance for ' + symbols[i]);
      lower[i][j] = i === j ? Math.sqrt(v) : v / lower[j][j];
    }
  }
  return { matrix, lower };
}
export function pairVolatility(cov: number[][], a: string, b: string) {
  const i = symbols.indexOf(a as Currency),
    j = symbols.indexOf(b as Currency);
  if ((i < 0 && a !== 'USD') || (j < 0 && b !== 'USD') || a === b) return null;
  return Math.sqrt((cov[i]?.[i] ?? 0) + (cov[j]?.[j] ?? 0) - 2 * (cov[i]?.[j] ?? 0));
}
