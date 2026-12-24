/** Compare the ordinary sandbox with three local life sessions, one at a time. */
import assert from 'node:assert/strict';
import {
  billsAt,
  lifeProfiles,
  upcomingBills,
  type LifeBill,
  type LifeRole,
  type Quote,
  type Snapshot,
} from '@fx/contracts';
import { Session } from '../apps/server/src/session';
import { tradeJournal } from '../apps/web/src/lib/journal';

const seed = 2026;
const pair = 'EUR/USD';
const hours = 48;
const calendarDays = 180;
const roles: LifeRole[] = ['rin', 'sora', 'kei'];

function closeTo(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-8, `expected ${expected}, got ${value}`);
}

// Generate expected due dates forward from each contract. Unlike billsAt this
// does not infer today's bills from the current world clock.
function calendar(role: LifeRole) {
  const due = new Map<number, LifeBill[]>();
  for (const bill of lifeProfiles[role].bills) {
    assert.ok(Number.isInteger(bill.everyDays) && bill.everyDays > 0);
    for (let day = bill.firstDay; day <= calendarDays + 1; day += bill.everyDays) {
      const minute = ((day - 1) * 24 + bill.hour - 9) * 60;
      if (minute <= 0 || minute > calendarDays * 1440) continue;
      const list = due.get(minute) ?? [];
      list.push(bill);
      due.set(minute, list);
    }
  }
  const forecast = upcomingBills(role, 0, calendarDays);
  const expected = [...due].flatMap(([minute, bills]) => bills.map((bill) => ({ minute, bill })));
  assert.deepEqual(
    forecast,
    expected.sort((a, b) => a.minute - b.minute),
  );
  for (let hour = 0; hour <= calendarDays * 24; hour++) {
    const minute = hour * 60;
    assert.deepEqual(billsAt(role, minute), due.get(minute) ?? [], `${role}, minute ${minute}`);
    assert.deepEqual(billsAt(role, minute + 1), []);
  }
  return due;
}

function observation({ quotes, events, account }: Snapshot) {
  return {
    quotes,
    timeline: events.map((e) => [
      e.minute,
      e.id,
      e.economy,
      e.topic,
      e.title,
      e.expected,
      e.actual,
    ]),
    fills: account.fills.map((f) => [f.minute, f.action, f.units, f.price, f.pnl, f.fee]),
    unrealized: account.unrealized,
  };
}

const reference: ReturnType<typeof observation>[] = [];
const deposit = {
  kind: 'deposit',
  usd: 10,
  requestId: '10000000-0000-4000-8000-000000000001',
} as const;

function roundTrip(s: Session, role: LifeRole) {
  const { capital, wallet, currency, pair: focus } = lifeProfiles[role];
  const quote = s.snapshot(pair).quotes.find((q) => q.pair === 'USD/' + currency);
  assert.ok(quote);
  const precision = currency === 'JPY' ? 1 : 100;
  assert.equal(s.initialPair, focus);
  assert.ok(s.life);
  assert.equal(s.life.wallet, wallet);
  assert.equal(s.account.balance, capital);
  s.lifeAction(deposit);
  assert.equal(s.life.netDeposits, 10);
  assert.equal(s.account.balance, capital + 10);
  assert.ok(s.life.wallet < wallet);
  s.lifeAction({ kind: 'withdraw', usd: 10, requestId: '10000000-0000-4000-8000-000000000002' });
  s.lifeAction(deposit); // retry with the original key
  assert.equal(s.life.netDeposits, 0);
  assert.equal(s.account.balance, capital);
  assert.ok(s.life.wallet <= wallet, 'same-quote conversion created money');
  assert.deepEqual(
    s.life.entries.map((e) => [e.kind, e.change]),
    [
      ['withdraw', Math.floor(10 * quote.bid * precision) / precision],
      ['deposit', -Math.ceil(10 * quote.ask * precision) / precision],
    ],
  );
  return wallet - s.life.wallet;
}

function resume(s: Session) {
  const saved = JSON.parse(JSON.stringify(s.capture(pair)));
  const restored = new Session(undefined, undefined, { restore: saved });
  restored.lifeAction(deposit); // even a retry after a restart must be a no-op
  assert.deepEqual(restored.life, s.life);
  assert.equal(restored.account.balance, s.account.balance);
  s.dispose();
  return restored;
}

async function play(role?: LifeRole) {
  let s = new Session(undefined, undefined, { seed, life: role });
  try {
    const due = role ? calendar(role) : undefined;
    const capital = role ? lifeProfiles[role].capital : 10000;
    assert.equal(s.account.initialBalance, capital);
    const loss = role ? roundTrip(s, role) : 0;
    s.order({
      pair,
      units: 100,
      side: 'buy',
      leverage: 1,
      requestId: '10000000-0000-4000-8000-000000000003',
    });
    let income = 0,
      expenses = 0,
      restored = false;

    for (let hour = 0; hour <= hours; hour++) {
      if (hour && role) {
        // Reach the last second before the boundary, then use the same jump as the player.
        const previous = s.life!.entries.length;
        await s.advanceSeconds(3599);
        assert.equal(s.life!.entries.length, previous);
        await s.control({ step: 'nextHour' });
      } else if (hour) await s.control({ step: 60 });
      assert.equal(s.world.minute, hour * 60);
      if (hour === hours) {
        assert.equal(s.account.positions.length, 1);
        s.close(s.account.positions[0].id);
      }
      const state = s.snapshot(pair);
      const sample = observation(state);
      if (!role) {
        assert.equal(state.life, undefined);
        reference.push(sample);
        continue;
      }
      assert.deepEqual(
        sample,
        reference[hour],
        `${role} changed the market or trade at hour ${hour}`,
      );
      const life = state.life;
      assert.ok(life);
      assert.equal(life.role, role);
      assert.equal(life.through, state.minute);
      const bills = due?.get(state.minute) ?? [];
      const entries = life.entries
        .filter((e) => e.minute === state.minute && (e.kind === 'income' || e.kind === 'expense'))
        .reverse();
      assert.equal(entries.length, bills.length);
      for (const [i, bill] of bills.entries()) {
        const entry = entries[i];
        assert.equal(entry.kind, bill.kind);
        assert.equal(entry.label, bill.label);
        if (bill.kind === 'income') {
          assert.ok(entry.change > 0);
          income++;
        } else {
          assert.ok(entry.change < 0);
          expenses++;
        }
        const local: 'JPY' | 'EUR' = lifeProfiles[role].currency;
        if (bill.currency === local) closeTo(Math.abs(entry.change), bill.amount);
        else {
          const q: Quote | undefined = state.quotes.find(
            (q) => q.pair === bill.currency + '/' + local,
          );
          assert.ok(q);
          const rate: number = bill.kind === 'income' ? q.bid : q.ask;
          assert.deepEqual(entry.source, { currency: bill.currency, amount: bill.amount, rate });
          const precision: number = local === 'JPY' ? 1 : 100;
          const raw: number = bill.amount * rate * precision;
          assert.equal(entry.change, Math.floor(bill.kind === 'income' ? raw : -raw) / precision);
        }
      }
      assert.equal(life.entries.length, 2 + income + expenses);
      if (role === 'sora' && !restored && entries.some((entry) => entry.kind === 'income')) {
        s = resume(s);
        restored = true;
      }
    }
    const journal = tradeJournal(s.account.fills);
    assert.equal(journal.exits.length, 1);
    closeTo(s.account.balance - capital, journal.realized);
    if (role) {
      assert.ok(income > 0 && expenses > 0);
      if (role === 'sora') assert.ok(restored);
      let wallet = lifeProfiles[role].wallet;
      for (const row of s.life!.entries.slice().reverse()) {
        wallet += row.change;
        closeTo(row.balance, wallet);
      }
      closeTo(s.life!.wallet, wallet);
    }
    return {
      role: role ?? 'control',
      capital,
      netUSD: journal.realized.toFixed(6),
      currency: role ? lifeProfiles[role].currency : '—',
      roundTripCost: +loss.toFixed(2),
      income,
      expenses,
      wallet: s.life?.wallet,
      restored,
    };
  } finally {
    s.dispose();
  }
}

const rows = [await play()];
for (const role of roles) rows.push(await play(role));
console.table(rows);
console.log(
  `Seed ${seed}: ${reference.length} hourly observations per session. Compared ${reference[0].quotes.length} quotes, ${reference[hours].timeline.length} events and actual fills. Checked a ${calendarDays}-day billing calendar separately, without advancing the market.`,
);
