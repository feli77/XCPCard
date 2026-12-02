import { evaluateAchievements } from './achievements';
import { addToCollection } from './collection';
import { cards } from '../content/data';
import { getAscensionConfig } from '../content/modifiers';
import type { CardDefinition, Category, EventDefinition } from '../content/types';
import type { Profile, Standing, TrainingOffer } from './types';

export const MATCH_POINTS = 100;
export const PACK_PRICE = 100;
export const CATEGORY_PACK_PRICE = 150;
export const CARD_PRICES = [0, 0, 0, 0, 300, 600, 1200, 2400];
export const RECYCLE_POINTS = [5, 10, 15, 25, 50, 100, 200, 400];

const categories: Category[] = ['基础算法', '图论', '数学', 'DP', '数据结构', '字符串', '计算几何'];
const cardById = Object.fromEntries(cards.map(card => [card.id, card]));

const EVENT_AC_POINTS: Record<string, number> = {
  school: 15,
  online: 18,
  provincial: 20,
  invitational: 20,
  regional: 22,
  ecf: 26,
  wf: 30,
};

export function calculateTrainingPoints(
  event: EventDefinition,
  player: Standing,
  ranking: Standing[],
  firstBloods: number,
  ascension: number,
): number {
  const base = 20;
  const perAc = EVENT_AC_POINTS[event.id] ?? 18;
  const percentile = player.rank / (ranking.length || 1);
  const rankBonus = percentile <= 0.1 ? 50 : percentile <= 0.25 ? 40 : percentile <= 0.5 ? 30 : 0;
  const fbBonus = Math.min(firstBloods, 3) * 15;
  return Math.round((base + player.solved * perAc + rankBonus + fbBonus) * getAscensionConfig(ascension).trainingPointsMult);
}

export function createTrainingOffers(random: () => number = Math.random): TrainingOffer[] {
  const offer = () => ({ id: crypto.randomUUID(), purchased: false });
  const offers: TrainingOffer[] = [{ ...offer(), kind: 'pack', price: PACK_PRICE }];
  const remainingCategories = [...categories];
  for (let i = 0; i < 2; i++) {
    const [category] = remainingCategories.splice(Math.floor(random() * remainingCategories.length), 1);
    offers.push({ ...offer(), kind: 'pack', category, price: CATEGORY_PACK_PRICE });
  }
  const remaining = cards.filter(card => card.rarity >= 4);
  for (let i = 0; i < 5; i++) {
    const tiers = [...new Set(remaining.map(card => card.rarity))];
    const rarity = tiers[Math.floor(random() * tiers.length)];
    const pool = remaining.filter(card => card.rarity === rarity);
    const card = pool[Math.floor(random() * pool.length)];
    remaining.splice(remaining.indexOf(card), 1);
    offers.push({ ...offer(), kind: 'card', cardId: card.id, price: CARD_PRICES[rarity] });
  }
  return offers;
}

export function purchaseOffer(profile: Profile, offerId: string): Profile {
  const offer = profile.trainingOffers.find(item => item.id === offerId);
  if (!offer || offer.purchased || profile.trainingPoints < offer.price) return profile;
  const updated = {
    ...profile,
    trainingPoints: profile.trainingPoints - offer.price,
    trainingOffers: profile.trainingOffers.map(item => (item.id === offerId ? { ...item, purchased: true } : item)),
  };
  if (offer.kind === 'pack') {
    return {
      ...updated,
      packs: [...profile.packs, { id: crypto.randomUUID(), eventId: 'training', guarantee: 0, category: offer.category }],
    };
  }
  return evaluateAchievements(addToCollection(updated, offer.cardId));
}

export function recycleCard(profile: Profile, cardId: string): Profile {
  const card = cardById[cardId];
  if (!card || !profile.collection[cardId]) return profile;
  const collection = { ...profile.collection };
  if (--collection[cardId] === 0) delete collection[cardId];
  const deck = [...profile.deck];
  if (deck.filter(id => id === cardId).length > (collection[cardId] ?? 0)) deck.splice(deck.indexOf(cardId), 1);
  const next = { ...profile, collection, deck, trainingPoints: profile.trainingPoints + RECYCLE_POINTS[card.rarity] };
  if (cardId !== 'template') return next;
  return evaluateAchievements({
    ...next,
    achievements: { ...next.achievements, progress: { ...next.achievements.progress, 'recycle-template': 1 } },
  }, false);
}

const TECH_PRIORITY: Record<string, number> = {
  'dual-coding': 100,
  coffee: 95,
  maimai: 90,
  'const-opt': 88,
  'fast-io': 85,
  'tutor-search': 84,
  blueprint: 82,
  'precise-debug': 80,
  'stress-test': 78,
  'memory-gc': 74,
  'read-notes': 72,
  template: 70,
  'follow-board': 68,
  dice: 65,
  refactor: 60,
};

function algorithmScore(card: CardDefinition): number {
  const efficiency = card.score / Math.max(1, card.time);
  const abilityBonus = card.ability
    ? card.ability.kind === 'boost-right' || card.ability.kind === 'synergy' || card.ability.kind === 'rainbow'
      ? 35
      : card.ability.kind === 'draw-on-active' || card.ability.kind === 'speed-aura' || card.ability.kind === 'recycle-to-hand'
        ? 30
        : 20
    : 0;
  const riskPenalty =
    ((card.risk?.wa ?? 0) + (card.risk?.tle ?? 0) + (card.risk?.mle ?? 0) + (card.risk?.re ?? 0)) * 80;
  return efficiency + card.rarity * 25 + abilityBonus - riskPenalty;
}

export function buildRecommendedDeck(collection: Record<string, number>): string[] {
  const owned = Object.entries(collection)
    .filter(([id, count]) => count > 0 && !!cardById[id])
    .map(([id, count]) => ({ card: cardById[id], count }));
  const totalCopies = owned.reduce((sum, item) => sum + item.count, 0);
  if (totalCopies === 0) return [];
  if (totalCopies < 24) {
    const all: string[] = [];
    for (const { card, count } of owned) {
      for (let i = 0; i < count && all.length < 32; i++) all.push(card.id);
    }
    return all;
  }

  const target = Math.min(28, totalCopies);
  const chosen: string[] = [];
  const usedCounts: Record<string, number> = {};
  const addCard = (cardId: string, maxCopies = 2): boolean => {
    const ownedCount = collection[cardId] ?? 0;
    const current = usedCounts[cardId] ?? 0;
    if (current >= ownedCount || current >= maxCopies || chosen.length >= 32) return false;
    usedCounts[cardId] = current + 1;
    chosen.push(cardId);
    return true;
  };

  // 1. Select up to 5-6 technique cards, preferring distinct strong utilities first.
  const maxTech = Math.min(6, Math.max(4, Math.floor(target * 0.22)));
  const techs = owned
    .filter(item => item.card.type === 'technique')
    .sort((a, b) => (TECH_PRIORITY[b.card.id] ?? b.card.rarity * 15) - (TECH_PRIORITY[a.card.id] ?? a.card.rarity * 15));
  let techChosen = 0;
  for (const item of techs) {
    if (techChosen >= maxTech) break;
    if (addCard(item.card.id, 1)) techChosen++;
  }
  for (const item of techs) {
    if (techChosen >= maxTech) break;
    if (addCard(item.card.id, 2)) techChosen++;
  }

  const algOwned = owned
    .filter(item => item.card.type === 'algorithm')
    .sort((a, b) => algorithmScore(b.card) - algorithmScore(a.card));

  // 2. Ensure category coverage across all 7 categories (aim for 2 cards per category).
  for (let round = 0; round < 2; round++) {
    for (const category of categories) {
      if (chosen.length >= target) break;
      const candidate = algOwned.find(
        item => item.card.categories.includes(category) && (usedCounts[item.card.id] ?? 0) < Math.min(2, item.count),
      );
      if (candidate) addCard(candidate.card.id, 2);
    }
  }

  // 3. Pair requires-left cards with matching tag/category enablers already or newly included.
  for (const item of algOwned) {
    if (chosen.length >= target) break;
    const ability = item.card.ability;
    if (ability?.kind !== 'requires-left') continue;
    const hasEnabler = chosen.some(id => {
      const c = cardById[id];
      return (
        (!ability.tag || c.tags?.includes(ability.tag)) &&
        (!ability.category || c.categories.includes(ability.category))
      );
    });
    if (hasEnabler) {
      addCard(item.card.id, 2);
    } else {
      const enabler = algOwned.find(
        cand =>
          cand.card.id !== item.card.id &&
          (usedCounts[cand.card.id] ?? 0) < Math.min(2, cand.count) &&
          (!ability.tag || cand.card.tags?.includes(ability.tag)) &&
          (!ability.category || cand.card.categories.includes(ability.category)),
      );
      if (enabler && chosen.length + 2 <= target) {
        addCard(enabler.card.id, 2);
        addCard(item.card.id, 2);
      }
    }
  }

  // 4. Fill remaining slots up to target with top algorithm cards (max 2 copies first, then relax if needed).
  for (const maxCopies of [2, 32]) {
    for (const item of algOwned) {
      while (chosen.length < target && addCard(item.card.id, maxCopies)) {
        // continue adding up to maxCopies
      }
      if (chosen.length >= target) break;
    }
    if (chosen.length >= Math.min(24, target)) break;
  }

  // 5. Fallback to any remaining owned cards if total < 24 due to heavy duplicates.
  if (chosen.length < Math.min(24, totalCopies)) {
    for (const item of owned) {
      while (chosen.length < target && addCard(item.card.id, item.count)) {
        // fill up
      }
    }
  }

  return chosen;
}
