import { z } from 'zod';
import type { Pair } from './index';

export const storyConfigSchema = z
  .object({
    setting: z.enum(['harbor', 'energy', 'quake']),
    role: z.enum(['clerk', 'reporter', 'dealer']),
    code: z.string().regex(/^\d{6}$/, '请输入六位数字局号'),
  })
  .strict();
export type StoryConfig = z.infer<typeof storyConfigSchema>;
export type StorySetting = StoryConfig['setting'];
export type StoryRole = StoryConfig['role'];

export const storySettings: Record<StorySetting, { title: string; summary: string; pair: Pair }> = {
  harbor: {
    title: '港口罢工',
    summary:
      '鹿特丹的吊机停了。冷藏箱只剩六小时备用电，码头工会与船公司还在谈判。欧元区的交货压力正在上升。',
    pair: 'EUR/USD',
  },
  energy: {
    title: '能源寒潮',
    summary: '寒潮越过北海，英国电网发出限电预警。进口燃料越来越贵，街区互助站正等着下一批取暖券。',
    pair: 'GBP/USD',
  },
  quake: {
    title: '震后重建',
    summary:
      '日本沿海铁路受损，工厂开始清点库存。采购方要付美元，海外企业却在汇回日元。谁能先拿到重建物资？',
    pair: 'USD/JPY',
  },
};

export const storyRoles: Record<
  StoryRole,
  { name: string; title: string; summary: string; capital: number; risk: number; target: number }
> = {
  clerk: {
    name: '林澈',
    title: '货代会计',
    summary: '你在家里的货代行记了七年账。这是第一次独自值班，收盘前要给老客户留出周转金。',
    capital: 3000,
    risk: 20,
    target: 2,
  },
  reporter: {
    name: '叶岚',
    title: '财经记者',
    summary: '你辞去编辑部的工作，给读者写第一封独立市场通讯。每笔交易都会写进今晚的账本。',
    capital: 5000,
    risk: 32,
    target: 4,
  },
  dealer: {
    name: '周野',
    title: '夜班交易员',
    summary: '经历一次越权加仓后，你终于拿回独立席位。交班时，风控主管会先看回撤，再看利润。',
    capital: 10000,
    risk: 48,
    target: 16,
  },
};

export const storyActionSchema = z
  .object({
    stage: z.union([z.literal(1), z.literal(2)]),
    option: z.union([z.literal(0), z.literal(1)]),
  })
  .strict();
export type StoryAction = z.infer<typeof storyActionSchema>;
export interface StoryOption {
  label: string;
  effect: string;
}
export interface StoryChoice {
  stage: 1 | 2;
  title: string;
  speaker: string;
  text: string;
  options: [StoryOption, StoryOption];
}
export interface StoryDecision extends StoryAction, StoryOption {
  title: string;
}
export interface StoryResult {
  grade: 'S' | 'A' | 'B' | 'C' | 'D';
  score: number;
  title: string;
  text: string;
  profit: number;
}
export interface StoryMoment {
  minute: number;
  equity: number;
  mid: number;
  headline?: string;
}

export interface StoryState extends StoryConfig {
  moments: StoryMoment[];
  status: 'playing' | 'choice' | 'finished';
  reputation: number;
  drawdown: number;
  peak: number;
  target: number;
  risk: number;
  completed: number;
  history: StoryDecision[];
  choice?: StoryChoice;
  result?: StoryResult;
}
