export type Category = '基础算法' | '图论' | '数学' | 'DP' | '数据结构' | '字符串' | '计算几何';

export type CardTag =
  | 'sort'
  | 'search'
  | 'prefix'
  | 'linear-ds'
  | 'tree-ds'
  | 'graph-base'
  | 'shortest-path'
  | 'flow'
  | 'tree-algo'
  | 'number-theory'
  | 'poly'
  | 'knapsack'
  | 'dp-opt'
  | 'automaton'
  | 'hash'
  | 'hull'
  | 'offline';

export interface RiskProfile {
  wa?: number;
  tle?: number;
  mle?: number;
  re?: number;
}

export type AlgorithmAbility =
  | { kind: 'requires-left'; tag?: CardTag; category?: Category; mult?: number; scoreBonus?: number; timeFactor?: number }
  | { kind: 'boost-right'; scope: 'next' | 'all-right'; category?: Category; scoreBonus?: number; mult?: number; timeFactor?: number }
  | { kind: 'anchor'; position: 'first' | 'last'; timeFactor?: number; perLeftMult?: number; perLeftScore?: number; mult?: number }
  | { kind: 'synergy'; by: 'tag' | 'category'; target?: CardTag | Category; perCardMult?: number; perCardScore?: number }
  | { kind: 'rainbow'; perCategoryMult?: number; perCategoryScore?: number }
  | { kind: 'mismatch-override'; factor: number; matchFactor?: number }
  | { kind: 'volatile'; minFactor: number; maxFactor: number }
  | { kind: 'recycle-to-hand'; destination: 'hand' | 'deck-top' }
  | { kind: 'draw-on-active'; count: number }
  | { kind: 'speed-aura'; nextReadDelta?: number; problemTimeFactor?: number }
  | { kind: 'retry-scaling'; perFailMult: number; waReductionPerFail?: number };

export type TechniqueEffect =
  | { kind: 'multiplier'; amount: number }
  | { kind: 'coffee'; duration: number; factor: number }
  | { kind: 'draw'; duration: number; interval: number }
  | { kind: 'dice'; sides: number; unit: number; sixBonusMult: number }
  | { kind: 'instant-read'; extraFastReads: number }
  | { kind: 'stress-test'; waFactor: number }
  | { kind: 'const-opt'; timeFactor: number }
  | { kind: 'fast-io'; duration: number; readDelta: number; firstCardFactor: number }
  | { kind: 'memory-gc' }
  | { kind: 'refactor' }
  | { kind: 'follow-board'; minSolved: number; difficultyRatio: number; fbTimeFactor: number }
  | { kind: 'dual-coding'; duration: number }
  | { kind: 'precise-debug'; retryScoreBonus: number }
  | { kind: 'blueprint' }
  | { kind: 'tutor-search'; count: number; reduceFatigue: number };

export type CardEffect = TechniqueEffect;

export interface CardDefinition {
  id: string;
  name: string;
  type: 'algorithm' | 'technique';
  rarity: number;
  score: number;
  time: number;
  categories: Category[];
  tags?: CardTag[];
  ability?: AlgorithmAbility;
  risk?: RiskProfile;
  abilityText?: string;
  joke: string;
  effect?: TechniqueEffect;
  effectText?: string;
  art: string;
}

export type ContestModifierId =
  | 'tight-tl'
  | 'tight-ml'
  | 'heavy-penalty'
  | 'multi-category'
  | 'theme-focus'
  | 'fast-opponents'
  | 'table-four';

export interface EventDefinition {
  id: string;
  name: string;
  shortName: string;
  kind: 'main' | 'side';
  teams: number;
  problems: number;
  minDifficulty: number;
  maxDifficulty: number;
  promotion?: number;
  guarantee: number;
  description: string;
  freeReshuffles?: number;
  freezeTime?: number | null;
  modifierSlots?: number;
  readTimeDelta?: number;
  opponentSpeedFactor?: number;
}

export interface RarityDefinition {
  name: string;
  color: string;
  pattern: string;
}

export type AchievementMetric =
  | 'retries'
  | 'late-ac'
  | 'first-try'
  | 'late-start'
  | 'under-score'
  | 'all-verdicts'
  | 'zero-ac'
  | 'clean-sweep'
  | 'read-all'
  | 'ac-automaton-wa'
  | 'over-score-wa'
  | 'mismatch-ac'
  | 'no-algorithm-ac'
  | 'dual-buff'
  | 'recycle-template'
  | 'poly-synergy'
  | 'coding-switches'
  | 'frozen-comeback'
  | 'const-opt-ac'
  | 'high-fatigue-ac'
  | 'ascension-clear';

export type AchievementCondition =
  | { kind: 'cards'; cardIds: string[] }
  | { kind: 'category'; category: Category; count: number }
  | { kind: 'gold'; eventId: 'regional' | 'ecf' | 'wf' }
  | { kind: 'ascension'; target: number }
  | { kind: 'match'; metric: AchievementMetric; target: number };

export type AchievementReward =
  | { kind: 'pack'; guarantee: number }
  | { kind: 'card'; cardId: string; count: number }
  | { kind: 'points'; amount: number };

export interface AchievementLevel {
  id: string;
  title: string;
  conditionText: string;
  condition: AchievementCondition;
  reward: AchievementReward;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  hidden: boolean;
  levels: AchievementLevel[];
}
