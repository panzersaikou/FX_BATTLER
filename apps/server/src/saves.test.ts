import { it, expect } from 'vitest';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Snapshot } from '@fx/contracts';
import { economy, quote, settlePositions } from '@fx/simulation';
import { Session } from './session';
import { createApp } from './app';

const order = () =>
  ({
    pair: 'EUR/USD',
    side: 'buy',
    units: 1000,
    leverage: 5,
    requestId: crypto.randomUUID(),
    trailingStopPct: 3,
  }) as const;

it('restores independent RNG streams, pair references, schedule, fractional clock and request history', async () => {
  let now = 0;
  const original = new Session(undefined, undefined, { seed: 33, now: () => now });
  original.order(order());
  const partial = { units: 250, requestId: crypto.randomUUID() };
  original.close(original.account.positions[0].id, partial);
  original.order({ ...order(), limitPrice: 0.75 });
  original.suggest({
    requestId: crypto.randomUUID(),
    economy: 'EUR',
    topic: 'supply',
    direction: 'up',
    strength: 'small',
    delayMinutes: 60,
    note: '模拟港口拥堵造成部分原材料交付延迟',
  });
  await original.advanceSeconds(3599);
  await original.control({ running: true, speed: 5 });
  now = 100;
  await original.syncClock();
  const saved = original.capture('USD/JPY');
  const copy = new Session(undefined, undefined, {
    restore: JSON.parse(JSON.stringify(saved)),
    now: () => now,
  });
  expect(copy.running).toBe(false);
  expect(copy.speed).toBe(5);
  expect(copy.id).not.toBe(original.id);
  copy.close(copy.account.positions[0].id, partial);
  expect(copy.account.positions[0].units).toBe(750);
  expect(() => copy.close(copy.account.positions[0].id, { ...partial, units: 1 })).toThrow('重复');
  await copy.control({ running: true });
  now = 200;
  for (const s of [original, copy]) {
    await s.syncClock();
    expect(s.world.minute).toBe(60);
    expect(s.suggestions[0].status).toBe('applied');
    await s.advanceSeconds(320);
  }
  expect(copy.world.economies).toEqual(original.world.economies);
  expect(copy.world.events).toEqual(original.world.events);
  expect(copy.world.candles['EUR/JPY']).toEqual(original.world.candles['EUR/JPY']);
  expect(copy.account).toEqual(original.account);
  expect(saved.world.minute).toBe(3599 / 60);
  expect(saved.suggestions[0].status).toBe('queued');
}, 30000);

it('persists a private save across server restart and validates trade and save requests', async () => {
  const saveDirectory = await mkdtemp(join(tmpdir(), 'fx-save-'));
  let app = createApp({ timer: false, saveDirectory });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  const key = crypto.randomUUID();
  try {
    const first = (await post('/api/sessions', {})).json<Snapshot>();
    const url = '/api/sessions/' + first.sessionId;
    const pending = { ...order(), limitPrice: 0.5 };
    await post(url + '/orders', pending);
    await post(url + '/orders', pending);
    const p = (await post(url + '/orders', order())).json<Snapshot>().account.positions[0];
    const close = url + '/positions/' + p.id + '/close';
    expect((await post(close, { units: 100 })).statusCode).toBe(400);
    const partial = { units: 400, requestId: crypto.randomUUID() };
    await post(close, partial);
    const expected = (await post(close, partial)).json<Snapshot>();
    expect(expected.account.positions[0].units).toBe(600);
    expect(expected.account.limitOrders).toHaveLength(1);
    expect((await post(url + '/save', { key, account: {} })).statusCode).toBe(400);
    expect((await post('/api/saves/load', { key: '../../file' })).statusCode).toBe(400);
    const info = (await post(url + '/save?pair=USD%2FJPY', { key })).json();
    expect(info).toMatchObject({ pair: 'USD/JPY', pending: 1, positions: 1 });
    expect(info).not.toHaveProperty('world');
    await post(url + '/orders/' + pending.requestId + '/cancel', {});
    await app.close();
    app = createApp({ timer: false, saveDirectory });
    const restored = (await post('/api/saves/load', { key })).json<Snapshot>();
    expect(restored.chartPair).toBe('USD/JPY');
    expect(restored.account).toEqual(expected.account);
    expect(restored).not.toHaveProperty('random');
    expect(restored.agent.mode).toBe('local');
    const next = '/api/sessions/' + restored.sessionId;
    const cancel = await post(next + '/orders/' + pending.requestId + '/cancel', {});
    expect(cancel.json<Snapshot>().account.limitOrders[0].status).toBe('cancelled');
    await post(next + '/save', { key });
    const newer = (await post('/api/saves/load', { key })).json<Snapshot>();
    expect(newer.account.limitOrders[0].status).toBe('cancelled');
    expect((await post('/api/saves/load', { key: crypto.randomUUID() })).statusCode).toBe(400);
    expect((await app.inject(next)).statusCode).toBe(200);
  } finally {
    await app.close();
  }
}, 30000);

it('keeps a private limit note through checkpoint, delayed execution, repeated snapshot and close', () => {
  const s = new Session(undefined, undefined, { seed: 48 });
  const pair = 'EUR/USD';
  const journal = { note: '我等回撤后再入场。', trader: 'sora' } as const;
  const pending = { ...order(), ...journal, limitPrice: quote(s.world, pair).mid * 0.99 };
  s.order(pending);
  const game = s.capture(pair);
  expect(game.account.limitOrders[0]).toMatchObject({ ...journal, status: 'pending' });
  expect(JSON.stringify(game.info)).not.toContain(journal.note);
  expect(JSON.stringify(game.world)).not.toContain(journal.note);
  const loaded = new Session(undefined, undefined, { restore: JSON.parse(JSON.stringify(game)) });
  loaded.order(pending);
  expect(loaded.account.limitOrders).toHaveLength(1);
  expect(() => loaded.order({ ...pending, note: '另一个决定' })).toThrow('重复');
  expect(loaded.compactSnapshot(pair).account.limitOrders[0]).toMatchObject(journal);
  economy(loaded.world, 'EUR').usdValue *= 0.98;
  settlePositions(loaded.world, loaded.account);
  for (const { account } of [loaded.compactSnapshot(pair), loaded.snapshot(pair)]) {
    expect(account.limitOrders[0]).toMatchObject({ ...journal, status: 'filled' });
    expect(account.positions[0]).toMatchObject(journal);
    expect(account.fills[0]).toMatchObject({ ...journal, action: 'open' });
    expect(account.fills[0]).not.toHaveProperty('requestId');
    expect(account.positions[0]).not.toHaveProperty('status');
  }
  const resumed = new Session(undefined, undefined, { restore: loaded.capture(pair) });
  expect(resumed.account.positions[0]).toMatchObject(journal);
  resumed.close(resumed.account.positions[0].id);
  expect(resumed.snapshot(pair).account.fills[1]).toMatchObject(journal);
  expect(resumed.account.fills[0]).not.toHaveProperty('note');
  expect(s.account.limitOrders[0].status).toBe('pending');
});
