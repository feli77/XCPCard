import type { ContestModifierId } from './types';

export interface ContestModifierParams {
  tleRiskDelta?: number;
  mleRiskDelta?: number;
  tleBudgetFactor?: number;
  penaltyPerFailDelta?: number;
  multiCategoryChanceDelta?: number;
  themeWeightBonus?: number;
  opponentSpeedFactor?: number;
  tableLimitOverride?: number;
}

export interface ContestModifierDefinition {
  id: ContestModifierId;
  name: string;
  description: string;
  params: ContestModifierParams;
}

export const contestModifiers: Record<ContestModifierId, ContestModifierDefinition> = {
  'tight-tl': {
    id: 'tight-tl',
    name: '卡常专场',
    description: '时间限制收紧：TLE 预算 −15%，TLE 风险 +5%。',
    params: { tleBudgetFactor: 0.85, tleRiskDelta: 0.05 },
  },
  'tight-ml': {
    id: 'tight-ml',
    name: '严苛空间',
    description: '内存限制收紧：MLE 风险 +8%。',
    params: { mleRiskDelta: 0.08 },
  },
  'heavy-penalty': {
    id: 'heavy-penalty',
    name: '重度罚时',
    description: '每次未通过提交的罚时额外 +10 分钟。',
    params: { penaltyPerFailDelta: 10 },
  },
  'multi-category': {
    id: 'multi-category',
    name: '缝合大题',
    description: '复合题（双类别题目）出现概率 +25%。',
    params: { multiCategoryChanceDelta: 0.25 },
  },
  'theme-focus': {
    id: 'theme-focus',
    name: '主题专场',
    description: '赛题明显偏向本场指定主题类别。',
    params: { themeWeightBonus: 2.5 },
  },
  'fast-opponents': {
    id: 'fast-opponents',
    name: '快节奏赛场',
    description: '对手解题节奏加快，提交间隔 −15%。',
    params: { opponentSpeedFactor: 0.85 },
  },
  'table-four': {
    id: 'table-four',
    name: '四格约束',
    description: '每题牌桌上限缩减为 4 格。',
    params: { tableLimitOverride: 4 },
  },
};

export interface AscensionLevel {
  level: number;
  name: string;
  description: string;
}

export const ASCENSION_LEVELS: AscensionLevel[] = [
  { level: 0, name: 'Lv.0 标准赛制', description: '标准比赛规则，无额外难度词条。' },
  { level: 1, name: 'Lv.1 强敌云集', description: '对手实力 +100。' },
  { level: 2, name: 'Lv.2 复合题潮', description: '复合题占比升至 45%。' },
  { level: 3, name: 'Lv.3 高压罚时', description: '基础罚时由 20 分钟升至 25 分钟。' },
  { level: 4, name: 'Lv.4 断绝重洗', description: '洗牌免费次数清零。' },
  { level: 5, name: 'Lv.5 极限卡常', description: 'TLE 预算 −15%，且 MLE 风险 +6%。' },
  { level: 6, name: 'Lv.6 极速内卷', description: '对手提交间隔 −15%。' },
  { level: 7, name: 'Lv.7 提前封榜', description: '除校赛/网络赛外全部启用封榜，且封榜提前至 220 分钟。' },
  { level: 8, name: 'Lv.8 精简牌桌', description: 'EC-Final 与 WF 的牌桌上限缩至 4 格。' },
  { level: 9, name: 'Lv.9 随机词条', description: '每站额外增加 1 个随机赛场词条。' },
  { level: 10, name: 'Lv.10 传世模式', description: '全场题目难度上下限 +200。' },
];

export interface AscensionConfig {
  level: number;
  opponentStrengthDelta: number;
  multiCategoryChance: number;
  basePenalty: number;
  freeReshufflesOverride: number | null;
  tleBudgetFactor: number;
  mleRiskDelta: number;
  opponentIntervalFactor: number;
  forceFreezeNonStarter: boolean;
  forcedFreezeTime: number | null;
  highTierTableLimit: number | null;
  extraModifiers: number;
  difficultyDelta: number;
  trainingPointsMult: number;
}

export function getAscensionConfig(level: number): AscensionConfig {
  const clamped = Math.max(0, Math.min(10, Math.floor(level)));
  return {
    level: clamped,
    opponentStrengthDelta: clamped >= 1 ? 100 : 0,
    multiCategoryChance: clamped >= 2 ? 0.45 : 0.25,
    basePenalty: clamped >= 3 ? 25 : 20,
    freeReshufflesOverride: clamped >= 4 ? 0 : null,
    tleBudgetFactor: clamped >= 5 ? 0.85 : 1,
    mleRiskDelta: clamped >= 5 ? 0.06 : 0,
    opponentIntervalFactor: clamped >= 6 ? 0.85 : 1,
    forceFreezeNonStarter: clamped >= 7,
    forcedFreezeTime: clamped >= 7 ? 220 : null,
    highTierTableLimit: clamped >= 8 ? 4 : null,
    extraModifiers: clamped >= 9 ? 1 : 0,
    difficultyDelta: clamped >= 10 ? 200 : 0,
    trainingPointsMult: Math.round((1 + 0.1 * clamped) * 10) / 10,
  };
}
