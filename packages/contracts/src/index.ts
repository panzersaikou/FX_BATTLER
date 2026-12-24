import { z } from 'zod';
import { storyConfigSchema, type StoryConfig, type StoryState } from './story';
import { lifeRoleSchema, type LifeRole, type LifeState } from './life';
export * from './life';
export * from './story';

export const currencies = [
  'USD',
  'EUR',
  'JPY',
  'GBP',
  'CHF',
  'CAD',
  'AUD',
  'NZD',
  'MXN',
  'CNY',
  'INR',
  'KRW',
  'SGD',
  'IDR',
  'THB',
  'MYR',
  'PHP',
  'VND',
  'BRL',
  'CLP',
  'COP',
  'PEN',
  'ZAR',
  'TRY',
  'PLN',
  'CZK',
  'HUF',
  'SEK',
  'NOK',
  'DKK',
] as const;
export type Currency = (typeof currencies)[number];
export const simulationSpeeds = [1, 5, 15, 60, 300] as const;
export type SimulationSpeed = (typeof simulationSpeeds)[number];
export const controlSchema = z
  .object({
    running: z.boolean().optional(),
    speed: z
      .union([z.literal(1), z.literal(5), z.literal(15), z.literal(60), z.literal(300)])
      .optional(),
    step: z.union([z.literal(60), z.literal('nextHour')]).optional(),
  })
  .strict();
export type ClockControl = z.infer<typeof controlSchema>;
export type Pair = `${Currency}/${Currency}`;
export const currencySchema = z.enum(currencies);
export const pairSchema = z.string().refine((s): s is Pair => {
  const p = s.split('/');
  return (
    p.length === 2 && p[0] !== p[1] && p.every((c) => (currencies as readonly string[]).includes(c))
  );
}, '请选择受支持的货币对');
export const tradingFeeRate = 0.00002;
export const slippageRate = 0.000005;
const triggerPrice = z.number().finite().positive().nullable();
// Updates replace both levels. Only an explicit null clears an existing level.
export const protectionSchema = z
  .object({
    stopLoss: triggerPrice,
    takeProfit: triggerPrice,
    trailingStopPct: z.number().finite().min(0.01).max(50).nullable().optional(),
  })
  .strict();
export type Protection = z.infer<typeof protectionSchema>;
export type ExitTrigger = {
  kind: 'stopLoss' | 'takeProfit' | 'trailingStop';
  level: number;
  mark: number;
};

export function trailingPrice(side: 'buy' | 'sell', mark: number, pct: number) {
  return mark * (1 + ((side === 'buy' ? -1 : 1) * pct) / 100);
}

export function triggeredExit(
  side: 'buy' | 'sell',
  mark: number,
  { stopLoss, takeProfit, trailingStopPrice }: Protection & { trailingStopPrice?: number | null },
): ExitTrigger | undefined {
  if (
    trailingStopPrice != null &&
    (stopLoss === null ||
      (side === 'buy' ? trailingStopPrice > stopLoss : trailingStopPrice < stopLoss)) &&
    (side === 'buy' ? mark <= trailingStopPrice : mark >= trailingStopPrice)
  )
    return { kind: 'trailingStop', level: trailingStopPrice, mark };
  if (stopLoss !== null && (side === 'buy' ? mark <= stopLoss : mark >= stopLoss))
    return { kind: 'stopLoss', level: stopLoss, mark };
  if (takeProfit !== null && (side === 'buy' ? mark >= takeProfit : mark <= takeProfit))
    return { kind: 'takeProfit', level: takeProfit, mark };
}

export function protectionError(side: 'buy' | 'sell', mark: number, levels: Protection) {
  const pct = levels.trailingStopPct;
  if (pct != null && (!Number.isFinite(pct) || pct < 0.01 || pct > 50))
    return '追踪距离须在 0.01% 到 50% 之间。';
  if (!protectionSchema.safeParse(levels).success) return '触发价须为正数，留空可取消。';
  const hit = triggeredExit(side, mark, levels);
  if (!hit) return '';
  const stop = hit.kind === 'stopLoss';
  const lower = (side === 'buy') === stop;
  return `${stop ? '止损' : '止盈'}价须${lower ? '低于' : '高于'}当前平仓价（${side === 'buy' ? 'BID' : 'ASK'}）。`;
}

export const closeSchema = z.union([
  z.object({}).strict(),
  z.object({ requestId: z.string().uuid(), units: z.number().int().min(1).max(100000) }).strict(),
]);
export const saveSchema = z.object({ key: z.string().uuid() }).strict();
export interface SaveInfo {
  life?: LifeRole;
  story?: StoryConfig;
  savedAt: number;
  minute: number;
  pair: Pair;
  equity: number;
  positions: number;
  pending: number;
}

export function limitReached(q: Quote, side: 'buy' | 'sell', limit: number) {
  return side === 'buy' ? q.ask <= limit : q.bid >= limit;
}
// Estimate the exit-side quote at a passive entry, keeping the spread in bps.
export function protectionMark(q: Quote, side: 'buy' | 'sell', limit?: number) {
  const mark = side === 'buy' ? q.bid : q.ask;
  if (!limit || limitReached(q, side, limit)) return mark;
  return mark * (limit / (side === 'buy' ? q.ask : q.bid));
}

// Price an order at this quote, including the price improvement/cap of a
// marketable limit. Callers must check limitReached before executing.
export function entryPrice(q: Quote, side: 'buy' | 'sell', limit?: number) {
  const buy = side === 'buy';
  const value = buy ? q.ask + q.mid * slippageRate : q.bid - q.mid * slippageRate;
  return limit === undefined ? value : (buy ? Math.min : Math.max)(value, limit);
}

// Journal fields belong to the account, never to market events or agent prompts.
export const orderJournalSchema = z.object({
  note: z
    .string()
    .trim()
    .max(120, '交易笔记最多 120 字')
    .transform((note) => note || undefined)
    .optional(),
  trader: z.enum(['self', 'rin', 'sora', 'kei']).optional(),
});
export type OrderJournal = z.infer<typeof orderJournalSchema>;

export const orderSchema = protectionSchema
  .partial()
  .extend({
    requestId: z.string().uuid(),
    pair: pairSchema,
    side: z.enum(['buy', 'sell']),
    units: z.number().int().min(100).max(100_000),
    limitPrice: z.number().finite().positive().optional(),
    leverage: z.union([z.literal(1), z.literal(5), z.literal(10), z.literal(20)]),
    ...orderJournalSchema.shape,
  })
  .strict();
export type OrderRequest = z.infer<typeof orderSchema>;
export interface Economy {
  currency: Currency;
  name: string;
  region: string;
  flag: string;
  usdValue: number;
  initialUsdValue: number;
  inflation: number;
  growth: number;
  policyRate: number;
  expectedRate: number;
  confidence: number;
  stress: number;
  importance: number;
  dailyVol: number;
  riskLoading: number;
  spreadBps: number;
  macro: EconomyMacro;
  structure: EconomyStructure;
  domestic: DomesticState;
  baseline: { year: number; facts: EconomicFact[]; opening: Record<string, number> };
}
export interface EconomicFact {
  key: string;
  label: string;
  unit: string;
  value: number;
  kind: 'observed' | 'derived' | 'assumption';
  sourceId: string | null;
}
export interface EconomyStructure {
  regime: 'floating' | 'managed' | 'eur-band';
  specialization: string;
  gdpUsd: number;
  population: number;
  exportsGDP: number;
  importsGDP: number;
  investmentGDP: number;
  creditGDP: number;
  baseRiskPremium: number;
}
export interface DomesticReading {
  minute: number;
  growth: number;
  inflation: number;
  unemployment: number;
  consumptionGrowth: number;
  investmentGrowth: number;
  businessClimate: number;
  creditGrowth: number;
  housingGrowth: number;
  bankStress: number;
}
export interface DomesticState {
  consumptionGrowth: number;
  investmentGrowth: number;
  businessClimate: number;
  wageGrowth: number;
  creditGrowth: number;
  lendingRate: number;
  housingGrowth: number;
  householdStress: number;
  bankStress: number;
  fiscalBalanceGDP: number;
  governmentDebtGDP: number;
  currentAccountGDP: number;
  reserveBuffer: number;
  lastUpdateMinute: number;
  nextBriefMinute: number;
  brief: string;
  drivers: string[];
  history: DomesticReading[];
}
export interface BaselineDataset {
  version: string;
  year: number;
  retrievedOn: string;
  description: string;
  sources: Record<
    string,
    {
      indicator: string;
      publisher: string;
      url: string;
      mirror: string;
      sha256: string;
      license: string;
    }
  >;
}
export interface EconomyMacro {
  inflationExpectation: number;
  growthExpectation: number;
  potentialGrowth: number;
  inflationTarget: number;
  neutralRealRate: number;
  unemployment: number;
  baselineUnemployment: number;
  importCostIndex: number;
  supplyPressure: number;
  demandImpulse: number;
  foreignDemand: number;
  tradeBalanceIndex: number;
  capitalFlowIndex: number;
  riskPremium: number;
  importExposure: number;
  energyImportExposure: number;
  commodityExportExposure: number;
  nextPolicyMinute: number;
}
export interface TradeLink {
  importer: Currency;
  partner: Currency;
  weight: number;
}
export const tradeCommandSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('schedule'),
      requestId: z.string().uuid(),
      importer: currencySchema,
      partner: currencySchema,
      action: z.enum(['sanction', 'pact']),
      intensity: z.union([z.literal(25), z.literal(50)]),
    })
    .strict(),
  z.object({ type: z.literal('cancel'), id: z.string().uuid() }).strict(),
]);
export type TradeCommand = z.infer<typeof tradeCommandSchema>;
export type TradePlan = Omit<Extract<TradeCommand, { type: 'schedule' }>, 'requestId' | 'type'>;

export const policyLabels = {
  neutral: '维持预算',
  stimulus: '扩大内需',
  discipline: '整顿财政',
  prices: '物价补贴',
} as const;
export interface GovernmentPolicy {
  currency: Currency;
  stance: keyof typeof policyLabels;
  reason: string;
  reviewedAt: number;
  growth: number;
  fiscal: number;
  inflation: number;
}
export interface TradeMeasure extends TradePlan {
  id: string;
  origin: 'player' | 'auto';
  status: 'queued' | 'active' | 'expired' | 'cancelled';
  startsAt: number;
  expiresAt: number;
  weight: number;
  alternative: Currency | null;
  response: 'counter' | 'negotiate' | 'invest' | null;
  timeline: { minute: number; title: string; detail: string }[];
}
export interface TradeImpact {
  costPct: number;
  demand: number;
  risk: number;
  fiscal: number;
}
export interface InternationalState {
  policies: GovernmentPolicy[];
  relations: Record<string, number>;
  cooldowns: Record<string, number>;
  measures: TradeMeasure[];
  effects: Partial<Record<Currency, TradeImpact>>;
  nextReview: number;
}
export const relationKey = (a: Currency, b: Currency) => (a < b ? a + '/' + b : b + '/' + a);
export const measureLabels = { sanction: '贸易制裁', pact: '贸易协定' };
export const pendingMeasure = (m: TradeMeasure) => m.status === 'active' || m.status === 'queued';
export function tradeConflict(measures: TradeMeasure[], importer: Currency, partner: Currency) {
  return measures.find(
    (m) =>
      pendingMeasure(m) &&
      (m.importer === importer || (m.importer === partner && m.partner === importer)),
  );
}
export function tradeTerms(
  weight: number,
  action: TradePlan['action'],
  intensity: TradePlan['intensity'],
) {
  const share = (weight * intensity) / 100;
  return action === 'sanction'
    ? { costPct: share * 30, demand: -share * 6, relation: -intensity * 0.6 }
    : { costPct: -share * 12, demand: share * 3, relation: intensity * 0.4 };
}

export const crisisKinds = ['bank', 'debt', 'fx'] as const;
export type CrisisKind = (typeof crisisKinds)[number];
export const crisisLabels = { bank: '银行挤兑', debt: '主权债务危机', fx: '货币崩盘' };
export const crisisThreshold = 75;
export const interventionCost = 10;
export const loanReserves = 8;
export const loanDebt = 1.5;
export const maxCrises = 3;
export const crisisCommandSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('schedule'),
      requestId: z.string().uuid(),
      currency: currencySchema,
      kind: z.enum(crisisKinds),
    })
    .strict(),
  z
    .object({ type: z.literal('cancel'), requestId: z.string().uuid(), id: z.string().uuid() })
    .strict(),
  z
    .object({
      type: z.literal('respond'),
      requestId: z.string().uuid(),
      id: z.string().min(1).max(64),
      action: z.enum(['central', 'aid']),
    })
    .strict(),
]);
export type CrisisCommand = z.infer<typeof crisisCommandSchema>;
export interface RiskReading {
  currency: Currency;
  scores: Record<CrisisKind, number>;
  highest: CrisisKind;
  alerts: number;
  history: { minute: number; pressure: number; intensity: number }[];
}
export interface CrisisEpisode {
  id: string;
  currency: Currency;
  kind: CrisisKind;
  origin: 'player' | 'auto';
  startsAt: number;
  status: 'queued' | 'active' | 'recovering' | 'resolved' | 'cancelled';
  pressure: number;
  peak: number;
  pending: 'central' | 'aid' | null;
  interventionAt: number | null;
  aidFrom: Currency | null;
  timeline: { minute: number; title: string; detail: string }[];
}
export interface CrisisEffect {
  fx: number;
  spillover: number;
  sources: Partial<Record<Currency, number>>;
  reserve: number;
  debt: number;
  stress: number;
  credit: number;
  bank: number;
  premium: number;
  growth: number;
  fiscal: number;
}
export interface RescueLoan {
  episode: string;
  lender: Currency;
  borrower: Currency;
  dueAt: number;
  deferred?: boolean;
}
export interface FinancialState {
  readings: RiskReading[];
  episodes: CrisisEpisode[];
  effects: Partial<Record<Currency, CrisisEffect>>;
  loans: RescueLoan[];
  cooldowns: Partial<Record<Currency, number>>;
}
export const ongoingCrisis = (item: CrisisEpisode) =>
  item.status === 'queued' || item.status === 'active' || item.status === 'recovering';
export function rescuePartner(
  state: FinancialState,
  economies: Economy[],
  relations: Record<string, number>,
  currency: Currency,
) {
  const eligible = economies.filter(
    (e) =>
      e.currency !== currency &&
      e.domestic.reserveBuffer >= 80 &&
      e.domestic.bankStress < 60 &&
      relations[relationKey(currency, e.currency)] >= 40 &&
      !state.episodes.some((item) => item.currency === e.currency && ongoingCrisis(item)) &&
      !state.loans.some((l) => l.lender === e.currency || l.borrower === e.currency),
  );
  const rank = (e: Economy) =>
    relations[relationKey(currency, e.currency)] + e.domestic.reserveBuffer / 2;
  eligible.sort((a, b) => rank(b) - rank(a) || (a.currency < b.currency ? -1 : 1));
  return eligible[0]?.currency;
}

export interface Transmission {
  id: string;
  minute: number;
  economy: Currency;
  channel: 'imports' | 'inflation' | 'growth' | 'policy' | 'capital' | 'labor' | 'trade' | 'event';
  before: number;
  after: number;
  unit: string;
  summary: string;
}
export interface MacroWorld {
  energyIndex: number;
  riskAversion: number;
  lastUpdateMinute: number;
  history: Transmission[];
}
const eventBase = {
  economy: currencySchema,
  title: z.string().min(3).max(90),
  description: z.string().min(10).max(500),
};
const indicator = (min: number, max: number) => ({
  expected: z.number().min(min).max(max),
  actual: z.number().min(min).max(max),
});
export const proposalSchema = z.discriminatedUnion('topic', [
  z
    .object({
      ...eventBase,
      topic: z.literal('inflation'),
      kind: z.literal('report'),
      ...indicator(-5, 100),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('growth'),
      kind: z.literal('report'),
      ...indicator(-5, 12),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('supply'),
      kind: z.literal('surprise'),
      ...indicator(0, 100),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('industry'),
      kind: z.literal('report'),
      ...indicator(25, 75),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('credit'),
      kind: z.literal('report'),
      ...indicator(-15, 90),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('fiscal'),
      kind: z.literal('surprise'),
      ...indicator(-15, 8),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('confidence'),
      kind: z.literal('surprise'),
      ...indicator(5, 95),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('energy'),
      kind: z.literal('surprise'),
      ...indicator(40, 250),
    })
    .strict(),
  z
    .object({
      ...eventBase,
      topic: z.literal('policy'),
      kind: z.literal('policy'),
      ...indicator(-1, 100),
    })
    .strict(),
]);
export type EventProposal = z.infer<typeof proposalSchema>;
export type EventTopic = EventProposal['topic'];
export const eventTopicLabels: Record<EventTopic, string> = {
  inflation: '通胀预期调查',
  growth: '增长预期调查',
  supply: '供应链',
  confidence: '市场信心',
  energy: '能源价格',
  policy: '央行决议',
  industry: '工业景气调查',
  credit: '信贷条件调查',
  fiscal: '财政支出变化',
};
export type MarketEvent = EventProposal & {
  id: string;
  minute: number;
  importance: 'high' | 'medium' | 'low';
  effects: string[];
  origin?: 'director' | 'user-directed';
  suggestionId?: string;
  generator?: 'local' | 'external' | 'fallback';
  agentJobId?: string;
};
export interface OpeningBrief {
  id: string;
  economy: Currency;
  hoursBeforeStart: number;
  title: string;
  description: string;
  watch: string;
}
export const suggestionSchema = z
  .object({
    requestId: z.string().uuid(),
    economy: currencySchema,
    topic: z.enum([
      'inflation',
      'growth',
      'industry',
      'credit',
      'supply',
      'confidence',
      'energy',
      'fiscal',
    ]),
    direction: z.enum(['up', 'down']),
    strength: z.enum(['small', 'moderate']),
    delayMinutes: z.union([z.literal(60), z.literal(180), z.literal(360)]),
    note: z.string().trim().min(5).max(240),
  })
  .strict();
export type EventSuggestionInput = z.infer<typeof suggestionSchema>;
export interface EventSuggestion extends EventSuggestionInput {
  id: string;
  submittedAt: number;
  dueAt: number;
  status: 'queued' | 'generating' | 'applied' | 'rejected' | 'cancelled';
  reason: string;
  eventId?: string;
}
export interface FxHistory {
  version: string;
  requestedStart: string;
  requestedEnd: string;
  latestObservation: string;
  retrievedOn: string;
  publisher: string;
  sourceUrl: string;
  sha256: string;
  missing: string[];
  series: Record<string, { seriesId: string; sourceUrl: string; points: [string, number][] }>;
}
export interface Candle {
  minute: number;
  open: number;
  high: number;
  low: number;
  close: number;
}
export interface Quote {
  pair: Pair;
  mid: number;
  bid: number;
  ask: number;
  changePct: number;
  spreadBps: number;
}
export function priceQuote(base: Economy, counter: Economy, volatility: number): Quote {
  const price = base.usdValue / counter.usdValue;
  const spreadBps =
    (base.spreadBps + counter.spreadBps) *
    (1 + Math.max(base.stress, counter.stress) * 3) *
    volatility;
  return {
    pair: (base.currency + '/' + counter.currency) as Pair,
    mid: price,
    bid: price * (1 - spreadBps / 20000),
    ask: price * (1 + spreadBps / 20000),
    spreadBps,
    changePct: (price / (base.initialUsdValue / counter.initialUsdValue) - 1) * 100,
  };
}
export interface LimitOrder extends OrderRequest {
  limitPrice: number;
  createdAt: number;
  status: 'pending' | 'filled' | 'cancelled' | 'rejected';
  reason?: string;
  resolvedAt?: number;
  positionId?: string;
}
export interface Position extends Protection, OrderJournal {
  trailingStopPrice?: number | null;
  id: string;
  pair: Pair;
  side: 'buy' | 'sell';
  units: number;
  leverage: number;
  entry: number;
  margin: number;
  openedAt: number;
  entryFee: number;
}
export interface ValuedPosition extends Position {
  pnl: number;
  mark: number;
}
export interface Fill extends OrderJournal {
  storyClose?: boolean;
  id: string;
  positionId: string;
  pair: Pair;
  action: 'open' | 'close' | 'liquidation';
  trigger?: ExitTrigger;
  limitPrice?: number;
  remainingUnits?: number;
  side: 'buy' | 'sell';
  units: number;
  price: number;
  fee: number;
  pnl: number;
  minute: number;
}
export interface Account {
  initialBalance: number;
  balance: number;
  positions: Position[];
  limitOrders: LimitOrder[];
  fills: Fill[];
}
export interface AccountView extends Omit<Account, 'positions'> {
  positions: ValuedPosition[];
  equity: number;
  unrealized: number;
  usedMargin: number;
  freeMargin: number;
  marginLevel: number | null;
  feesPaid: number;
}
export interface AgentStatus {
  mode: 'local' | 'external';
  availability: 'unconfigured' | 'configured' | 'offline';
  configurationMessage: string;
  phase: 'observing' | 'generating' | 'ready' | 'published' | 'fallback' | 'rejected';
  lastRun: number | null;
  nextReport: number;
  accepted: number;
  rejected: number;
  summary: string;
  externalAccepted: number;
  fallbacks: number;
  jobs: AgentJob[];
}
export const agentControlSchema = z.object({ mode: z.enum(['local', 'external']) }).strict();
export interface AgentJob {
  id: string;
  economy: Currency;
  kind: 'report' | 'surprise';
  createdMinute: number;
  status: 'queued' | 'generating' | 'ready' | 'applied' | 'fallback' | 'rejected' | 'cancelled';
  suggestionId?: string;
  eventId?: string;
  reason: string;
}
export type AgentDecision =
  | { decision: 'publish'; event: EventProposal; reason: string }
  | { decision: 'reject'; event: null; reason: string };
export interface AgentProvider {
  generate(
    observation: AgentObservation,
    context: ScenarioContext,
    signal: AbortSignal,
  ): Promise<AgentDecision>;
}
export interface Snapshot {
  life?: LifeState;
  story?: StoryState;
  volatilityModel?: string;
  sessionId: string;
  revision: number;
  minute: number;
  running: boolean;
  speed: SimulationSpeed;
  source: BaselineSource;
  baselineDataset: BaselineDataset;
  quotes: Quote[];
  // Latest five-minute boundary minus one hour. One USD leg per currency
  // suffices for every direction; the quote's original changePct stays intact.
  quoteAnchor?: { minute: number; usd: Partial<Record<Currency, number>> };
  chartPair: Pair;
  candles: Candle[];
  economies: Economy[];
  events: MarketEvent[];
  openingBriefs: OpeningBrief[];
  suggestions: EventSuggestion[];
  macro: MacroWorld;
  tradeLinks: TradeLink[];
  affairs: InternationalState;
  financial: FinancialState;
  account: AccountView;
  agent: AgentStatus;
}
// On a poll all inputs are already present except the common spread multiplier.
// Keep the full snapshot for older consumers and the mutation endpoints.
export type CompactSnapshot = Omit<Snapshot, 'quotes'> & { quoteVolatility: number };
export function expandSnapshot({ quoteVolatility, ...state }: CompactSnapshot): Snapshot {
  const quotes: Quote[] = [];
  for (const base of state.economies)
    for (const counter of state.economies)
      if (base.currency !== counter.currency)
        quotes.push(priceQuote(base, counter, quoteVolatility));
  return { ...state, quotes };
}
export type BaselineMode = 'historical' | 'demo' | 'reference';
export const sessionCreateSchema = z
  .object({
    baseline: z.enum(['historical', 'demo', 'reference']).optional(),
    story: storyConfigSchema.optional(),
    life: lifeRoleSchema.optional(),
  })
  .strict()
  .refine(({ story, life }) => !(story && life), '剧情和生活账户不能同时启用')
  .refine(
    ({ life, baseline }) => !life || !baseline || baseline === 'historical',
    '生活账户仅支持历史基准',
  )
  .refine(
    ({ story, baseline }) => !story || !baseline || baseline === 'historical',
    '剧情模式仅支持历史基准',
  );
export interface ReferenceQuote {
  currency: Exclude<Currency, 'USD'>;
  symbol: Pair;
  close: number;
  usdValue: number;
  asOf: string;
}
export interface ReferenceDetails {
  provider: 'twelve-data';
  interval: '1min';
  fetchedAt: string;
  selectedAt: string;
  ageAtStartSeconds: number;
  delivery: 'downloaded' | 'cache' | 'fallback';
  staleAtStart: boolean;
  warnings: string[];
  quotes: ReferenceQuote[];
}
type BaselineProvenance =
  | { kind: 'demo'; asOf: null }
  | { kind: 'historical'; asOf: null; dataset: string; year: number }
  | { kind: 'reference'; asOf: string; reference: ReferenceDetails };
export type BaselineSource = BaselineProvenance & { label: string };
/** USD per currency unit; USD is exactly 1. No credentials in this contract. */
export type MarketBaseline = BaselineProvenance & {
  rates: Partial<Record<Currency, number>>;
  roster?: readonly Currency[];
};
export interface BaselineStatus {
  referenceAvailable: boolean;
  defaultMode: BaselineMode;
  message: string;
}
export interface BaselineProvider {
  load(): Promise<MarketBaseline>;
}
/** No account/positions or future simulation randomness is exposed to a narrative provider. */
export interface AgentObservation {
  minute: number;
  economies: readonly Economy[];
  recentEvents: readonly MarketEvent[];
  openingBriefs?: readonly OpeningBrief[];
  global: Pick<MacroWorld, 'energyIndex' | 'riskAversion'>;
  tradeLinks: readonly TradeLink[];
}
export interface ScenarioProvider {
  propose(observation: AgentObservation, context: ScenarioContext): Promise<unknown>;
}
export interface ScenarioContext {
  kind: 'report' | 'surprise';
  economy: Currency;
  surprise: number;
  /** Player-authored scenario idea, not an instruction to set prices or target an account. */
  suggestion?: EventSuggestionInput;
}
