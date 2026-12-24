import { expect, it } from 'vitest';
import type { Snapshot } from '@fx/contracts';
import { createApp } from './app';
import { Session } from './session';
import { advanceMarket } from '@fx/simulation';
const plan = () =>
  ({
    type: 'schedule',
    requestId: crypto.randomUUID(),
    importer: 'EUR',
    partner: 'USD',
    intensity: 50,
    action: 'pact',
  }) as const;

it('rejects unsupported routes, invalid parameters, duplicate conflicts, and direct price changes before mutating', async () => {
  const app = createApp({ timer: false });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    const state = (await post('/api/sessions', {})).json<Snapshot>();
    const url = '/api/sessions/' + state.sessionId + '/trade';
    const p = plan();
    for (const patch of [
      { intensity: 10 },
      { partner: 'EUR' },
      { partner: 'NZD' },
      { price: 9 },
      { action: 'reset' },
      { requestId: 'bad' },
    ]) {
      expect((await post(url, { ...p, ...patch })).statusCode).toBe(400);
    }
    expect((await post(url + '?pair=USD/USD', p)).statusCode).toBe(400);
    const first = (await post(url, p)).json<Snapshot>();
    expect(first.revision).toBe(state.revision + 1);
    expect(first.affairs.measures).toHaveLength(1);
    expect(first.affairs.relations).toEqual(state.affairs.relations);
    expect(first.quotes).toEqual(state.quotes);
    expect((await post(url, p)).json<Snapshot>().revision).toBe(first.revision);
    expect((await post(url, { ...p, action: 'sanction' })).statusCode).toBe(400);
    expect((await post(url, { ...plan(), partner: 'CNY' })).statusCode).toBe(400);
    expect((await post(url, { ...plan(), importer: 'USD', partner: 'EUR' })).statusCode).toBe(400);
    const cancel = { type: 'cancel', id: p.requestId };
    const cancelled = (await post(url, cancel)).json<Snapshot>();
    expect(cancelled.affairs.measures[0].status).toBe('cancelled');
    expect((await post(url, cancel)).json<Snapshot>().revision).toBe(cancelled.revision);
    expect((await post(url, p)).json<Snapshot>().affairs.measures).toHaveLength(1);
  } finally {
    await app.close();
  }
});
it('migrates v0.6 at the current hour and preserves replay keys, ongoing trade stages and RNG across a second save', () => {
  const session = new Session(undefined, undefined, { seed: 42 });
  const p = plan();
  advanceMarket(session.world, undefined, 3900, 60);
  const old = session.capture('EUR/USD');
  delete old.world.affairs;
  delete old.world.diplomacyRandom;
  const restored = new Session(undefined, undefined, { restore: old });
  expect(restored.world.affairs.nextReview).toBe(420);
  expect(restored.world.economies).toEqual(old.world.economies);
  expect(restored.world.random.checkpoint()).toBe(old.world.random);
  expect(restored.world.eventRandom.checkpoint()).toBe(old.world.eventRandom);
  restored.trade(p);
  advanceMarket(restored.world, undefined, 3300, 60);
  expect(() => restored.trade({ type: 'cancel', id: p.requestId })).toThrow('只能撤回');
  const copy = new Session(undefined, undefined, { restore: restored.capture('EUR/USD') });
  copy.trade(p);
  expect(copy.world.affairs.measures).toHaveLength(1);
  for (const game of [copy, restored]) advanceMarket(game.world, undefined, 5 * 3600, 60);
  expect(copy.world.affairs).toEqual(restored.world.affairs);
  expect(copy.world.affairs.measures.find((m) => m.id === p.requestId)?.response).toBe('invest');
  expect(copy.world.economies).toEqual(restored.world.economies);
  expect(copy.world.candles['EUR/USD']).toEqual(restored.world.candles['EUR/USD']);
  expect(copy.snapshot('EUR/USD')).not.toHaveProperty('diplomacyRandom');
});
