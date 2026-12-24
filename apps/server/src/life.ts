import {
  actionEntry,
  billEntry,
  billsAt,
  lifeProfiles,
  lifeCommandSchema,
  maxWithdrawal,
  type Account,
  type LifeCommand,
  type LifeEntry,
  type LifeRole,
  type LifeState,
} from '@fx/contracts';
import { accountView, quote, SimulationError, type World } from '@fx/simulation';

const historyLimit = 80;
const signedUSD = (cmd: LifeCommand) =>
  cmd.kind === 'purchase' ? 0 : cmd.kind === 'deposit' ? cmd.usd : -cmd.usd;

function validCash(n: number, scale: number) {
  const units = Math.round(n * scale);
  return Number.isSafeInteger(units) && units / scale === n;
}

// The visible journal is bounded. The same idempotency keys that survive a
// save let us reconcile lifetime deposits and purchases beyond its horizon.
function checkActions(life: LifeState, requests: ReadonlyMap<string, string>) {
  let cents = 0,
    purchases = 0;
  const receipts: LifeCommand[] = [];
  for (const [key, body] of requests) {
    if (!body.startsWith('life:')) continue;
    const command = lifeCommandSchema.parse(JSON.parse(body.slice(5)));
    if (command.requestId !== key) return false;
    receipts.push(command);
    cents += Math.round(signedUSD(command) * 100);
    if (command.kind === 'purchase') purchases++;
  }
  for (const entry of life.entries) {
    if (entry.kind === 'income' || entry.kind === 'expense') continue;
    const command = receipts.pop();
    if (
      !command ||
      command.kind !== entry.kind ||
      (command.kind !== 'purchase' && command.usd !== entry.source?.amount)
    )
      return false;
  }
  return (
    (life.entries.length === historyLimit || !receipts.length) &&
    cents / 100 === life.netDeposits &&
    purchases === (life.purchased ? 1 : 0)
  );
}

function checkJournal(life: LifeState, minute: number) {
  const { entries, wallet, through, role } = life;
  const profile = lifeProfiles[role];
  const scale = profile.currency === 'JPY' ? 1 : 100;
  if (
    !Number.isFinite(minute) ||
    minute < 0 ||
    Math.round(minute * 60) / 60 !== minute ||
    through !== Math.floor(minute / 60) * 60 ||
    !Array.isArray(entries) ||
    entries.length > historyLimit ||
    typeof life.purchased !== 'boolean' ||
    !validCash(wallet, scale) ||
    !validCash(life.netDeposits, 100)
  )
    return false;
  let time = minute,
    balance = Math.round(wallet * scale),
    purchases = 0;
  for (const e of entries) {
    if (
      !e ||
      !Number.isFinite(e.minute) ||
      e.minute < 0 ||
      Math.round(e.minute * 60) / 60 !== e.minute ||
      e.minute > time ||
      !validCash(e.change, scale) ||
      !validCash(e.balance, scale) ||
      Math.round(e.balance * scale) !== balance ||
      typeof e.label !== 'string' ||
      !e.label ||
      !['income', 'expense', 'deposit', 'withdraw', 'purchase'].includes(e.kind)
    )
      return false;
    const debit = e.kind === 'expense' || e.kind === 'deposit' || e.kind === 'purchase';
    if (
      (debit ? e.change >= 0 : e.change <= 0) ||
      ((e.kind === 'purchase' || e.kind === 'deposit') && e.balance < 0)
    )
      return false;
    if (e.kind === 'purchase') purchases++;
    const item =
      e.kind === 'purchase'
        ? profile.wish
        : e.kind === 'income' || e.kind === 'expense'
          ? e.minute % 60 === 0 &&
            billsAt(role, e.minute).find((b) => b.label === e.label && b.kind === e.kind)
          : { currency: 'USD', amount: e.source?.amount };
    if (!item || !item.amount) return false;
    if (item.currency === profile.currency) {
      if (e.source !== undefined || Math.abs(e.change) !== item.amount) return false;
    } else {
      const source = e.source;
      if (
        !source ||
        source.currency !== item.currency ||
        source.amount !== item.amount ||
        !Number.isFinite(source.amount) ||
        source.amount <= 0 ||
        !Number.isFinite(source.rate) ||
        source.rate <= 0
      )
        return false;
      const units = source.amount * source.rate * scale;
      if ((debit ? -Math.ceil(units) : Math.floor(units)) !== Math.round(e.change * scale))
        return false;
    }
    time = e.minute;
    balance -= Math.round(e.change * scale);
  }
  return (
    purchases <= (life.purchased ? 1 : 0) &&
    (entries.length === historyLimit ||
      (balance === profile.wallet * scale && purchases === Number(life.purchased)))
  );
}

export function startLife(
  role: LifeRole,
  world: World,
  account: Account,
  requests: ReadonlyMap<string, string>,
  saved?: LifeState,
): LifeState {
  const p = lifeProfiles[role];
  if (!world.pairs.includes(p.pair)) throw new SimulationError('生活账户缺少所需的货币对');
  if (!saved) {
    account.initialBalance = account.balance = p.capital;
    return { role, wallet: p.wallet, netDeposits: 0, purchased: false, through: 0, entries: [] };
  }
  try {
    const expected =
      p.capital + saved.netDeposits + account.fills.reduce((sum, f) => sum + f.pnl - f.fee, 0);
    if (
      saved.role === role &&
      account.initialBalance === p.capital &&
      Number.isFinite(account.balance) &&
      Math.abs(account.balance - expected) < 0.00001 &&
      checkJournal(saved, world.minute) &&
      checkActions(saved, requests)
    )
      return saved;
  } catch {
    // A malformed checkpoint must not create a partly restored account.
  }
  throw new SimulationError('生活账户存档的时间或金额无效');
}

function conversions(life: LifeState, world: World) {
  const suffix = '/' + lifeProfiles[life.role].currency;
  return world.pairs.filter((p) => p.endsWith(suffix)).map((p) => quote(world, p));
}
function post(life: LifeState, entry: LifeEntry) {
  life.wallet = entry.balance;
  life.entries.unshift(entry);
  if (life.entries.length > historyLimit) life.entries.length = historyLimit;
}

// Called once after all market events at an exact simulated hour. Recurring
// expenses can put the wallet in arrears, never draw on brokerage margin.
export function advanceLife(life: LifeState, world: World) {
  const t = world.minute;
  if (t <= life.through) return;
  if (t !== life.through + 60) throw new SimulationError('生活账户整点进度无效');
  const due = billsAt(life.role, t);
  if (due.length) {
    const quotes = conversions(life, world);
    for (const bill of due) post(life, billEntry(life.role, bill, t, life.wallet, quotes));
  }
  life.through = t;
}

export function applyLifeAction(
  life: LifeState,
  world: World,
  account: Account,
  command: LifeCommand,
) {
  if (command.kind === 'purchase' && life.purchased) throw new SimulationError('这件物品已经购买');
  if (command.kind === 'withdraw' && command.usd > maxWithdrawal(accountView(world, account)))
    throw new SimulationError('转出金额超过交易余额或可用保证金');
  const entry = actionEntry(life, command, world.minute, conversions(life, world));
  if (!Number.isFinite(entry.balance) || !entry.change) throw new SimulationError('换汇金额无效');
  if (command.kind !== 'withdraw' && entry.balance < 0)
    throw new SimulationError('生活账户余额不足');
  if (command.kind === 'purchase') life.purchased = true;
  else {
    // Keep cash principal in cents without rounding away sub-cent trading costs.
    const principal = Math.round((account.initialBalance + life.netDeposits) * 100);
    const trading = account.balance - principal / 100;
    const cents = Math.round(signedUSD(command) * 100);
    life.netDeposits = (Math.round(life.netDeposits * 100) + cents) / 100;
    account.balance = (principal + cents) / 100 + trading;
  }
  post(life, entry);
}
