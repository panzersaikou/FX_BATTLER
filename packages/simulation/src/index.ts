import {
  currencies,
  type Currency,
  type Economy,
  type Pair,
  type Candle,
  type Quote,
  priceQuote,
  type Account,
  type AccountView,
  type OrderRequest,
  type OrderJournal,
  orderJournalSchema,
  type EventProposal,
  type MarketEvent,
  type Position,
  type Protection,
  type ExitTrigger,
  protectionError,
  triggeredExit,
  trailingPrice,
  protectionMark,
  limitReached,
  entryPrice,
  tradingFeeRate,
  slippageRate,
  type MacroWorld,
  type InternationalState,
  type FinancialState,
  type TradeLink,
  proposalSchema,
} from '@fx/contracts';
import { modelId, sampleShocks, historicalVolatility } from './calibration';
export { modelId, historicalVolatility, trainingEnd, trainSize } from './calibration';
import { initialFinance } from './crisis';
export { crisisCommand } from './crisis';
import { initialAffairs } from './affairs';
export { tradeCommand } from './affairs';
import { advanceEconomy, initialGlobal, recordTransmission, clamp } from './economics';
export { advanceEconomy, tradeLinks } from './economics';
import { historicalRates, buildTradeLinks, baselineDataset } from './catalog';
import { initializeEconomies } from './initialization';
export { historicalRates, baselineDataset } from './catalog';

export class SimulationError extends Error {}
export class Random {
  constructor(private state: number) {}
  checkpoint() {
    return this.state;
  }
  uniform() {
    let t = (this.state = (this.state + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  normal() {
    return (
      Math.sqrt(-2 * Math.log(Math.max(1e-12, this.uniform()))) *
      Math.cos(2 * Math.PI * this.uniform())
    );
  }
}
export const allPairs: Pair[] = currencies.flatMap((a) =>
  currencies.filter((b) => b !== a).map((b) => `${a}/${b}` as Pair),
);
export interface World {
  volatilityModel?: typeof modelId;
  minute: number;
  macro: MacroWorld;
  affairs: InternationalState;
  financial: FinancialState;
  tradeLinks: TradeLink[];
  economies: Economy[];
  pairs: Pair[];
  pairLegs: [Pair, Economy, Economy, Candle[]][];
  candles: Record<string, Candle[]>;
  events: MarketEvent[];
  random: Random;
  eventRandom: Random;
  diplomacyRandom: Random;
  volatility: number;
  sequence: number;
}
function linkPairs(
  pairs: Pair[],
  economies: Economy[],
  candles: World['candles'],
): World['pairLegs'] {
  const byCode = new Map(economies.map((e) => [e.currency, e]));
  return pairs.map((p) => {
    const [a, b] = p.split('/') as [Currency, Currency];
    return [p, byCode.get(a)!, byCode.get(b)!, candles[p]];
  });
}

// Persist each candle and economy once. Rebuild the live references on restore.
export function saveWorld(world: World) {
  const { pairLegs: _legs, random, eventRandom, diplomacyRandom, ...state } = world;
  return {
    ...state,
    random: random.checkpoint(),
    eventRandom: eventRandom.checkpoint(),
    diplomacyRandom: diplomacyRandom.checkpoint(),
  };
}
function newAffairs(economies: Economy[], minute: number, seed: number) {
  const diplomacy = new Random(seed ^ 0x7d391);
  return initialAffairs(economies, minute, () => diplomacy.uniform());
}
type SavedWorld = Omit<
  ReturnType<typeof saveWorld>,
  'affairs' | 'diplomacyRandom' | 'financial'
> & {
  financial?: FinancialState;
  affairs?: InternationalState;
  diplomacyRandom?: number;
};
export function restoreWorld(state: SavedWorld): World {
  return {
    ...state,
    affairs:
      state.affairs ?? newAffairs(state.economies, state.macro.lastUpdateMinute, state.random),
    financial: state.financial ?? initialFinance(state.economies, state.macro.lastUpdateMinute),
    random: new Random(state.random),
    eventRandom: new Random(state.eventRandom),
    diplomacyRandom: new Random(state.diplomacyRandom ?? state.random ^ 0x84af6),
    pairLegs: linkPairs(state.pairs, state.economies, state.candles),
  };
}

/** Legacy export name; these are attributed historical annual averages. */
export const demoRates = historicalRates;
export function historicalBaseline() {
  return {
    kind: 'historical' as const,
    asOf: null,
    dataset: baselineDataset.version,
    year: baselineDataset.year,
    rates: { ...historicalRates },
  };
}
export function createWorld(
  seed = 2026,
  rates: Partial<Record<Currency, number>> = historicalRates,
  options: { roster?: readonly Currency[]; jitter?: boolean } = {},
): World {
  const roster = options.roster ?? currencies;
  if (
    !roster.includes('USD') ||
    roster.length < 2 ||
    new Set(roster).size !== roster.length ||
    rates.USD !== 1 ||
    roster.some((c) => !currencies.includes(c) || !Number.isFinite(rates[c]) || rates[c]! <= 0)
  )
    throw new SimulationError('无效的汇率基准');
  const economies = initializeEconomies(
    roster,
    rates,
    options.jitter ?? false,
    new Random(seed ^ 0x496b33),
  );
  for (const e of economies) e.dailyVol = historicalVolatility(e.currency, 'USD') ?? e.dailyVol;
  const opening = Object.fromEntries(economies.map((e) => [e.currency, e.usdValue]));
  const pairs = roster.flatMap((a) =>
    roster.filter((b) => a !== b).map((b) => `${a}/${b}` as Pair),
  );
  const candles: Record<string, Candle[]> = Object.fromEntries(pairs.map((p) => [p, []]));
  const pairLegs = linkPairs(pairs, economies, candles);
  const world: World = {
    minute: -360,
    volatilityModel: modelId,
    macro: initialGlobal(),
    affairs: newAffairs(economies, 0, seed),
    financial: initialFinance(economies, 0),
    tradeLinks: buildTradeLinks(roster),
    economies,
    pairs,
    pairLegs,
    candles,
    events: [],
    random: new Random(seed),
    eventRandom: new Random(seed ^ 0x7a452),
    diplomacyRandom: new Random(seed ^ 0x84af6),
    volatility: 1,
    sequence: 0,
  };
  for (let i = 0; i < 72; i++) advanceMarket(world, undefined, 300, 60);
  const scales = Object.fromEntries(
    economies.map((e) => [e.currency, opening[e.currency] / e.usdValue]),
  );
  for (const [p, a, b] of pairLegs) {
    const scale = scales[a.currency] / scales[b.currency];
    for (const bar of world.candles[p])
      for (const key of ['open', 'high', 'low', 'close'] as const) bar[key] *= scale;
  }
  for (const e of economies) {
    e.usdValue = opening[e.currency];
    e.initialUsdValue = e.usdValue;
  }
  return world;
}
export function economy(world: World, currency: Currency) {
  return world.economies.find((e) => e.currency === currency)!;
}
export function mid(world: World, pair: Pair) {
  const [a, b] = pair.split('/') as [Currency, Currency];
  return economy(world, a).usdValue / economy(world, b).usdValue;
}
export function quote(world: World, pair: Pair): Quote {
  const [a, b] = pair.split('/') as [Currency, Currency];
  return priceQuote(economy(world, a), economy(world, b), world.volatility);
}
/** Keep candle duration independent of clock speed. The final candle may still be forming. */
export function advanceMarket(
  world: World,
  onTick?: () => void,
  seconds = 300,
  integrationSeconds: 1 | 60 = 1,
) {
  if (!Number.isSafeInteger(seconds) || seconds < 0) throw new SimulationError('无效的模拟时长');
  let second = Math.round(world.minute * 60);
  const end = second + seconds;
  while (second < end) {
    const candleEnd = (Math.floor(second / 300) + 1) * 300;
    const step = Math.min(integrationSeconds, end - second, candleEnd - second);
    if (second % 300 === 0)
      for (const [, base, counter, history] of world.pairLegs) {
        if (history[history.length - 1]?.minute !== candleEnd / 60) {
          const v = base.usdValue / counter.usdValue;
          history.push({ minute: candleEnd / 60, open: v, high: v, low: v, close: v });
          if (history.length > 120) history.shift();
        }
      }
    const dt = step / 86400;
    const minuteFraction = step / 60;
    world.volatility = Math.max(
      0.65,
      Math.min(
        2.5,
        world.volatility +
          (1 - Math.exp(-0.015 * minuteFraction)) * (1 - world.volatility) +
          0.025 * Math.sqrt(minuteFraction) * world.random.normal(),
      ),
    );
    const draws = world.volatilityModel === modelId ? sampleShocks(world.random) : undefined;
    const dollar = draws?.dollar ?? world.random.normal(),
      risk = draws?.risk ?? world.random.normal(),
      europe = draws?.europe ?? world.random.normal();
    const us = economy(world, 'USD');
    const euro = world.economies.find((e) => e.currency === 'EUR'),
      krone = world.economies.find((e) => e.currency === 'DKK');
    const pegRatio = euro && krone ? krone.usdValue / euro.usdValue : 0;
    for (const e of world.economies) {
      if (e.currency === 'USD' || (e.currency === 'DKK' && euro)) continue;
      // Observed volatility includes managed exchange-rate behaviour already.
      const dailyShock =
        draws?.shock[e.currency] ??
        e.dailyVol *
          (-0.4 * dollar +
            0.3 * e.riskLoading * risk +
            (e.region === '欧洲' ? 0.25 * europe : 0) +
            0.75 * world.random.normal()) *
          (e.structure.regime === 'managed' ? 0.7 : 1);
      const policySurprise = e.expectedRate - e.policyRate - (us.expectedRate - us.policyRate);
      const drift =
        0.0008 * policySurprise -
        0.00005 * (e.inflation - us.inflation) +
        0.0007 * (e.macro.capitalFlowIndex - us.macro.capitalFlowIndex) +
        0.00003 * (e.macro.tradeBalanceIndex - us.macro.tradeBalanceIndex) +
        0.00015 * (e.macro.growthExpectation - us.macro.growthExpectation);
      const shock = dailyShock * world.volatility * Math.sqrt(dt);
      e.usdValue *= Math.exp(drift * dt + shock);
    }
    if (euro && krone) {
      const anchor = krone.initialUsdValue / euro.initialUsdValue;
      const ratio =
        pegRatio *
        Math.exp(
          -0.5 * Math.log(pegRatio / anchor) * dt + 0.0005 * Math.sqrt(dt) * world.random.normal(),
        );
      krone.usdValue = euro.usdValue * clamp(ratio, anchor * 0.9775, anchor * 1.0225);
    }
    for (let i = 0; i < world.pairLegs.length; i++) {
      const leg = world.pairLegs[i],
        history = leg[3];
      const v = leg[1].usdValue / leg[2].usdValue,
        bar = history[history.length - 1];
      bar.high = Math.max(bar.high, v);
      bar.low = Math.min(bar.low, v);
      bar.close = v;
    }
    second += step;
    world.minute = second / 60;
    onTick?.();
    if (second > 0 && second % 3600 === 0) {
      const decisions = advanceEconomy(world);
      const shock = world.financial.effects;
      if (Object.values(shock).some((f) => f.fx !== 0))
        reprice(world, (code) => shock[code]?.fx ?? 0);
      onTick?.();
      for (const decision of decisions) {
        applyEvent(world, decision);
        onTick?.();
      }
    }
  }
}
function reprice(world: World, strength: (code: Currency) => number) {
  const euro = world.economies.find((e) => e.currency === 'EUR'),
    krone = world.economies.find((e) => e.currency === 'DKK');
  const pegRatio = euro && krone ? krone.usdValue / euro.usdValue : 0;
  // USD is the numeraire. Relative strengths update all cross rates coherently.
  for (const target of world.economies)
    if (target.currency !== 'USD')
      target.usdValue *= Math.exp(strength(target.currency) - strength('USD'));
  if (euro && krone) {
    const anchor = krone.initialUsdValue / euro.initialUsdValue;
    krone.usdValue =
      euro.usdValue *
      clamp(pegRatio * Math.exp(strength('DKK') * 0.1), anchor * 0.9775, anchor * 1.0225);
  }
  for (const [pair, base, counter] of world.pairLegs) {
    const bar = world.candles[pair].at(-1);
    if (bar && bar.minute >= world.minute && bar.minute - 5 <= world.minute) {
      const v = base.usdValue / counter.usdValue;
      bar.close = v;
      bar.high = Math.max(bar.high, v);
      bar.low = Math.min(bar.low, v);
    }
  }
}
export function applyEvent(world: World, raw: EventProposal): MarketEvent {
  const p = proposalSchema.parse(raw);
  const e = economy(world, p.economy),
    delta = p.actual - p.expected;
  const strength: Record<Currency, number> = Object.fromEntries(
    currencies.map((c) => [c, 0]),
  ) as Record<Currency, number>;
  const healthy = e.confidence > 0.55 && e.growth > 0;
  let effects: string[];
  switch (p.topic) {
    case 'industry':
      e.domestic.businessClimate = p.actual;
      e.macro.demandImpulse = clamp(e.macro.demandImpulse + delta * 0.1, -2, 2);
      strength[e.currency] = delta * 0.00025;
      effects = ['工业调查改变企业预期', '投资与产出通过时滞响应', '就业与贸易伙伴需求随后变化'];
      break;
    case 'credit':
      e.domestic.creditGrowth = p.actual;
      e.macro.demandImpulse = clamp(e.macro.demandImpulse + delta * 0.08, -2, 2);
      strength[e.currency] = delta * 0.0002 * (e.domestic.bankStress < 40 ? 1 : -0.5);
      effects = ['信贷条件调查改变融资预期', '消费和住房逐步响应', '银行风险与资金流向反馈到汇率'];
      break;
    case 'fiscal':
      e.domestic.fiscalBalanceGDP = p.actual;
      e.macro.demandImpulse = clamp(e.macro.demandImpulse - delta * 0.4, -2, 2);
      e.macro.riskPremium = clamp(e.macro.riskPremium - delta * 0.1, 0, 20);
      strength[e.currency] = -delta * 0.00015 * (e.domestic.governmentDebtGDP > 90 ? -1 : 1);
      effects = [
        '财政支出变化影响需求',
        '预算赤字逐步传导到政府债务',
        '融资成本与风险溢价影响资金流向',
      ];
      break;
    case 'inflation':
      e.macro.inflationExpectation = p.actual;
      strength[e.currency] = delta * 0.0015 * (healthy ? 1 : -0.6);
      effects = [
        '调查修正通胀预期',
        '央行反应函数逐小时重估政策路径',
        '实际利率在会议时调整，增长与就业随后缓慢响应',
      ];
      break;
    case 'growth':
      e.macro.growthExpectation = p.actual;
      e.macro.demandImpulse = clamp(e.macro.demandImpulse + delta * 0.25, -2, 2);
      strength[e.currency] = delta * 0.0012;
      effects = [
        '增长预期与需求信号变化',
        '本国需求影响贸易伙伴出口',
        '就业与利率预期通过时滞反馈',
      ];
      break;
    case 'supply':
      e.macro.supplyPressure = p.actual;
      e.stress = clamp(e.stress + delta * 0.003, 0.05, 0.9);
      strength[e.currency] = -delta * 0.00015;
      effects = ['供应链压力指数变化', '进口成本与产出逐步变化', '通胀、增长与政策预期随后响应'];
      break;
    case 'confidence':
      e.confidence = p.actual / 100;
      e.stress = clamp(e.stress - delta * 0.002, 0.05, 0.9);
      strength[e.currency] = delta * 0.0003;
      effects = [
        '信心变化调整风险溢价',
        '风险调整后收益影响资金流向',
        '资金流动反馈到货币价值与点差',
      ];
      break;
    case 'energy': {
      world.macro.energyIndex = p.actual;
      const shock = delta / p.expected;
      world.macro.riskAversion = clamp(world.macro.riskAversion + Math.max(0, shock) * 0.3, 0, 1);
      for (const target of world.economies)
        strength[target.currency] =
          shock *
          0.015 *
          (target.macro.commodityExportExposure - target.macro.energyImportExposure);
      effects = [
        '全球能源指数变化',
        '能源进口方与商品出口方受到不同影响',
        '贸易条件、进口成本与通胀逐小时传导',
      ];
      break;
    }
    case 'policy':
      e.policyRate = p.actual;
      strength[e.currency] = delta * 0.0015 * (healthy ? 1 : 0.5);
      effects = [
        '央行在预定会议调整实际利率',
        '相对实际收益与资金流向变化',
        '融资成本通过时滞传导到增长和就业',
      ];
      break;
  }
  reprice(world, (code) => strength[code]);
  const event: MarketEvent = {
    ...p,
    id: `evt-${++world.sequence}`,
    minute: world.minute,
    importance:
      p.topic === 'energy' || e.importance >= 0.75
        ? 'high'
        : e.importance >= 0.4
          ? 'medium'
          : 'low',
    effects,
  };
  recordTransmission(world, {
    economy: e.currency,
    channel: 'event',
    before: p.expected,
    after: p.actual,
    unit: ['inflation', 'growth', 'policy', 'credit', 'fiscal'].includes(p.topic) ? '%' : '指数',
    summary: effects.join(' → '),
  });
  world.events.unshift(event);
  world.events = world.events.slice(0, 60);
  return event;
}
export function createAccount(): Account {
  return { initialBalance: 10_000, balance: 10_000, positions: [], limitOrders: [], fills: [] };
}
function toUsd(world: World, pair: Pair, value: number) {
  return value * economy(world, pair.split('/')[1] as Currency).usdValue;
}
function positionPnl(world: World, p: Position, price: number) {
  return toUsd(world, p.pair, (price - p.entry) * p.units * (p.side === 'buy' ? 1 : -1));
}
function valuePositions(world: World, account: Account) {
  const positions = account.positions.map((p) => {
    const q = quote(world, p.pair),
      mark = p.side === 'buy' ? q.bid : q.ask;
    return { ...p, mark, pnl: positionPnl(world, p, mark) };
  });
  const unrealized = positions.reduce((n, p) => n + p.pnl, 0),
    usedMargin = positions.reduce((n, p) => n + p.margin, 0),
    equity = account.balance + unrealized;
  return {
    ...account,
    positions,
    unrealized,
    usedMargin,
    equity,
    freeMargin: equity - usedMargin,
    marginLevel: usedMargin ? (equity / usedMargin) * 100 : null,
  };
}
// Full history is needed by the UI only, not by every tick's margin checks.
export function accountView(world: World, account: Account): AccountView {
  return {
    ...valuePositions(world, account),
    feesPaid: account.fills.reduce((n, f) => n + f.fee, 0),
  };
}
function validateProtection(side: Position['side'], q: Quote, levels: Protection) {
  const error = protectionError(side, side === 'buy' ? q.bid : q.ask, levels);
  if (error) throw new SimulationError(error);
}

export function setProtection(world: World, account: Account, id: string, levels: Protection) {
  const p = account.positions.find((p) => p.id === id);
  if (!p) throw new SimulationError('该仓位已平仓或不存在');
  validateProtection(p.side, quote(world, p.pair), levels);
  p.stopLoss = levels.stopLoss;
  p.takeProfit = levels.takeProfit;
  if (levels.trailingStopPct !== undefined && levels.trailingStopPct !== p.trailingStopPct) {
    p.trailingStopPct = levels.trailingStopPct;
    p.trailingStopPrice =
      levels.trailingStopPct === null
        ? null
        : trailingPrice(
            p.side,
            protectionMark(quote(world, p.pair), p.side),
            levels.trailingStopPct,
          );
  }
}

// The latest fill has the highest trading id, including in v0.6–0.8
// saves. Never advance macro/event ids as a consequence of trading.
function nextFillNumber(account: Account) {
  return account.fills.length ? Number(account.fills[0].id.slice(5)) + 1 : 1;
}

// Extract only the journal fields. A matched order also contains limit-book
// state, which must never be copied wholesale into a position or fill.
function journalFields(order: OrderJournal) {
  if (order.note === undefined && order.trader === undefined) return {};
  const parsed = orderJournalSchema.safeParse(order);
  if (!parsed.success) throw new SimulationError('交易笔记或交易员无效');
  const { note, trader } = parsed.data;
  return { ...(note ? { note } : {}), ...(trader ? { trader } : {}) };
}

export function openPosition(world: World, account: Account, order: OrderRequest): Position {
  if (account.positions.length >= 20) throw new SimulationError('当前最多同时持有 20 笔仓位');
  const q = quote(world, order.pair),
    usdNotional = order.units * economy(world, order.pair.split('/')[0] as Currency).usdValue;
  const margin = usdNotional / order.leverage,
    fee = usdNotional * tradingFeeRate;
  if (order.limitPrice !== undefined && !limitReached(q, order.side, order.limitPrice))
    throw new SimulationError('限价尚未到达');
  const entry = entryPrice(q, order.side, order.limitPrice);
  const levels = {
    stopLoss: order.stopLoss ?? null,
    takeProfit: order.takeProfit ?? null,
    trailingStopPct: order.trailingStopPct ?? null,
  };
  validateProtection(order.side, q, levels);
  const journal = journalFields(order);
  const p: Position = {
    ...levels,
    ...journal,
    trailingStopPrice: levels.trailingStopPct
      ? trailingPrice(order.side, protectionMark(q, order.side), levels.trailingStopPct)
      : null,
    id: `pos-${nextFillNumber(account)}`,
    pair: order.pair,
    side: order.side,
    units: order.units,
    leverage: order.leverage,
    entry,
    margin,
    openedAt: world.minute,
    entryFee: fee,
  };
  const initialLoss = positionPnl(world, p, order.side === 'buy' ? q.bid : q.ask);
  if (margin + fee - initialLoss > valuePositions(world, account).freeMargin)
    throw new SimulationError('可用保证金不足，请减少数量或调整杠杆');
  account.balance -= fee;
  account.positions.push(p);
  account.fills.unshift({
    id: `fill-${nextFillNumber(account)}`,
    positionId: p.id,
    pair: p.pair,
    action: 'open',
    ...journal,
    limitPrice: order.limitPrice,
    side: p.side,
    units: p.units,
    price: entry,
    fee,
    pnl: 0,
    minute: world.minute,
  });
  return p;
}
export function closePosition(
  world: World,
  account: Account,
  id: string,
  reason?: 'liquidation' | ExitTrigger,
  units?: number,
) {
  const p = account.positions.find((p) => p.id === id);
  if (!p) throw new SimulationError('该仓位已平仓或不存在');
  const size = units ?? p.units;
  if (!Number.isInteger(size) || size < 1 || size > p.units)
    throw new SimulationError('平仓数量须为正整数，且不能超过持仓');
  const remainingUnits = p.units - size;
  const q = quote(world, p.pair),
    price = p.side === 'buy' ? q.bid - q.mid * slippageRate : q.ask + q.mid * slippageRate;
  const pnl = positionPnl(world, { ...p, units: size }, price),
    fee = size * economy(world, p.pair.split('/')[0] as Currency).usdValue * tradingFeeRate;
  account.balance += pnl - fee;
  if (remainingUnits) {
    const ratio = remainingUnits / p.units;
    p.margin *= ratio;
    p.entryFee *= ratio;
    p.units = remainingUnits;
  } else account.positions = account.positions.filter((x) => x.id !== id);
  account.fills.unshift({
    id: `fill-${nextFillNumber(account)}`,
    positionId: p.id,
    pair: p.pair,
    action: reason === 'liquidation' ? 'liquidation' : 'close',
    ...(typeof reason === 'object' ? { trigger: reason } : {}),
    side: p.side === 'buy' ? 'sell' : 'buy',
    units: size,
    remainingUnits,
    price,
    fee,
    pnl,
    minute: world.minute,
  });
}
export function enforceMargin(world: World, account: Account) {
  let view = valuePositions(world, account);
  while (view.marginLevel !== null && view.marginLevel < 50 && view.positions.length) {
    const worst = [...view.positions].sort((a, b) => a.pnl - b.pnl)[0];
    closePosition(world, account, worst.id, 'liquidation');
    view = valuePositions(world, account);
  }
  return view;
}

export function submitOrder(world: World, account: Account, order: OrderRequest) {
  const { limitPrice } = order;
  if (limitPrice === undefined) return openPosition(world, account, order);
  const q = quote(world, order.pair);
  const pending = account.limitOrders.filter((o) => o.status === 'pending').length;
  const marketable = limitReached(q, order.side, limitPrice);
  if (!marketable && pending >= 20) throw new SimulationError('最多同时挂 20 笔限价单');
  const error = protectionError(order.side, protectionMark(q, order.side, limitPrice), {
    stopLoss: order.stopLoss ?? null,
    takeProfit: order.takeProfit ?? null,
    trailingStopPct: order.trailingStopPct,
  });
  if (error) throw new SimulationError(error);
  const position = marketable ? openPosition(world, account, order) : undefined;
  const { note, trader, ...execution } = order;
  account.limitOrders.unshift({
    ...execution,
    ...journalFields({ note, trader }),
    limitPrice,
    createdAt: world.minute,
    status: position ? 'filled' : 'pending',
    positionId: position?.id,
    resolvedAt: position ? world.minute : undefined,
  });
  trimLimits(account);
  return position;
}

function trimLimits(account: Account) {
  if (account.limitOrders.length <= 40) return;
  // A resting order may resolve much later than more recent submissions.
  const settled = account.limitOrders
    .filter((o) => o.status !== 'pending')
    .sort((a, b) => b.resolvedAt! - a.resolvedAt!);
  if (settled.length <= 40) return;
  const keep = new Set(settled.slice(0, 40));
  account.limitOrders = account.limitOrders.filter((o) => o.status === 'pending' || keep.has(o));
}

export function cancelLimit(world: World, account: Account, id: string) {
  const order = account.limitOrders.find((o) => o.requestId === id);
  if (!order || order.status !== 'pending') throw new SimulationError('挂单已处理或不存在');
  order.status = 'cancelled';
  order.resolvedAt = world.minute;
  trimLimits(account);
}

function matchLimits(world: World, account: Account) {
  let matched = false;
  // Oldest submitted order gets first use of available margin.
  for (let i = account.limitOrders.length - 1; i >= 0; i--) {
    const order = account.limitOrders[i];
    if (
      order.status !== 'pending' ||
      !limitReached(quote(world, order.pair), order.side, order.limitPrice)
    )
      continue;
    try {
      order.positionId = openPosition(world, account, order).id;
      order.status = 'filled';
    } catch (error) {
      if (!(error instanceof SimulationError)) throw error;
      order.status = 'rejected';
      order.reason = error.message;
    }
    order.resolvedAt = world.minute;
    matched = true;
  }
  if (matched) trimLimits(account);
}

// A margin breach takes precedence. All surviving positions see the same quote
// snapshot, even if closing one removes it from the account during iteration.
export function settlePositions(world: World, account: Account) {
  if (!account.positions.length) return matchLimits(world, account);
  const { positions } = enforceMargin(world, account);
  for (const [i, p] of account.positions.entries()) {
    const mark = positions[i].mark;
    if (p.trailingStopPct) {
      const next = trailingPrice(p.side, mark, p.trailingStopPct);
      p.trailingStopPrice = (p.side === 'buy' ? Math.max : Math.min)(
        next,
        p.trailingStopPrice ?? next,
      );
    }
    const trigger = triggeredExit(p.side, mark, p);
    if (trigger) closePosition(world, account, p.id, trigger);
  }
  if (account.positions.length && account.positions.length < positions.length)
    enforceMargin(world, account);
  matchLimits(world, account);
}

export { fxHistory, openingBriefs } from './context';
export { historyCross, weeklyHistory } from './history';
