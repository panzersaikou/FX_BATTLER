import {
  pendingMeasure,
  relationKey,
  tradeConflict,
  tradeTerms,
  measureLabels,
  type Currency,
  type Economy,
  type GovernmentPolicy,
  type InternationalState,
  type TradeCommand,
  type TradeImpact,
  type TradeLink,
  type TradeMeasure,
  type TradePlan,
} from '@fx/contracts';

const reviewInterval = 360;
const duration = 360;
const bound = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const score = (s: InternationalState, a: Currency, b: Currency) => s.relations[relationKey(a, b)];
const change = (s: InternationalState, a: Currency, b: Currency, delta: number) =>
  (s.relations[relationKey(a, b)] = bound(score(s, a, b) + delta, 0, 100));

function policy(e: Economy, reviewedAt: number): GovernmentPolicy {
  const base = { currency: e.currency, reviewedAt, growth: 0, inflation: 0, fiscal: 0 };
  const { governmentDebtGDP: debt, fiscalBalanceGDP: balance } = e.domestic;
  const gap = e.macro.inflationExpectation - e.macro.inflationTarget;
  if (debt >= 100 || balance <= -6)
    return {
      ...base,
      stance: 'discipline',
      reason:
        '债务占 GDP ' + debt.toFixed(1) + '%，预算余额占 ' + balance.toFixed(1) + '%，压缩支出。',
      growth: -0.35,
      fiscal: 1.2,
    };
  if (gap >= 1)
    return {
      ...base,
      stance: 'prices',
      reason: '通胀预期高出目标 ' + gap.toFixed(1) + ' 个百分点，补贴民生商品。',
      inflation: -0.45,
      fiscal: -0.6,
    };
  if (e.macro.growthExpectation < e.macro.potentialGrowth - 0.3 || e.domestic.householdStress >= 45)
    return {
      ...base,
      stance: 'stimulus',
      reason:
        '增长预期 ' +
        e.macro.growthExpectation.toFixed(1) +
        '%，家庭压力 ' +
        e.domestic.householdStress.toFixed(0) +
        '/100，增加公共支出。',
      growth: 0.65,
      fiscal: -1,
    };
  return { ...base, stance: 'neutral', reason: '经济指标未触发新的财政措施，延续现有预算。' };
}

export function initialAffairs(
  economies: Economy[],
  minute: number,
  draw: () => number,
): InternationalState {
  const relations: Record<string, number> = {};
  const codes = economies.map((e) => e.currency).sort();
  for (const [i, a] of codes.entries())
    for (const b of codes.slice(i + 1)) relations[relationKey(a, b)] = 30 + Math.floor(draw() * 41);
  return {
    relations,
    cooldowns: {},
    policies: economies.map((e) => policy(e, minute)),
    measures: [],
    effects: {},
    nextReview: minute + reviewInterval,
  };
}

function retain(s: InternationalState) {
  let closed = 0;
  s.measures = s.measures.filter((m) => pendingMeasure(m) || ++closed <= 24);
}
function schedule(
  s: InternationalState,
  link: TradeLink,
  plan: TradePlan,
  id: string,
  minute: number,
  reason: string,
  origin: TradeMeasure['origin'],
) {
  const startsAt = origin === 'player' ? (Math.floor(minute / 60) + 1) * 60 : minute;
  const m: TradeMeasure = {
    importer: plan.importer,
    partner: plan.partner,
    action: plan.action,
    intensity: plan.intensity,
    id,
    origin,
    startsAt,
    expiresAt: startsAt + duration,
    weight: link.weight,
    status: 'queued',
    response: null,
    alternative: null,
    timeline: [{ minute, title: origin === 'player' ? '已排期' : '政府决策', detail: reason }],
  };
  s.measures.unshift(m);
  retain(s);
}
// Checks run before the first mutation. The session stores successful request IDs across saves.
export function tradeCommand(
  s: InternationalState,
  links: TradeLink[],
  minute: number,
  input: TradeCommand,
) {
  if (input.type === 'cancel') {
    const m = s.measures.find((m) => m.id === input.id && m.origin === 'player');
    if (!m || m.status !== 'queued') return '只能撤回尚未生效的手动情景';
    m.status = 'cancelled';
    m.timeline.push({ minute, title: '已撤回', detail: '未改变双边关系与贸易成本。' });
    retain(s);
    return;
  }
  const { importer, partner } = input;
  const link = links.find((l) => l.importer === importer && l.partner === partner);
  if (!link) return '本局没有这条进口路线';
  if (tradeConflict(s.measures, importer, partner))
    return '发起方或双边路线已有待生效或执行中的措施';
  schedule(
    s,
    link,
    input,
    input.requestId,
    minute,
    '手动推演，下个整点生效，持续 6 小时。',
    'player',
  );
}

function review(
  s: InternationalState,
  minute: number,
  economies: Economy[],
  links: TradeLink[],
  draw: () => number,
) {
  const ordered = [...economies].sort((a, b) => (a.currency < b.currency ? -1 : 1));
  s.policies = ordered.map((e) => policy(e, minute));
  s.nextReview = minute + reviewInterval;
  // Independent political developments around a confidence- and stress-dependent target.
  for (const [i, a] of ordered.entries()) {
    for (const b of ordered.slice(i + 1)) {
      const target = Math.round(
        50 + 10 * (a.confidence + b.confidence - 1) - 15 * (a.stress + b.stress),
      );
      const drift = Math.sign(target - score(s, a.currency, b.currency));
      change(s, a.currency, b.currency, drift + Math.floor(draw() * 11) - 5);
    }
  }
  for (const [key, end] of Object.entries(s.cooldowns)) if (minute >= end) delete s.cooldowns[key];
  // Sample eligible corridors by exposure and pressure. Canonical order keeps a replay
  // independent of roster order, and the cooldown survives eviction from the public log.
  const candidates = links.flatMap((link) => {
    const { importer: a, partner: b, weight } = link;
    if (tradeConflict(s.measures, a, b) || s.cooldowns[relationKey(a, b)]) return [];
    const attitude = score(s, a, b);
    if (attitude >= 40 && attitude < 60) return [];
    const action = attitude < 40 ? ('sanction' as const) : ('pact' as const);
    const stance = s.policies.find((p) => p.currency === a)!.stance;
    const urgency = action === 'pact' && (stance === 'prices' || stance === 'stimulus') ? 5 : 0;
    return [
      { link, action, attitude, priority: (Math.abs(attitude - 50) + urgency) * Math.sqrt(weight) },
    ];
  });
  candidates.sort((a, b) =>
    a.link.importer + a.link.partner < b.link.importer + b.link.partner ? -1 : 1,
  );
  let threshold = draw() * candidates.reduce((total, c) => total + c.priority, 0);
  const pick = candidates.find((c) => (threshold -= c.priority) < 0);
  if (pick) {
    const { link, action, attitude } = pick;
    schedule(
      s,
      link,
      { ...link, action, intensity: 25 },
      'auto-' + minute,
      minute,
      '双边关系 ' +
        attitude +
        '/100，该路线占进口篮子 ' +
        (link.weight * 100).toFixed(1) +
        '%，政府选择' +
        measureLabels[action] +
        '。',
      'auto',
    );
  }
}

function transition(s: InternationalState, m: TradeMeasure, minute: number, links: TradeLink[]) {
  const { importer: a, partner: b, action } = m;
  const sanction = action === 'sanction';
  const age = minute - m.startsAt;
  const log = (title: string, detail: string) => m.timeline.push({ minute, title, detail });
  if (minute >= m.expiresAt) {
    m.status = 'expired';
    log('措施到期', '直接影响结束，双边关系保留，成本和增长随经济周期逐步调整。');
  } else if (age === 0) {
    m.status = 'active';
    s.cooldowns[relationKey(a, b)] = minute + 72 * 60;
    const terms = tradeTerms(m.weight, action, m.intensity);
    const old = score(s, a, b);
    const now = change(s, a, b, terms.relation);
    log(
      measureLabels[action] + '生效',
      a +
        ' 的进口成本目标变化 ' +
        terms.costPct.toFixed(2) +
        '%，' +
        b +
        ' 的外需变化 ' +
        terms.demand.toFixed(2) +
        '。关系 ' +
        old +
        ' → ' +
        now +
        '。',
    );
  } else if (age === 60) {
    const options = links.filter((l) => l.importer === a && l.partner !== b);
    const rank = (l: TradeLink) => l.weight * (1 + score(s, a, l.partner) / 100);
    options.sort((x, y) => rank(y) - rank(x) || (x.partner < y.partner ? -1 : 1));
    const c = options[0]?.partner;
    if (!c) {
      log('无替代供应方', '本局没有其他可用的供应方，双边影响持续。');
      return;
    }
    m.alternative = c;
    const now = change(s, a, c, sanction ? 4 : -2);
    log(
      sanction ? '订单转移' : '订单分流',
      (sanction
        ? c + ' 承接受阻订单的 60%，进口成本冲击减弱 30%。'
        : b + ' 的新增订单中有 40% 来自 ' + c + ' 原有订单。') +
        a +
        ' 与 ' +
        c +
        ' 的关系变为 ' +
        now +
        '。',
    );
  } else if (age === 120) {
    const value = score(s, a, b);
    m.response = !sanction ? 'invest' : value < 35 ? 'counter' : 'negotiate';
    if (m.response === 'counter') {
      change(s, a, b, -5);
      log(
        '出口方反制',
        b +
          ' 采取反制，' +
          a +
          ' 的外需走弱，双方风险溢价上升。关系 ' +
          value +
          ' → ' +
          score(s, a, b) +
          '。',
      );
    } else if (m.response === 'negotiate') {
      change(s, a, b, 8);
      log(
        '双方磋商',
        '双方达成临时豁免，直接成本与外需冲击减半。关系 ' + value + ' → ' + score(s, a, b) + '。',
      );
    } else {
      change(s, a, b, 4);
      log(
        '出口配套投资',
        b +
          ' 增加配套支出，外需增益再扩大 25%，财政余额承压。关系 ' +
          value +
          ' → ' +
          score(s, a, b) +
          '。',
      );
    }
  }
}

// These are current target adjustments, never additions to last hour's adjustments.
function impacts(s: InternationalState) {
  const effects: InternationalState['effects'] = {};
  const get = (code: Currency): TradeImpact =>
    (effects[code] ??= { costPct: 0, demand: 0, risk: 0, fiscal: 0 });
  for (const m of s.measures) {
    if (m.status !== 'active') continue;
    const a = get(m.importer),
      b = get(m.partner);
    const { costPct, demand } = tradeTerms(m.weight, m.action, m.intensity);
    const sanction = m.action === 'sanction';
    const scale = m.response === 'negotiate' ? 0.5 : 1;
    a.costPct += costPct * scale * (m.alternative && sanction ? 0.7 : 1);
    b.demand += demand * scale * (m.response === 'invest' ? 1.25 : 1);
    if (m.alternative) get(m.alternative).demand -= demand * scale * (sanction ? 0.6 : 0.4);
    const risk = (((sanction ? 0.35 : -0.12) * m.intensity) / 50) * scale;
    a.risk += risk;
    b.risk += risk;
    if (m.response === 'counter') {
      a.demand += demand * 0.5;
      b.risk += 0.3;
      a.risk += 0.3;
    }
    if (m.response === 'invest') b.fiscal -= 0.25;
  }
  for (const effect of Object.values(effects)) {
    effect.demand = bound(effect.demand, -4, 4);
    effect.risk = bound(effect.risk, -0.3, 3);
    effect.fiscal = Math.max(-1.5, effect.fiscal);
  }
  s.effects = effects;
}
export function advanceAffairs(
  s: InternationalState,
  minute: number,
  previous: Economy[],
  links: TradeLink[],
  draw: () => number,
) {
  for (const m of s.measures) if (pendingMeasure(m)) transition(s, m, minute, links);
  retain(s);
  if (minute >= s.nextReview) {
    review(s, minute, previous, links, draw);
    const auto = s.measures[0];
    if (auto?.origin === 'auto' && auto.status === 'queued') transition(s, auto, minute, links);
  }
  impacts(s);
}
