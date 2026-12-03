import { describe, expect, it } from 'vitest';
import type { CardDefinition } from '../content/types';
import { evaluateTable, resolveSubmission } from './scoring';
import type { Match, Problem, TableCard } from './types';

function makeCardDef(partial: Partial<CardDefinition> & Pick<CardDefinition, 'id' | 'type'>): CardDefinition {
  return {
    name: partial.name ?? partial.id,
    rarity: partial.rarity ?? 1,
    score: partial.score ?? (partial.type === 'algorithm' ? 400 : 0),
    time: partial.time ?? 4,
    categories: partial.categories ?? (partial.type === 'algorithm' ? ['基础算法'] : []),
    joke: 'test',
    art: 'grid',
    ...partial,
  };
}

function makeTableCard(
  uid: string,
  cardId: string,
  overrides: Partial<TableCard> = {},
): TableCard {
  return {
    uid,
    cardId,
    progress: 4,
    duration: null,
    active: true,
    ...overrides,
  };
}

function makeProblem(overrides: Partial<Problem> = {}): Problem {
  return {
    id: 'problem-0',
    label: 'A',
    name: 'Test Problem',
    difficulty: 1200,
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

function makeMatch(overrides: Partial<Match> = {}): Match {
  return {
    id: 'match-1',
    eventId: 'regional',
    ascension: 0,
    modifiers: [],
    time: 100,
    paused: false,
    status: 'playing',
    currentProblem: 0,
    codingProblems: [],
    codingSlots: 1,
    reshuffleCount: 0,
    freezeTime: 240,
    tableLimit: 5,
    problems: [makeProblem()],
    hand: [],
    deck: [],
    discard: [],
    drawProgress: 0,
    globalEffects: {},
    opponents: [],
    randomState: 123456789,
    feedback: null,
    ...overrides,
  };
}

describe('评分与风险计算 (scoring)', () => {
  it('只有激活卡贡献分数和倍率，而所有牌桌卡均计入有效耗时', () => {
    const lookup: Record<string, CardDefinition> = {
      a1: makeCardDef({ id: 'a1', type: 'algorithm', score: 400, time: 5, categories: ['基础算法'] }),
      a2: makeCardDef({ id: 'a2', type: 'algorithm', score: 600, time: 8, categories: ['基础算法'] }),
    };
    const match = makeMatch({
      problems: [
        makeProblem({
          table: [
            makeTableCard('u1', 'a1', { active: true, duration: 4 }),
            makeTableCard('u2', 'a2', { active: false, duration: null }),
          ],
        }),
      ],
    });
    const ev = evaluateTable(match, 0, lookup);
    expect(ev.baseScore).toBe(400);
    expect(ev.comboMult).toBe(1);
    expect(ev.totalScore).toBe(400);
    expect(ev.effectiveTime).toBe(12);
    expect(ev.cardOutputs.u1.score).toBe(400);
    expect(ev.cardOutputs.u2.score).toBe(0);
  });

  it('专题连击分别按 2/3/4 张匹配激活算法卡提供 ×1.10 / ×1.22 / ×1.35', () => {
    const lookup: Record<string, CardDefinition> = {
      alg: makeCardDef({ id: 'alg', type: 'algorithm', score: 300, time: 3, categories: ['图论'] }),
      other: makeCardDef({ id: 'other', type: 'algorithm', score: 300, time: 3, categories: ['数学'] }),
    };
    const makeWithCount = (matching: number, nonMatching = 0) =>
      makeMatch({
        problems: [
          makeProblem({
            categories: ['图论'],
            table: [
              ...Array.from({ length: matching }, (_, i) => makeTableCard(`m${i}`, 'alg')),
              ...Array.from({ length: nonMatching }, (_, i) => makeTableCard(`n${i}`, 'other')),
            ],
          }),
        ],
      });

    const ev2 = evaluateTable(makeWithCount(2, 1), 0, lookup);
    expect(ev2.comboMult).toBe(1.1);
    expect(ev2.synergyNotes).toContain('专题连击 ×1.10');

    const ev3 = evaluateTable(makeWithCount(3), 0, lookup);
    expect(ev3.comboMult).toBe(1.22);
    expect(ev3.synergyNotes).toContain('专题连击 ×1.22');

    const ev4 = evaluateTable(makeWithCount(4), 0, lookup);
    expect(ev4.comboMult).toBe(1.35);
    expect(ev4.synergyNotes).toContain('专题连击 ×1.35');
  });

  it('支持 requires-left、boost-right (next 与 all-right) 与 anchor (first 与 last)', () => {
    const lookup: Record<string, CardDefinition> = {
      starter: makeCardDef({
        id: 'starter',
        type: 'algorithm',
        score: 300,
        tags: ['sort'],
        categories: ['基础算法'],
        ability: { kind: 'anchor', position: 'first', mult: 0.1 },
      }),
      boosterNext: makeCardDef({
        id: 'boosterNext',
        type: 'algorithm',
        score: 300,
        categories: ['基础算法'],
        ability: { kind: 'boost-right', scope: 'next', scoreBonus: 150, mult: 0.1 },
      }),
      boosterAll: makeCardDef({
        id: 'boosterAll',
        type: 'algorithm',
        score: 300,
        categories: ['数据结构'],
        ability: { kind: 'boost-right', scope: 'all-right', category: '基础算法', scoreBonus: 100 },
      }),
      searcher: makeCardDef({
        id: 'searcher',
        type: 'algorithm',
        score: 400,
        tags: ['search'],
        categories: ['基础算法'],
        ability: { kind: 'requires-left', tag: 'sort', scoreBonus: 120, mult: 0.15 },
      }),
      finisher: makeCardDef({
        id: 'finisher',
        type: 'algorithm',
        score: 500,
        tags: ['offline'],
        categories: ['基础算法'],
        ability: { kind: 'anchor', position: 'last', perLeftScore: 50, perLeftMult: 0.05 },
      }),
    };

    const match = makeMatch({
      problems: [
        makeProblem({
          categories: ['基础算法'],
          table: [
            makeTableCard('u1', 'starter'),
            makeTableCard('u2', 'boosterNext'),
            makeTableCard('u3', 'boosterAll'),
            makeTableCard('u4', 'searcher'),
            makeTableCard('u5', 'finisher'),
          ],
        }),
      ],
    });

    const ev = evaluateTable(match, 0, lookup);
    // u1: 300 (+0.1 mult)
    // u2: 300 (queues next +150, +0.1 mult)
    // u3: 300 * 0.5 = 150 (consumes next +150, +0.1 mult; queues all-right 基础算法 +100)
    // u4: 400 + 100 (all-right) + 120 (requires-left sort) = 620 (+0.15 mult)
    // u5: 500 + 100 (all-right) + 4*50 (anchor last) = 800 (+4*0.05 = +0.20 mult)
    // topic combo: 4 matching alg cards -> +0.35 mult
    expect(ev.cardOutputs.u1.score).toBe(300);
    expect(ev.cardOutputs.u3.score).toBe(300);
    expect(ev.cardOutputs.u4.score).toBe(620);
    expect(ev.cardOutputs.u5.score).toBe(800);
    expect(ev.baseScore).toBe(300 + 300 + 300 + 620 + 800);
    expect(ev.comboMult).toBeCloseTo(1 + 0.1 + 0.1 + 0.15 + 0.2 + 0.35, 6);
  });

  it('支持 synergy、rainbow、mismatch-override、volatile 与 retry-scaling', () => {
    const lookup: Record<string, CardDefinition> = {
      syn: makeCardDef({
        id: 'syn',
        type: 'algorithm',
        score: 400,
        tags: ['poly'],
        categories: ['数学'],
        ability: { kind: 'synergy', by: 'tag', perCardScore: 80, perCardMult: 0.08 },
      }),
      rbw: makeCardDef({
        id: 'rbw',
        type: 'algorithm',
        score: 400,
        tags: ['poly'],
        categories: ['DP'],
        ability: { kind: 'rainbow', perCategoryScore: 50, perCategoryMult: 0.05 },
      }),
      ovr: makeCardDef({
        id: 'ovr',
        type: 'algorithm',
        score: 500,
        categories: ['图论'],
        ability: { kind: 'mismatch-override', factor: 0.9, matchFactor: 1.1 },
      }),
      vol: makeCardDef({
        id: 'vol',
        type: 'algorithm',
        score: 500,
        categories: ['数学'],
        ability: { kind: 'volatile', minFactor: 0.6, maxFactor: 1.4 },
      }),
      ret: makeCardDef({
        id: 'ret',
        type: 'algorithm',
        score: 300,
        categories: ['数学'],
        ability: { kind: 'retry-scaling', perFailMult: 0.12, waReductionPerFail: 0.05 },
      }),
    };

    const match = makeMatch({
      problems: [
        makeProblem({
          categories: ['数学'],
          attempts: [
            { time: 30, result: 'WA', verdict: 'WA', score: 900 },
            { time: 50, result: 'WA', verdict: 'TLE', score: 900 },
          ],
          table: [
            makeTableCard('u1', 'syn'),
            makeTableCard('u2', 'rbw'),
            makeTableCard('u3', 'ovr'),
            makeTableCard('u4', 'vol', { roll: 1.2 }),
            makeTableCard('u5', 'ret'),
          ],
        }),
      ],
    });

    const ev = evaluateTable(match, 0, lookup);
    // syn: 400 + 2*80 = 560, +0.16 mult
    // rbw: 400*0.5 + 3*50 (数学, DP, 图论) = 350, +0.15 mult
    // ovr: 500*0.9 = 450 (and mismatch-override does NOT trigger 0.03 RE risk!)
    // vol: 500*1.2 = 600
    // ret: 300, +2*0.12 = +0.24 mult, -0.10 WA risk
    expect(ev.cardOutputs.u1.score).toBe(560);
    expect(ev.cardOutputs.u2.score).toBe(350);
    expect(ev.cardOutputs.u3.score).toBe(450);
    expect(ev.cardOutputs.u4.score).toBe(600);
    expect(ev.risks.re).toBe(0.03); // only rbw (DP) is non-override mismatch
  });

  it('theme-focus 词条为匹配主题类别的算法卡提供 +12% 加成', () => {
    const lookup: Record<string, CardDefinition> = {
      geo: makeCardDef({ id: 'geo', type: 'algorithm', score: 500, categories: ['计算几何'] }),
    };
    const match = makeMatch({
      modifiers: ['theme-focus'],
      themeCategory: '计算几何',
      problems: [
        makeProblem({
          categories: ['计算几何'],
          table: [makeTableCard('u1', 'geo')],
        }),
      ],
    });
    const ev = evaluateTable(match, 0, lookup);
    expect(ev.baseScore).toBe(560);
    expect(ev.totalScore).toBe(560);
  });

  it('blueprint 复制紧邻前一张激活算法卡的基础分与能力，并正确处理技巧卡', () => {
    const lookup: Record<string, CardDefinition> = {
      alg: makeCardDef({
        id: 'alg',
        type: 'algorithm',
        score: 500,
        tags: ['dp-opt'],
        categories: ['DP'],
        ability: { kind: 'synergy', by: 'tag', target: 'dp-opt', perCardScore: 100 },
      }),
      bp: makeCardDef({
        id: 'bp',
        type: 'technique',
        score: 0,
        categories: [],
        effect: { kind: 'blueprint' },
      }),
      mult: makeCardDef({
        id: 'mult',
        type: 'technique',
        score: 0,
        categories: [],
        effect: { kind: 'multiplier', amount: 0.2 },
      }),
      dice: makeCardDef({
        id: 'dice',
        type: 'technique',
        score: 0,
        categories: [],
        effect: { kind: 'dice', sides: 6, unit: 150, sixBonusMult: 0.2 },
      }),
    };

    const match = makeMatch({
      problems: [
        makeProblem({
          categories: ['DP'],
          table: [
            makeTableCard('u1', 'alg'),
            makeTableCard('u2', 'bp'),
            makeTableCard('u3', 'mult'),
            makeTableCard('u4', 'dice', { dice: 900 }),
          ],
        }),
      ],
    });
    const ev = evaluateTable(match, 0, lookup);
    // alg: 500 + 100 = 600
    // bp copies alg: 500 + 100 = 600
    // dice: +900 base, +0.2 techMult (since 900 === 6 * 150)
    // mult: +0.2 techMult
    expect(ev.cardOutputs.u1.score).toBe(600);
    expect(ev.cardOutputs.u2.score).toBe(600);
    expect(ev.baseScore).toBe(2100);
    expect(ev.techMult).toBe(1.4);
    expect(ev.totalScore).toBe(Math.floor(2100 * 1 * 1.4));
  });

  it('follow-board 只计算封榜前可见的对手 AC 且 precise-debug/memory-gc/const-opt/stress-test 正确生效', () => {
    const lookup: Record<string, CardDefinition> = {
      alg: makeCardDef({
        id: 'alg',
        type: 'algorithm',
        score: 400,
        time: 25,
        categories: ['图论'], // mismatch against 基础算法 -> 0.03 RE
        risk: { re: 0.04, mle: 0.05, tle: 0.05, wa: 0.05 },
      }),
      fb: makeCardDef({
        id: 'fb',
        type: 'technique',
        effect: { kind: 'follow-board', minSolved: 2, difficultyRatio: 0.35, fbTimeFactor: 0.75 },
      }),
      st: makeCardDef({
        id: 'st',
        type: 'technique',
        effect: { kind: 'stress-test', waFactor: 0.5 },
      }),
      gc: makeCardDef({
        id: 'gc',
        type: 'technique',
        effect: { kind: 'memory-gc' },
      }),
      co: makeCardDef({
        id: 'co',
        type: 'technique',
        effect: { kind: 'const-opt', timeFactor: 0.8 },
      }),
      pd: makeCardDef({
        id: 'pd',
        type: 'technique',
        effect: { kind: 'precise-debug', retryScoreBonus: 300 },
      }),
    };

    const opponents = [
      { id: 't1', name: 'T1', strength: 1500, preference: 'DP' as const, order: [0], target: 1, nextAction: 300, results: [{ attempts: [{ time: 120, accepted: true }], acTime: 120 }] },
      { id: 't2', name: 'T2', strength: 1500, preference: 'DP' as const, order: [0], target: 1, nextAction: 300, results: [{ attempts: [{ time: 250, accepted: true }], acTime: 250 }] },
      { id: 't3', name: 'T3', strength: 1500, preference: 'DP' as const, order: [0], target: 1, nextAction: 300, results: [{ attempts: [{ time: 260, accepted: true }], acTime: 260 }] },
    ];

    const match = makeMatch({
      time: 280,
      freezeTime: 240,
      opponents,
      problems: [
        makeProblem({
          difficulty: 1000,
          categories: ['基础算法'],
          table: [makeTableCard('u1', 'alg'), makeTableCard('u2', 'fb'), makeTableCard('u3', 'st')],
        }),
      ],
    });

    // Only 1 opponent AC'd before freezeTime 240 -> minSolved=2 NOT met
    const evBefore = evaluateTable(match, 0, lookup);
    expect(evBefore.cardOutputs.u2.score).toBe(0);
    expect(evBefore.revealedChance).toBe(true);
    expect(evBefore.risks.re).toBeCloseTo(0.07, 6);
    expect(evBefore.risks.mle).toBeCloseTo(0.05, 6);
    expect(evBefore.risks.tle).toBeGreaterThan(0.05);

    // Add 2nd visible pre-freeze opponent solve + memory-gc + const-opt + precise-debug + prior fail
    opponents[1].results[0] = { attempts: [{ time: 200, accepted: true }], acTime: 200 };
    match.problems[0].attempts.push({ time: 100, result: 'WA', verdict: 'WA', score: 200 });
    match.problems[0].table.push(makeTableCard('u4', 'gc'), makeTableCard('u5', 'co'), makeTableCard('u6', 'pd'));

    const evAfter = evaluateTable(match, 0, lookup);
    expect(evAfter.cardOutputs.u2.score).toBe(350);
    expect(evAfter.cardOutputs.u6.score).toBe(300);
    expect(evAfter.risks.re).toBe(0);
    expect(evAfter.risks.mle).toBe(0);
    expect(evAfter.risks.tle).toBe(0);
    expect(evAfter.risks.wa).toBe(0);
    expect(evAfter.risks.acceptChance).toBe(1);
  });

  it('重排牌桌改变结果时生成不同的 signature', () => {
    const lookup: Record<string, CardDefinition> = {
      a: makeCardDef({ id: 'a', type: 'algorithm', score: 300, tags: ['sort'] }),
      b: makeCardDef({
        id: 'b',
        type: 'algorithm',
        score: 400,
        ability: { kind: 'requires-left', tag: 'sort', scoreBonus: 200 },
      }),
    };
    const match = makeMatch({
      problems: [
        makeProblem({
          table: [makeTableCard('u1', 'a'), makeTableCard('u2', 'b')],
        }),
      ],
    });
    const ev1 = evaluateTable(match, 0, lookup);
    match.problems[0].table = [makeTableCard('u2', 'b'), makeTableCard('u1', 'a')];
    const ev2 = evaluateTable(match, 0, lookup);
    expect(ev1.totalScore).toBe(990);
    expect(ev2.totalScore).toBe(770);
    expect(ev1.signature).not.toBe(ev2.signature);
  });

  it('resolveSubmission 按 RE -> MLE -> TLE -> WA 顺序判定并输出对应诊断提示', () => {
    const lookup: Record<string, CardDefinition> = {
      risky: makeCardDef({
        id: 'risky',
        type: 'algorithm',
        score: 1200,
        categories: ['基础算法'],
        risk: { re: 0.5 },
      }),
      safe: makeCardDef({
        id: 'safe',
        type: 'algorithm',
        score: 2000,
        categories: ['基础算法'],
      }),
    };

    const reMatch = makeMatch({
      problems: [makeProblem({ difficulty: 800, table: [makeTableCard('u1', 'risky')] })],
    });
    // Find a seed whose first LCG step < 0.5
    let reFound = false;
    for (let s = 1; s < 50; s++) {
      const res = resolveSubmission(reMatch, 0, { randomState: s }, lookup);
      if (res.verdict === 'RE') {
        expect(res.accepted).toBe(false);
        expect(res.text).toContain('RE');
        reFound = true;
        break;
      }
    }
    expect(reFound).toBe(true);

    const acMatch = makeMatch({
      problems: [makeProblem({ difficulty: 800, table: [makeTableCard('u1', 'safe')] })],
    });
    const acRes = resolveSubmission(acMatch, 0, { randomState: 1 }, lookup);
    expect(acRes.verdict).toBe('AC');
    expect(acRes.accepted).toBe(true);
    expect(acRes.text).toBe('过了，别碰它。');
  });

  it('正确计算 Ascension 与词条的 MLE/TLE 风险、debugStacks 上限 0.18 与 0.95 风险封顶', () => {
    const lookup: Record<string, CardDefinition> = {
      heavy: makeCardDef({
        id: 'heavy',
        type: 'algorithm',
        score: 500,
        time: 20,
        categories: ['基础算法'],
        risk: { mle: 0.9, tle: 0.9, wa: 0.95 },
      }),
      light: makeCardDef({
        id: 'light',
        type: 'algorithm',
        score: 1200,
        time: 4,
        categories: ['基础算法'],
      }),
    };

    const clampedMatch = makeMatch({
      ascension: 5,
      modifiers: ['tight-ml', 'tight-tl'],
      problems: [
        makeProblem({
          difficulty: 2000,
          table: [
            makeTableCard('u1', 'heavy'),
            makeTableCard('u2', 'light'),
            makeTableCard('u3', 'light'),
            makeTableCard('u4', 'light'),
            makeTableCard('u5', 'light'),
          ],
        }),
      ],
    });
    const evClamped = evaluateTable(clampedMatch, 0, lookup);
    expect(evClamped.risks.mle).toBe(0.95);
    expect(evClamped.risks.tle).toBe(0.95);
    expect(evClamped.risks.wa).toBe(0.95);

    const mleCheck = evaluateTable(
      makeMatch({
        ascension: 5, // +0.06
        modifiers: ['tight-ml'], // +0.08
        problems: [
          makeProblem({
            table: [
              makeTableCard('u1', 'light'),
              makeTableCard('u2', 'light'),
              makeTableCard('u3', 'light'),
              makeTableCard('u4', 'light'),
              makeTableCard('u5', 'light'), // len >= 5 -> +0.06
            ],
          }),
        ],
      }),
      0,
      lookup,
    );
    expect(mleCheck.risks.mle).toBeCloseTo(0.2, 6);

    const debugCap3 = evaluateTable(
      makeMatch({ problems: [makeProblem({ difficulty: 1200, debugStacks: 3, table: [makeTableCard('u1', 'light')] })] }),
      0,
      lookup,
    );
    const debugCap5 = evaluateTable(
      makeMatch({ problems: [makeProblem({ difficulty: 1200, debugStacks: 5, table: [makeTableCard('u1', 'light')] })] }),
      0,
      lookup,
    );
    expect(debugCap3.risks.wa).toBe(debugCap5.risks.wa);
  });

  it('为 boost、requires、blueprint 与 synergy 生成对应的 synergyLinks，未激活时为空', () => {
    const lookup: Record<string, CardDefinition> = {
      sort1: makeCardDef({
        id: 'sort1',
        type: 'algorithm',
        score: 300,
        tags: ['sort'],
        categories: ['基础算法'],
        ability: { kind: 'boost-right', scope: 'next', scoreBonus: 100, mult: 0.1 },
      }),
      sort2: makeCardDef({
        id: 'sort2',
        type: 'algorithm',
        score: 350,
        tags: ['sort'],
        categories: ['基础算法'],
      }),
      searcher: makeCardDef({
        id: 'searcher',
        type: 'algorithm',
        score: 400,
        tags: ['search'],
        categories: ['基础算法'],
        ability: { kind: 'requires-left', tag: 'sort', scoreBonus: 120, mult: 0.1 },
      }),
      synA: makeCardDef({
        id: 'synA',
        type: 'algorithm',
        score: 350,
        tags: ['poly'],
        categories: ['数学'],
        ability: { kind: 'synergy', by: 'tag', target: 'poly', perCardScore: 60 },
      }),
      synB: makeCardDef({
        id: 'synB',
        type: 'algorithm',
        score: 350,
        tags: ['poly'],
        categories: ['数学'],
      }),
      bp: makeCardDef({
        id: 'bp',
        type: 'technique',
        score: 0,
        categories: [],
        effect: { kind: 'blueprint' },
      }),
    };

    // Unactivated cards produce no synergyLinks
    const inactiveEval = evaluateTable(
      makeMatch({
        problems: [
          makeProblem({
            categories: ['基础算法'],
            table: [
              makeTableCard('u1', 'sort1', { active: false }),
              makeTableCard('u2', 'searcher', { active: false }),
              makeTableCard('u3', 'bp', { active: false }),
            ],
          }),
        ],
      }),
      0,
      lookup,
    );
    expect(inactiveEval.synergyLinks).toEqual([]);

    // Active boost + requires-left (picks rightmost matching left card u2 over u1) + blueprint + synergy
    const activeEval = evaluateTable(
      makeMatch({
        problems: [
          makeProblem({
            categories: ['基础算法', '数学'],
            table: [
              makeTableCard('u1', 'sort1'),
              makeTableCard('u2', 'sort2'),
              makeTableCard('u3', 'searcher'),
              makeTableCard('u4', 'bp'),
              makeTableCard('u5', 'synB'),
              makeTableCard('u6', 'synA'),
            ],
          }),
        ],
      }),
      0,
      lookup,
    );

    expect(activeEval.synergyLinks).toContainEqual({
      fromUid: 'u1',
      toUid: 'u2',
      label: '赋能',
      kind: 'boost',
    });
    expect(activeEval.synergyLinks).toContainEqual({
      fromUid: 'u2',
      toUid: 'u3',
      label: '前置',
      kind: 'requires',
    });
    expect(activeEval.synergyLinks).toContainEqual({
      fromUid: 'u3',
      toUid: 'u4',
      label: '灵感复制',
      kind: 'blueprint',
    });
    expect(activeEval.synergyLinks).toContainEqual({
      fromUid: 'u5',
      toUid: 'u6',
      label: '共鸣',
      kind: 'synergy',
    });

    // Single synergy card alone on table has no partner -> no self-link
    const soloSynEval = evaluateTable(
      makeMatch({
        problems: [
          makeProblem({
            categories: ['数学'],
            table: [makeTableCard('u1', 'synA')],
          }),
        ],
      }),
      0,
      lookup,
    );
    expect(soloSynEval.synergyLinks).toEqual([]);
  });
});
