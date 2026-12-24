/** Serial, deterministic six-hour balance check. 63 shifts or 69 with --reporter. */
import assert from 'node:assert/strict';
import { storyRoles, storySettings, type StoryConfig, type StoryRole } from '@fx/contracts';
import { quote } from '@fx/simulation';
import { Session } from '../apps/server/src/session';
import { roles, settings, startingUnits } from '../apps/web/src/lib/story';

const seeds = ['202610', '107683', '483900', '729451', '000000'];
const extra = process.argv.includes('--reporter');
type Side = 'buy' | 'sell' | 'none';
type Plan = '00' | '01' | '10';
const paths = new Map<string, number[]>();

async function play(config: StoryConfig, side: Side, plan: Plan) {
  const { role, setting, code } = config;
  const pair = storySettings[setting].pair;
  const session = new Session(undefined, undefined, { story: config });
  try {
    assert.equal(session.initialPair, pair);
    assert.equal(session.account.initialBalance, storyRoles[role].capital);
    const prices = [quote(session.world, pair).mid];
    if (side !== 'none')
      session.order({
        pair,
        side,
        leverage: 1,
        units: startingUnits[role],
        requestId: '21000000-0000-4000-8000-000000000001',
      });
    for (let hour = 1; hour <= 6; hour++) {
      await session.control({ step: 60 });
      assert.equal(session.world.minute, hour * 60);
      prices.push(quote(session.world, pair).mid);
      if (hour === 2 || hour === 4) {
        const stage = hour === 2 ? 1 : 2;
        const { story } = session.compactSnapshot(pair);
        assert.equal(story?.status, 'choice');
        assert.equal(story.choice?.stage, stage);
        session.selectStory({ stage, option: plan[stage - 1] === '0' ? 0 : 1 });
      }
    }
    // Roles, trades and commitments must not move the shared challenge market.
    const key = setting + code;
    if (paths.has(key)) assert.deepEqual(prices, paths.get(key));
    else paths.set(key, prices);

    const { story, account, events } = session.compactSnapshot(pair);
    assert.equal(story?.status, 'finished');
    assert.ok(story.result);
    assert.equal(story.completed, side === 'none' ? 0 : 1);
    assert.equal(account.positions.length, 0);
    assert.equal(events.length, 4);
    assert.equal(story.history.map((d) => d.option).join(''), plan);
    assert.equal(story.reputation, (plan === '00' ? 80 : 50) + (role === 'reporter' ? 10 : 0));
    const { profit, score, grade } = story.result;
    assert.equal(account.balance - account.initialBalance, profit);
    assert.ok(Number.isFinite(profit) && Number.isFinite(story.drawdown));
    assert.ok(story.drawdown >= Math.max(0, -profit) - 1e-7);
    assert.ok(Number.isInteger(score) && score >= 0 && score <= 100);
    if (side === 'none') assert.equal(score, 0);
    const drawdown = Math.round(story.drawdown * 100) / 100;
    const won =
      story.completed > 0 &&
      Math.round(profit * 100) >= story.target * 100 &&
      drawdown <= story.risk &&
      story.reputation >= 50;
    assert.equal(grade === 'S' || grade === 'A', won);
    return { grade, score, profit, drawdown, over: drawdown > story.risk };
  } catch (error) {
    throw new Error([setting, role, code, side, plan].join(' '), { cause: error });
  } finally {
    session.dispose();
  }
}

async function sample(role: StoryRole, side: Side, plan: Plan, codes = seeds) {
  const grades = { S: 0, A: 0, B: 0, C: 0, D: 0 };
  const profits: number[] = [];
  let total = 0,
    maxDD = 0,
    breaches = 0;
  const first: string[] = [];
  for (const code of codes)
    for (const setting of settings) {
      const r = await play({ role, setting, code }, side, plan);
      grades[r.grade]++;
      profits.push(r.profit);
      total += r.score;
      maxDD = Math.max(maxDD, r.drawdown);
      if (r.over) breaches++;
      if (code === seeds[0]) first.push(r.grade + r.score);
    }
  profits.sort((a, b) => a - b);
  return {
    role,
    side,
    plan,
    n: profits.length,
    ...grades,
    avgScore: +(total / profits.length).toFixed(1),
    medianNet: +profits[Math.floor(profits.length / 2)].toFixed(2),
    maxDD,
    breaches,
    first: first.join(' / '),
  };
}

const rows = [];
for (const role of roles) rows.push(await sample(role, 'buy', '00'));
rows.push(await sample('clerk', 'sell', '10'));
rows.push(await sample('clerk', 'none', '00', [seeds[0]]));
if (extra)
  for (const plan of ['01', '10'] as const)
    rows.push(await sample('reporter', 'buy', plan, [seeds[0]]));
const count = rows.reduce((n, row) => n + row.n, 0);
assert.equal(count, extra ? 69 : 63);
console.log(
  count,
  'shifts on',
  paths.size,
  'market paths. First scores for',
  seeds[0],
  settings.join(' / '),
);
console.table(rows);
