import { createAchievementState, evaluateAchievements, processMatchAchievements } from './achievements';
import { addToCollection } from './collection';
import { calculateTrainingPoints, createTrainingOffers } from './economy';
import { cards, events, problemNames, rarityWeights, teamNames } from '../content/data';
import { contestModifiers, getAscensionConfig } from '../content/modifiers';
import type { CardDefinition, Category, ContestModifierId } from '../content/types';
import { contestAwards } from './honors';
import { evaluateTable, resolveSubmission } from './scoring';
import { FIRST_SEASON_YEAR } from './season';
import type { Action, CardInstance, Match, MatchResult, Opponent, Pack, Profile, Standing, TableCard } from './types';

export const MATCH_DURATION = 300;
export const HAND_LIMIT = 8;
export const BASE_TABLE_LIMIT = 5;
export const TABLE_LIMIT = BASE_TABLE_LIMIT;
export const DECK_SIZE = 32;

export const cardById = Object.fromEntries(cards.map(card => [card.id, card]));
const categories: Category[] = ['基础算法', '图论', '数学', 'DP', '数据结构', '字符串', '计算几何'];
const mainEvents = events.filter(event => event.kind === 'main');
const allModifierIds = Object.keys(contestModifiers) as ContestModifierId[];

function random(state: { randomState: number }): number {
  state.randomState = (Math.imul(state.randomState, 1664525) + 1013904223) >>> 0;
  return state.randomState / 4294967296;
}

function shuffle<T>(list: T[], state: { randomState: number }): T[] {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random(state) * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

const seed = () => Math.floor(Math.random() * 4294967296);
const uniqueId = () => crypto.randomUUID();

function readingTime(difficulty: number, rng: { randomState: number }): number {
  const chance = 0.25 + (0.5 * (difficulty - 800)) / (3500 - 800);
  let minutes = 2;
  for (let i = 0; i < 3; i++) {
    if (random(rng) < chance) minutes++;
  }
  return minutes;
}

export function rollSeasonModifiers(
  ascension: number,
  rng: { randomState: number } = { randomState: seed() },
): { seasonModifiers: Record<string, ContestModifierId[]>; seasonThemeCategory?: Category } {
  const asc = getAscensionConfig(ascension);
  const seasonModifiers: Record<string, ContestModifierId[]> = {};
  let hasThemeFocus = false;

  for (const event of events) {
    const slots = (event.modifierSlots ?? 0) + asc.extraModifiers;
    const pool = allModifierIds.filter(id => event.id === 'wf' || id !== 'table-four');
    const picked = shuffle(pool, rng).slice(0, Math.min(slots, pool.length));
    seasonModifiers[event.id] = picked;
    if (picked.includes('theme-focus')) hasThemeFocus = true;
  }

  return hasThemeFocus
    ? { seasonModifiers, seasonThemeCategory: categories[Math.floor(random(rng) * categories.length)] }
    : { seasonModifiers };
}

export function createProfile(): Profile {
  const packs: Pack[] = Array.from({ length: 8 }, () => ({ id: uniqueId(), eventId: 'starter', guarantee: 0 }));
  const { seasonModifiers, seasonThemeCategory } = rollSeasonModifiers(0);
  return {
    version: 2,
    achievements: createAchievementState(),
    trainingPoints: 0,
    trainingOffers: createTrainingOffers(),
    collection: {},
    deck: [],
    season: FIRST_SEASON_YEAR,
    mainIndex: 0,
    seasonEnded: false,
    playedEvents: [],
    packs,
    history: [],
    ascension: 0,
    maxAscensionUnlocked: 0,
    seasonModifiers,
    ...(seasonThemeCategory ? { seasonThemeCategory } : {}),
  };
}

export function canStartMatch(profile: Profile): boolean {
  return profile.deck.length >= 1 && profile.deck.length <= DECK_SIZE;
}

export function setAscension(profile: Profile, level: number): Profile {
  if (profile.mainIndex !== 0 || profile.playedEvents.length > 0) return profile;
  const clamped = Math.max(0, Math.min(profile.maxAscensionUnlocked, Math.floor(level)));
  if (clamped === profile.ascension) return profile;
  const { seasonModifiers, seasonThemeCategory } = rollSeasonModifiers(clamped);
  const next: Profile = {
    ...profile,
    ascension: clamped,
    seasonModifiers,
  };
  if (seasonThemeCategory) next.seasonThemeCategory = seasonThemeCategory;
  else delete next.seasonThemeCategory;
  return next;
}

export function availableEvents(profile: Profile) {
  if (profile.seasonEnded) return [];
  const next = mainEvents[profile.mainIndex];
  return events.filter(
    event => event.id === next?.id || (event.kind === 'side' && profile.mainIndex > 0 && !profile.playedEvents.includes(event.id)),
  );
}

export function setDeck(profile: Profile, deck: string[]): Profile {
  const counts: Record<string, number> = {};
  for (const id of deck) counts[id] = (counts[id] ?? 0) + 1;
  if (deck.length > DECK_SIZE || Object.entries(counts).some(([id, count]) => count > (profile.collection[id] ?? 0))) return profile;
  return { ...profile, deck: [...deck] };
}

export function nextSeason(profile: Profile): Profile {
  if (!profile.seasonEnded) return profile;
  const { seasonModifiers, seasonThemeCategory } = rollSeasonModifiers(profile.ascension);
  const next: Profile = {
    ...profile,
    season: profile.season + 1,
    mainIndex: 0,
    seasonEnded: false,
    playedEvents: [],
    seasonModifiers,
  };
  if (seasonThemeCategory) next.seasonThemeCategory = seasonThemeCategory;
  else delete next.seasonThemeCategory;
  return next;
}

export function fatigueLevel(match: Match): number {
  const event = events.find(item => item.id === match.eventId);
  const asc = getAscensionConfig(match.ascension);
  const free = asc.freeReshufflesOverride ?? event?.freeReshuffles ?? 1;
  return Math.max(0, match.reshuffleCount - free);
}

function pickProblemCategories(count: number, themeCategory: Category | undefined, rng: { randomState: number }): Category[] {
  const pool = [...categories];
  const chosen: Category[] = [];
  const bonus = themeCategory ? (contestModifiers['theme-focus'].params.themeWeightBonus ?? 2.5) : 0;
  for (let i = 0; i < count && pool.length > 0; i++) {
    const weights = pool.map(cat => (cat === themeCategory ? 1 + bonus : 1));
    const total = weights.reduce((sum, w) => sum + w, 0);
    let point = random(rng) * total;
    let pickedIndex = pool.length - 1;
    for (let j = 0; j < pool.length; j++) {
      point -= weights[j];
      if (point < 0) {
        pickedIndex = j;
        break;
      }
    }
    chosen.push(pool.splice(pickedIndex, 1)[0]);
  }
  return chosen;
}

export function startMatch(profile: Profile, eventId: string, randomSeed = seed()): Match {
  const event = events.find(item => item.id === eventId)!;
  const rng = { randomState: randomSeed };
  const ascension = profile.ascension;
  const asc = getAscensionConfig(ascension);
  const modifiers = [...(profile.seasonModifiers?.[eventId] ?? [])];
  const themeCategory = modifiers.includes('theme-focus')
    ? (profile.seasonThemeCategory ?? categories[Math.floor(random(rng) * categories.length)])
    : undefined;

  const minDiff = event.minDifficulty + asc.difficultyDelta;
  const maxDiff = event.maxDifficulty + asc.difficultyDelta;
  const difficulties = Array.from({ length: event.problems }, (_, i) => {
    const fraction = i / (event.problems - 1);
    return Math.round((minDiff + (maxDiff - minDiff) * fraction + (random(rng) - 0.5) * 80) / 50) * 50;
  }).map(value => Math.max(minDiff, Math.min(maxDiff, value)));

  const compoundChance = Math.min(0.85, asc.multiCategoryChance + (modifiers.includes('multi-category') ? 0.25 : 0));
  const names = shuffle(problemNames, rng);
  const problems = shuffle(difficulties, rng).map((difficulty, i) => ({
    id: `problem-${i}`,
    label: String.fromCharCode(65 + i),
    name: names[i % names.length],
    difficulty,
    categories: pickProblemCategories(random(rng) < compoundChance ? 2 : 1, themeCategory, rng),
    readTime: Math.max(1, readingTime(difficulty, rng) + (event.readTimeDelta ?? 0)),
    readProgress: 0,
    table: [],
    attempts: [],
    acTime: null,
    revision: 0,
    waRevision: null,
    submitQueued: false,
    codingQueuedAt: null,
    debugStacks: 0,
    tableOrderVersion: 0,
  }));

  const tableLimit =
    modifiers.includes('table-four') || (asc.highTierTableLimit && (eventId === 'ecf' || eventId === 'wf'))
      ? 4
      : BASE_TABLE_LIMIT;
  const freezeTime =
    asc.forceFreezeNonStarter && eventId !== 'school' && eventId !== 'online'
      ? asc.forcedFreezeTime
      : (event.freezeTime ?? null);

  const deck = shuffle(profile.deck.map((cardId, i) => ({ uid: `card-${i}`, cardId })), rng);
  const speedFactor =
    (event.opponentSpeedFactor ?? 1) * asc.opponentIntervalFactor * (modifiers.includes('fast-opponents') ? 0.85 : 1);
  const opponentNames = shuffle(teamNames, rng).slice(0, event.teams - 1);
  const opponents: Opponent[] = opponentNames.map((name, i) => {
    const preference = categories[Math.floor(random(rng) * categories.length)];
    const strength = event.minDifficulty + 50 + (event.maxDifficulty - event.minDifficulty) * random(rng) * 0.9 + asc.opponentStrengthDelta;
    const jitter = problems.map(() => random(rng) * 500);
    const order = problems
      .map((_, index) => index)
      .sort(
        (a, b) =>
          problems[a].difficulty - (problems[a].categories.includes(preference) ? 350 : 0) + jitter[a] -
          (problems[b].difficulty - (problems[b].categories.includes(preference) ? 350 : 0) + jitter[b]),
      );
    return {
      id: `team-${i}`,
      name,
      strength,
      preference,
      order,
      target: 0,
      nextAction: (12 + random(rng) * 35) * speedFactor,
      results: problems.map(() => ({ attempts: [], acTime: null })),
    };
  });

  return {
    id: uniqueId(),
    eventId,
    ascension,
    modifiers,
    ...(themeCategory ? { themeCategory } : {}),
    time: 0,
    paused: false,
    status: 'playing',
    currentProblem: 0,
    codingProblems: [],
    codingSlots: 1,
    reshuffleCount: 0,
    freezeTime,
    tableLimit,
    problems,
    hand: deck.splice(0, HAND_LIMIT),
    deck,
    discard: [],
    drawProgress: 0,
    globalEffects: {},
    opponents,
    randomState: rng.randomState,
    feedback: null,
  };
}

export function tableScore(match: Match, problemIndex = match.currentProblem): number {
  return evaluateTable(match, problemIndex).totalScore;
}

export function canQueueSubmit(match: Match, problemIndex = match.currentProblem): boolean {
  const problem = match.problems[problemIndex];
  return (
    !!problem &&
    match.status === 'playing' &&
    match.time < MATCH_DURATION &&
    problem.acTime === null &&
    !problem.judging &&
    problem.readProgress >= problem.readTime &&
    problem.table.length > 0 &&
    problem.waRevision !== problem.revision
  );
}

export function canSubmit(match: Match, problemIndex = match.currentProblem): boolean {
  return canQueueSubmit(match, problemIndex) && match.problems[problemIndex].table.every(card => card.active);
}

export function acceptanceChance(score: number, difficulty: number): number {
  return Math.min(
    0.985,
    1 / (1 + Math.exp(-(Math.log(82 / 18) + ((score - difficulty) * (Math.log(96 / 4) - Math.log(82 / 18))) / 400))),
  );
}

function syncCodingSlots(match: Match) {
  const dual = match.globalEffects.dualCoding;
  match.codingSlots = dual && dual.expiresAt > match.time ? dual.slots : 1;
}

function reconcileCodingQueue(match: Match) {
  syncCodingSlots(match);
  match.codingProblems = match.codingProblems.filter(idx => {
    const p = match.problems[idx];
    return !!p && p.acTime === null && p.table.some(c => !c.active);
  });
  for (const idx of match.codingProblems) {
    match.problems[idx].codingQueuedAt = null;
  }
  while (match.codingProblems.length > match.codingSlots) {
    const removed = match.codingProblems.pop()!;
    const p = match.problems[removed];
    if (p && p.acTime === null && p.table.some(c => !c.active)) {
      p.codingQueuedAt = p.codingQueuedAt ?? match.time;
    }
  }
  while (match.codingProblems.length < match.codingSlots) {
    let bestIdx = -1;
    let bestQueuedAt = Infinity;
    for (let i = 0; i < match.problems.length; i++) {
      if (match.codingProblems.includes(i)) continue;
      const p = match.problems[i];
      if (p.acTime !== null || !p.table.some(c => !c.active)) continue;
      const queuedAt = p.codingQueuedAt ?? Infinity;
      if (bestIdx < 0 || queuedAt < bestQueuedAt) {
        bestIdx = i;
        bestQueuedAt = queuedAt;
      }
    }
    if (bestIdx < 0) break;
    match.codingProblems.push(bestIdx);
    match.problems[bestIdx].codingQueuedAt = null;
  }
}

function submit(match: Match, index: number) {
  if (!canSubmit(match, index)) return false;
  const problem = match.problems[index];
  const resolution = resolveSubmission(match, index, match);
  // Cosmetic randomness must not advance the gameplay RNG.
  const cosmetic = { randomState: match.randomState };
  const duration = 1000 + Math.floor(random(cosmetic) * 4001);
  problem.judging = {
    duration,
    remaining: duration,
    attempt: {
      time: match.time,
      result: resolution.accepted ? 'AC' : 'WA',
      verdict: resolution.verdict,
      score: resolution.evaluation.totalScore,
      cards: problem.table.map(card => card.cardId),
    },
    text: resolution.text,
  };
  problem.submitQueued = false;
  return true;
}

export function advanceJudging(match: Match, milliseconds: number): Match {
  if (match.paused || milliseconds <= 0 || !match.problems.some(problem => problem.judging)) return match;
  const next = structuredClone(match);
  next.problems.forEach((problem, index) => {
    const judging = problem.judging;
    if (!judging) return;
    judging.remaining = Math.max(0, judging.remaining - milliseconds);
    if (judging.remaining > 0) return;
    const { attempt, text } = judging;
    problem.attempts.push(attempt);
    if (attempt.result === 'AC') {
      problem.acTime = attempt.time;
      problem.lastVerdict = 'AC';
      const hasMemoryGc = problem.table.some(c => c.active && cardById[c.cardId]?.effect?.kind === 'memory-gc');
      const algCards = problem.table.filter(card => cardById[card.cardId]?.type === 'algorithm');
      const memoryGcTargetUid = hasMemoryGc && algCards.length > 0 ? algCards[algCards.length - 1].uid : null;
      for (const card of algCards) {
        const def = cardById[card.cardId];
        const inst: CardInstance = { uid: card.uid, cardId: card.cardId };
        if (def.ability?.kind === 'recycle-to-hand') {
          if (def.ability.destination === 'hand' && next.hand.length < HAND_LIMIT) next.hand.push(inst);
          else next.deck.unshift(inst);
        } else if (card.uid === memoryGcTargetUid) {
          if (next.hand.length < HAND_LIMIT) next.hand.push(inst);
          else next.deck.unshift(inst);
        } else {
          next.discard.push(inst);
        }
      }
      problem.table = [];
      problem.codingQueuedAt = null;
      next.codingProblems = next.codingProblems.filter(i => i !== index);
      reconcileCodingQueue(next);
    } else {
      problem.debugStacks++;
      problem.lastVerdict = attempt.verdict;
      problem.waRevision = problem.revision;
    }
    next.feedback = { id: (next.feedback?.id ?? 0) + 1, problem: index, result: attempt.result, verdict: attempt.verdict, text };
    delete problem.judging;
  });
  return next;
}

function runAction(match: Match, action: Action) {
  const index = 'problem' in action ? (action.problem ?? match.currentProblem) : match.currentProblem;
  const problem = match.problems[index];
  switch (action.type) {
    case 'switch':
      if (Number.isInteger(action.problem) && action.problem >= 0 && action.problem < match.problems.length) {
        match.currentProblem = action.problem;
      }
      break;
    case 'focus-coding': {
      if (!Number.isInteger(action.problem) || action.problem < 0 || action.problem >= match.problems.length) break;
      const target = match.problems[action.problem];
      if (!target || target.acTime !== null || target.judging || !target.table.some(c => !c.active) || match.codingProblems.includes(action.problem)) {
        break;
      }
      syncCodingSlots(match);
      if (match.codingProblems.length >= match.codingSlots) {
        const displaced = match.codingProblems.shift()!;
        const displacedProblem = match.problems[displaced];
        if (displacedProblem && displacedProblem.table.some(c => !c.active)) {
          displacedProblem.codingQueuedAt = match.time;
        }
      }
      match.codingProblems.push(action.problem);
      target.codingQueuedAt = null;
      (match as Match & { codingSwitches?: number }).codingSwitches =
        ((match as Match & { codingSwitches?: number }).codingSwitches ?? 0) + 1;
      startNextCard(match, action.problem);
      break;
    }
    case 'play': {
      if (!problem || problem.judging || index !== match.currentProblem || problem.acTime !== null || problem.readProgress < problem.readTime) break;
      const playing = [...new Set(action.uids)]
        .map(uid => match.hand.find(card => card.uid === uid))
        .filter((card): card is CardInstance => !!card);
      if (!playing.length || problem.table.length + playing.length > match.tableLimit) break;
      match.hand = match.hand.filter(card => !playing.some(item => item.uid === card.uid));
      problem.table.push(...playing.map(card => ({ ...card, progress: 0, duration: null, active: false })));
      problem.revision++;
      syncCodingSlots(match);
      if (!match.codingProblems.includes(index) && problem.table.some(c => !c.active)) {
        if (match.codingProblems.length < match.codingSlots) {
          match.codingProblems.push(index);
          problem.codingQueuedAt = null;
        } else {
          problem.codingQueuedAt = problem.codingQueuedAt ?? match.time;
        }
      }
      if (match.codingProblems.includes(index)) startNextCard(match, index);
      break;
    }
    case 'discard-hand': {
      const discarded = match.hand.filter(card => action.uids.includes(card.uid));
      match.discard.push(...discarded);
      match.hand = match.hand.filter(card => !action.uids.includes(card.uid));
      break;
    }
    case 'discard-table': {
      if (!problem || problem.judging) break;
      const discarded = problem.table.filter(card => action.uids.includes(card.uid));
      if (!discarded.length) break;
      match.discard.push(...discarded.filter(card => cardById[card.cardId].type === 'algorithm').map(({ uid, cardId }) => ({ uid, cardId })));
      problem.table = problem.table.filter(card => !action.uids.includes(card.uid));
      problem.revision++;
      reconcileCodingQueue(match);
      for (const idx of match.codingProblems) startNextCard(match, idx);
      break;
    }
    case 'reorder-table': {
      if (!problem || problem.judging) break;
      const fromIndex = problem.table.findIndex(card => card.uid === action.uid);
      if (fromIndex < 0 || !Number.isInteger(action.toIndex) || action.toIndex < 0 || action.toIndex >= problem.table.length || fromIndex === action.toIndex) {
        break;
      }
      const before = evaluateTable(match, index);
      const [card] = problem.table.splice(fromIndex, 1);
      problem.table.splice(action.toIndex, 0, card);
      const after = evaluateTable(match, index);
      const scoreOrSynergyChanged =
        before.totalScore !== after.totalScore || before.synergyNotes.join('|') !== after.synergyNotes.join('|');
      if (before.signature !== after.signature || scoreOrSynergyChanged) {
        problem.tableOrderVersion++;
        if (scoreOrSynergyChanged) problem.revision++;
      }
      for (const item of problem.table) {
        if (!item.active && item.progress === 0) item.duration = null;
      }
      if (match.codingProblems.includes(index)) startNextCard(match, index);
      break;
    }
    case 'submit':
      if (!problem || problem.judging) break;
      if (index === match.currentProblem && canQueueSubmit(match, index)) problem.submitQueued = true;
      break;
  }
}

export function act(match: Match, action: Action): Match {
  if (match.status !== 'playing' || match.paused) return match;
  const next = structuredClone(match);
  runAction(next, action);
  executeQueuedSubmission(next);
  return next;
}

export function setPaused(match: Match, paused: boolean): Match {
  if (match.status !== 'playing' || match.paused === paused) return match;
  const next = structuredClone(match);
  next.paused = paused;
  if (!paused) {
    reconcileCodingQueue(next);
    for (const idx of next.codingProblems) startNextCard(next, idx);
    executeQueuedSubmission(next);
  }
  return next;
}

function visibleOpponentsSolved(match: Match, problemIndex: number): number {
  return match.opponents.filter(team => {
    const ac = team.results[problemIndex]?.acTime;
    return ac !== null && ac !== undefined && (match.freezeTime === null || ac < match.freezeTime);
  }).length;
}

function startNextCard(match: Match, index: number) {
  if (match.paused) return;
  const problem = match.problems[index];
  if (!problem) return;
  const cardIdx = problem.table.findIndex(item => !item.active);
  if (cardIdx < 0) return;
  const instance = problem.table[cardIdx];
  if (instance.duration !== null) return;

  const card = cardById[instance.cardId];
  let duration = card.time;

  const coffee = match.globalEffects.coffee;
  if (coffee && coffee.expiresAt > match.time) {
    duration *= coffee.factor;
  }

  const fastIo = match.globalEffects.fastIo;
  if (fastIo && fastIo.expiresAt > match.time && cardIdx === 0) {
    duration *= fastIo.firstCardFactor;
  }

  const leftCards = problem.table.slice(0, cardIdx).map(item => cardById[item.cardId]);

  if (card.ability?.kind === 'anchor' && card.ability.position === 'first' && cardIdx === 0 && card.ability.timeFactor !== undefined) {
    duration *= card.ability.timeFactor;
  }

  if (card.ability?.kind === 'requires-left' && card.ability.timeFactor !== undefined) {
    const req = card.ability;
    const satisfied =
      req.tag || req.category
        ? (req.tag ? leftCards.some(c => c.tags?.includes(req.tag!)) : true) &&
          (req.category ? leftCards.some(c => c.categories.includes(req.category!)) : true)
        : leftCards.length > 0;
    if (satisfied) duration *= req.timeFactor!;
  }

  for (let j = 0; j < cardIdx; j++) {
    const leftCard = cardById[problem.table[j].cardId];
    if (leftCard.ability?.kind === 'boost-right' && leftCard.ability.timeFactor !== undefined) {
      const boost = leftCard.ability;
      const inScope = boost.scope === 'all-right' || (boost.scope === 'next' && j === cardIdx - 1);
      const catMatch = !boost.category || card.categories.includes(boost.category);
      if (inScope && catMatch) duration *= boost.timeFactor!;
    }
    if (problem.table[j].active && leftCard.ability?.kind === 'speed-aura' && leftCard.ability.problemTimeFactor !== undefined) {
      duration *= leftCard.ability.problemTimeFactor;
    }
  }

  for (const t of problem.table) {
    if (!t.active) continue;
    const eff = cardById[t.cardId]?.effect;
    if (eff?.kind === 'const-opt') {
      duration *= eff.timeFactor;
    } else if (eff?.kind === 'follow-board') {
      if (visibleOpponentsSolved(match, index) < eff.minSolved) {
        duration *= eff.fbTimeFactor;
      }
    }
  }

  duration *= 1 + Math.min(1.2, fatigueLevel(match) * 0.12);
  instance.duration = Math.max(0.5, Math.round(duration * 100) / 100);
}

function drawCard(match: Match) {
  if (match.hand.length >= HAND_LIMIT) return;
  if (!match.deck.length && match.discard.length) {
    match.deck = shuffle(match.discard, match);
    match.discard = [];
    match.reshuffleCount++;
  }
  const card = match.deck.shift();
  if (card) match.hand.push(card);
}

function activate(match: Match, problemIndex: number, instance: TableCard) {
  instance.active = true;
  const card = cardById[instance.cardId];
  const problem = match.problems[problemIndex];

  if (card.ability) {
    switch (card.ability.kind) {
      case 'volatile':
        instance.roll = card.ability.minFactor + random(match) * (card.ability.maxFactor - card.ability.minFactor);
        break;
      case 'draw-on-active':
        for (let i = 0; i < card.ability.count && match.hand.length < HAND_LIMIT; i++) {
          drawCard(match);
        }
        break;
      case 'speed-aura':
        if (card.ability.nextReadDelta) {
          for (let offset = 1; offset <= match.problems.length; offset++) {
            const target = match.problems[(problemIndex + offset) % match.problems.length];
            if (target.acTime === null && target.readProgress < target.readTime) {
              target.readTime = Math.max(1, target.readTime + card.ability.nextReadDelta);
              target.readProgress = Math.min(target.readProgress, target.readTime);
              break;
            }
          }
        }
        break;
    }
  }

  const effect = card.effect;
  if (!effect) return;
  switch (effect.kind) {
    case 'coffee':
      match.globalEffects.coffee = { expiresAt: match.time + effect.duration, factor: effect.factor };
      break;
    case 'draw':
      match.globalEffects.draw = { expiresAt: match.time + effect.duration, interval: effect.interval };
      break;
    case 'dice':
      instance.dice = (1 + Math.floor(random(match) * effect.sides)) * effect.unit;
      break;
    case 'instant-read':
      if (effect.extraFastReads > 0) {
        match.globalEffects.fastReadsRemaining = (match.globalEffects.fastReadsRemaining ?? 0) + effect.extraFastReads;
      } else {
        const unread = match.problems.find(p => p.acTime === null && p.readProgress < p.readTime);
        if (unread) unread.readProgress = unread.readTime;
      }
      break;
    case 'fast-io':
      match.globalEffects.fastIo = {
        expiresAt: match.time + effect.duration,
        readDelta: effect.readDelta,
        firstCardFactor: effect.firstCardFactor,
      };
      break;
    case 'dual-coding':
      match.globalEffects.dualCoding = { expiresAt: match.time + effect.duration, slots: 2 };
      reconcileCodingQueue(match);
      for (const idx of match.codingProblems) startNextCard(match, idx);
      break;
    case 'refactor': {
      const algCards = problem.table.filter(c => cardById[c.cardId]?.type === 'algorithm');
      match.discard.push(...algCards.map(({ uid, cardId }) => ({ uid, cardId })));
      problem.table = problem.table.filter(c => c.uid !== instance.uid && cardById[c.cardId]?.type !== 'algorithm');
      for (let i = 0; i < algCards.length && match.hand.length < HAND_LIMIT; i++) {
        drawCard(match);
      }
      problem.revision++;
      reconcileCodingQueue(match);
      if (match.codingProblems.includes(problemIndex)) startNextCard(match, problemIndex);
      break;
    }
    case 'tutor-search': {
      const isMatchingAlg = (c: CardInstance) => {
        const def = cardById[c.cardId];
        return def?.type === 'algorithm' && def.categories.some(cat => problem.categories.includes(cat));
      };
      const isAlg = (c: CardInstance) => cardById[c.cardId]?.type === 'algorithm';
      const sortDesc = (a: CardInstance, b: CardInstance) => cardById[b.cardId].rarity - cardById[a.cardId].rarity;
      const matching = match.deck.filter(isMatchingAlg).sort(sortDesc);
      const fallback = match.deck.filter(c => isAlg(c) && !isMatchingAlg(c)).sort(sortDesc);
      const candidates = [...matching, ...fallback].slice(0, effect.count);
      for (const picked of candidates) {
        if (match.hand.length >= HAND_LIMIT) break;
        const deckIdx = match.deck.findIndex(c => c.uid === picked.uid);
        if (deckIdx >= 0) {
          match.deck.splice(deckIdx, 1);
          match.hand.push(picked);
        }
      }
      match.reshuffleCount = Math.max(0, match.reshuffleCount - effect.reduceFatigue);
      break;
    }
  }
}

function executeQueuedSubmission(match: Match) {
  match.problems.forEach((problem, index) => {
    if (problem.submitQueued) submit(match, index);
  });
}

function advanceOpponents(match: Match) {
  const event = events.find(item => item.id === match.eventId);
  const asc = getAscensionConfig(match.ascension);
  const speedFactor =
    (event?.opponentSpeedFactor ?? 1) * asc.opponentIntervalFactor * (match.modifiers.includes('fast-opponents') ? 0.85 : 1);

  for (const team of match.opponents) {
    if (team.target >= team.order.length || team.nextAction > match.time) continue;
    const index = team.order[team.target];
    const problem = match.problems[index];
    const result = team.results[index];
    const effective = team.strength + (problem.categories.includes(team.preference) ? 250 : 0);
    const chance = Math.min(0.94, 1 / (1 + Math.exp((problem.difficulty - effective) / 350)));
    const accepted = random(match) < chance;
    result.attempts.push({ time: match.time, accepted });
    if (accepted) {
      result.acTime = match.time;
      team.target++;
      const next = match.problems[team.order[team.target]];
      team.nextAction =
        match.time + (next ? (18 + Math.max(0, next.difficulty - effective) / 30 + random(match) * 32) * speedFactor : MATCH_DURATION);
    } else if (result.attempts.length >= 2 && random(match) < 0.35) {
      team.target++;
      team.nextAction = match.time + (15 + random(match) * 25) * speedFactor;
    } else {
      team.nextAction = match.time + (10 + random(match) * 24) * speedFactor;
    }
  }
}

export function advanceMatch(match: Match, minutes = 1): Match {
  if (match.paused || match.status !== 'playing' || minutes <= 0) return match;
  const next = structuredClone(match);
  let remaining = Math.min(minutes, MATCH_DURATION - next.time);
  while (remaining > 0.000001) {
    reconcileCodingQueue(next);
    for (const idx of next.codingProblems) startNextCard(next, idx);

    const problem = next.problems[next.currentProblem];
    if (problem.acTime === null && problem.readProgress < problem.readTime) {
      if ((next.globalEffects.fastReadsRemaining ?? 0) > 0 && problem.readTime > 1) {
        problem.readTime = Math.max(1, Math.ceil(problem.readProgress));
        next.globalEffects.fastReadsRemaining!--;
        if (next.globalEffects.fastReadsRemaining! <= 0) delete next.globalEffects.fastReadsRemaining;
      }
    }

    const fastIo = next.globalEffects.fastIo;
    const readRate =
      fastIo && fastIo.expiresAt > next.time && fastIo.readDelta < 0
        ? problem.readTime / Math.max(1, problem.readTime + fastIo.readDelta)
        : 1;

    const processing = next.codingProblems
      .map(idx => ({ idx, card: next.problems[idx].table.find(c => !c.active) }))
      .filter((item): item is { idx: number; card: TableCard } => !!item.card && item.card.duration !== null);

    const drawInterval =
      next.globalEffects.draw && next.globalEffects.draw.expiresAt > next.time ? next.globalEffects.draw.interval : 4;

    const boundaries = [remaining, MATCH_DURATION - next.time];
    if (problem.acTime === null && problem.readProgress < problem.readTime) {
      boundaries.push((problem.readTime - problem.readProgress) / readRate);
    }
    for (const { card } of processing) boundaries.push(Math.max(0, card.duration! - card.progress));
    if (next.hand.length < HAND_LIMIT && (next.deck.length || next.discard.length)) {
      boundaries.push(Math.max(0, drawInterval - next.drawProgress));
    }
    for (const key of ['coffee', 'draw', 'fastIo', 'dualCoding'] as const) {
      const eff = next.globalEffects[key];
      if (eff && eff.expiresAt > next.time) boundaries.push(eff.expiresAt - next.time);
    }
    for (const team of next.opponents) {
      if (team.target < team.order.length) boundaries.push(Math.max(0, team.nextAction - next.time));
    }

    const dt = Math.min(...boundaries);
    next.time += dt;
    remaining -= dt;

    if (problem.acTime === null && problem.readProgress < problem.readTime) {
      problem.readProgress = Math.min(problem.readTime, problem.readProgress + dt * readRate);
    }
    for (const { card } of processing) card.progress = Math.min(card.duration!, card.progress + dt);
    next.drawProgress = next.hand.length < HAND_LIMIT ? next.drawProgress + dt : 0;

    for (const key of ['coffee', 'draw', 'fastIo', 'dualCoding'] as const) {
      if (next.globalEffects[key] && next.globalEffects[key]!.expiresAt <= next.time) {
        delete next.globalEffects[key];
      }
    }

    for (const { idx, card } of processing) {
      if (card.progress >= card.duration!) activate(next, idx, card);
    }
    reconcileCodingQueue(next);

    if (next.hand.length < HAND_LIMIT && next.drawProgress >= drawInterval) {
      drawCard(next);
      next.drawProgress = 0;
    }

    if (next.time < MATCH_DURATION) advanceOpponents(next);
    if (next.time >= MATCH_DURATION) {
      next.status = 'finished';
      next.paused = false;
      break;
    }
    executeQueuedSubmission(next);
  }
  return next;
}

export function standings(match: Match, options?: { respectFreeze?: boolean }): Standing[] {
  const respectFreeze = options?.respectFreeze ?? false;
  const freezeTime = respectFreeze && match.freezeTime !== null ? match.freezeTime : null;
  const penaltyPerFail =
    getAscensionConfig(match.ascension).basePenalty + (match.modifiers.includes('heavy-penalty') ? 10 : 0);

  const playerProblems = match.problems.map(problem => {
    if (freezeTime === null) {
      return {
        result: problem.acTime !== null ? ('AC' as const) : problem.attempts.length ? ('WA' as const) : null,
        attempts: problem.attempts.length,
        time: problem.acTime,
        firstBlood: false,
        frozenPending: 0,
      };
    }
    const before = problem.attempts.filter(a => a.time < freezeTime);
    const after = problem.attempts.filter(a => a.time >= freezeTime);
    const acIndex = before.findIndex(a => a.result === 'AC');
    if (acIndex >= 0) {
      return {
        result: 'AC' as const,
        attempts: acIndex + 1,
        time: before[acIndex].time,
        firstBlood: false,
        frozenPending: 0,
      };
    }
    return {
      result: before.length ? ('WA' as const) : null,
      attempts: before.length,
      time: null,
      firstBlood: false,
      frozenPending: after.length,
    };
  });

  const rows = [
    { id: 'player', name: '我交我自己', player: true, problems: playerProblems },
    ...match.opponents.map(team => ({
      id: team.id,
      name: team.name,
      player: false,
      problems: team.results.map(res => {
        if (freezeTime === null) {
          return {
            result: res.acTime !== null ? ('AC' as const) : res.attempts.length ? ('WA' as const) : null,
            attempts: res.attempts.length,
            time: res.acTime,
            firstBlood: false,
            frozenPending: 0,
          };
        }
        const before = res.attempts.filter(a => a.time < freezeTime);
        const after = res.attempts.filter(a => a.time >= freezeTime);
        const acIndex = before.findIndex(a => a.accepted);
        if (acIndex >= 0) {
          return {
            result: 'AC' as const,
            attempts: acIndex + 1,
            time: before[acIndex].time,
            firstBlood: false,
            frozenPending: 0,
          };
        }
        return {
          result: before.length ? ('WA' as const) : null,
          attempts: before.length,
          time: null,
          firstBlood: false,
          frozenPending: after.length,
        };
      }),
    })),
  ];

  match.problems.forEach((problem, index) => {
    const earliest = Math.min(...rows.map(row => row.problems[index].time ?? Infinity));
    if (earliest === Infinity) return;
    const tied = rows.filter(row => row.problems[index].time === earliest);
    // 每场每题固定随机种子，避免刷新排行榜时一血归属变化。
    const rng = { randomState: 2166136261 };
    for (const char of `${match.id}:${problem.id}`) rng.randomState = Math.imul(rng.randomState ^ char.charCodeAt(0), 16777619) >>> 0;
    const winner = tied.find(row => row.player) ?? tied[Math.floor(random(rng) * tied.length)];
    winner.problems[index].firstBlood = true;
  });

  return rows
    .map(row => ({
      ...row,
      solved: row.problems.filter(problem => problem.result === 'AC').length,
      penalty: row.problems.reduce(
        (sum, problem) => sum + (problem.time !== null ? Math.floor(problem.time) + (problem.attempts - 1) * penaltyPerFail : 0),
        0,
      ),
      lastAc: Math.max(0, ...row.problems.flatMap(problem => (problem.time === null ? [] : [problem.time]))),
      rank: 0,
    }))
    .sort((a, b) => b.solved - a.solved || a.penalty - b.penalty || a.lastAc - b.lastAc)
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

export function settleMatch(profile: Profile, match: Match): { profile: Profile; result: MatchResult } {
  const existing = profile.history.find(result => result.matchId === match.id);
  if (existing) return { profile, result: existing };
  const event = events.find(item => item.id === match.eventId)!;
  const ranking = standings(match, { respectFreeze: false });
  const player = ranking.find(row => row.player)!;
  const percentile = player.rank / ranking.length;
  const firstBloods = player.problems.filter(problem => problem.firstBlood).length;
  const count = 1 + (player.solved > 0 ? 1 : 0) + (percentile <= 0.3 ? 1 : 0) + (percentile <= 0.1 ? 1 : 0) + Math.min(firstBloods, 3);
  const promoted = event.kind === 'main' && player.solved > 0 && event.promotion !== undefined && percentile <= event.promotion;
  const seasonEnded = event.kind === 'main' && (!promoted || event.id === mainEvents[mainEvents.length - 1].id);
  const trainingPoints = calculateTrainingPoints(event, player, ranking, firstBloods, match.ascension);
  const result: MatchResult = {
    matchId: match.id,
    eventId: match.eventId,
    season: profile.season,
    ascension: match.ascension,
    frozenFinal: match.freezeTime !== null,
    rank: player.rank,
    teams: ranking.length,
    solved: player.solved,
    penalty: player.penalty,
    packs: count,
    trainingPoints,
    promoted,
    seasonEnded,
    ...contestAwards(event.id, player.rank, ranking.length),
  };
  const packs: Pack[] = Array.from({ length: count }, () => ({ id: uniqueId(), eventId: event.id, guarantee: event.guarantee }));
  const achieved = processMatchAchievements(profile, match, result);
  const maxAscensionUnlocked =
    event.id === 'wf' && result.medal !== null && match.ascension === profile.maxAscensionUnlocked
      ? Math.min(10, profile.maxAscensionUnlocked + 1)
      : achieved.maxAscensionUnlocked;

  return {
    profile: {
      ...achieved,
      maxAscensionUnlocked,
      mainIndex: event.kind === 'main' && promoted ? profile.mainIndex + 1 : profile.mainIndex,
      seasonEnded: profile.seasonEnded || seasonEnded,
      playedEvents: [...profile.playedEvents, event.id],
      packs: [...achieved.packs, ...packs],
      trainingPoints: achieved.trainingPoints + trainingPoints,
      trainingOffers: createTrainingOffers(),
      history: [...profile.history, result],
    },
    result,
  };
}

export function rollPack(guarantee: number, randomValue: () => number = Math.random): string[] {
  const contents: CardDefinition[] = [];
  const algCards = cards.filter(card => card.type === 'algorithm');
  const techCards = cards.filter(card => card.type === 'technique');
  const algTiers = [...new Set(algCards.map(card => card.rarity))];
  const techTiers = [...new Set(techCards.map(card => card.rarity))];
  const algTotalWeight = algTiers.reduce((sum, r) => sum + rarityWeights[r], 0);
  const techTotalWeight = techTiers.reduce((sum, r) => sum + rarityWeights[r], 0);

  for (let i = 0; i < 5; i++) {
    const needsGuarantee = i === 4 && !contents.some(card => card.rarity >= guarantee);
    if (needsGuarantee) {
      const pool = cards
        .filter(card => card.rarity >= guarantee)
        .map(card => {
          if (card.type === 'technique') {
            const techCountInRarity = techCards.filter(c => c.rarity === card.rarity).length;
            return {
              card,
              weight: (0.2 * (rarityWeights[card.rarity] / techTotalWeight)) / techCountInRarity,
            };
          }
          const algCountInRarity = algCards.filter(c => c.rarity === card.rarity).length;
          return {
            card,
            weight: (0.8 * (rarityWeights[card.rarity] / algTotalWeight)) / algCountInRarity,
          };
        });
      let point = randomValue() * pool.reduce((sum, item) => sum + item.weight, 0);
      const chosen =
        pool.find(item => {
          point -= item.weight;
          return point < 0;
        }) ?? pool[pool.length - 1];
      contents.push(chosen.card);
    } else {
      const isAlgorithm = randomValue() < 0.8;
      const tiers = isAlgorithm ? algTiers : techTiers;
      const tierTotal = isAlgorithm ? algTotalWeight : techTotalWeight;
      let point = randomValue() * tierTotal;
      const rarity =
        tiers.find(r => {
          point -= rarityWeights[r];
          return point < 0;
        }) ?? tiers[tiers.length - 1];
      const pool = (isAlgorithm ? algCards : techCards).filter(card => card.rarity === rarity);
      contents.push(pool[Math.floor(randomValue() * pool.length)]);
    }
  }
  return contents.map(card => card.id);
}

export function openPack(profile: Profile, index = 0): { profile: Profile; cards: string[] } {
  const pack = profile.packs[index];
  const opened = pack.category ? rollCategoryPack(pack.category) : rollPack(pack.guarantee);
  return { profile: { ...profile, packs: profile.packs.filter((_, i) => i !== index) }, cards: opened };
}

export function collectCard(profile: Profile, cardId: string): Profile {
  return evaluateAchievements(addToCollection(profile, cardId));
}

export function rollCategoryPack(category: Category, randomValue: () => number = Math.random): string[] {
  const pool = cards.filter(card => card.type === 'algorithm' && card.categories.includes(category));
  const tiers = [...new Set(pool.map(card => card.rarity))];
  const total = tiers.reduce((sum, rarity) => sum + rarityWeights[rarity], 0);
  return Array.from({ length: 5 }, () => {
    let point = randomValue() * total;
    const rarity =
      tiers.find(tier => {
        point -= rarityWeights[tier];
        return point < 0;
      }) ?? tiers[tiers.length - 1];
    const candidates = pool.filter(card => card.rarity === rarity);
    return candidates[Math.floor(randomValue() * candidates.length)].id;
  });
}
