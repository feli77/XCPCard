import { achievementDefinitions } from '../content/achievements';
import { cards, events, rarities } from '../content/data';
import { getAscensionConfig } from '../content/modifiers';
import type { AchievementCondition, AchievementLevel, AchievementReward } from '../content/types';
import { addToCollection } from './collection';
import { evaluateTable } from './scoring';
import type { AchievementState, AchievementUnlock, Attempt, Match, MatchResult, Profile, TableCard } from './types';

const cardById = Object.fromEntries(cards.map(card => [card.id, card]));

export const achievementKey = (achievementId: string, levelId: string) => `${achievementId}:${levelId}`;

export function createAchievementState(): AchievementState {
  return { collected: [], unlocked: [], unlockedAt: {}, rewarded: [], notifications: [], progress: {}, match: null, codingSwitches: 0 };
}

function conditionProgress(profile: Profile, condition: AchievementCondition): { progress: number; target: number } {
  const state = profile.achievements;
  switch (condition.kind) {
    case 'cards':
      return { progress: condition.cardIds.filter(id => state.collected.includes(id)).length, target: condition.cardIds.length };
    case 'category':
      return {
        progress: cards.filter(card => card.categories.includes(condition.category) && state.collected.includes(card.id)).length,
        target: condition.count,
      };
    case 'gold':
      return { progress: state.progress[`gold:${condition.eventId}`] ?? 0, target: 1 };
    case 'ascension':
      return { progress: state.progress['ascension'] ?? profile.maxAscensionUnlocked, target: condition.target };
    case 'match':
      return { progress: state.progress[condition.metric] ?? 0, target: condition.target };
  }
}

export function formatAchievementReward(reward: AchievementReward): string {
  switch (reward.kind) {
    case 'points':
      return `${reward.amount} 训练点`;
    case 'card':
      return `${cards.find(card => card.id === reward.cardId)!.name} ×${reward.count}`;
    case 'pack':
      return `${reward.guarantee ? `${rarities[reward.guarantee].name}保底包` : '普通包'} ×1`;
  }
}

export function grantAchievementReward(profile: Profile, reward: AchievementReward, achievementId: string, levelId: string): Profile {
  switch (reward.kind) {
    case 'points':
      return { ...profile, trainingPoints: profile.trainingPoints + reward.amount };
    case 'card':
      return addToCollection(profile, reward.cardId, reward.count);
    case 'pack':
      return {
        ...profile,
        packs: [...profile.packs, { id: `achievement:${achievementKey(achievementId, levelId)}`, eventId: 'achievement', achievementId, levelId, guarantee: reward.guarantee }],
      };
  }
}

export function evaluateAchievements(
  profile: Profile,
  includeCollection = true,
  unlockedAt: AchievementUnlock = {
    season: profile.season + (profile.seasonEnded ? 1 : 0),
    eventId: events.filter(event => event.kind === 'main')[profile.seasonEnded ? 0 : profile.mainIndex].id,
  },
): Profile {
  let next = profile;
  let changed: boolean;
  do {
    changed = false;
    for (const definition of achievementDefinitions) {
      for (const level of definition.levels) {
        const key = achievementKey(definition.id, level.id);
        if (next.achievements.rewarded.includes(key)) continue;
        if (!includeCollection && (level.condition.kind === 'cards' || level.condition.kind === 'category')) continue;
        const { progress, target } = conditionProgress(next, level.condition);
        if (progress < target) continue;
        const state = next.achievements;
        next = grantAchievementReward(
          {
            ...next,
            achievements: {
              ...state,
              unlockedAt: { ...state.unlockedAt, [key]: state.unlockedAt?.[key] ?? unlockedAt },
              unlocked: [...new Set([...state.unlocked, key])],
              rewarded: [...state.rewarded, key],
              notifications: [...new Set([...state.notifications, key])],
            },
          },
          level.reward,
          definition.id,
          level.id,
        );
        if (level.reward.kind === 'card') includeCollection = true;
        changed = true;
      }
    }
  } while (changed);
  return next;
}

export type AchievementView =
  | { id: string; hidden: true }
  | {
      id: string;
      hidden: false;
      title: string;
      levels: (AchievementLevel & {
        unlocked: boolean;
        unlockedAt: AchievementUnlock | undefined;
        progress: number;
        target: number;
        rewardText: string;
      })[];
    };

export function getAchievementView(profile: Profile): AchievementView[] {
  const order = (achievement: AchievementView) =>
    achievement.hidden ? 2 : achievement.levels.every(level => level.unlocked) ? 0 : 1;
  return achievementDefinitions
    .map<AchievementView>(definition => {
      if (definition.hidden && !definition.levels.some(level => profile.achievements.unlocked.includes(achievementKey(definition.id, level.id)))) {
        return { id: definition.id, hidden: true };
      }
      return {
        ...definition,
        hidden: false,
        levels: definition.levels.map(level => ({
          ...level,
          unlockedAt: profile.achievements.unlockedAt?.[achievementKey(definition.id, level.id)],
          ...conditionProgress(profile, level.condition),
          unlocked: profile.achievements.unlocked.includes(achievementKey(definition.id, level.id)),
          rewardText: formatAchievementReward(level.reward),
        })),
      };
    })
    .sort((a, b) => order(a) - order(b));
}

export function acknowledgeAchievementNotifications(profile: Profile, ids: string[]): Profile {
  return {
    ...profile,
    achievements: {
      ...profile.achievements,
      notifications: profile.achievements.notifications.filter(id => !ids.includes(id)),
    },
  };
}

function matchFatigueLevel(match: Match): number {
  const event = events.find(item => item.id === match.eventId);
  const asc = getAscensionConfig(match.ascension);
  const free = asc.freeReshufflesOverride ?? event?.freeReshuffles ?? 1;
  return Math.max(0, match.reshuffleCount - free);
}

function evaluateAttemptTable(match: Match, problemIndex: number, attempt: Attempt, priorAttempts: Attempt[]) {
  const problem = match.problems[problemIndex];
  if (problem.table.length > 0) return evaluateTable(match, problemIndex);
  const syntheticTable: TableCard[] = (attempt.cards ?? []).map((cardId, idx) => ({
    uid: `attempt-${idx}`,
    cardId,
    progress: 0,
    duration: cardById[cardId]?.time ?? 0,
    active: true,
  }));
  const syntheticMatch: Match = {
    ...match,
    problems: match.problems.map((p, idx) => (idx === problemIndex ? { ...p, table: syntheticTable, attempts: priorAttempts } : p)),
  };
  return evaluateTable(syntheticMatch, problemIndex);
}

export function processMatchAchievements(
  profile: Profile,
  match: Match,
  result?: MatchResult,
  options?: { codingSwitched?: boolean },
): Profile {
  const state = profile.achievements;
  const sameMatch = state.match?.id === match.id;
  const previous = sameMatch ? state.match!.attempts : {};
  const matchSwitches = (match as Match & { codingSwitches?: number }).codingSwitches ?? 0;
  const baseSwitches = state.match && !sameMatch ? 0 : (state.codingSwitches ?? 0);
  const codingSwitches = Math.max(baseSwitches, matchSwitches) + (options?.codingSwitched ? 1 : 0);

  const readAll = match.problems.length > 0 && match.problems.every(problem => problem.readProgress >= problem.readTime);
  const dualBuff = !!(
    match.globalEffects.coffee &&
    match.globalEffects.coffee.expiresAt > match.time &&
    match.globalEffects.draw &&
    match.globalEffects.draw.expiresAt > match.time
  );

  const switchesChanged = codingSwitches !== (state.codingSwitches ?? 0) || !sameMatch;
  if (
    !result &&
    !switchesChanged &&
    !(readAll && !state.progress['read-all']) &&
    !(dualBuff && !state.progress['dual-buff']) &&
    match.problems.every(problem => (previous[problem.id] ?? 0) === problem.attempts.length)
  ) {
    return profile;
  }

  const progress = { ...state.progress };
  const record = (key: string, value = 1) => {
    progress[key] = Math.max(progress[key] ?? 0, value);
  };
  if (readAll) record('read-all');
  if (dualBuff) record('dual-buff');

  const fatigue = matchFatigueLevel(match);
  const asc = getAscensionConfig(match.ascension);
  const tlFactor = asc.tleBudgetFactor * (match.modifiers.includes('tight-tl') ? 0.85 : 1);

  match.problems.forEach((problem, problemIndex) => {
    for (let i = previous[problem.id] ?? 0; i < problem.attempts.length; i++) {
      const attempt = problem.attempts[i];
      const played = (attempt.cards ?? []).map(id => cardById[id]).filter(Boolean);
      if (attempt.result !== 'AC') {
        if (attempt.score >= problem.difficulty) record('over-score-wa');
        if (attempt.cards?.includes('aho-corasick')) record('ac-automaton-wa');
        continue;
      }
      const failures = problem.attempts.slice(0, i).filter(item => item.result !== 'AC');
      record('retries', failures.length);
      if (i === 0) record('first-try');
      if (attempt.time >= 295 && attempt.time < 300) record('late-ac');
      if (attempt.score < problem.difficulty) record('under-score');
      if (['WA', 'TLE', 'MLE', 'RE'].every(verdict => failures.some(item => item.verdict === verdict))) record('all-verdicts');
      if (played.length) {
        const algorithms = played.filter(card => card.type === 'algorithm');
        if (!algorithms.length) record('no-algorithm-ac');
        else if (algorithms.every(card => !card.categories.some(category => problem.categories.includes(category)))) record('mismatch-ac');
      }

      const evaluation = evaluateAttemptTable(match, problemIndex, attempt, problem.attempts.slice(0, i));
      if (evaluation.synergyNotes.length >= 3) record('poly-synergy');

      const tableCards = played.length ? played : problem.table.map(c => cardById[c.cardId]).filter(Boolean);
      const budget = (16 + (problem.difficulty - 800) / 135) * tlFactor;
      const rawCardTime = tableCards.reduce((sum, c) => sum + c.time, 0);
      const hasConstOpt = tableCards.some(c => c.effect?.kind === 'const-opt');
      const hasNegTleRisk = tableCards.some(c => (c.risk?.tle ?? 0) < 0);
      if (hasConstOpt || (rawCardTime > budget && hasNegTleRisk)) {
        record('const-opt-ac');
      }

      if (problem.difficulty >= 2000 && fatigue >= 3) {
        record('high-fatigue-ac');
      }
    }
  });

  if (result && !match.problems.some(problem => problem.judging) && !profile.history.some(item => item.matchId === match.id)) {
    const solved = match.problems.filter(problem => problem.acTime !== null);
    if (solved.length && Math.min(...solved.map(problem => problem.acTime!)) >= 240) record('late-start');
    if (!solved.length && match.problems.some(problem => problem.attempts.length)) record('zero-ac');
    if (solved.length >= 3 && solved.every(problem => problem.attempts.length === 1 && problem.attempts[0].result === 'AC')) record('clean-sweep');
    if (solved.length >= 5 && codingSwitches >= 3) record('coding-switches', codingSwitches);
    if (
      match.freezeTime !== null &&
      solved.some(problem => problem.acTime! >= match.freezeTime!) &&
      (result.medal !== null || result.promoted)
    ) {
      record('frozen-comeback');
    }
    if (result.medal === 'gold') {
      const gold = achievementDefinitions.find(item => item.id === 'gold')!;
      if (gold.levels.some(level => level.id === result.eventId)) record(`gold:${result.eventId}`);
    }
    if (match.eventId === 'wf' && result.medal !== null) {
      record('ascension', match.ascension);
      record('ascension-clear', match.ascension);
    }
  }

  return evaluateAchievements(
    {
      ...profile,
      achievements: {
        ...state,
        progress,
        codingSwitches,
        match: { id: match.id, attempts: Object.fromEntries(match.problems.map(problem => [problem.id, problem.attempts.length])) },
      },
    },
    false,
    { season: result?.season ?? profile.season, eventId: match.eventId },
  );
}
