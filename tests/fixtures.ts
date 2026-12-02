import { createProfile } from '../src/game/engine';
import type { Profile } from '../src/game/types';

export const STORAGE_KEY = 'xcpcard-save-v2';

export function createTestProfile(): Profile {
  const profile = createProfile();
  profile.version = 2;
  profile.ascension = 0;
  profile.maxAscensionUnlocked = 0;
  profile.seasonModifiers = {};
  delete profile.seasonThemeCategory;
  profile.deck = [
    'enumerate', 'binary-search', 'quick-sort', 'two-pointers', 'prefix-sum',
    'gcd', 'sieve', 'bfs', 'dfs', 'knapsack', 'template', 'coffee',
  ].flatMap(id => [id, id]);
  profile.collection = {};
  for (const id of profile.deck) profile.collection[id] = (profile.collection[id] ?? 0) + 1;
  profile.achievements.collected = Object.keys(profile.collection);
  profile.packs = [];
  return profile;
}
