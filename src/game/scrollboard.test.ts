import { describe, expect, it } from 'vitest';
import { computeStandings, createScrollboard, finishScrollboard, stepScrollboard } from './scrollboard';
import type { Match, Opponent, Problem } from './types';

function makeProblem(index: number, overrides: Partial<Problem> = {}): Problem {
  return {
    id: `problem-${index}`,
    label: String.fromCharCode(65 + index),
    name: `Problem ${index}`,
    difficulty: 1000 + index * 200,
    categories: ['基础算法'],
    readTime: 3,
    readProgress: 3,
    table: [],
    attempts: [],
    acTime: null,
    revision: 0,
    waRevision: null,
    submitQueued: false,
    debugStacks: 0,
    tableOrderVersion: 0,
    ...overrides,
  };
}

function makeOpponent(id: string, name: string, results: Opponent['results']): Opponent {
  return {
    id,
    name,
    strength: 1500,
    preference: '基础算法',
    order: results.map((_, i) => i),
    target: results.length,
    nextAction: 300,
    results,
  };
}

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'scroll-match',
    eventId: 'regional',
    ascension: 0,
    modifiers: [],
    time: 300,
    paused: false,
    status: 'finished',
    currentProblem: 0,
    codingProblems: [],
    codingSlots: 1,
    reshuffleCount: 0,
    freezeTime: 240,
    tableLimit: 5,
    problems: [makeProblem(0), makeProblem(1), makeProblem(2)],
    hand: [],
    deck: [],
    discard: [],
    drawProgress: 0,
    globalEffects: {},
    opponents: [],
    randomState: 42,
    feedback: null,
    ...overrides,
  };
}

describe('封榜与滚榜 (scrollboard)', () => {
  it('computeStandings 正确区分封榜前后状态并应用进阶与重度罚时', () => {
    const match = makeMatch({
      ascension: 3, // basePenalty = 25
      modifiers: ['heavy-penalty'], // +10 -> 35 per fail
      freezeTime: 240,
      problems: [
        makeProblem(0, {
          acTime: 50,
          attempts: [
            { time: 20, result: 'WA', score: 500 },
            { time: 50, result: 'AC', score: 1000 },
          ],
        }),
        makeProblem(1, {
          acTime: 260,
          attempts: [
            { time: 200, result: 'WA', score: 500 },
            { time: 250, result: 'WA', score: 600 },
            { time: 260, result: 'AC', score: 1200 },
          ],
        }),
        makeProblem(2),
      ],
      opponents: [
        makeOpponent('t1', 'Team 1', [
          { attempts: [{ time: 40, accepted: true }], acTime: 40 },
          { attempts: [{ time: 270, accepted: true }], acTime: 270 },
          { attempts: [{ time: 280, accepted: false }], acTime: null },
        ]),
      ],
    });

    const frozen = computeStandings(match, true);
    const playerFrozen = frozen.find(r => r.player)!;
    expect(playerFrozen.solved).toBe(1);
    expect(playerFrozen.penalty).toBe(50 + 35);
    expect(playerFrozen.problems[1]).toMatchObject({ result: 'WA', attempts: 1, time: null, frozenPending: 2 });

    const teamFrozen = frozen.find(r => r.id === 't1')!;
    expect(teamFrozen.problems[1]).toMatchObject({ result: null, attempts: 0, time: null, frozenPending: 1 });
    expect(teamFrozen.problems[2]).toMatchObject({ result: null, attempts: 0, time: null, frozenPending: 1 });

    const final = computeStandings(match, false);
    const playerFinal = final.find(r => r.player)!;
    expect(playerFinal.solved).toBe(2);
    expect(playerFinal.penalty).toBe(50 + 35 + 260 + 2 * 35);
    expect(playerFinal.problems.every(p => p.frozenPending === 0)).toBe(true);
  });

  it('滚榜从最低排名有封榜提交的队伍开始，按题号顺序揭晓且结束后与终榜完全一致', () => {
    const match = makeMatch({
      freezeTime: 240,
      problems: [
        makeProblem(0, { acTime: 30, attempts: [{ time: 30, result: 'AC', score: 1200 }] }),
        makeProblem(1, {
          acTime: 270,
          attempts: [
            { time: 245, result: 'WA', score: 800 },
            { time: 270, result: 'AC', score: 1400 },
          ],
        }),
        makeProblem(2, {
          acTime: 290,
          attempts: [{ time: 290, result: 'AC', score: 1600 }],
        }),
      ],
      opponents: [
        makeOpponent('t1', 'Top Pre-Freeze', [
          { attempts: [{ time: 20, accepted: true }], acTime: 20 },
          { attempts: [{ time: 100, accepted: true }], acTime: 100 },
          { attempts: [], acTime: null },
        ]),
        makeOpponent('t2', 'Mid Frozen WA', [
          { attempts: [{ time: 60, accepted: true }], acTime: 60 },
          { attempts: [{ time: 255, accepted: false }], acTime: null },
          { attempts: [], acTime: null },
        ]),
      ],
    });

    // Initial frozen ranks:
    // #1 t1 (2 solved: A, B)
    // #2 player (1 solved: A@30, pending B & C)
    // #3 t2 (1 solved: A@60, pending B)
    let sb = createScrollboard(match);
    expect(sb.done).toBe(false);
    expect(sb.totalPending).toBe(3);
    expect(sb.currentTeamId).toBe('t2');
    expect(sb.currentProblemIndex).toBe(1);

    // Step 1: lowest pending is t2 (#3), problem B -> WA
    sb = stepScrollboard(sb);
    expect(sb.lastReveal).toEqual({
      teamId: 't2',
      teamName: 'Mid Frozen WA',
      problemIndex: 1,
      label: 'B',
      result: 'WA',
      oldRank: 3,
      newRank: 3,
    });
    expect(sb.revealedCount).toBe(1);
    expect(sb.currentTeamId).toBe('player');
    expect(sb.currentProblemIndex).toBe(1);

    // Step 2: player (#2), problem B -> AC (now 2 solved, penalty 30+270+20=320 vs t1 20+100=120 -> stays #2)
    sb = stepScrollboard(sb);
    expect(sb.lastReveal).toMatchObject({
      teamId: 'player',
      problemIndex: 1,
      label: 'B',
      result: 'AC',
      oldRank: 2,
      newRank: 2,
    });
    expect(sb.currentTeamId).toBe('player');
    expect(sb.currentProblemIndex).toBe(2);

    // Step 3: player (#2), problem C -> AC (now 3 solved, climbs #2 -> #1!)
    sb = stepScrollboard(sb);
    expect(sb.lastReveal).toEqual({
      teamId: 'player',
      teamName: '我交我自己',
      problemIndex: 2,
      label: 'C',
      result: 'AC',
      oldRank: 2,
      newRank: 1,
    });
    expect(sb.done).toBe(true);
    expect(sb.revealedCount).toBe(3);
    expect(sb.currentTeamId).toBeNull();
    expect(sb.currentProblemIndex).toBeNull();
    expect(sb.rows).toEqual(computeStandings(match, false));
  });

  it('无封榜或无待揭晓格子时直接完成，finishScrollboard 一步直达终榜', () => {
    const noFreeze = makeMatch({ freezeTime: null });
    const sbEmpty = createScrollboard(noFreeze);
    expect(sbEmpty.done).toBe(true);
    expect(sbEmpty.totalPending).toBe(0);
    expect(sbEmpty.rows).toEqual(computeStandings(noFreeze, false));

    const withPending = makeMatch({
      freezeTime: 240,
      opponents: [
        makeOpponent('t1', 'Team 1', [
          { attempts: [{ time: 250, accepted: true }], acTime: 250 },
          { attempts: [{ time: 260, accepted: true }], acTime: 260 },
          { attempts: [], acTime: null },
        ]),
        makeOpponent('t2', 'Team 2', [
          { attempts: [{ time: 245, accepted: true }], acTime: 245 },
          { attempts: [], acTime: null },
          { attempts: [], acTime: null },
        ]),
      ],
    });
    const finished = finishScrollboard(createScrollboard(withPending));
    expect(finished.done).toBe(true);
    expect(finished.revealedCount).toBe(3);
    expect(finished.rows).toEqual(computeStandings(withPending, false));
  });

  it('封榜期间多队 AC 同一题时，滚榜结束后一血归属与终榜一致', () => {
    const match = makeMatch({
      freezeTime: 240,
      opponents: [
        makeOpponent('t1', 'Earlier Pre-Freeze', [
          { attempts: [{ time: 30, accepted: true }], acTime: 30 },
          { attempts: [{ time: 280, accepted: true }], acTime: 280 },
          { attempts: [], acTime: null },
        ]),
        makeOpponent('t2', 'Earlier Frozen Solve', [
          { attempts: [{ time: 60, accepted: true }], acTime: 60 },
          { attempts: [{ time: 250, accepted: true }], acTime: 250 },
          { attempts: [], acTime: null },
        ]),
      ],
    });

    const finished = finishScrollboard(createScrollboard(match));
    const t2 = finished.rows.find(r => r.id === 't2')!;
    const t1 = finished.rows.find(r => r.id === 't1')!;
    expect(t2.problems[1].firstBlood).toBe(true);
    expect(t1.problems[1].firstBlood).toBe(false);
    expect(finished.rows).toEqual(computeStandings(match, false));
  });
});
