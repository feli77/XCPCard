import { describe, expect, it } from 'vitest';
import { cards, events } from '../content/data';
import type { Category } from '../content/types';
import {
  buildRecommendedDeck,
  calculateTrainingPoints,
  CARD_PRICES,
  createTrainingOffers,
  purchaseOffer,
  RECYCLE_POINTS,
  recycleCard,
} from './economy';
import {
  advanceMatch,
  cardById,
  createProfile,
  nextSeason,
  openPack,
  rollCategoryPack,
  rollPack,
  settleMatch,
  standings,
  startMatch,
} from './engine';
import type { Standing } from './types';

const CATEGORIES: Category[] = ['基础算法', '图论', '数学', 'DP', '数据结构', '字符串', '计算几何'];

function seededRandom(seed = 42) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeStanding(rank: number, solved: number, player = true): Standing {
  return {
    id: player ? 'player' : `t-${rank}`,
    name: player ? '玩家' : `队伍${rank}`,
    player,
    solved,
    penalty: solved * 50,
    lastAc: solved > 0 ? 100 : 0,
    rank,
    problems: [],
  };
}

describe('训练点与加训经济', () => {
  it('每轮有一个通用包、两个不同类别包和五张不重复的紫以上卡牌', () => {
    const offers = createTrainingOffers(seededRandom());
    const packs = offers.filter(o => o.kind === 'pack');
    const singles = offers.filter(o => o.kind === 'card');
    expect(packs.map(o => o.price)).toEqual([100, 150, 150]);
    expect(packs[0].category).toBeUndefined();
    expect(new Set(packs.slice(1).map(o => o.category)).size).toBe(2);
    expect(singles).toHaveLength(5);
    expect(new Set(singles.map(o => o.cardId)).size).toBe(5);
    for (const offer of singles) {
      const card = cards.find(c => c.id === offer.cardId)!;
      expect(card.rarity).toBeGreaterThanOrEqual(4);
      expect(offer.price).toBe(CARD_PRICES[card.rarity]);
    }
  });

  it('单卡各档上架概率接近相等', () => {
    const rng = seededRandom();
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 2000; i++) {
      const first = createTrainingOffers(rng).find(o => o.kind === 'card')!;
      if (first.kind === 'card') counts[cards.find(c => c.id === first.cardId)!.rarity - 4]++;
    }
    expect(counts.every(count => count > 400 && count < 600)).toBe(true);
  });

  it('余额不足不扣款；兑换入包、入收藏，各商品只能购买一次', () => {
    let profile = createProfile();
    const pack = profile.trainingOffers[0];
    expect(purchaseOffer(profile, pack.id)).toBe(profile);
    profile = { ...profile, trainingPoints: 5000 };
    const bought = purchaseOffer(profile, pack.id);
    expect(bought.trainingPoints).toBe(4900);
    expect(bought.packs).toHaveLength(profile.packs.length + 1);
    expect(bought.packs.at(-1)?.eventId).toBe('training');
    expect(purchaseOffer(bought, pack.id)).toBe(bought);
    const single = bought.trainingOffers.find(o => o.kind === 'card')!;
    const updated = purchaseOffer(bought, single.id);
    if (single.kind === 'card') expect(updated.collection[single.cardId]).toBe(1);
    expect(purchaseOffer(updated, single.id)).toBe(updated);
  });

  it('兑换指定卡计入曾入藏并解锁收集成就，重复兑换不重复入藏发奖', () => {
    const geometry = cards.filter(card => card.categories.includes('计算几何')).slice(0, 5);
    const profile = createProfile();
    profile.trainingPoints = 500;
    profile.achievements.collected = geometry.slice(0, 4).map(card => card.id);
    profile.trainingOffers = [{ id: 'last-geometry', kind: 'card', cardId: geometry[4].id, price: 300, purchased: false }];
    const bought = purchaseOffer(profile, 'last-geometry');
    expect(bought.trainingPoints).toBe(200);
    expect(bought.collection[geometry[4].id]).toBe(1);
    expect(bought.achievements.collected).toContain(geometry[4].id);
    expect(bought.achievements.unlocked).toContain('geometry:1');
    expect(bought.packs.filter(pack => pack.eventId === 'achievement')).toHaveLength(1);
    expect(bought.deck).toEqual([]);
    expect(purchaseOffer(bought, 'last-geometry')).toBe(bought);
    expect(profile.achievements.unlocked).toEqual([]);
  });

  it('全部 7 个类别包与各保底档位均按规则正常抽取', () => {
    const rng = seededRandom();
    for (const category of CATEGORIES) {
      for (let i = 0; i < 60; i++) {
        const contents = rollCategoryPack(category, rng);
        expect(contents).toHaveLength(5);
        for (const id of contents) {
          const card = cardById[id];
          expect(card.type).toBe('algorithm');
          expect(card.categories).toContain(category);
        }
      }
    }

    for (const guarantee of [0, 2, 3, 4]) {
      for (let i = 0; i < 50; i++) {
        const pack = rollPack(guarantee, rng);
        expect(pack).toHaveLength(5);
        expect(pack.some(id => cardById[id].rarity >= guarantee)).toBe(true);
      }
    }

    const profile = { ...createProfile(), trainingPoints: 150, packs: [] };
    const offer = profile.trainingOffers[1];
    const bought = purchaseOffer(profile, offer.id);
    const opened = openPack(bought);
    expect(opened.cards.every(id => cardById[id].categories.includes(bought.packs[0].category!))).toBe(true);
  });

  it('每档回炉收益正确，优先闲置副本，必要时移出卡组，分解祖传模板触发成就', () => {
    for (let rarity = 0; rarity < 8; rarity++) {
      const card = cards.find(c => c.rarity === rarity && c.id !== 'template')!;
      const profile = { ...createProfile(), collection: { [card.id]: 2 }, deck: [card.id] };
      const first = recycleCard(profile, card.id);
      expect(first.trainingPoints).toBe(RECYCLE_POINTS[rarity]);
      expect(first.deck).toEqual([card.id]);
      const second = recycleCard(first, card.id);
      expect(second.trainingPoints).toBe(RECYCLE_POINTS[rarity] * 2);
      expect(second.deck).toEqual([]);
      expect(second.collection).toEqual({});
      expect(recycleCard(second, card.id)).toBe(second);
    }

    const tplProfile = { ...createProfile(), collection: { template: 1 } };
    const recycledTpl = recycleCard(tplProfile, 'template');
    expect(recycledTpl.achievements.unlocked).toContain('ancestor:1');
    expect(recycledTpl.trainingPoints).toBe(RECYCLE_POINTS[0] + 50);
  });

  it('calculateTrainingPoints：0 AC 仅获低保底 (20×倍率)，随解题数、排名、一血、赛级与进阶显著成长', () => {
    const school = events.find(e => e.id === 'school')!;
    const regional = events.find(e => e.id === 'regional')!;
    const wf = events.find(e => e.id === 'wf')!;
    const ranking10 = Array.from({ length: 10 }, (_, i) => makeStanding(i + 1, 10 - i, i === 9));

    // Bottom 50%, 0 AC, 0 FB
    expect(calculateTrainingPoints(school, makeStanding(8, 0), ranking10, 0, 0)).toBe(20);
    expect(calculateTrainingPoints(school, makeStanding(8, 0), ranking10, 0, 5)).toBe(30);

    // Rank tiers (all 0 AC, 0 FB to isolate rankBonus)
    expect(calculateTrainingPoints(school, makeStanding(1, 0), ranking10, 0, 0)).toBe(70); // <=10%: +50
    expect(calculateTrainingPoints(school, makeStanding(2, 0), ranking10, 0, 0)).toBe(60); // <=25%: +40
    expect(calculateTrainingPoints(school, makeStanding(5, 0), ranking10, 0, 0)).toBe(50); // <=50%: +30
    expect(calculateTrainingPoints(school, makeStanding(6, 0), ranking10, 0, 0)).toBe(20); // >50%: +0

    // Solved count + event tier scaling
    const sSchool = calculateTrainingPoints(school, makeStanding(6, 4), ranking10, 0, 0); // 20 + 4*15 = 80
    const sRegional = calculateTrainingPoints(regional, makeStanding(6, 4), ranking10, 0, 0); // 20 + 4*22 = 108
    const sWf = calculateTrainingPoints(wf, makeStanding(6, 4), ranking10, 0, 0); // 20 + 4*30 = 140
    expect(sSchool).toBe(80);
    expect(sRegional).toBe(108);
    expect(sWf).toBe(140);

    // First blood bonus capped at 3 * 15 = 45
    expect(calculateTrainingPoints(school, makeStanding(6, 2), ranking10, 2, 0)).toBe(20 + 30 + 30);
    expect(calculateTrainingPoints(school, makeStanding(6, 2), ranking10, 3, 0)).toBe(20 + 30 + 45);
    expect(calculateTrainingPoints(school, makeStanding(6, 2), ranking10, 5, 0)).toBe(20 + 30 + 45);

    // Ascension multiplier: Lv.10 = 2.0x
    expect(calculateTrainingPoints(wf, makeStanding(1, 8), ranking10, 3, 10)).toBe((20 + 8 * 30 + 50 + 45) * 2);
  });

  it('完赛按动态公式发放训练点并换货一次，换季保留余额和货品', () => {
    const profile = createProfile();
    const match = advanceMatch(startMatch(profile, 'school', 42), 300);
    const school = events.find(e => e.id === 'school')!;
    const ranking = standings(match, { respectFreeze: false });
    const player = ranking.find(r => r.player)!;
    const expectedPoints = calculateTrainingPoints(school, player, ranking, 0, 0);
    const settled = settleMatch(profile, match);
    expect(settled.profile.trainingPoints).toBe(expectedPoints);
    expect(settled.result.trainingPoints).toBe(expectedPoints);
    expect(settled.profile.trainingOffers).not.toEqual(profile.trainingOffers);
    expect(settleMatch(settled.profile, match).profile).toBe(settled.profile);
    const next = nextSeason({ ...settled.profile, seasonEnded: true });
    expect(next.trainingOffers).toEqual(settled.profile.trainingOffers);
    expect(next.trainingPoints).toBe(expectedPoints);
  });

  it('buildRecommendedDeck：严格遵守持有数量与 32 张上限，覆盖全部类别并合理携带技巧卡', () => {
    expect(buildRecommendedDeck({})).toEqual([]);

    // Small collection (< 24): takes all owned
    const smallCollection = { enumerate: 2, 'quick-sort': 1, bfs: 1, coffee: 1 };
    const smallDeck = buildRecommendedDeck(smallCollection);
    expect(smallDeck).toHaveLength(5);
    expect(smallDeck.filter(id => id === 'enumerate')).toHaveLength(2);

    // Rich collection (2 copies of every card)
    const fullCollection = Object.fromEntries(cards.map(c => [c.id, 2]));
    const recommended = buildRecommendedDeck(fullCollection);
    expect(recommended.length).toBeGreaterThanOrEqual(24);
    expect(recommended.length).toBeLessThanOrEqual(32);

    const counts: Record<string, number> = {};
    for (const id of recommended) {
      counts[id] = (counts[id] ?? 0) + 1;
      expect(counts[id]).toBeLessThanOrEqual(fullCollection[id]);
    }

    const techCount = recommended.filter(id => cardById[id].type === 'technique').length;
    expect(techCount).toBeGreaterThanOrEqual(4);
    expect(techCount).toBeLessThanOrEqual(6);

    const coveredCategories = new Set(recommended.flatMap(id => cardById[id].categories));
    for (const cat of CATEGORIES) {
      expect(coveredCategories.has(cat)).toBe(true);
    }

    // Heavy duplicates collection capped at 32
    const monoCollection = { enumerate: 40 };
    const monoDeck = buildRecommendedDeck(monoCollection);
    expect(monoDeck.length).toBeLessThanOrEqual(32);
    expect(monoDeck.every(id => id === 'enumerate')).toBe(true);
  });
});
