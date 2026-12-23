import {
  crisisKinds,
  crisisLabels,
  crisisThreshold,
  ongoingCrisis,
  interventionCost,
  loanDebt,
  loanReserves,
  maxCrises,
  rescuePartner,
  type CrisisCommand,
  type CrisisEffect,
  type CrisisEpisode,
  type CrisisKind,
  type Currency,
  type Economy,
  type FinancialState,
  type RiskReading,
  type TradeLink,
} from '@fx/contracts';

const score = (n: number) => Math.round(Math.max(0, Math.min(n, 100)));
const levels = (e: Economy, spillover = 0) => {
  const d = e.domestic,
    m = e.macro;
  const tension =
    20 * e.stress +
    20 * Math.max(0, 0.7 - e.confidence) +
    spillover +
    Math.min(15, Math.max(0, m.supplyPressure) * 0.25);
  const flight = Math.max(0, -m.capitalFlowIndex);
  return {
    bank: score(
      d.bankStress * 0.85 + d.householdStress * 0.18 + Math.max(0, -d.creditGrowth) * 1.5 + tension,
    ),
    debt: score(
      Math.min(40, d.governmentDebtGDP * 0.22) +
        Math.max(0, -d.fiscalBalanceGDP) * 3 +
        4 * m.riskPremium +
        tension,
    ),
    fx: score(
      Math.max(0, 110 - d.reserveBuffer) * 0.9 +
        Math.min(22, Math.max(0, m.inflationExpectation - m.inflationTarget) * 1.6) +
        flight * 32 +
        m.riskPremium * 3 +
        tension,
    ),
  };
};
function reading(e: Economy, minute: number, prior?: RiskReading, spillover = 0): RiskReading {
  const scores = levels(e, spillover);
  const highest = crisisKinds.reduce((a, b) => (scores[a] >= scores[b] ? a : b));
  const pressure = scores[highest];
  const alerts =
    prior && pressure >= crisisThreshold
      ? highest === prior.highest
        ? Math.min(2, prior.alerts + 1)
        : 1
      : 0;
  return {
    currency: e.currency,
    scores,
    highest,
    alerts,
    history: [...(prior?.history ?? []), { minute, pressure, intensity: 0 }].slice(-25),
  };
}

export function initialFinance(economies: Economy[], minute: number): FinancialState {
  return {
    readings: economies.map((e) => reading(e, minute)),
    episodes: [],
    loans: [],
    cooldowns: {},
    effects: {},
  };
}
function episode(
  currency: Currency,
  kind: CrisisKind,
  id: string,
  startsAt: number,
  origin: CrisisEpisode['origin'],
): CrisisEpisode {
  return {
    id,
    currency,
    kind,
    startsAt,
    origin,
    status: 'queued',
    pressure: 0,
    peak: 0,
    pending: null,
    interventionAt: null,
    aidFrom: null,
    timeline: [],
  };
}
function log(c: CrisisEpisode, minute: number, title: string, detail: string) {
  c.timeline.push({ minute, title, detail });
}
function trim(s: FinancialState) {
  let n = 0;
  s.episodes = s.episodes.filter(
    (c) => ongoingCrisis(c) || s.loans.some((l) => l.episode === c.id) || ++n <= 24,
  );
}
export function crisisCommand(
  state: FinancialState,
  economies: Economy[],
  relations: Record<string, number>,
  minute: number,
  input: CrisisCommand,
) {
  if (input.type === 'schedule') {
    const { currency, kind } = input;
    if (!economies.some((e) => e.currency === currency)) return '本局不包含该经济体';
    const ongoing = state.episodes.filter(ongoingCrisis);
    if (ongoing.some((c) => c.currency === currency)) return '该经济体已有排期或尚未结束的危机';
    if (ongoing.length >= maxCrises) return '最多同时推演三场危机';
    const c = episode(
      currency,
      kind,
      input.requestId,
      (Math.floor(minute / 60) + 1) * 60,
      'player',
    );
    log(c, minute, '情景已排期', '下个整点触发，生效前可以撤回。');
    state.episodes.unshift(c);
    trim(state);
    return;
  }
  const c = state.episodes.find((item) => item.id === input.id);
  if (!c) return '未找到对应的危机记录';
  if (input.type === 'cancel') {
    if (c.origin !== 'player' || c.status !== 'queued') return '只能撤回未生效的手动情景';
    c.status = 'cancelled';
    log(c, minute, '排期已撤回', '本次情景没有产生冲击。');
    trim(state);
    return;
  }
  if (c.status !== 'active' || c.pending) return '危机未处于可干预阶段或已有待执行的措施';
  const e = economies.find((e) => e.currency === c.currency)!;
  if (input.action === 'central') {
    if (c.interventionAt !== null) return '本轮央行已干预';
    if (e.domestic.reserveBuffer < 25 + interventionCost) return '外储缓冲不足，必须保留 25 点';
  } else {
    if (c.aidFrom || state.loans.some((l) => l.borrower === c.currency || l.lender === c.currency))
      return '已有救助贷款或出资尚未结清';
    if (!rescuePartner(state, economies, relations, c.currency)) return '没有符合条件的救助伙伴';
    if (
      e.domestic.governmentDebtGDP + loanDebt > 350 ||
      e.domestic.reserveBuffer + loanReserves > 140
    )
      return '债务或外储已接近上限';
  }
  c.pending = input.action;
  return;
}

const blank = (): CrisisEffect => ({
  fx: 0,
  spillover: 0,
  sources: {},
  reserve: 0,
  debt: 0,
  stress: 0,
  credit: 0,
  bank: 0,
  premium: 0,
  growth: 0,
  fiscal: 0,
});
const effect = (s: FinancialState, code: Currency) => (s.effects[code] ??= blank());
function settleLoans(s: FinancialState, minute: number, byCode: Map<Currency, Economy>) {
  s.loans = s.loans.filter((l) => {
    if (l.dueAt <= minute && byCode.get(l.borrower)!.domestic.reserveBuffer < 25 + loanReserves) {
      l.dueAt = minute + 360;
      if (!l.deferred) {
        const c = s.episodes.find((item) => item.id === l.episode)!;
        log(
          c,
          minute,
          '救助贷款展期',
          '外储不足 33 点，贷款暂缓偿还。每 6 小时重新评估，预算条件继续有效。',
        );
        l.deferred = true;
      }
    }
    if (l.dueAt > minute) {
      // The fiscal condition limits spending during the 24-hour facility.
      effect(s, l.borrower).growth -= 0.45;
      effect(s, l.borrower).fiscal += 0.7;
      return true;
    }
    const borrower = effect(s, l.borrower);
    borrower.reserve -= loanReserves;
    borrower.debt -= loanDebt;
    effect(s, l.lender).reserve += loanReserves;
    const c = s.episodes.find((item) => item.id === l.episode)!;
    log(c, minute, '救助贷款结清', '归还 ' + l.lender + ' 的外储支持，撤销临时债务和预算条件。');
    return false;
  });
}

function respond(
  s: FinancialState,
  c: CrisisEpisode,
  minute: number,
  e: Economy,
  economies: Economy[],
  relations: Record<string, number>,
) {
  const age = (minute - c.startsAt) / 60;
  const f = effect(s, c.currency);
  const manual = c.pending;
  c.pending = null;
  const policy =
    manual ??
    (age === 2 && c.interventionAt === null
      ? 'central'
      : age === 4 && c.pressure >= 40 && !c.aidFrom
        ? 'aid'
        : null);
  if (!policy) return;
  const source = manual ? '手动决策。' : '自动决策。';
  if (policy === 'central') {
    if (e.domestic.reserveBuffer + f.reserve < 25 + interventionCost) {
      log(c, minute, '干预受限', source + '外储低于安全要求，无法拨付。');
      return;
    }
    c.interventionAt = minute;
    f.reserve -= interventionCost;
    c.pressure = Math.max(0, c.pressure - 26);
    f.stress -= 0.1;
    f.fx += c.kind === 'fx' ? 0.024 : 0.008;
    if (c.kind === 'bank') {
      f.bank -= 15;
      f.credit += 3;
    }
    if (c.kind === 'debt') f.premium -= 1;
    const method = {
      bank: '向银行注入流动性，缓解取款压力。',
      debt: '紧急购债，减轻再融资压力。',
      fx: '卖出外储回购本币，缓和抛售。',
    };
    log(
      c,
      minute,
      '央行紧急干预',
      source + method[c.kind] + '外储缓冲 −10，危机强度最多下降 26 点。',
    );
  } else {
    const lender = rescuePartner(s, economies, relations, c.currency);
    if (
      !lender ||
      s.loans.some((l) => l.borrower === c.currency || l.lender === c.currency) ||
      e.domestic.governmentDebtGDP + f.debt + loanDebt > 350 ||
      e.domestic.reserveBuffer + f.reserve + loanReserves > 140
    ) {
      log(c, minute, '救助未获批', source + '复核时缺少可出资伙伴，或本国未满足贷款条件。');
      return;
    }
    c.aidFrom = lender;
    c.pressure = Math.max(0, c.pressure - 24);
    f.reserve += loanReserves;
    f.debt += loanDebt;
    f.fx += 0.009;
    f.stress -= 0.08;
    f.growth -= 0.45;
    f.fiscal += 0.7;
    effect(s, lender).reserve -= loanReserves;
    s.loans.push({ episode: c.id, borrower: c.currency, lender, dueAt: minute + 1440 });
    log(
      c,
      minute,
      '国际救助到账',
      source +
        lender +
        ' 提供 8 点外储支持，债务占 GDP 比例增加 1.5 个百分点，24 小时后偿还。期间压缩支出。',
    );
  }
}

function progress(
  s: FinancialState,
  c: CrisisEpisode,
  minute: number,
  e: Economy,
  r: RiskReading,
  economies: Economy[],
  relations: Record<string, number>,
) {
  const age = (minute - c.startsAt) / 60;
  const f = effect(s, c.currency);
  if (c.status === 'queued') {
    c.status = 'active';
    c.pressure = score(68 + r.scores[c.kind] * 0.24);
    c.peak = c.pressure;
    const severity = c.pressure / 80;
    f.stress += 0.33 * severity;
    if (c.kind === 'bank') {
      f.bank += 34 * severity;
      f.credit -= 8 * severity;
      f.fx -= 0.019 * severity;
    } else if (c.kind === 'debt') {
      f.debt += 3 * severity;
      f.premium += 3 * severity;
      f.fx -= 0.038 * severity;
    } else {
      f.reserve -= 16 * severity;
      f.fx -= 0.115 * severity;
    }
    const reason = c.origin === 'auto' ? '连续两小时达到预警线。' : '手动情景生效。';
    const note = {
      bank: '存款流出，信贷收缩，银行压力升高。',
      debt: '再融资受阻，债务负担与风险溢价上升。',
      fx: '资本外逃，本币遭抛售，外储缓冲下降。',
    };
    log(
      c,
      minute,
      crisisLabels[c.kind] + '爆发',
      reason + note[c.kind] + '初始强度 ' + c.pressure + '。',
    );
  } else if (c.status === 'active') {
    const drag = Math.floor(r.scores[c.kind] / 20);
    c.pressure = score(c.pressure + drag - (age < 3 ? 3 : age < 7 ? 9 : 19));
    if (age === 1) {
      const affected = Object.values(s.effects).filter((f) => f.sources[c.currency]).length;
      if (affected)
        log(
          c,
          minute,
          '冲击外溢',
          affected + ' 个进口方开始承受额外融资压力，影响随贸易权重变化。',
        );
      else log(c, minute, '贸易传导评估', '本局没有直接依赖该供应方的进口路线。');
    }
    respond(s, c, minute, e, economies, relations);
    c.peak = Math.max(c.peak, c.pressure);
    if (c.pressure <= 30) {
      c.status = 'recovering';
      log(
        c,
        minute,
        '进入修复期',
        '危机强度降至 ' + c.pressure + '，紧急措施停止受理，余波逐小时减弱。',
      );
    }
  } else if (c.status === 'recovering') {
    c.pressure = Math.max(0, c.pressure - 15);
    if (!c.pressure) {
      c.status = 'resolved';
      s.cooldowns[c.currency] = minute + 48 * 60;
      log(c, minute, '危机解除', '直接冲击结束。信贷、外储及债务沿当前状态继续演化。');
      return;
    }
  }
  const strength = c.pressure / 100;
  f.premium += strength * (c.kind === 'debt' ? 7 : 4);
  f.growth -= strength * (c.kind === 'bank' ? 5 : 3);
  if (c.kind === 'debt') f.fiscal -= strength * 3;
  if (age > 0) {
    f.fx -= strength * (c.kind === 'fx' ? 0.009 : 0.003);
    if (c.kind === 'bank') f.credit -= strength * 0.35;
    if (c.kind === 'fx') f.reserve -= strength * 0.8;
  }
}

export function advanceFinance(
  s: FinancialState,
  minute: number,
  economies: Economy[],
  links: TradeLink[],
  relations: Record<string, number>,
) {
  const byCode = new Map(economies.map((e) => [e.currency, e]));
  s.effects = {};
  // Use the previous hour's episode strengths. Same-hour shocks never cascade recursively.
  const live = s.episodes.filter(ongoingCrisis);
  for (const c of live) {
    if (!c.pressure) continue;
    for (const link of links) {
      if (link.partner !== c.currency) continue;
      const f = effect(s, link.importer);
      const exposure = (link.weight * c.pressure) / 100;
      f.sources[c.currency] = 40 * exposure;
      f.spillover += 40 * exposure;
      f.premium += 2.5 * exposure;
      f.growth -= 1.8 * exposure;
      f.fx -= 0.003 * exposure;
    }
  }
  s.readings = s.readings.map((r) =>
    reading(byCode.get(r.currency)!, minute, r, s.effects[r.currency]?.spillover),
  );
  // A chronically high level is one episode, not a fresh shock every 48h.
  // Re-arm only after cooldown and a genuine return below the warning band.
  for (const r of s.readings) {
    const until = s.cooldowns[r.currency];
    if (until !== undefined && minute >= until && r.scores[r.highest] < crisisThreshold - 10)
      delete s.cooldowns[r.currency];
  }
  const eligible = s.readings.filter(
    (r) =>
      r.alerts >= 2 &&
      s.cooldowns[r.currency] === undefined &&
      !live.some((c) => c.currency === r.currency),
  );
  eligible.sort(
    (a, b) => b.scores[b.highest] - a.scores[a.highest] || (a.currency < b.currency ? -1 : 1),
  );
  for (const r of eligible.slice(0, maxCrises - live.length)) {
    const c = episode(r.currency, r.highest, 'auto-' + minute + '-' + r.currency, minute, 'auto');
    live.push(c);
    s.episodes.unshift(c);
  }
  settleLoans(s, minute, byCode);
  for (const c of live.sort((a, b) => (a.currency < b.currency ? -1 : 1))) {
    const e = byCode.get(c.currency)!;
    const r = s.readings.find((item) => item.currency === c.currency)!;
    progress(s, c, minute, e, r, economies, relations);
    r.history.at(-1)!.intensity = c.pressure;
  }
  trim(s);
}
