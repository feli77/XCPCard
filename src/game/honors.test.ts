import { describe, expect, it } from 'vitest';
import { contestAwards, highestHonor } from './honors';
import type { MatchResult } from './types';

function result(eventId: string, rank: number, season = 2026, ascension = 0): MatchResult {
  return {
    matchId: `${eventId}-${season}-${ascension}-${rank}`,
    eventId,
    season,
    ascension,
    frozenFinal: false,
    rank,
    teams: 50,
    solved: 5,
    penalty: 500,
    packs: 3,
    promoted: false,
    seasonEnded: false,
    ...contestAwards(eventId, rank, 50),
  };
}

describe('荣誉收藏和历史记录', () => {
  it('最高荣誉先比较赛事级别，再比较进阶等级与名次，同条件保留最近赛季', () => {
    const history = [
      result('regional', 1),
      result('ecf', 1),
      result('wf', 25),
      result('wf', 20),
      result('wf', 20, 2027),
    ];
    const before = structuredClone(history);
    expect(highestHonor(history)).toBe(history[4]);
    expect(history).toEqual(before);
    expect(highestHonor([result('wf', 50), result('school', 1), result('online', 1)])).toBeUndefined();
    expect(highestHonor([])).toBeUndefined();
  });

  it('同赛事级别下高进阶等级优先于低进阶等级', () => {
    const history = [result('wf', 1, 2026, 0), result('wf', 15, 2027, 4)];
    expect(highestHonor(history)).toBe(history[1]);
  });

  it('省赛与邀请赛同级，按进阶等级与名次比较', () => {
    const history = [result('provincial', 10), result('invitational', 5)];
    expect(highestHonor(history)).toBe(history[1]);
  });
});
