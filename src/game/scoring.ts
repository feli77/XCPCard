import { cards } from '../content/data';
import { getAscensionConfig } from '../content/modifiers';
import type { AlgorithmAbility, CardDefinition, Category } from '../content/types';
import type { Match, TableCard, Verdict } from './types';

export interface SynergyLink {
  fromUid: string;
  toUid: string;
  label: string;
  kind: 'boost' | 'requires' | 'blueprint' | 'synergy';
}

export interface TableEvaluation {
  baseScore: number;
  comboMult: number;
  techMult: number;
  totalScore: number;
  cardOutputs: Record<string, { score: number; triggered: string[] }>;
  synergyNotes: string[];
  synergyLinks: SynergyLink[];
  effectiveTime: number;
  risks: {
    wa: number;
    tle: number;
    mle: number;
    re: number;
    acceptChance: number;
  };
  revealedChance: boolean;
  signature: string;
}

export interface SubmissionResolution {
  verdict: Verdict;
  accepted: boolean;
  text: string;
  evaluation: TableEvaluation;
}

const cardById: Record<string, CardDefinition> = Object.fromEntries(cards.map(card => [card.id, card]));

interface PendingBoost {
  scope: 'next' | 'all-right';
  category?: Category;
  scoreBonus: number;
  mult: number;
  sourceName: string;
  sourceUid: string;
}

interface ActiveAlgSnapshot {
  instance: TableCard;
  def: CardDefinition;
  index: number;
}

function cleanFloat(value: number): number {
  return Math.round(value * 1e9) / 1e9;
}

function clampRisk(value: number): number {
  return Math.max(0, Math.min(0.95, cleanFloat(value)));
}

function formatMultDelta(mult: number): string {
  return `+${Math.round(mult * 100)}%`;
}

function resolveCardBase(
  instance: TableCard,
  def: CardDefinition,
  problemCategories: Category[],
  match: Match,
  triggered: string[],
): number {
  let factor = def.categories.some(cat => problemCategories.includes(cat)) ? 1 : 0.5;
  if (def.ability?.kind === 'mismatch-override') {
    const matched = def.categories.some(cat => problemCategories.includes(cat));
    factor = matched ? (def.ability.matchFactor ?? 1) : def.ability.factor;
    if (!matched || (def.ability.matchFactor !== undefined && def.ability.matchFactor !== 1)) {
      triggered.push(`兼容 ×${factor.toFixed(2).replace(/\.?0+$/, '')}`);
    }
  }
  let score = def.score * factor;
  if (match.modifiers?.includes('theme-focus') && match.themeCategory && def.categories.includes(match.themeCategory)) {
    score *= 1.12;
    triggered.push(`主题(${match.themeCategory}) +12%`);
  }
  if (def.ability?.kind === 'volatile') {
    const roll = instance.roll ?? (def.ability.minFactor + def.ability.maxFactor) / 2;
    score *= roll;
    triggered.push(`波动 ×${roll.toFixed(2)}`);
  }
  return cleanFloat(score);
}

export function evaluateTable(
  match: Match,
  problemIndex = match.currentProblem,
  cardLookup: Record<string, CardDefinition> = cardById,
): TableEvaluation {
  const problem = match.problems[problemIndex];
  const cardOutputs: Record<string, { score: number; triggered: string[] }> = {};
  if (!problem) {
    return {
      baseScore: 0,
      comboMult: 1,
      techMult: 1,
      totalScore: 0,
      cardOutputs,
      synergyNotes: [],
      synergyLinks: [],
      effectiveTime: 0,
      risks: { wa: 0, tle: 0, mle: 0, re: 0, acceptChance: 0 },
      revealedChance: false,
      signature: 'empty',
    };
  }

  for (const card of problem.table) {
    cardOutputs[card.uid] = { score: 0, triggered: [] };
  }

  let effectiveTime = 0;
  let sumRiskRe = 0;
  let sumRiskMle = 0;
  let sumRiskTle = 0;
  let sumRiskWa = 0;
  let nonOverrideMismatchCount = 0;

  let hasPreciseDebug = false;
  let hasMemoryGc = false;
  let hasConstOpt = false;
  let hasStressTest = false;
  let stressTestWaFactor = 1;

  const activeAlgCards: ActiveAlgSnapshot[] = [];
  const distinctCategories = new Set<Category>();

  for (let i = 0; i < problem.table.length; i++) {
    const instance = problem.table[i];
    const def = cardLookup[instance.cardId];
    if (!def) continue;

    effectiveTime += instance.duration ?? def.time;

    if (def.risk) {
      sumRiskRe += def.risk.re ?? 0;
      sumRiskMle += def.risk.mle ?? 0;
      sumRiskTle += def.risk.tle ?? 0;
      sumRiskWa += def.risk.wa ?? 0;
    }

    if (def.type === 'algorithm') {
      const matchesProblem = def.categories.some(cat => problem.categories.includes(cat));
      if (!matchesProblem && def.ability?.kind !== 'mismatch-override') {
        nonOverrideMismatchCount++;
      }
      if (instance.active) {
        activeAlgCards.push({ instance, def, index: i });
        for (const cat of def.categories) distinctCategories.add(cat);
      }
    } else if (instance.active && def.effect) {
      if (def.effect.kind === 'precise-debug') hasPreciseDebug = true;
      else if (def.effect.kind === 'memory-gc') hasMemoryGc = true;
      else if (def.effect.kind === 'const-opt') hasConstOpt = true;
      else if (def.effect.kind === 'stress-test') {
        hasStressTest = true;
        stressTestWaFactor *= def.effect.waFactor;
      }
    }
  }

  let baseScore = 0;
  let comboMult = 1;
  let techMult = 1;
  let retryScalingWaReduction = 0;
  const synergyNotes: string[] = [];
  const synergyLinks: SynergyLink[] = [];
  const pendingBoosts: PendingBoost[] = [];
  const fails = problem.attempts.filter(attempt => attempt.result !== 'AC').length;

  let lastActiveAlg: ActiveAlgSnapshot | null = null;

  const applyAbility = (
    ability: AlgorithmAbility,
    cardMeta: { categories: Category[]; tags?: string[]; name: string },
    index: number,
    uid: string,
  ): number => {
    const out = cardOutputs[uid];
    let bonusScore = 0;

    switch (ability.kind) {
      case 'requires-left': {
        let matchedLeft: TableCard | undefined;
        for (let j = index - 1; j >= 0; j--) {
          const left = problem.table[j];
          if (!left.active) continue;
          const leftDef = cardLookup[left.cardId];
          if (!leftDef || leftDef.type !== 'algorithm') continue;
          const matches =
            (ability.tag && leftDef.tags?.includes(ability.tag)) ||
            (ability.category && leftDef.categories.includes(ability.category)) ||
            (!ability.tag && !ability.category);
          if (matches) {
            matchedLeft = left;
            break;
          }
        }
        if (matchedLeft) {
          if (ability.scoreBonus) bonusScore += ability.scoreBonus;
          if (ability.mult) comboMult += ability.mult;
          const parts: string[] = [];
          if (ability.scoreBonus) parts.push(`+${ability.scoreBonus}`);
          if (ability.mult) parts.push(formatMultDelta(ability.mult));
          const label = `前置协同${parts.length ? ` ${parts.join(' ')}` : ''}`;
          out.triggered.push(label);
          synergyNotes.push(`${cardMeta.name}：${label}`);
          synergyLinks.push({
            fromUid: matchedLeft.uid,
            toUid: uid,
            label: '前置',
            kind: 'requires',
          });
        }
        break;
      }
      case 'boost-right': {
        pendingBoosts.push({
          scope: ability.scope,
          category: ability.category,
          scoreBonus: ability.scoreBonus ?? 0,
          mult: ability.mult ?? 0,
          sourceName: cardMeta.name,
          sourceUid: uid,
        });
        break;
      }
      case 'anchor': {
        const ok = ability.position === 'first' ? index === 0 : index === problem.table.length - 1;
        if (ok) {
          const leftCount = problem.table.slice(0, index).filter(item => item.active).length;
          const multGain = (ability.mult ?? 0) + (ability.perLeftMult ?? 0) * leftCount;
          const scoreGain = (ability.perLeftScore ?? 0) * leftCount;
          if (scoreGain) bonusScore += scoreGain;
          if (multGain) comboMult += multGain;
          const posLabel = ability.position === 'first' ? '首位锚定' : '末位锚定';
          const parts: string[] = [];
          if (scoreGain) parts.push(`+${scoreGain}`);
          if (multGain) parts.push(formatMultDelta(multGain));
          const label = `${posLabel}${parts.length ? ` ${parts.join(' ')}` : ''}`;
          out.triggered.push(label);
          synergyNotes.push(`${cardMeta.name}：${label}`);
        }
        break;
      }
      case 'synergy': {
        const target =
          ability.target ??
          (ability.by === 'tag' ? cardMeta.tags?.[0] : cardMeta.categories[0]);
        if (target) {
          const matching = activeAlgCards.filter(item =>
            ability.by === 'tag'
              ? item.def.tags?.includes(target as never)
              : item.def.categories.includes(target as Category),
          );
          const count = matching.length;
          if (count > 0) {
            const scoreGain = (ability.perCardScore ?? 0) * count;
            const multGain = (ability.perCardMult ?? 0) * count;
            if (scoreGain) bonusScore += scoreGain;
            if (multGain) comboMult += multGain;
            const parts: string[] = [];
            if (scoreGain) parts.push(`+${scoreGain}`);
            if (multGain) parts.push(formatMultDelta(multGain));
            const label = `共鸣×${count}${parts.length ? ` ${parts.join(' ')}` : ''}`;
            out.triggered.push(label);
            synergyNotes.push(`${cardMeta.name}：${label}`);

            const partners = matching.filter(item => item.instance.uid !== uid);
            if (partners.length > 0) {
              const partner = partners.reduce((best, item) =>
                Math.abs(item.index - index) < Math.abs(best.index - index) ? item : best,
              );
              synergyLinks.push({
                fromUid: partner.instance.uid,
                toUid: uid,
                label: '共鸣',
                kind: 'synergy',
              });
            }
          }
        }
        break;
      }
      case 'rainbow': {
        const count = distinctCategories.size;
        if (count > 0) {
          const scoreGain = (ability.perCategoryScore ?? 0) * count;
          const multGain = (ability.perCategoryMult ?? 0) * count;
          if (scoreGain) bonusScore += scoreGain;
          if (multGain) comboMult += multGain;
          const parts: string[] = [];
          if (scoreGain) parts.push(`+${scoreGain}`);
          if (multGain) parts.push(formatMultDelta(multGain));
          const label = `多维×${count}${parts.length ? ` ${parts.join(' ')}` : ''}`;
          out.triggered.push(label);
          synergyNotes.push(`${cardMeta.name}：${label}`);
        }
        break;
      }
      case 'retry-scaling': {
        if (fails > 0) {
          const multGain = fails * ability.perFailMult;
          comboMult += multGain;
          retryScalingWaReduction += fails * (ability.waReductionPerFail ?? 0);
          const label = `越战越勇(${fails}) ${formatMultDelta(multGain)}`;
          out.triggered.push(label);
          synergyNotes.push(`${cardMeta.name}：${label}`);
        }
        break;
      }
      case 'mismatch-override':
      case 'volatile':
      case 'recycle-to-hand':
      case 'draw-on-active':
      case 'speed-aura':
        break;
    }

    return bonusScore;
  };

  for (let i = 0; i < problem.table.length; i++) {
    const instance = problem.table[i];
    if (!instance.active) continue;
    const def = cardLookup[instance.cardId];
    if (!def) continue;

    const out = cardOutputs[instance.uid];

    if (def.type === 'algorithm') {
      let cardScore = resolveCardBase(instance, def, problem.categories, match, out.triggered);

      for (let b = pendingBoosts.length - 1; b >= 0; b--) {
        const boost = pendingBoosts[b];
        const categoryMatch = !boost.category || def.categories.includes(boost.category);
        if (categoryMatch) {
          if (boost.scoreBonus) cardScore += boost.scoreBonus;
          if (boost.mult) comboMult += boost.mult;
          const parts: string[] = [];
          if (boost.scoreBonus) parts.push(`+${boost.scoreBonus}`);
          if (boost.mult) parts.push(formatMultDelta(boost.mult));
          if (parts.length) {
            const label = `增益(${boost.sourceName}) ${parts.join(' ')}`;
            out.triggered.push(label);
            synergyNotes.push(`${def.name}：${label}`);
          }
          synergyLinks.push({
            fromUid: boost.sourceUid,
            toUid: instance.uid,
            label: '赋能',
            kind: 'boost',
          });
        }
        if (boost.scope === 'next') {
          pendingBoosts.splice(b, 1);
        }
      }

      if (def.ability) {
        cardScore += applyAbility(def.ability, def, i, instance.uid);
      }

      cardScore = cleanFloat(cardScore);
      out.score = cardScore;
      baseScore += cardScore;
      lastActiveAlg = { instance, def, index: i };
      continue;
    }

    // Technique card
    let cardScore = def.score ?? 0;
    const effect = def.effect;
    if (effect) {
      switch (effect.kind) {
        case 'blueprint': {
          if (lastActiveAlg) {
            const copiedDef = lastActiveAlg.def;
            out.triggered.push(`复刻 ${copiedDef.name}`);
            synergyNotes.push(`${def.name}：复刻 ${copiedDef.name}`);
            synergyLinks.push({
              fromUid: lastActiveAlg.instance.uid,
              toUid: instance.uid,
              label: '灵感复制',
              kind: 'blueprint',
            });
            cardScore += resolveCardBase(instance, copiedDef, problem.categories, match, out.triggered);
            if (copiedDef.ability) {
              cardScore += applyAbility(copiedDef.ability, copiedDef, i, instance.uid);
            }
          }
          break;
        }
        case 'multiplier': {
          techMult += effect.amount;
          out.triggered.push(`总分 ${formatMultDelta(effect.amount)}`);
          break;
        }
        case 'dice': {
          const rolled = instance.dice ?? 0;
          cardScore += rolled;
          out.triggered.push(`点数 +${rolled}`);
          if (rolled > 0 && rolled === 6 * effect.unit) {
            techMult += effect.sixBonusMult;
            out.triggered.push(`满点 ${formatMultDelta(effect.sixBonusMult)}`);
          }
          break;
        }
        case 'follow-board': {
          const visibleSolved = match.opponents.filter(opp => {
            const acTime = opp.results[problemIndex]?.acTime ?? null;
            return acTime !== null && (match.freezeTime === null || acTime < match.freezeTime);
          }).length;
          if (visibleSolved >= effect.minSolved) {
            const bonus = Math.round(problem.difficulty * effect.difficultyRatio);
            cardScore += bonus;
            out.triggered.push(`跟榜 +${bonus}`);
            synergyNotes.push(`${def.name}：跟榜 +${bonus}`);
          }
          break;
        }
        case 'precise-debug': {
          out.triggered.push('排雷归零');
          if (fails > 0) {
            cardScore += effect.retryScoreBonus;
            out.triggered.push(`纠错 +${effect.retryScoreBonus}`);
          }
          break;
        }
        case 'stress-test': {
          out.triggered.push(`对拍 WA×${effect.waFactor}`);
          break;
        }
        case 'memory-gc': {
          out.triggered.push('MLE 清零');
          break;
        }
        case 'const-opt': {
          out.triggered.push('TLE 清零');
          break;
        }
        default:
          break;
      }
    }

    cardScore = cleanFloat(cardScore);
    out.score = cardScore;
    baseScore += cardScore;
  }

  // Topic combo
  const matchingActiveAlgs = activeAlgCards.filter(item =>
    item.def.categories.some(cat => problem.categories.includes(cat)),
  ).length;
  const topicBonus =
    matchingActiveAlgs >= 4 ? 0.35 : matchingActiveAlgs >= 3 ? 0.22 : matchingActiveAlgs >= 2 ? 0.1 : 0;
  if (topicBonus > 0) {
    comboMult += topicBonus;
    synergyNotes.push(`专题连击 ×${(1 + topicBonus).toFixed(2)}`);
  }

  baseScore = cleanFloat(baseScore);
  comboMult = cleanFloat(comboMult);
  techMult = cleanFloat(techMult);
  const totalScore = Math.floor(cleanFloat(baseScore * comboMult * techMult));

  // Four-dimensional risks
  const ascConfig = getAscensionConfig(match.ascension ?? 0);
  const modifiers = match.modifiers ?? [];

  const re = hasPreciseDebug ? 0 : clampRisk(0.03 * nonOverrideMismatchCount + sumRiskRe);

  const rawMle =
    (problem.table.length >= 5 ? 0.06 : 0) +
    ascConfig.mleRiskDelta +
    (modifiers.includes('tight-ml') ? 0.08 : 0) +
    sumRiskMle;
  const mle = hasMemoryGc ? 0 : clampRisk(rawMle);

  const budget =
    (16 + (problem.difficulty - 800) / 135) *
    ascConfig.tleBudgetFactor *
    (modifiers.includes('tight-tl') ? 0.85 : 1);
  const rawTle =
    Math.max(0, effectiveTime - budget) * 0.035 +
    (modifiers.includes('tight-tl') ? 0.05 : 0) +
    sumRiskTle;
  const tle = hasConstOpt ? 0 : clampRisk(rawTle);

  const logit82 = Math.log(82 / 18);
  const logit96 = Math.log(96 / 4);
  const baseAccept =
    1 / (1 + Math.exp(-(logit82 + ((totalScore - problem.difficulty) * (logit96 - logit82)) / 400)));
  const cap = hasPreciseDebug ? 1.0 : 0.985;
  let rawWa =
    Math.max(0, 1 - Math.min(cap, baseAccept)) +
    sumRiskWa -
    Math.min(0.18, (problem.debugStacks ?? 0) * 0.06) -
    retryScalingWaReduction;
  if (hasStressTest) rawWa *= stressTestWaFactor;
  if (hasPreciseDebug) rawWa = 0;
  const wa = clampRisk(rawWa);

  const acceptChance = cleanFloat((1 - re) * (1 - mle) * (1 - tle) * (1 - wa));
  const revealedChance = hasStressTest;

  const tableSig = problem.table
    .map(
      card =>
        `${card.uid}:${card.cardId}:${card.active ? 1 : 0}:${card.dice ?? ''}:${card.roll !== undefined ? card.roll.toFixed(6) : ''}`,
    )
    .join(',');
  const signature = `${problem.id}|r${problem.revision}|o${problem.tableOrderVersion}|d${problem.debugStacks ?? 0}|a${problem.attempts.length}|s${totalScore}|[${tableSig}]`;

  return {
    baseScore,
    comboMult,
    techMult,
    totalScore,
    cardOutputs,
    synergyNotes,
    synergyLinks,
    effectiveTime: cleanFloat(effectiveTime),
    risks: { wa, tle, mle, re, acceptChance },
    revealedChance,
    signature,
  };
}

function nextRandom(rng: { randomState: number }): number {
  rng.randomState = (Math.imul(rng.randomState, 1664525) + 1013904223) >>> 0;
  return rng.randomState / 4294967296;
}

export function resolveSubmission(
  match: Match,
  problemIndex: number,
  rng: { randomState: number },
  cardLookup: Record<string, CardDefinition> = cardById,
): SubmissionResolution {
  const evaluation = evaluateTable(match, problemIndex, cardLookup);
  const problem = match.problems[problemIndex];
  if (!problem) {
    return { verdict: 'WA', accepted: false, text: '样例：我尽力了。', evaluation };
  }

  if (nextRandom(rng) < evaluation.risks.re) {
    return {
      verdict: 'RE',
      accepted: false,
      text: '程序先退场了（RE）：存在跨题型强套或越界风险，可调整配卡或使用「精准 Debug」。',
      evaluation,
    };
  }
  if (nextRandom(rng) < evaluation.risks.mle) {
    return {
      verdict: 'MLE',
      accepted: false,
      text: '思路装得下，内存装不下（MLE）：牌桌过长或空间占用过高，试试精简卡组或「空间回收」。',
      evaluation,
    };
  }
  if (nextRandom(rng) < evaluation.risks.tle) {
    return {
      verdict: 'TLE',
      accepted: false,
      text: '思路没问题，就是等不到结果（TLE）：总耗时超出预算，可换低耗时卡或「卡常优化」。',
      evaluation,
    };
  }
  if (nextRandom(rng) < evaluation.risks.wa) {
    const text =
      evaluation.totalScore < problem.difficulty
        ? `样例：我尽力了（WA）：当前总分 ${evaluation.totalScore} 低于题目难度 ${problem.difficulty}，可叠加联动或调试后再交。`
        : '样例：我尽力了（WA）：核心分已达标，注意边界细节或先用「暴力对拍」排雷。';
    return {
      verdict: 'WA',
      accepted: false,
      text,
      evaluation,
    };
  }

  return {
    verdict: 'AC',
    accepted: true,
    text: '过了，别碰它。',
    evaluation,
  };
}
