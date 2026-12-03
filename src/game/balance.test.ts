import { describe, expect, it } from 'vitest';
import { formatAbility, tagLabels } from '../content/abilities';
import { cards } from '../content/data';
import type { CardTag, Category } from '../content/types';
import { CATEGORY_PACK_PRICE, RECYCLE_POINTS } from './economy';
import {
  act,
  advanceJudging,
  advanceMatch,
  canSubmit,
  cardById,
  createProfile,
  fatigueLevel,
  rollCategoryPack,
  rollPack,
  startMatch,
} from './engine';
import type { Match } from './types';

const CATEGORIES: Category[] = ['基础算法', '图论', '数学', 'DP', '数据结构', '字符串', '计算几何'];
const VALID_TAGS = new Set<CardTag>(Object.keys(tagLabels) as CardTag[]);
const VALID_ABILITY_KINDS = new Set([
  'requires-left',
  'boost-right',
  'anchor',
  'synergy',
  'rainbow',
  'mismatch-override',
  'volatile',
  'recycle-to-hand',
  'draw-on-active',
  'speed-aura',
  'retry-scaling',
]);

function makeRng(seed = 123456789): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function simulateDeckMatch(deckIds: string[], seed = 42): Match {
  const profile = createProfile();
  profile.deck = [...deckIds];
  for (const id of deckIds) {
    profile.collection[id] = (profile.collection[id] ?? 0) + 1;
  }

  let match = startMatch(profile, 'regional', seed);
  match.opponents = [];

  for (let minute = 0; minute < 300 && match.status === 'playing'; minute++) {
    const cur = match.problems[match.currentProblem];
    if (cur.acTime !== null) {
      const nextIdx = match.problems.findIndex(p => p.acTime === null);
      if (nextIdx >= 0) match = act(match, { type: 'switch', problem: nextIdx });
    }

    const problem = match.problems[match.currentProblem];
    if (
      problem.acTime === null &&
      problem.readProgress >= problem.readTime &&
      !problem.judging &&
      problem.table.length < 3 &&
      match.hand.length > 0
    ) {
      const toPlay = match.hand.slice(0, Math.min(3 - problem.table.length, match.hand.length)).map(c => c.uid);
      if (toPlay.length > 0) match = act(match, { type: 'play', uids: toPlay });
    }

    if (canSubmit(match)) {
      match.problems[match.currentProblem].difficulty = -100000;
      match = act(match, { type: 'submit' });
    } else if (match.problems[match.currentProblem].waRevision === match.problems[match.currentProblem].revision) {
      if (match.problems[match.currentProblem].table.length > 0) {
        match = act(match, {
          type: 'discard-table',
          uids: [match.problems[match.currentProblem].table[0].uid],
        });
      }
    }

    match = advanceMatch(match, 1);
    match = advanceJudging(match, 5000);
  }

  return match;
}

describe('卡牌池与数值平衡不变量', () => {
  it('全部 165 张算法卡均具备非空有效标签、能力以及与 formatAbility 一致的 abilityText', () => {
    const algCards = cards.filter(c => c.type === 'algorithm');
    expect(algCards).toHaveLength(165);
    expect(new Set(algCards.map(c => c.id)).size).toBe(165);

    for (const card of algCards) {
      expect(card.tags?.length ?? 0).toBeGreaterThan(0);
      for (const tag of card.tags ?? []) {
        expect(VALID_TAGS.has(tag)).toBe(true);
      }
      expect(card.ability).toBeDefined();
      expect(VALID_ABILITY_KINDS.has(card.ability!.kind)).toBe(true);
      expect(card.abilityText).toBeTruthy();
      expect(card.abilityText).toBe(formatAbility(card));
    }
  });

  it('7 个算法类别在稀有度 0..7 的每一档均有可用卡牌（无低稀有度断层）', () => {
    for (const category of CATEGORIES) {
      for (let rarity = 0; rarity <= 7; rarity++) {
        const count = cards.filter(
          c => c.type === 'algorithm' && c.categories.includes(category) && c.rarity === rarity,
        ).length;
        expect(count, `类别 ${category} 稀有度 ${rarity} 不应为空`).toBeGreaterThan(0);
      }
    }
  });

  it('全部 15 张技巧卡均具备有效 effect 与非空 effectText', () => {
    const techCards = cards.filter(c => c.type === 'technique');
    expect(techCards).toHaveLength(15);
    expect(new Set(techCards.map(c => c.id)).size).toBe(15);

    for (const card of techCards) {
      expect(card.effect).toBeDefined();
      expect(card.effectText).toBeTruthy();
      expect(card.categories).toEqual([]);
    }
  });

  it('类别包经济不变量：7 个类别各抽 5000 包的平均分解收益严格低于 150 训练点', () => {
    const rng = makeRng(20260401);
    const sampleSize = 5000;

    for (const category of CATEGORIES) {
      let totalRecycle = 0;
      for (let i = 0; i < sampleSize; i++) {
        const pack = rollCategoryPack(category, rng);
        for (const id of pack) {
          totalRecycle += RECYCLE_POINTS[cardById[id].rarity];
        }
      }
      const avgRecycle = totalRecycle / sampleSize;
      expect(avgRecycle, `${category} 类别包平均回炉收益 ${avgRecycle.toFixed(2)} 必须严格低于 ${CATEGORY_PACK_PRICE}`).toBeLessThan(
        CATEGORY_PACK_PRICE,
      );
    }
  });

  it('保底分布检验：guarantee = 3 与 4 各抽 5000 包时，任意单张技巧卡在保底槽位占比均低于 8%', () => {
    const rng3 = makeRng(33333);
    const rng4 = makeRng(44444);
    const sampleSize = 5000;
    const techIds = cards.filter(c => c.type === 'technique').map(c => c.id);

    for (const [guarantee, rng] of [
      [3, rng3],
      [4, rng4],
    ] as const) {
      let triggeredCount = 0;
      const guaranteeSlotTechHits: Record<string, number> = Object.fromEntries(techIds.map(id => [id, 0]));
      const highRarityPackHits: Record<string, number> = Object.fromEntries(techIds.map(id => [id, 0]));

      for (let i = 0; i < sampleSize; i++) {
        const pack = rollPack(guarantee, rng);
        expect(pack.some(id => cardById[id].rarity >= guarantee)).toBe(true);

        const triggered = !pack.slice(0, 4).some(id => cardById[id].rarity >= guarantee);
        if (triggered) {
          triggeredCount++;
          const fifth = cardById[pack[4]];
          if (fifth.type === 'technique') {
            guaranteeSlotTechHits[fifth.id]++;
          }
        }

        const seenHighTech = new Set(
          pack.filter(id => cardById[id].type === 'technique' && cardById[id].rarity >= guarantee),
        );
        for (const id of seenHighTech) {
          highRarityPackHits[id]++;
        }
      }

      expect(triggeredCount).toBeGreaterThan(1000);
      for (const id of techIds) {
        expect(
          guaranteeSlotTechHits[id] / triggeredCount,
          `${id} 在 guarantee=${guarantee} 保底槽占比过高`,
        ).toBeLessThan(0.08);
        expect(
          highRarityPackHits[id] / sampleSize,
          `${id} 在 guarantee=${guarantee} 整包占比过高`,
        ).toBeLessThan(0.08);
      }
    }
  });

  it('疲劳平衡检验：8 张极简卡组在 300 分钟内触发多层洗牌疲劳，28 张标准卡组触发次数显著更少', () => {
    const minimalDeck = [
      'enumerate',
      'quick-sort',
      'two-pointers',
      'prefix-sum',
      'dot-cross-product',
      'naive-string-match',
      'palindrome-check',
      'fibonacci-dp',
    ];
    const standardDeck = [
      ...minimalDeck,
      'gcd',
      'sieve',
      'bfs',
      'dfs',
      'insertion-sort',
      'simulation',
      'sliding-window',
      'horner',
      'binary-search',
      'knapsack',
      'greedy',
      'difference',
      'union-find',
      'fast-power',
      'monotonic-stack',
      'merge-sort',
      'template',
      'coffee',
      'maimai',
      'stress-test',
    ];
    expect(minimalDeck).toHaveLength(8);
    expect(standardDeck).toHaveLength(28);

    const minimalResult = simulateDeckMatch(minimalDeck, 777);
    const standardResult = simulateDeckMatch(standardDeck, 777);

    expect(fatigueLevel(minimalResult)).toBeGreaterThanOrEqual(4);
    expect(fatigueLevel(standardResult)).toBeLessThan(fatigueLevel(minimalResult));
    expect(standardResult.reshuffleCount).toBeLessThan(minimalResult.reshuffleCount);
  });

  it('稀有度曲线不变量：算法卡 0..7 档平均分、效率(分/分钟)严格递增', () => {
    const avgScoreByRarity: number[] = [];
    const avgEfficiencyByRarity: number[] = [];
    for (let rarity = 0; rarity <= 7; rarity++) {
      const group = cards.filter(c => c.type === 'algorithm' && c.rarity === rarity);
      expect(group.length).toBeGreaterThan(0);
      avgScoreByRarity.push(group.reduce((sum, c) => sum + c.score, 0) / group.length);
      avgEfficiencyByRarity.push(group.reduce((sum, c) => sum + c.score / c.time, 0) / group.length);
    }
    for (let rarity = 1; rarity <= 7; rarity++) {
      expect(avgScoreByRarity[rarity], `稀有度 ${rarity} 平均分应高于 ${rarity - 1}`).toBeGreaterThan(
        avgScoreByRarity[rarity - 1],
      );
      expect(avgEfficiencyByRarity[rarity], `稀有度 ${rarity} 平均分/分钟效率应高于 ${rarity - 1}`).toBeGreaterThan(
        avgEfficiencyByRarity[rarity - 1],
      );
    }
  });
});
