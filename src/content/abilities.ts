import type { AlgorithmAbility, CardDefinition, CardTag, RiskProfile } from './types';

export const tagLabels: Record<CardTag, string> = {
  sort: '排序',
  search: '搜索',
  prefix: '前缀差分',
  'linear-ds': '线性结构',
  'tree-ds': '树形结构',
  'graph-base': '基础图论',
  'shortest-path': '最短路',
  flow: '网络流',
  'tree-algo': '树论算法',
  'number-theory': '数论',
  poly: '多项式',
  knapsack: '背包',
  'dp-opt': 'DP 优化',
  automaton: '自动机',
  hash: '哈希',
  hull: '凸包几何',
  offline: '离线算法',
};

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatTimeFactor(factor: number): string {
  const diff = Math.round((factor - 1) * 100);
  if (diff < 0) return `耗时 −${Math.abs(diff)}%`;
  if (diff > 0) return `耗时 +${diff}%`;
  return '耗时不变';
}

function joinClauses(parts: string[]): string {
  return parts.filter(Boolean).join('，') + '。';
}

function formatAlgorithmAbility(ability: AlgorithmAbility): string {
  switch (ability.kind) {
    case 'requires-left': {
      const cond = ability.tag
        ? `左侧存在「${tagLabels[ability.tag]}」卡时`
        : ability.category
          ? `左侧存在「${ability.category}」卡时`
          : '左侧存在前置卡时';
      const effects: string[] = [];
      if (ability.scoreBonus) effects.push(`+${ability.scoreBonus} 分`);
      if (ability.mult) effects.push(`本题总分 +${formatPercent(ability.mult)}`);
      if (ability.timeFactor !== undefined && ability.timeFactor !== 1) {
        effects.push(`自身${formatTimeFactor(ability.timeFactor)}`);
      }
      return `${cond}${effects.length ? effects.join('，') : '触发协同加成'}。`;
    }
    case 'boost-right': {
      const scopeText = ability.scope === 'next' ? '右侧紧邻卡' : '右侧所有卡';
      const targetText = ability.category ? `${scopeText}中的「${ability.category}」卡` : scopeText;
      const effects: string[] = [];
      if (ability.scoreBonus) effects.push(`+${ability.scoreBonus} 分`);
      if (ability.mult) effects.push(`总分 +${formatPercent(ability.mult)}`);
      if (ability.timeFactor !== undefined && ability.timeFactor !== 1) {
        effects.push(formatTimeFactor(ability.timeFactor));
      }
      return `使${targetText}${effects.length ? effects.join('、') : '获得增益'}。`;
    }
    case 'anchor': {
      const posText = ability.position === 'first' ? '位于牌桌首位时' : '位于牌桌末位时';
      const effects: string[] = [];
      if (ability.timeFactor !== undefined && ability.timeFactor !== 1) {
        effects.push(`自身${formatTimeFactor(ability.timeFactor)}`);
      }
      if (ability.mult) effects.push(`本题总分 +${formatPercent(ability.mult)}`);
      if (ability.perLeftScore) effects.push(`左侧每张卡额外 +${ability.perLeftScore} 分`);
      if (ability.perLeftMult) effects.push(`左侧每张卡使总分 +${formatPercent(ability.perLeftMult)}`);
      return `${posText}${effects.length ? effects.join('，') : '触发锚点效果'}。`;
    }
    case 'synergy': {
      const targetName =
        ability.by === 'tag'
          ? ability.target
            ? `「${tagLabels[ability.target as CardTag] ?? ability.target}」`
            : '同标签'
          : ability.target
            ? `「${ability.target}」`
            : '同类别';
      const effects: string[] = [];
      if (ability.perCardScore) effects.push(`+${ability.perCardScore} 分`);
      if (ability.perCardMult) effects.push(`总分 +${formatPercent(ability.perCardMult)}`);
      return `牌桌上每有一张${targetName}卡，${effects.length ? effects.join('且') : '获得加成'}。`;
    }
    case 'rainbow': {
      const effects: string[] = [];
      if (ability.perCategoryScore) effects.push(`+${ability.perCategoryScore} 分`);
      if (ability.perCategoryMult) effects.push(`总分 +${formatPercent(ability.perCategoryMult)}`);
      return `牌桌上每包含一种不同算法类别，${effects.length ? effects.join('且') : '获得加成'}。`;
    }
    case 'mismatch-override': {
      const base = `类别不匹配时基础分按 ${formatPercent(ability.factor)} 计算`;
      const extra =
        ability.matchFactor !== undefined && ability.matchFactor !== 1
          ? `（匹配时按 ${formatPercent(ability.matchFactor)}）`
          : '';
      return `${base}${extra}。`;
    }
    case 'volatile':
      return `生效时基础分在 ${formatPercent(ability.minFactor)}～${formatPercent(ability.maxFactor)} 间随机波动。`;
    case 'recycle-to-hand':
      return ability.destination === 'hand'
        ? '题目结算或弃置后回到手牌。'
        : '题目结算或弃置后放回牌库顶。';
    case 'draw-on-active':
      return `生效时立即抽取 ${ability.count} 张牌。`;
    case 'speed-aura': {
      const parts: string[] = [];
      if (ability.nextReadDelta) {
        parts.push(
          ability.nextReadDelta < 0
            ? `下一次读题耗时 −${Math.abs(ability.nextReadDelta)} 分钟`
            : `下一次读题耗时 +${ability.nextReadDelta} 分钟`,
        );
      }
      if (ability.problemTimeFactor !== undefined && ability.problemTimeFactor !== 1) {
        parts.push(`本题后续卡牌${formatTimeFactor(ability.problemTimeFactor)}`);
      }
      return joinClauses(parts.length ? parts : ['提供速度光环']);
    }
    case 'retry-scaling': {
      const parts = [`本题每次未通过提交使总分 +${formatPercent(ability.perFailMult)}`];
      if (ability.waReductionPerFail) {
        parts.push(`WA 风险 −${formatPercent(ability.waReductionPerFail)}`);
      }
      return joinClauses(parts);
    }
  }
}

export function formatAbility(card: CardDefinition): string {
  if (card.ability) return formatAlgorithmAbility(card.ability);
  if (card.abilityText) return card.abilityText;
  if (card.effectText) return card.effectText;
  return '';
}

export function formatRiskBadges(risk?: RiskProfile): string[] {
  if (!risk) return [];
  const badges: string[] = [];
  if (risk.wa !== undefined) {
    if (risk.wa > 0) badges.push('易WA');
    else if (risk.wa < 0) badges.push('稳过');
  }
  if (risk.tle !== undefined) {
    if (risk.tle > 0) badges.push('易TLE');
    else if (risk.tle < 0) badges.push('低TLE');
  }
  if (risk.mle !== undefined) {
    if (risk.mle > 0) badges.push('易MLE');
    else if (risk.mle < 0) badges.push('省内存');
  }
  if (risk.re !== undefined) {
    if (risk.re > 0) badges.push('易RE');
    else if (risk.re < 0) badges.push('稳健');
  }
  return badges;
}
