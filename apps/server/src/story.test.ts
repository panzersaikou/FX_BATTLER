import { describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Snapshot, type StoryConfig, storyRoles, storySettings } from '@fx/contracts';
import { accountView, quote } from '@fx/simulation';
import { Session, type GameSave } from './session';
import { createApp } from './app';

const story: StoryConfig = { code: '202612', setting: 'harbor', role: 'clerk' };
const order = () =>
  ({ pair: 'EUR/USD', side: 'buy', units: 1000, leverage: 1, requestId: randomUUID() }) as const;
const game = (settings: Partial<StoryConfig> = {}) =>
  new Session(undefined, undefined, { story: { ...story, ...settings } });
const view = (s: Session) => s.snapshot(s.initialPair).story!;
function restore(saved: GameSave) {
  return new Session(undefined, undefined, { restore: JSON.parse(JSON.stringify(saved)) });
}

describe('story shifts', () => {
  it('uses the opening event, start account, focus pair and local timeline for all role/setting combinations', () => {
    for (const setting of ['harbor', 'energy', 'quake'] as const) {
      const rates = [];
      for (const role of ['clerk', 'reporter', 'dealer'] as const) {
        const s = game({ setting, role, code: '000000' });
        expect(s.initialPair).toBe(storySettings[setting].pair);
        expect(s.account.balance).toBe(storyRoles[role].capital);
        expect(s.account.initialBalance).toBe(s.account.balance);
        expect(view(s)).toMatchObject({
          setting,
          role,
          code: '000000',
          status: 'playing',
          risk: storyRoles[role].risk,
          target: storyRoles[role].target,
          drawdown: 0,
          completed: 0,
        });
        expect(s.world.events).toHaveLength(1);
        expect(s.world.events[0].minute).toBe(0);
        const q = quote(s.world, s.initialPair);
        expect(s.world.candles[s.initialPair].at(-1)?.close).toBe(q.mid);
        expect(view(s).moments).toEqual([
          {
            minute: 0,
            mid: q.mid,
            equity: s.account.initialBalance,
            headline: s.world.events[0].title,
          },
        ]);
        rates.push(q.mid);
      }
      expect(new Set(rates).size).toBe(1);
    }
    const sandbox = new Session(undefined, undefined, { seed: Number(story.code) });
    expect(quote(sandbox.world, 'EUR/USD').mid).toBeGreaterThan(quote(game().world, 'EUR/USD').mid);
    expect(sandbox.snapshot('EUR/USD').story).toBeUndefined();
    expect(() => sandbox.selectStory({ stage: 1, option: 0 })).toThrow('剧情');
  });
  it('caps late clocks at each incoming call, blocks stale responses and freezes a finished book', async () => {
    let now = 0;
    const s = new Session(undefined, undefined, { story, now: () => now });
    expect(() => s.selectStory({ stage: 1, option: 1 })).toThrow();
    s.order(order());
    const limit = { ...order(), limitPrice: 0.5 };
    s.order(limit);
    await s.control({ speed: 300, running: true });
    now += 120000;
    await s.control({ step: 60 });
    expect(s.world.minute).toBe(120);
    expect(s.running).toBe(false);
    expect(view(s).choice?.stage).toBe(1);
    expect(() => s.order(order())).toThrow('选择');
    expect(() => s.cancelOrder(limit.requestId)).toThrow('选择');
    expect(() => s.close(s.account.positions[0].id)).toThrow('选择');
    expect(() =>
      s.protect(s.account.positions[0].id, { stopLoss: null, takeProfit: null }),
    ).toThrow('选择');
    await expect(s.control({ running: true })).rejects.toThrow('选择');
    expect(() => s.selectStory({ stage: 2, option: 1 })).toThrow();
    s.selectStory({ stage: 1, option: 0 });
    const revision = s.revision;
    expect(() => s.selectStory({ stage: 1, option: 1 })).toThrow();
    expect(s.revision).toBe(revision);
    expect(view(s)).toMatchObject({ reputation: 65, target: 3 });
    await s.control({ running: true });
    await s.syncClock();
    expect(s.world.minute).toBe(120);
    now += 120000;
    await s.tick();
    expect(s.world.minute).toBe(240);
    expect(view(s).choice?.stage).toBe(2);
    s.selectStory({ stage: 2, option: 0 });
    await s.advanceSeconds(1_000_000);
    expect(s.world.minute).toBe(360);
    const final = view(s);
    expect(final).toMatchObject({
      status: 'finished',
      risk: 15,
      reputation: 80,
      completed: 1,
      result: { grade: 'S' },
    });
    expect(final.result!.score).toBeGreaterThanOrEqual(95);
    expect(final.result!.text).toContain('冷藏车');
    expect(s.account.positions).toHaveLength(0);
    expect(s.account.limitOrders[0]).toMatchObject({ status: 'cancelled', resolvedAt: 360 });
    const [exit, entry] = s.account.fills;
    expect(exit).toMatchObject({
      storyClose: true,
      minute: 360,
      action: 'close',
      remainingUnits: 0,
    });
    expect(exit.fee).toBeGreaterThan(0);
    expect(final.result!.profit).toBeCloseTo(exit.pnl - entry.fee - exit.fee, 9);
    expect(s.world.events.map((e) => e.minute)).toEqual([300, 180, 60, 0]);
    expect(final.moments.map((m) => m.minute)).toEqual([0, 60, 120, 180, 240, 300, 360]);
    expect(final.moments[0].equity).toBe(s.account.initialBalance);
    expect(final.moments.at(-1)!.equity).toBe(s.account.balance);
    for (const point of final.moments) {
      expect(point.headline).toBe(s.world.events.find((e) => e.minute === point.minute)?.title);
      expect(point.mid).toBe(
        s.world.candles[s.initialPair].find((c) => c.minute === point.minute)?.close,
      );
    }
    expect(() => s.order(order())).toThrow('收盘');
    await expect(s.control({ step: 60 })).rejects.toThrow('收盘');
    expect(() => s.selectStory({ stage: 2, option: 0 })).toThrow();
    const loaded = restore(s.capture(s.initialPair));
    expect(view(loaded)).toEqual(final);
    expect(loaded.account).toEqual(s.account);
  });
  it('resumes a pending choice and a partially closed position with no extra dispatches or repeated effects', async () => {
    const s = game({ role: 'reporter', setting: 'quake' });
    s.order(order());
    const startingDD = s.account.initialBalance - accountView(s.world, s.account).equity;
    expect(startingDD).toBeGreaterThan(0);
    expect(view(s).drawdown).toBe(startingDD);
    s.close(s.account.positions[0].id, { units: 300, requestId: randomUUID() });
    expect(view(s).completed).toBe(0);
    await s.advanceSeconds(7200);
    const saved = s.capture('USD/JPY');
    const copy = restore(saved);
    expect(copy.agent.accepted).toBe(2);
    expect(copy.agent.lastRun).toBe(60);
    expect(copy.agent.nextReport).toBe(180);
    expect(view(copy)).toEqual(view(s));
    copy.selectStory({ stage: 1, option: 1 });
    s.selectStory({ stage: 1, option: 0 });
    const again = restore(copy.capture('EUR/JPY'));
    expect(view(again)).toMatchObject({ target: 2, reputation: 35, completed: 0 });
    expect(() => again.selectStory({ stage: 1, option: 1 })).toThrow();
    for (const session of [s, again]) {
      await session.control({ step: 60 });
      await session.control({ step: 60 });
      session.selectStory({ stage: 2, option: 0 });
      await session.advanceSeconds(7200);
    }
    expect(again.world.economies).toEqual(s.world.economies);
    expect(again.world.events).toEqual(s.world.events);
    expect(view(again).moments).toEqual(view(s).moments);
    expect(view(again).moments.at(-1)!.mid).toBe(quote(again.world, 'USD/JPY').mid);
    expect(again.account).toEqual(s.account);
    expect(view(again)).toMatchObject({
      risk: 24,
      reputation: 60,
      completed: 1,
      drawdown: view(s).drawdown,
    });
    expect(view(again).history).toHaveLength(2);
    expect(view(again).history[1].effect).toContain('记录两次来电 +10');
    expect(view(s).reputation).toBe(90);
    expect(view(s).result!.score).toBeLessThanOrEqual(100);
    expect(view(restore(again.capture('USD/JPY')))).toEqual(view(again));
    expect(again.agent.accepted).toBe(4);
    expect(again.agent.lastRun).toBe(300);
    saved.story!.decisions.push({ stage: 2, option: 0 });
    expect(() => restore(saved)).toThrow();
    delete saved.story;
    expect(() => restore(saved)).toThrow('剧情');
  });
  it('keeps 300× and stepped worlds identical for different paths without calling external providers', async () => {
    const generate = vi.fn();
    const settings = { ...story, setting: 'energy', role: 'dealer' } as const;
    let now = 0;
    const fast = new Session(undefined, undefined, {
      story: settings,
      now: () => now,
      externalProvider: { generate },
      agentMode: 'external',
    });
    const steps = game(settings);
    expect(fast.agent.mode).toBe('local');
    expect(() => fast.setAgentMode('external')).toThrow('剧情');
    expect(() => fast.cancelSuggestion(randomUUID())).toThrow('剧情');
    for (const stage of [1, 2, 3] as const) {
      await fast.control({ running: true, speed: 300 });
      now += 24000;
      await fast.tick();
      await steps.control({ step: 60 });
      await steps.control({ step: 60 });
      expect(fast.world.events).toEqual(steps.world.events);
      expect(view(fast).moments).toEqual(view(steps).moments);
      expect(fast.world.candles['GBP/USD']).toEqual(steps.world.candles['GBP/USD']);
      if (stage === 2) {
        expect(view(fast).choice?.text).not.toEqual(view(steps).choice?.text);
        expect(view(fast).choice?.options[1].effect).toContain('失去评级');
      }
      if (stage !== 3) {
        fast.selectStory({ stage, option: 1 });
        steps.selectStory({ stage, option: 0 });
      }
    }
    expect(view(fast)).toMatchObject({
      target: 8,
      risk: 60,
      reputation: 20,
      completed: 0,
      result: { grade: 'D', score: 0 },
    });
    expect(view(steps)).toMatchObject({
      target: 24,
      risk: 36,
      reputation: 80,
      completed: 0,
      result: { grade: 'D', score: 0 },
    });
    expect(generate).not.toHaveBeenCalled();
  });
  it('captures the exact post-dispatch quote and equity across a mid-hour save, rejecting missing or duplicate hours', async () => {
    const s = game();
    s.order(order());
    await s.advanceSeconds(3599);
    const file = s.capture('GBP/USD');
    expect(file.story!.moments).toHaveLength(1);
    const resumed = restore(file);
    await resumed.advanceSeconds(1);
    expect(view(resumed).moments[1]).toEqual({
      minute: 60,
      equity: accountView(resumed.world, resumed.account).equity,
      mid: quote(resumed.world, 'EUR/USD').mid,
      headline: resumed.world.events[0].title,
    });
    const saved = resumed.capture('GBP/USD');
    expect(saved.story!.moments).toHaveLength(2);
    saved.story!.moments[1].minute = 0;
    expect(() => restore(saved)).toThrow('整点');
    saved.story!.moments.pop();
    expect(() => restore(saved)).toThrow('整点');
  });
  it('counts a triggered exit once even when advancing past it without polling', async () => {
    const s = game();
    const q = quote(s.world, 'EUR/USD');
    s.order({ ...order(), stopLoss: q.bid - 1e-8, takeProfit: q.bid + 1e-8 });
    await s.advanceSeconds(7200);
    expect(s.account.fills[0].trigger).toBeDefined();
    expect(s.account.positions.length).toBe(0);
    expect(view(s).completed).toBe(1);
    expect(view(s).drawdown).toBeGreaterThan(0);
  });
});

it('validates configuration, blocks sandbox interventions, serializes conflicting decisions and restores story metadata over HTTP', async () => {
  const saveDirectory = await mkdtemp(join(tmpdir(), 'fx-story-'));
  const app = createApp({ timer: false, saveDirectory });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload });
  try {
    for (const body of [
      { story: { ...story, code: 202612 } },
      { story: { ...story, code: '00001' } },
      { story: { ...story, role: 'banker' } },
      { story: { ...story, risk: 1e6 } },
      { story, baseline: 'reference' },
      { story, baseline: 'demo' },
    ])
      expect((await post('/api/sessions', body)).statusCode).toBe(400);
    const input = { ...story, setting: 'energy' };
    const first = (await post('/api/sessions', { story: input })).json<Snapshot>();
    expect(first.chartPair).toBe('GBP/USD');
    const base = '/api/sessions/' + first.sessionId;
    expect((await post(base + '/story', { stage: 1, option: 0 })).statusCode).toBe(400);
    expect((await post(base + '/agent', { mode: 'local' })).statusCode).toBe(400);
    for (const [path, payload] of [
      [
        'trade',
        {
          type: 'schedule',
          requestId: randomUUID(),
          importer: 'EUR',
          partner: 'USD',
          intensity: 50,
          action: 'pact',
        },
      ],
      ['crisis', { type: 'schedule', kind: 'bank', currency: 'EUR', requestId: randomUUID() }],
      [
        'suggestions',
        {
          requestId: randomUUID(),
          economy: 'EUR',
          topic: 'supply',
          direction: 'up',
          strength: 'small',
          delayMinutes: 60,
          note: '港口拥堵造成部分原材料交付延迟',
        },
      ],
    ] as const) {
      const blocked = await post(base + '/' + path, payload);
      expect(blocked.statusCode).toBe(400);
      expect(blocked.json().error).toContain('剧情');
    }
    const compact = (await app.inject(base + '?compact=1')).json<Snapshot>();
    expect(compact.story).toEqual(first.story);
    expect(compact.chartPair).toBe('GBP/USD');
    await post(base + '/control', { step: 60 });
    await post(base + '/control', { step: 60 });
    for (const bad of [
      { stage: 1, option: 0, extra: 1 },
      { stage: 1, option: 2 },
      { stage: 2, option: 0 },
    ])
      expect((await post(base + '/story', bad)).statusCode).toBe(400);
    const responses = await Promise.all([
      post(base + '/story', { stage: 1, option: 0 }),
      post(base + '/story', { stage: 1, option: 1 }),
    ]);
    expect(responses.map((r) => r.statusCode).sort()).toEqual([200, 400]);
    const valid = responses.find((r) => r.statusCode === 200)!.json<Snapshot>();
    expect(valid.story!.history).toHaveLength(1);
    const key = randomUUID();
    expect((await post(base + '/save', { key })).json().story).toEqual(input);
    const restored = (await post('/api/saves/load', { key })).json<Snapshot>();
    expect(restored.story).toEqual(valid.story);
    expect(restored.chartPair).toEqual(first.chartPair);
  } finally {
    await app.close();
  }
});
