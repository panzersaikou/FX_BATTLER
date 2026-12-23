import { gzipSync } from 'node:zlib';
import { Session } from '../apps/server/src/session.ts';
import { accountView, advanceMarket, mid, saveWorld } from '../packages/simulation/src/index.ts';

const s = new Session(undefined, undefined, { seed: 2026 });
const measure = (label: string) => {
  const sample = s.snapshot('EUR/USD');
  const poll = JSON.stringify(s.compactSnapshot('EUR/USD'));
  const start = performance.now();
  for (let n = 0; n < 80; n++) JSON.stringify(s.snapshot('EUR/USD'));
  const elapsed = performance.now() - start;
  console.log(label, {
    pollBytes: Buffer.byteLength(poll),
    pollGzipBytes: gzipSync(poll, { level: 1 }).length,
    gzipBytes: gzipSync(JSON.stringify(sample), { level: 1 }).length,
    snapshotBytes: Buffer.byteLength(JSON.stringify(sample)),
    serializationMs: elapsed / 80,
    quotes: sample.quotes.length,
    events: sample.events.length,
    equity: accountView(s.world, s.account).equity,
  });
};
measure('opening');
const start = performance.now();
await s.advanceSeconds(3600 * 6);
console.log('six hours elapsed ms', performance.now() - start);
measure('after six hours');
console.log(
  'EUR/USD',
  mid(s.world, 'EUR/USD'),
  'saved world bytes',
  Buffer.byteLength(JSON.stringify(saveWorld(s.world))),
);
const episodes = new Set<string>();
const bases = s.world.economies.map((e) => e.usdValue);
for (let d = 1; d <= 90; d++) {
  advanceMarket(s.world, undefined, 86400, 60);
  for (const episode of s.world.financial.episodes) episodes.add(episode.id);
  const changes = s.world.economies
    .map((e, i) => ({ symbol: e.currency, ratio: e.usdValue / bases[i] }))
    .sort((a, b) => a.ratio - b.ratio);
  if (changes.some((v) => !Number.isFinite(v.ratio) || v.ratio <= 0)) throw Error('Invalid rate');
  if ([7, 30, 90].includes(d))
    console.log(
      'Macro stress test (minute steps, no director)',
      d,
      changes[0],
      changes.at(-1),
      changes.find((x) => x.symbol === 'TRY'),
      'episodes',
      episodes.size,
    );
}
