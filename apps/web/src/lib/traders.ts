import type { OrderJournal, Pair } from '@fx/contracts';

export type Trader = NonNullable<OrderJournal['trader']>;
export const characters = ['rin', 'sora', 'kei'] as const;

type Identity = {
  name: string;
  line: string;
  bio: string;
  prompt: string;
  focus: Pair[];
};

// Identities are a notebook preference, never a parameter of the market model.
export const identities: Record<Trader, Identity> = {
  self: {
    name: '自己',
    line: '按自己的习惯看盘',
    bio: '我自己决定看什么、什么时候下单。也可以今天只看行情，一笔都不做。',
    prompt: '我为什么做这笔交易？',
    focus: ['EUR/USD', 'GBP/USD', 'USD/JPY'],
  },
  rin: {
    name: '白浦凛',
    line: '高二 · 天文社',
    bio: '社里看中的望远镜目镜只标了美元价。我每天把日元报价抄在观测簿背面。同桌翻了半天，问我这颗星怎么白天也在动。',
    prompt: '另外两组日元报价也动了吗？',
    focus: ['USD/JPY', 'EUR/JPY', 'AUD/JPY'],
  },
  sora: {
    name: '浅井空',
    line: '录音棚助理',
    bio: '我给英国乐队混音，尾款还躺在英镑账户里。每次换汇前我都忍不住刷新三遍，等来的差价常常还不够买一罐咖啡。',
    prompt: '算上点差，这一趟还值吗？',
    focus: ['GBP/USD', 'EUR/GBP', 'GBP/JPY'],
  },
  kei: {
    name: '青砥圭',
    line: '街头摄影师',
    bio: '我在里斯本拍了四年同一个路口。苏黎世的杂志社付我瑞郎，房东却收欧元。我喜欢先写下愿意等的价格，再合上电脑。',
    prompt: '价格走到哪儿，我就认错？',
    focus: ['EUR/USD', 'USD/CHF', 'EUR/CHF'],
  },
};

export function traderOf(value: unknown): Trader {
  return characters.find((id) => id === value) ?? 'self';
}

const storageKey = 'fx-trader-v1';
export function preferredTrader(): Trader {
  try {
    return traderOf(localStorage.getItem(storageKey));
  } catch {
    return 'self';
  }
}
export function rememberTrader(id: Trader) {
  try {
    localStorage.setItem(storageKey, id);
  } catch {
    // The current tab still supports switching identities without storage.
  }
}

const majors: Pair[] = [
  'EUR/USD',
  'GBP/USD',
  'USD/JPY',
  'AUD/USD',
  'USD/CHF',
  'USD/CAD',
  'EUR/JPY',
  'USD/MXN',
  'USD/CNY',
  'USD/INR',
  'USD/BRL',
  'USD/KRW',
];
// Only reorder the watchlist. Never silently change the instrument in a draft.
export function watchPairs(id: Trader, current: Pair) {
  return [...new Set([...identities[id].focus, ...majors, current])];
}
