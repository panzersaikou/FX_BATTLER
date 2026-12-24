import { z } from 'zod';
import type { AccountView, Currency, Pair, Quote } from './index';

export const lifeRoleSchema = z.enum(['rin', 'sora', 'kei']);
export type LifeRole = z.infer<typeof lifeRoleSchema>;
export interface LifeBill {
  label: string;
  kind: 'income' | 'expense';
  amount: number;
  currency: Currency;
  firstDay: number;
  everyDays: number;
  hour: number;
}
export interface LifeProfile {
  capital: number;
  currency: 'JPY' | 'EUR';
  wallet: number;
  pair: Pair;
  units: number;
  bills: LifeBill[];
  wish: { label: string; amount: number; currency: Currency };
}

// Local cash amounts are in the wallet's native units. The brokerage is always in USD.
// Day 1 starts at 09:00. Fixed four-week cycles avoid implying a real calendar.
export const lifeProfiles: Record<LifeRole, LifeProfile> = {
  rin: {
    capital: 800,
    wallet: 18000,
    currency: 'JPY',
    pair: 'USD/JPY',
    units: 100,
    bills: [
      {
        label: '食堂午餐',
        kind: 'expense',
        currency: 'JPY',
        amount: 620,
        firstDay: 1,
        everyDays: 1,
        hour: 12,
      },
      {
        label: '每周零用钱',
        kind: 'income',
        currency: 'JPY',
        amount: 7600,
        firstDay: 1,
        everyDays: 7,
        hour: 16,
      },
      {
        label: '交通卡充值',
        kind: 'expense',
        currency: 'JPY',
        amount: 2100,
        firstDay: 2,
        everyDays: 7,
        hour: 8,
      },
      {
        label: '天文社活动费',
        kind: 'expense',
        currency: 'JPY',
        amount: 1200,
        firstDay: 4,
        everyDays: 28,
        hour: 18,
      },
    ],
    wish: { label: '望远镜目镜', currency: 'USD', amount: 85 },
  },
  sora: {
    capital: 3500,
    wallet: 95000,
    currency: 'JPY',
    pair: 'GBP/USD',
    units: 500,
    bills: [
      {
        label: '餐费与通勤',
        kind: 'expense',
        currency: 'JPY',
        amount: 1800,
        firstDay: 1,
        everyDays: 1,
        hour: 13,
      },
      {
        label: '英国乐队混音尾款',
        kind: 'income',
        currency: 'GBP',
        amount: 210,
        firstDay: 1,
        everyDays: 7,
        hour: 19,
      },
      {
        label: '合租房租金',
        kind: 'expense',
        currency: 'JPY',
        amount: 69000,
        firstDay: 2,
        everyDays: 28,
        hour: 10,
      },
      {
        label: '音频插件订阅',
        kind: 'expense',
        currency: 'GBP',
        amount: 14,
        firstDay: 6,
        everyDays: 28,
        hour: 20,
      },
    ],
    wish: { label: '二手监听耳机', currency: 'GBP', amount: 135 },
  },
  kei: {
    capital: 8100,
    wallet: 1250,
    currency: 'EUR',
    pair: 'EUR/CHF',
    units: 1000,
    bills: [
      {
        label: '咖啡与三餐',
        kind: 'expense',
        currency: 'EUR',
        amount: 21,
        firstDay: 1,
        everyDays: 1,
        hour: 11,
      },
      {
        label: '苏黎世杂志社稿费',
        kind: 'income',
        currency: 'CHF',
        amount: 830,
        firstDay: 1,
        everyDays: 14,
        hour: 15,
      },
      {
        label: '里斯本公寓租金',
        kind: 'expense',
        currency: 'EUR',
        amount: 760,
        firstDay: 2,
        everyDays: 28,
        hour: 9,
      },
      {
        label: '胶卷与冲洗',
        kind: 'expense',
        currency: 'EUR',
        amount: 43,
        firstDay: 4,
        everyDays: 7,
        hour: 17,
      },
    ],
    wish: { label: '二手测距镜头', currency: 'CHF', amount: 320 },
  },
};

export const lifeCommandSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('purchase'), requestId: z.string().uuid() }).strict(),
  z
    .object({
      kind: z.enum(['deposit', 'withdraw']),
      requestId: z.string().uuid(),
      usd: z
        .number()
        .finite()
        .min(1)
        .max(1_000_000)
        .refine((n) => Math.round(n * 100) / 100 === n, '金额最多两位小数'),
    })
    .strict(),
]);
export type LifeCommand = z.infer<typeof lifeCommandSchema>;
export interface LifeEntry {
  minute: number;
  kind: LifeBill['kind'] | LifeCommand['kind'];
  label: string;
  change: number;
  balance: number;
  source?: { currency: Currency; amount: number; rate: number };
}
export interface LifeState {
  role: LifeRole;
  wallet: number;
  netDeposits: number;
  purchased: boolean;
  through: number;
  entries: LifeEntry[];
}

const first = (bill: LifeBill) => (bill.firstDay - 1) * 1440 + (bill.hour - 9) * 60;
export function billsAt(role: LifeRole, minute: number) {
  return lifeProfiles[role].bills.filter((bill) => {
    const delta = minute - first(bill);
    return delta >= 0 && delta % (1440 * bill.everyDays) === 0;
  });
}

// Strictly after the supplied minute. The next due time is computed from the
// schedule, not the recent-entry buffer (which also contains manual transfers).
export function upcomingBills(role: LifeRole, minute: number, days = 7) {
  const due: { minute: number; bill: LifeBill }[] = [];
  for (const bill of lifeProfiles[role].bills) {
    const start = first(bill),
      interval = 1440 * bill.everyDays;
    const next = start + Math.max(0, Math.floor((minute - start) / interval) + 1) * interval;
    for (let at = next; at <= minute + days * 1440; at += interval) due.push({ minute: at, bill });
  }
  return due.sort((a, b) => a.minute - b.minute);
}

function entry(
  role: LifeRole,
  minute: number,
  wallet: number,
  kind: LifeEntry['kind'],
  label: string,
  currency: Currency,
  amount: number,
  quotes: Quote[],
): LifeEntry {
  const local = lifeProfiles[role].currency;
  const precision = local === 'JPY' ? 1 : 100;
  const debit = kind !== 'withdraw' && kind !== 'income';
  let rate = 1;
  if (currency !== local) {
    const q = quotes.find((q) => q.pair === currency + '/' + local);
    if (!q) throw new Error('缺少生活账户换汇报价');
    // Buying foreign currency costs ask. Selling a receipt earns bid.
    rate = debit ? q.ask : q.bid;
  }
  // Never gain a minor unit by repeatedly exchanging a tiny sum.
  const raw = amount * rate * precision;
  const units = currency === local ? Math.round(raw) : debit ? Math.ceil(raw) : Math.floor(raw);
  const signed = debit ? -units : units;
  return {
    minute,
    kind,
    label,
    change: signed / precision,
    balance: (Math.round(wallet * precision) + signed) / precision,
    ...(currency === local ? {} : { source: { amount, currency, rate } }),
  };
}
export function billEntry(
  role: LifeRole,
  bill: LifeBill,
  minute: number,
  wallet: number,
  quotes: Quote[],
) {
  return entry(role, minute, wallet, bill.kind, bill.label, bill.currency, bill.amount, quotes);
}
export function actionEntry(
  life: LifeState,
  command: LifeCommand,
  minute: number,
  quotes: Quote[],
) {
  const { role, wallet } = life;
  if (command.kind === 'purchase') {
    const item = lifeProfiles[role].wish;
    return entry(role, minute, wallet, 'purchase', item.label, item.currency, item.amount, quotes);
  }
  return entry(
    role,
    minute,
    wallet,
    command.kind,
    command.kind === 'deposit' ? '转入交易账户' : '转回生活费',
    'USD',
    command.usd,
    quotes,
  );
}
export function maxWithdrawal(account: AccountView) {
  // The broker never lends against floating profit or lets an outgoing
  // payment consume margin required by current positions.
  const available = Math.max(0, Math.min(account.freeMargin, account.balance));
  const rounded = Math.round(available * 100) / 100;
  return rounded <= available ? rounded : Math.floor(available * 100) / 100;
}
