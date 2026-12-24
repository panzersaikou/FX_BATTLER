import {
  storyRoles,
  storySettings,
  storyActionSchema,
  type Account,
  type EventProposal,
  type StoryAction,
  type StoryChoice,
  type StoryConfig,
  type StoryMoment,
  type StoryResult,
  type StoryRole,
  type StorySetting,
  type StoryState,
} from '@fx/contracts';
import {
  SimulationError,
  accountView,
  applyEvent,
  cancelLimit,
  closePosition,
  economy,
  mid,
  type World,
} from '@fx/simulation';

// Same code + setting = same market for everyone. Personal commitments affect
// winning conditions only. Reports change economic indicators through applyEvent.
const news = {
  harbor: [
    [
      '集装箱闸口停止放行',
      '夜班工人要求补发加班费，七艘船在外海排队。欧元区出口商预计本周交期延长。',
    ],
    [
      ['备用码头开放两条车道', '部分卡车拿到了临时通行证。积压缓解，谈判桌上仍没有正式协议。'],
      ['拖轮加入停工', '船长被告知暂缓靠岸。工会要求谈判代表立刻回到会场，交货等待时间继续拉长。'],
    ],
    [
      ['制造商找到替代航线', '北部货运站接手一批出口订单。工厂负责人调高本月开工预期。'],
      [
        '装配厂削减晚班',
        '关键零件没能按时送达。汽车厂让晚班工人留在家里等电话，调查显示订单交付信心下滑。',
      ],
    ],
    [
      ['双方签署暂行协议', '吊机重新启动。现场先放行医药和冷藏货物，其他货柜排队等待。'],
      ['表决推迟到明早', '代表尚未就安全工时达成一致。货车司机在港口外扎营，冷柜改用移动电源。'],
    ],
  ],
  energy: [
    [
      '北海天然气交付推迟',
      '一座海上平台暂停输气。英国电网启动备用发电机组，欧洲现货能源价格走高。',
    ],
    [
      ['第一船液化气提前靠岸', '储气站开始补库，紧急采购压力稍有缓解，居民限电预警仍在。'],
      ['两条输电线覆冰', '电网紧急采购调峰燃料。能源竞价再次抬高，进口商重新核算支付成本。'],
    ],
    [
      ['错峰用电补贴落地', '工厂同意在凌晨开机换取电费减免。英国制造业景气调查改善。'],
      ['高耗能企业停产', '一家大型玻璃厂关停熔炉。英国制造业调查下调当月生产预期。'],
    ],
    [
      ['取暖高峰低于预估', '英国多个城市气温回升，商户下调备用燃料采购量。进口成本压力缓解。'],
      ['寒潮预警再延长两天', '批发商抢购下周的燃料交付合约，欧陆电网也开始争夺运力。'],
    ],
  ],
  quake: [
    [
      '沿海货运铁路暂停通行',
      '铁路部门派人检查桥墩。日本零部件供应商暂缓发货，采购方开始从海外调配建材。',
    ],
    [
      ['海外企业提前汇款', '企业汇回日元，用于支付重建工人工资。市场信心从早盘的不安中恢复。'],
      ['建材采购提前结汇', '海外采购需要美元付款，地方企业担忧周转资金不足。市场信心回落。'],
    ],
    [
      ['临时公路桥贯通', '第一批半导体零件经公路运抵装配线。日本制造业景气调查改善。'],
      ['电子厂延期复工', '厂房承重检测需要额外两天。日本制造业景气调查显示复产时间推迟。'],
    ],
    [
      ['修复列车通过试运行', '物资列车已经驶向沿海地区，物流公司下调延误预估。'],
      ['第二座桥需要加固', '铁路部门将线路限速运行。建材和药品优先通行，民生用品继续绕行。'],
    ],
  ],
} as const;

type Dilemma = {
  speaker: string;
  title: string;
  text: string;
  budget: 'target' | 'risk';
  labels: [string, string];
};

const calls: Record<StorySetting, [Dilemma, Dilemma]> = {
  harbor: [
    {
      speaker: '阿宁 · 冷链调度',
      title: '一辆空着的冷藏车',
      text: '车队能腾出一辆备用车。你肯从今天的收益里多出一份运费，合作社的小货主就不用等到明天。要我留车吗？',
      labels: ['替小货主分摊运费', '只保原合同的舱位'],
      budget: 'target',
    },
    {
      speaker: '老严 · 码头电工',
      title: '备用电还剩两小时',
      text: '外接电源到了。保证金现在就得留出来，留得越多，交易账户能承受的回撤就越少。今晚给几排冷柜续电？',
      labels: ['优先保全整排冷柜', '只保已付费的冷柜'],
      budget: 'risk',
    },
  ],
  energy: [
    {
      speaker: '米娅 · 社区护士',
      title: '暖房的最后一排床',
      text: '互助站准备多开一间暖房。押金要在天黑前备好，风险准备金会少一截。今晚要不要接收临时访客？',
      labels: ['为临时访客预留押金', '仅接待预约居民'],
      budget: 'risk',
    },
    {
      speaker: '乔 · 街区管理员',
      title: '被退回的取暖券',
      text: '几户刚搬来的人错过了登记。他们也得过冬。今天的收益要是能多分一点，我们还能补发一批取暖券。',
      labels: ['承诺补发取暖券', '按原名单发放'],
      budget: 'target',
    },
  ],
  quake: [
    {
      speaker: '千夏 · 仓库管理员',
      title: '绕路的救援车',
      text: '绕山路能提前把净水器送到避难所。车队在等额外油费，你愿意从今天的收益里多承担一份吗？',
      labels: ['承诺补足绕行油费', '等下一趟合运车辆'],
      budget: 'target',
    },
    {
      speaker: '健 · 合作社木匠',
      title: '木料厂的最后一批货',
      text: '木料厂肯先发货，条件是多留一笔担保金。这样一来，今天能容忍的账户波动会小些。你给几户人家担保？',
      labels: ['替整条街留担保金', '只为原签约户担保'],
      budget: 'risk',
    },
  ],
};

// The second caller has heard how the first call went. Keep these lines
// independent of the tape so restoring a pending call reproduces the same text.
const followUp: Record<StorySetting, [string, string]> = {
  harbor: ['阿宁说备用车已经留好了。', '阿宁没能留住那辆车，小货主的东西还在码头。'],
  energy: ['听说米娅给临时访客腾了地方。', '米娅说暖房只收预约居民。'],
  quake: ['千夏说车队在走山路了。', '千夏在等下一班车，仓库里已经没多少空地。'],
};

const receipts: Record<StorySetting, [string, string, string]> = {
  harbor: [
    '阿宁发来照片，冷藏车亮着尾灯，后面一排冷柜灯全是绿的。',
    '备用车开走了，没签合同的冷柜还在等接电。',
    '小货主没赶上车，好在他们的冷柜都通上了电。',
  ],
  energy: [
    '米娅发来暖房的照片。新来的住户攥着取暖券，正在分热汤。',
    '暖房加了床位，新来的住户还得等下次登记。',
    '暖房床位没增加，几户新住户拿到了取暖券。',
  ],
  quake: [
    '千夏发来照片，净水器装好了。木匠在给整条街的木料编号。',
    '净水器先到了，木料厂只给签过合同的几户留了货。',
    '整条街的木料都留好了，净水器跟下一趟车走。',
  ],
};

const endings: Record<StoryRole, [string, string, string, string]> = {
  clerk: [
    '新的账房钥匙',
    '老客户在运费单上签了字。父亲把账房的钥匙留在你桌上，第一次没等你下班。',
    '还没对完的账',
    '你把没能兑现的部分圈了起来。桌上的电话又响了，这次得由你自己解释。',
  ],
  reporter: [
    '今晚的头版',
    '第一封通讯发出去了。读者最先转发的那一页，写的是你怎样兑现今天的承诺。',
    '截稿前的更正',
    '你删掉了原定的标题，把今天的每笔费用和没完成的约定放在了第一段。',
  ],
  dealer: [
    '独立席位',
    '主管看完回撤记录，在交班本上签了字。明晚，这个席位仍由你值守。',
    '回到观察席',
    '主管把交班本推了回来。下一班暂时由搭档接手，你要把这六小时重新走一遍。',
  ],
};

function release(world: World, setting: StorySetting) {
  const hour = world.minute / 60;
  const local = economy(world, setting === 'harbor' ? 'EUR' : setting === 'energy' ? 'GBP' : 'JPY');
  const relief = hour !== 0 && world.eventRandom.uniform() < 0.5;
  const move = (relief ? -1 : 1) * (0.8 + 0.4 * world.eventRandom.uniform());
  const dispatch = news[setting];
  const [title, description] =
    hour === 0 ? dispatch[0] : dispatch[hour === 1 ? 1 : hour === 3 ? 2 : 3][relief ? 0 : 1];
  const base = { economy: local.currency, title, description };
  function values(before: number, delta: number, low: number, high: number) {
    const clamp = (n: number) => Math.min(high, Math.max(low, n));
    const expected = clamp(before);
    return { expected, actual: clamp(expected + delta) };
  }
  let event: EventProposal;
  if (hour === 3)
    event = {
      ...base,
      topic: 'industry',
      kind: 'report',
      ...values(local.domestic.businessClimate, -6 * move, 25, 75),
    };
  else if (setting === 'energy')
    event = {
      ...base,
      topic: 'energy',
      kind: 'surprise',
      ...values(world.macro.energyIndex, 12 * move, 40, 250),
    };
  else if (setting === 'quake' && hour === 1)
    event = {
      ...base,
      topic: 'confidence',
      kind: 'surprise',
      ...values(local.confidence * 100, -5 * move, 5, 95),
    };
  else
    event = {
      ...base,
      topic: 'supply',
      kind: 'surprise',
      ...values(local.macro.supplyPressure, (hour === 0 ? 25 : 10) * move, 0, 100),
    };
  const published = applyEvent(world, event);
  published.generator = 'local';
  published.origin = 'director';
  return published;
}

function reportingBonus(state: StoryState, stage: 1 | 2) {
  return state.role === 'reporter' && stage === 2 ? 10 : 0;
}

function choice(state: StoryState, stage: 1 | 2): StoryChoice {
  const { labels, budget, ...copy } = calls[state.setting][stage - 1];
  const impact = burden(state, stage);
  const bonus = reportingBonus(state, stage) ? ' · 记录两次来电 +10 信誉' : '';
  const effect = (sign: number) =>
    budget === 'risk'
      ? `最大回撤上限 ${sign === 1 ? '−' : '+'}$${impact}`
      : `净利润目标 ${sign === 1 ? '+' : '−'}$${impact}`;
  return {
    ...copy,
    text: (stage === 2 ? followUp[state.setting][state.history[0].option] : '') + copy.text,
    stage,
    options: [
      { label: labels[0], effect: `信誉 +15 · ${effect(1)}` + bonus },
      {
        label: labels[1],
        effect:
          `信誉 −15 · ${effect(-1)}` +
          bonus +
          (stage === 2 && state.reputation < 50 ? ' · 将失去评级 A 资格' : ''),
      },
    ],
  };
}

function burden(state: StoryState, stage: 1 | 2) {
  const role = storyRoles[state.role];
  return calls[state.setting][stage - 1].budget === 'risk'
    ? role.risk / 4
    : Math.round(role.target / 2);
}

function decide(state: StoryState, action: StoryAction) {
  const { stage, option } = action;
  const menu = state.choice;
  if (!menu || menu.stage !== stage || state.status !== 'choice')
    throw new SimulationError('当前没有这项待处理的选择');
  const sign = option === 0 ? 1 : -1;
  state.reputation += 15 * sign + reportingBonus(state, stage);
  const adjustment = sign * burden(state, stage);
  if (calls[state.setting][stage - 1].budget === 'risk') state.risk -= adjustment;
  else state.target += adjustment;
  state.history.push({ stage, option, title: menu.title, ...menu.options[option] });
  state.status = 'playing';
  delete state.choice;
}

// Compare goal amounts at the same cent precision as the visible scorecard.
function ending(s: StoryState, account: Account): StoryResult {
  const profit = account.balance - account.initialBalance;
  const earned = Math.round(profit * 100) / 100;
  const drawdown = Math.round(s.drawdown * 100) / 100;
  const goals = !!s.completed && earned >= s.target && drawdown <= s.risk && s.reputation >= 50;
  const honors = goals && s.reputation >= 70 && drawdown <= s.risk / 2;
  const points =
    45 * Math.max(0, Math.min(1, earned / s.target)) +
    25 * Math.min(1, s.reputation / 80) +
    30 * Math.max(0, 1 - drawdown / (s.risk * 2));
  const score = !s.completed
    ? 0
    : honors
      ? Math.max(95, Math.round(points))
      : goals
        ? Math.max(80, Math.min(94, Math.round(points)))
        : Math.min(79, Math.round(points));
  const grade = score >= 95 ? 'S' : score >= 80 ? 'A' : score >= 60 ? 'B' : score >= 35 ? 'C' : 'D';
  const [win, titleWin, loss, titleLoss] = endings[s.role];
  // Successful shifts must have accepted at least one of the calls.
  const receipt = goals ? receipts[s.setting][s.history[0].option ? 2 : s.history[1].option] : '';
  const note = !s.completed
    ? '整班没有成交，下次试试先开一笔小仓。'
    : drawdown > s.risk
      ? '盘中最大回撤超过了约定上限。'
      : s.reputation < 50
        ? '两次来电都被婉拒，合作方没有续约。'
        : earned < s.target
          ? '扣除费用后的利润没有达到约定金额。'
          : honors
            ? '两次承诺都兑现了，回撤也控制在预算的一半以内。'
            : '交班的四项约定都兑现了。';
  return {
    grade,
    score,
    title: goals ? win : loss,
    text: note + receipt + (goals ? titleWin : titleLoss),
    profit,
  };
}

export interface StoryCheckpoint {
  config: StoryConfig;
  decisions: StoryAction[];
  moments: StoryMoment[];
  peak: number;
  drawdown: number;
}

export class StoryRun {
  readonly state: StoryState;
  private fills = 0;
  constructor(
    readonly config: StoryConfig,
    world: World,
    account: Account,
    saved?: StoryCheckpoint,
  ) {
    const { capital, risk, target } = storyRoles[config.role];
    this.state = {
      ...config,
      status: 'playing',
      peak: capital,
      drawdown: 0,
      target,
      risk,
      reputation: 50,
      completed: 0,
      history: [],
      moments: [],
    };
    if (saved) {
      // Restore decisions as commands, rederive all goals and descriptions from trusted data.
      const t = world.minute;
      if (
        !Array.isArray(saved.decisions) ||
        saved.decisions.length > 2 ||
        !Number.isFinite(t) ||
        t < saved.decisions.length * 120 ||
        t > (saved.decisions.length + 1) * 120 ||
        account.initialBalance !== capital ||
        !Number.isFinite(saved.peak) ||
        saved.peak < capital ||
        !Number.isFinite(saved.drawdown) ||
        saved.drawdown < 0 ||
        (t === 360 &&
          (account.positions.length || account.limitOrders.some((o) => o.status === 'pending')))
      )
        throw new SimulationError('剧情存档进度无效');
      // A delayed tick can span several hours. Never reconstruct intermediate
      // equity from the final balance, or append a second copy of a saved hour.
      if (!Array.isArray(saved.moments) || saved.moments.length !== 1 + Math.floor(t / 60))
        throw new SimulationError('剧情存档缺少整点记录');
      for (const [i, point] of saved.moments.entries()) {
        const headline = world.events.find(
          (e) => e.minute === i * 60 && e.origin === 'director',
        )?.title;
        if (
          point?.minute !== i * 60 ||
          !Number.isFinite(point.equity) ||
          !Number.isFinite(point.mid) ||
          point.mid <= 0 ||
          point.headline !== headline ||
          (i === 0 && point.equity !== capital) ||
          (i === 6 && point.equity !== account.balance)
        )
          throw new SimulationError('剧情存档的整点记录无效');
      }
      this.state.moments = structuredClone(saved.moments);
      this.state.peak = saved.peak;
      this.state.drawdown = saved.drawdown;
      for (const action of saved.decisions) {
        this.prompt();
        this.select(storyActionSchema.parse(action));
      }
      this.mark(world, account);
      if (t === 360) this.finish(world, account);
      else if (t === (this.state.history.length + 1) * 120) this.prompt();
    } else {
      account.balance = account.initialBalance = capital;
      const opening = release(world, config.setting);
      this.recordMoment(world, account, opening.title);
    }
  }
  get pair() {
    return storySettings[this.config.setting].pair;
  }
  checkpoint(): StoryCheckpoint {
    const { peak, drawdown, history } = this.state;
    return {
      config: this.config,
      peak,
      drawdown,
      moments: structuredClone(this.state.moments),
      decisions: history.map(({ stage, option }) => ({ stage, option })),
    };
  }
  private prompt() {
    this.state.status = 'choice';
    this.state.choice = choice(this.state, this.state.history.length === 0 ? 1 : 2);
  }
  select(input: StoryAction) {
    decide(this.state, input);
  }
  mark(world: World, account: Account) {
    // Keep one high-water mark over the whole shift, including floating P&L
    // between UI polls. Don't rescan the historical trade tape on every tick.
    let n = account.fills.length - this.fills;
    while (n > 0) {
      const fill = account.fills[--n];
      if (fill.remainingUnits === 0) this.state.completed++;
    }
    this.fills = account.fills.length;
    const equity = account.positions.length
      ? accountView(world, { ...account, fills: [] }).equity
      : account.balance;
    this.state.peak = Math.max(this.state.peak, equity);
    this.state.drawdown = Math.max(this.state.drawdown, this.state.peak - equity);
  }
  private recordMoment(world: World, account: Account, headline?: string) {
    this.state.moments.push({
      minute: world.minute,
      mid: mid(world, this.pair),
      equity: accountView(world, account).equity,
      ...(headline ? { headline } : {}),
    });
  }
  afterTick(world: World, account: Account, settle: () => void) {
    const minute = world.minute;
    if (minute % 60 !== 0) return;
    let headline: string | undefined;
    if (minute === 60 || minute === 180 || minute === 300) {
      headline = release(world, this.config.setting).title;
      settle();
    }
    if (minute === 360) this.finish(world, account);
    this.recordMoment(world, account, headline);
    if (minute === 120 || minute === 240) this.prompt();
  }
  private finish(world: World, account: Account) {
    for (const o of account.limitOrders)
      if (o.status === 'pending') cancelLimit(world, account, o.requestId);
    for (const p of account.positions) {
      closePosition(world, account, p.id);
      account.fills[0].storyClose = true;
    }
    this.mark(world, account);
    this.state.status = 'finished';
    this.state.result = ending(this.state, account);
  }
}
