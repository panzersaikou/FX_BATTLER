import { expect, it } from 'vitest';
import type { Currency, Snapshot } from '@fx/contracts';
import { advanceMarket } from '@fx/simulation';
import { Session } from './session';
import { createApp } from './app';

const schedule = (currency: Currency = 'EUR') =>
  ({ type: 'schedule', kind: 'bank', currency, requestId: crypto.randomUUID() }) as const;

it('validates crisis requests before mutation and deduplicates schedule, response and cancellation', async () => {
  const app = createApp({ timer: false });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    const initial = (await post('/api/sessions', {})).json<Snapshot>();
    const session = '/api/sessions/' + initial.sessionId;
    const url = session + '/crisis';
    const p = schedule();
    for (const patch of [
      { price: 1.8 },
      { kind: 'fraud' },
      { currency: 'BAD' },
      { requestId: 'test' },
      { pressure: 100 },
    ]) {
      expect((await post(url, { ...p, ...patch })).statusCode).toBe(400);
    }
    expect((await post(url + '?pair=USD/USD', p)).statusCode).toBe(400);
    const first = (await post(url, p)).json<Snapshot>();
    expect(first.revision).toBe(initial.revision + 1);
    expect(first.quotes).toEqual(initial.quotes);
    expect(first.financial.episodes).toHaveLength(1);
    expect((await post(url, p)).json<Snapshot>().revision).toBe(first.revision);
    expect((await post(url, { ...p, kind: 'fx' })).statusCode).toBe(400);
    expect((await post(url, schedule())).statusCode).toBe(400);
    const cancel = { type: 'cancel', requestId: crypto.randomUUID(), id: p.requestId };
    const next = (await post(url, cancel)).json<Snapshot>();
    expect(next.financial.episodes[0].status).toBe('cancelled');
    expect((await post(url, cancel)).json<Snapshot>().revision).toBe(next.revision);
    const active = schedule();
    await post(url, active);
    const response = {
      type: 'respond',
      id: active.requestId,
      requestId: crypto.randomUUID(),
      action: 'central',
    };
    expect((await post(url, response)).statusCode).toBe(400);
    await post(session + '/control', { step: 60 });
    expect(
      (await post(url, { ...cancel, requestId: crypto.randomUUID(), id: active.requestId }))
        .statusCode,
    ).toBe(400);
    const result = (await post(url, response)).json<Snapshot>();
    expect(result.financial.episodes[0].pending).toBe('central');
    expect((await post(url, response)).json<Snapshot>().revision).toBe(result.revision);
    expect((await post(url, { ...response, action: 'aid' })).statusCode).toBe(400);
  } finally {
    await app.close();
  }
}, 30000);
it('restores v0.7 at the last completed hour and resumes pending rescues exactly once', () => {
  const initial = new Session(undefined, undefined, { seed: 275 });
  advanceMarket(initial.world, undefined, 3850, 60);
  const legacy = initial.capture('EUR/USD');
  delete legacy.world.financial;
  const s = new Session(undefined, undefined, { restore: legacy });
  const first = s.snapshot('EUR/USD');
  expect(first.financial.episodes).toEqual([]);
  expect(first.financial.readings[0].history[0].minute).toBe(60);
  expect(first.affairs).toEqual(legacy.world.affairs);
  expect(s.account).toEqual(legacy.account);
  const p = schedule();
  s.crisis(p);
  advanceMarket(s.world, undefined, 3350, 60);
  const command = {
    type: 'respond',
    id: p.requestId,
    action: 'aid',
    requestId: crypto.randomUUID(),
  } as const;
  s.crisis(command);
  const copy = new Session(undefined, undefined, {
    restore: JSON.parse(JSON.stringify(s.capture('EUR/USD'))),
  });
  copy.crisis(p);
  copy.crisis(command);
  expect(copy.revision).toBe(0);
  for (const g of [copy, s]) advanceMarket(g.world, undefined, 3 * 3600, 60);
  expect(s.world.financial.loans).toHaveLength(1);
  expect(copy.world.financial).toEqual(s.world.financial);
  expect(copy.world.economies).toEqual(s.world.economies);
  expect(copy.world.candles['EUR/USD']).toEqual(s.world.candles['EUR/USD']);
});
it('limits concurrent crises and checks that the selected economy is in this game', () => {
  const s = new Session(undefined, {
    kind: 'demo',
    asOf: null,
    rates: { USD: 1, EUR: 1.1 },
    roster: ['USD', 'EUR'],
  });
  expect(s.openingBriefs).toHaveLength(2);
  expect(() => s.crisis(schedule('JPY'))).toThrow('不包含');
  const world = new Session();
  for (const code of ['USD', 'EUR', 'JPY'] as const) world.crisis(schedule(code));
  expect(() => world.crisis(schedule('CAD'))).toThrow('三场');
});
