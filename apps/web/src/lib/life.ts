import {
  billEntry,
  lifeProfiles,
  upcomingBills,
  type LifeState,
  type Currency,
  type Quote,
  type LifeBill,
  type AccountView,
} from '@fx/contracts';
import { clock, day } from './format';

export function cash(n: number, currency: Currency, sign = false) {
  const symbol =
    ({ JPY: '¥', EUR: '€', GBP: '£', USD: '$', CHF: 'CHF ' } as Partial<Record<Currency, string>>)[
      currency
    ] ?? currency + ' ';
  const digits = currency === 'JPY' ? 0 : 2;
  return (
    (n < 0 ? '−' : sign && n > 0 ? '+' : '') +
    symbol +
    Math.abs(n).toLocaleString('en-US', {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    })
  );
}
export const frequency = (bill: LifeBill) =>
  bill.everyDays === 1
    ? '每天'
    : bill.everyDays === 7
      ? '每周'
      : bill.everyDays === 14
        ? '每两周'
        : '每四周';
export function when(minute: number, now: number) {
  const delta = day(minute) - day(now);
  const prefix =
    delta === 0
      ? '今天'
      : delta === 1
        ? '明天'
        : delta === -1
          ? '昨天'
          : '第 ' + day(minute) + ' 天';
  return prefix + ' ' + clock(minute);
}

// Forecast in booking order so that a late payday cannot conceal an earlier shortfall.
export function forecast(life: LifeState, minute: number, quotes: Quote[]) {
  let lowest = life.wallet,
    balance = life.wallet;
  const entries = upcomingBills(life.role, minute).map(({ minute: at, bill }) => {
    const row = billEntry(life.role, bill, at, balance, quotes);
    balance = row.balance;
    lowest = Math.min(lowest, balance);
    return row;
  });
  return { entries, balance, lowest };
}
export function tradingResult(account: AccountView, life?: LifeState) {
  const change = account.equity - account.initialBalance - (life?.netDeposits ?? 0);
  return Math.abs(change) < 1e-9 ? 0 : change;
}
export const wishNotes: Record<keyof typeof lifeProfiles, string> = {
  rin: '上次看木星，旧目镜的边缘总是糊的。我想在下次社团观测前把它换掉。',
  sora: '录音棚那副耳机只能留在棚里。要是家里也有一副，赶工就不用抢末班车了。',
  kei: '老相机的测距环有点涩。苏黎世那家店刚好收了一支我找了很久的镜头。',
};
