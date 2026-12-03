import { describe, expect, it } from 'vitest';
import { cards, events } from '../content/data';
import {
  acceptanceChance,
  act,
  advanceJudging,
  advanceMatch,
  availableEvents,
  canStartMatch,
  canSubmit,
  cardById,
  collectCard,
  createProfile,
  fatigueLevel,
  nextSeason,
  openPack,
  rollPack,
  setAscension,
  setDeck,
  setPaused,
  settleMatch,
  standings,
  startMatch,
  tableScore,
} from './engine';
import { evaluateTable } from './scoring';
import type { Match, TableCard } from './types';

const testDeck = [
  'enumerate', 'binary-search', 'quick-sort', 'two-pointers', 'prefix-sum',
  'gcd', 'sieve', 'bfs', 'dfs', 'knapsack', 'template', 'coffee',
].flatMap(id => [id, id]);

function profileWithDeck() {
  const profile = createProfile();
  profile.deck = [...testDeck];
  for (const id of testDeck) profile.collection[id] = (profile.collection[id] ?? 0) + 1;
  return profile;
}

function match(eventId = 'school', seed = 1234): Match {
  const game = startMatch(profileWithDeck(), eventId, seed);
  game.opponents = [];
  return game;
}

function ready(game: Match, index = game.currentProblem) {
  game.problems[index].readProgress = game.problems[index].readTime;
}

function table(cardId: string, uid = cardId, active = true): TableCard {
  return {
    uid,
    cardId,
    progress: active ? cardById[cardId].time : 0,
    duration: active ? cardById[cardId].time : null,
    active,
  };
}

function withHand(game: Match, ids: string[]) {
  game.hand = ids.map((cardId, i) => ({ cardId, uid: `test-${i}` }));
  return game;
}

function rngSequence(values: number[]) {
  let i = 0;
  return () => values[i++ % values.length];
}

describe('v2 档案初始化、进阶与开赛限制', () => {
  it('createProfile 返回 v2 档案，含初始卡包、进阶字段与赛季词条', () => {
    const profile = createProfile();
    expect(profile.version).toBe(2);
    expect(profile.ascension).toBe(0);
    expect(profile.maxAscensionUnlocked).toBe(0);
    expect(profile.season).toBe(2026);
    expect(profile.collection).toEqual({});
    expect(profile.deck).toEqual([]);
    expect(profile.packs).toHaveLength(8);
    expect(new Set(profile.packs.map(p => p.id)).size).toBe(8);
    expect(profile.packs.every(p => p.eventId === 'starter' && p.guarantee === 0)).toBe(true);
    expect(Object.keys(profile.seasonModifiers)).toEqual(events.map(e => e.id));
    expect(profile.seasonModifiers.school).toEqual([]);
    expect(profile.seasonModifiers.regional).toHaveLength(1);
    expect(profile.seasonModifiers.wf).toHaveLength(2);
    expect(nextSeason(profile)).toBe(profile);
  });

  it('canStartMatch 要求卡组至少 1 张且至多 32 张', () => {
    const profile = createProfile();
    expect(canStartMatch(profile)).toBe(false);
    profile.collection.enumerate = 33;
    expect(canStartMatch({ ...profile, deck: ['enumerate'] })).toBe(true);
    expect(canStartMatch({ ...profile, deck: Array(32).fill('enumerate') })).toBe(true);
    expect(canStartMatch({ ...profile, deck: Array(33).fill('enumerate') })).toBe(false);
  });

  it('组卡不超过收藏或 32 张，允许实际持有的同名复数', () => {
    const profile = profileWithDeck();
    expect(setDeck(profile, ['enumerate', 'enumerate']).deck).toHaveLength(2);
    expect(setDeck(profile, ['enumerate', 'enumerate', 'enumerate'])).toBe(profile);
    expect(setDeck(profile, [...profile.deck, 'enumerate'])).toBe(profile);
    profile.collection.enumerate = 33;
    expect(setDeck(profile, Array(32).fill('enumerate')).deck).toHaveLength(32);
    expect(setDeck(profile, Array(33).fill('enumerate'))).toBe(profile);
  });

  it('WF 夺牌解锁下一进阶等级（最高 10），setAscension 遵守范围与赛季开打前锁定', () => {
    let profile = createProfile();
    // 未解锁前不能切到进阶 1
    expect(setAscension(profile, 1).ascension).toBe(0);

    // 仅 WF 夺牌且当前 ascension === maxAscensionUnlocked 时解锁下一级
    const wfMatch = startMatch(profile, 'wf', 42);
    wfMatch.status = 'finished';
    wfMatch.problems[0].acTime = 30;
    wfMatch.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 2000 }];
    wfMatch.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    profile = settleMatch(profile, wfMatch).profile;
    expect(profile.maxAscensionUnlocked).toBe(1);

    // 新赛季未开赛前可自由切换进阶
    profile = nextSeason(profile);
    profile = setAscension(profile, 1);
    expect(profile.ascension).toBe(1);
    // 越界夹紧
    expect(setAscension(profile, 5).ascension).toBe(1);
    expect(setAscension(profile, -2).ascension).toBe(0);

    // 在 Lv.10 夺牌不会超过 10
    const maxed = { ...profile, ascension: 10, maxAscensionUnlocked: 10 };
    const wf10 = startMatch(maxed, 'wf', 7);
    wf10.status = 'finished';
    wf10.problems[0].acTime = 30;
    wf10.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 2000 }];
    wf10.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    expect(settleMatch(maxed, wf10).profile.maxAscensionUnlocked).toBe(10);

    // 赛季已开赛（playedEvents 非空或 mainIndex > 0）后锁定进阶切换
    const midSeason = { ...profile, maxAscensionUnlocked: 3, playedEvents: ['school'] };
    expect(setAscension(midSeason, 2)).toBe(midSeason);
    const mainAdvanced = { ...profile, maxAscensionUnlocked: 3, mainIndex: 1 };
    expect(setAscension(mainAdvanced, 2)).toBe(mainAdvanced);
  });
});

describe('比赛基础流程与三机一人位（Coding Slots）', () => {
  it('24 张卡组开场 8 手牌和 16 牌库，不减收藏', () => {
    const profile = profileWithDeck();
    const game = startMatch(profile, 'school', 1);
    expect(profile.deck).toEqual(testDeck);
    expect(game.hand).toHaveLength(8);
    expect(game.deck).toHaveLength(16);
    expect(new Set([...game.hand, ...game.deck].map(card => card.uid)).size).toBe(24);
    expect(Object.values(profile.collection).reduce((a, b) => a + b)).toBe(24);
  });

  it('每站题数、难度范围和读题时间符合赛事配置，题号不按难度排序', () => {
    for (const event of events) {
      const game = startMatch(createProfile(), event.id, 777);
      expect(game.problems).toHaveLength(event.problems);
      expect(game.opponents).toHaveLength(event.teams - 1);
      expect(new Set(game.opponents.map(team => team.name)).size).toBe(event.teams - 1);
      const minRead = Math.max(1, 2 + (event.readTimeDelta ?? 0));
      const maxRead = Math.max(1, 5 + (event.readTimeDelta ?? 0));
      expect(
        game.problems.every(
          p =>
            p.difficulty >= event.minDifficulty &&
            p.difficulty <= event.maxDifficulty &&
            Number.isInteger(p.readTime) &&
            p.readTime >= minRead &&
            p.readTime <= maxRead,
        ),
      ).toBe(true);
      expect(game.problems.map(p => p.difficulty)).not.toEqual(
        game.problems.map(p => p.difficulty).sort((a, b) => a - b),
      );
    }
  });

  it('读题前不能打牌；切题暂停原题读题进度', () => {
    let game = match();
    const hand = game.hand.map(card => card.uid);
    game = act(game, { type: 'play', uids: hand });
    expect(game.hand.map(card => card.uid)).toEqual(hand);
    game = advanceMatch(game, 1);
    game = act(game, { type: 'switch', problem: 1 });
    game = advanceMatch(game, 2);
    expect(game.problems[0].readProgress).toBe(1);
    expect(game.problems[1].readProgress).toBe(2);
    game = act(game, { type: 'switch', problem: 0 });
    game = advanceMatch(game, 20);
    expect(game.problems[0].readProgress).toBe(game.problems[0].readTime);
  });

  it('单机位时向两题出牌会排队第二题，focus-coding 抢占并保留进度，完成后自动推进队列', () => {
    let game = withHand(match(), ['enumerate', 'enumerate']);
    ready(game, 0);
    ready(game, 1);
    expect(game.codingSlots).toBe(1);

    // 题 0 先占用唯一机位
    game = act(game, { type: 'play', uids: ['test-0'] });
    expect(game.codingProblems).toEqual([0]);
    expect(game.problems[0].table[0].duration).toBe(4);

    // 切到题 1 出牌进入等待队列
    game = act(game, { type: 'switch', problem: 1 });
    game = act(game, { type: 'play', uids: ['test-1'] });
    expect(game.codingProblems).toEqual([0]);
    expect(game.problems[1].codingQueuedAt).toBe(0);
    expect(game.problems[1].table[0].duration).toBeNull();

    // 推进 2 分钟：只推进题 0，题 1 仍在等待
    game = advanceMatch(game, 2);
    expect(game.problems[0].table[0].progress).toBe(2);
    expect(game.problems[1].table[0].progress).toBe(0);

    // focus-coding 抢占到题 1，保留题 0 已写进度并开始题 1
    game = act(game, { type: 'focus-coding', problem: 1 });
    expect(game.codingProblems).toEqual([1]);
    expect(game.problems[0].codingQueuedAt).toBe(2);
    expect(game.problems[0].table[0].progress).toBe(2);
    expect(game.problems[1].table[0].duration).toBe(4);

    // 推进 4 分钟：题 1 写完，题 0 自动重回机位并从进度 2 继续
    game = advanceMatch(game, 4);
    expect(game.problems[1].table[0].active).toBe(true);
    expect(game.codingProblems).toEqual([0]);
    game = advanceMatch(game, 2);
    expect(game.problems[0].table[0].active).toBe(true);
    expect(game.codingProblems).toEqual([]);
  });

  it('AC 释放机位并自动推进队列中的下一题', () => {
    let game = withHand(match(), ['enumerate', 'precise-debug', 'enumerate']);
    ready(game, 0);
    ready(game, 1);
    game.problems[0].difficulty = 800;
    // 题 0 出牌，同时只推进到只剩激活卡待提交（通过构造已激活牌直接提交，题 1 排队）
    game = act(game, { type: 'switch', problem: 1 });
    game = act(game, { type: 'play', uids: ['test-2'] }); // 题 1 占住机位
    game = advanceMatch(game, 1);
    expect(game.codingProblems).toEqual([1]);

    // 切回题 0 抢占并再排队
    game = act(game, { type: 'switch', problem: 0 });
    game = act(game, { type: 'play', uids: ['test-0', 'test-1'] });
    expect(game.problems[0].codingQueuedAt).toBe(1);
    game = act(game, { type: 'focus-coding', problem: 0 });
    expect(game.codingProblems).toEqual([0]);
    expect(game.problems[1].codingQueuedAt).toBe(1);

    // 推进到题 0 两张卡都激活，立即提交 AC -> 题 1 自动补入 codingProblems
    game = advanceMatch(game, 7);
    expect(game.problems[0].table.every(c => c.active)).toBe(true);
    // test-1 激活后，codingProblems 清空并自动把排队的题 1 顶上来
    expect(game.codingProblems).toEqual([1]);

    // 若题 0 还有未完成卡时直接 AC（构造情形）：AC 也会移除题 0 并推进题 2
    let game2 = withHand(match(), ['enumerate']);
    ready(game2, 0);
    ready(game2, 2);
    game2.problems[0].difficulty = 800;
    game2.problems[0].table = [table('precise-debug'), table('template')];
    game2.problems[2].table = [table('enumerate', 'q2', false)];
    game2.problems[2].codingQueuedAt = 5;
    game2.codingProblems = [0];
    game2 = act(game2, { type: 'submit' });
    game2 = advanceJudging(game2, 5000);
    expect(game2.problems[0].acTime).toBe(0);
    expect(game2.codingProblems).toEqual([2]);
  });

  it('dual-coding（双线程上机）将并发机位扩展至 2，到期后缩回 1', () => {
    let game = withHand(match(), ['dual-coding', 'enumerate', 'quick-sort']);
    ready(game, 0);
    ready(game, 1);
    game = act(game, { type: 'play', uids: ['test-0', 'test-1'] });
    game = act(game, { type: 'switch', problem: 1 });
    game = act(game, { type: 'play', uids: ['test-2'] });
    expect(game.codingProblems).toEqual([0]);
    expect(game.problems[1].codingQueuedAt).toBe(0);

    // 3 分钟后 dual-coding 生效：codingSlots 变为 2，题 1 自动并入并发编码
    game = advanceMatch(game, 3);
    expect(game.codingSlots).toBe(2);
    expect(game.globalEffects.dualCoding?.expiresAt).toBe(53);
    expect(game.codingProblems).toEqual([0, 1]);
    expect(game.problems[1].table[0].duration).toBe(4);

    // 再推进 2 分钟，两题同时推进进度 2
    game = advanceMatch(game, 2);
    expect(game.problems[0].table[1].progress).toBe(2);
    expect(game.problems[1].table[0].progress).toBe(2);

    // 过期后恢复为 1 机位
    game = withHand(match(), ['dual-coding', 'enumerate', 'quick-sort']);
    ready(game, 0);
    ready(game, 1);
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 3);
    expect(game.codingSlots).toBe(2);
    game = advanceMatch(game, 50);
    expect(game.globalEffects.dualCoding).toBeUndefined();
    expect(game.codingSlots).toBe(1);
  });
});

describe('洗牌疲劳、只读暂停与牌桌重排', () => {
  it('洗牌疲劳免费次数：校赛 2 次、常规赛 1 次、Ascension ≥ 4 为 0 次，超额每层耗时 +12%', () => {
    const school = match('school');
    const regional = match('regional');
    const asc4Profile = { ...profileWithDeck(), ascension: 4, maxAscensionUnlocked: 4 };
    const asc4 = startMatch(asc4Profile, 'school', 1234);
    asc4.opponents = [];

    expect(fatigueLevel(school)).toBe(0);
    school.reshuffleCount = 2;
    expect(fatigueLevel(school)).toBe(0);
    school.reshuffleCount = 3;
    expect(fatigueLevel(school)).toBe(1);

    regional.reshuffleCount = 1;
    expect(fatigueLevel(regional)).toBe(0);
    regional.reshuffleCount = 2;
    expect(fatigueLevel(regional)).toBe(1);

    asc4.reshuffleCount = 1;
    expect(fatigueLevel(asc4)).toBe(1);

    // 疲劳 2 层时（school reshuffleCount = 4），4 分钟基础牌变为 4 * 1.24 = 4.96 分钟
    let fatigued = withHand(match('school'), ['enumerate']);
    fatigued.reshuffleCount = 4;
    ready(fatigued);
    fatigued = act(fatigued, { type: 'play', uids: ['test-0'] });
    expect(fatigued.problems[0].table[0].duration).toBeCloseTo(4.96, 2);
  });

  it('只读暂停：paused 状态下 act 完全不修改状态，setPaused(false) 正常恢复', () => {
    let game = withHand(match(), ['enumerate', 'quick-sort']);
    ready(game, 0);
    ready(game, 1);
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 2);

    const paused = setPaused(game, true);
    expect(paused.paused).toBe(true);
    expect(advanceMatch(paused, 10)).toBe(paused);
    expect(act(paused, { type: 'switch', problem: 1 })).toBe(paused);
    expect(act(paused, { type: 'play', uids: ['test-1'] })).toBe(paused);
    expect(act(paused, { type: 'discard-hand', uids: ['test-1'] })).toBe(paused);
    expect(act(paused, { type: 'discard-table', uids: ['test-0'] })).toBe(paused);
    expect(act(paused, { type: 'submit' })).toBe(paused);

    const resumed = setPaused(paused, false);
    expect(resumed.paused).toBe(false);
    const after = advanceMatch(resumed, 2);
    expect(after.problems[0].table[0].active).toBe(true);
    expect(after.time).toBe(4);
  });

  it('重排牌桌：改变得分或联动时更新评估并解除 WA 锁；纯无效重排不绕过 WA 锁', () => {
    // 1. 纯重排不影响评估时，不解除 WA 锁
    let noOp = match();
    ready(noOp);
    noOp.problems[0].categories = ['基础算法'];
    noOp.problems[0].table = [table('enumerate'), table('simulation')];
    noOp.problems[0].waRevision = noOp.problems[0].revision;
    const revBefore = noOp.problems[0].revision;

    for (const toIndex of [-1, 2, 0.5]) {
      noOp = act(noOp, { type: 'reorder-table', uid: 'enumerate', toIndex });
    }
    noOp = act(noOp, { type: 'reorder-table', uid: 'enumerate', toIndex: 1 });
    expect(noOp.problems[0].table.map(c => c.uid)).toEqual(['simulation', 'enumerate']);
    expect(noOp.problems[0].revision).toBe(revBefore);
    expect(canSubmit(noOp)).toBe(false);

    // 2. 改变协同顺序时（binary-search 需要左侧 sort），改变得分/联动并解除 WA 锁
    let combo = match();
    ready(combo);
    combo.problems[0].categories = ['基础算法'];
    combo.problems[0].table = [table('binary-search'), table('quick-sort')];
    const evalBefore = evaluateTable(combo, 0);
    combo.problems[0].waRevision = combo.problems[0].revision;
    expect(canSubmit(combo)).toBe(false);

    combo = act(combo, { type: 'reorder-table', uid: 'quick-sort', toIndex: 0 });
    const evalAfter = evaluateTable(combo, 0);
    expect(combo.problems[0].table.map(c => c.uid)).toEqual(['quick-sort', 'binary-search']);
    expect(evalAfter.totalScore).toBeGreaterThan(evalBefore.totalScore);
    expect(evalAfter.synergyNotes.length).toBeGreaterThan(evalBefore.synergyNotes.length);
    expect(combo.problems[0].revision).toBeGreaterThan(combo.problems[0].waRevision!);
    expect(canSubmit(combo)).toBe(true);
  });

  it('满手不积累抽牌次数，弃牌后满 4 分钟才抽，300 分钟结束不再推进', () => {
    let game = advanceMatch(match(), 30);
    expect(game.hand).toHaveLength(8);
    game = act(game, { type: 'discard-hand', uids: [game.hand[0].uid] });
    game = advanceMatch(game, 3);
    expect(game.hand).toHaveLength(7);
    game = advanceMatch(game, 1);
    expect(game.hand).toHaveLength(8);

    const full = startMatch(profileWithDeck(), 'school', 123);
    const whole = advanceMatch(full, 300);
    let stepped = full;
    for (let i = 0; i < 300; i++) stepped = advanceMatch(stepped);
    expect(whole.time).toBe(300);
    expect(whole.status).toBe('finished');
    expect(standings(whole)).toEqual(standings(stepped));
    expect(advanceMatch(whole, 100)).toBe(whole);
    expect(act(whole, { type: 'discard-hand', uids: [whole.hand[0].uid] })).toBe(whole);
  });
});

describe('15 张技巧卡全部效果验证', () => {
  it('template（祖传模板）：总分 +20%', () => {
    const game = match();
    game.problems[0].categories = ['基础算法'];
    game.problems[0].table = [table('enumerate'), table('template')];
    expect(tableScore(game)).toBe(Math.floor(300 * 1.2));
  });

  it('read-notes（读题笔记）：授予 2 次极速读题，接下来两道未读题均 1 分钟读完', () => {
    let game = withHand(match(), ['read-notes']);
    ready(game, 0);
    game.problems[1].readTime = 4;
    game.problems[2].readTime = 5;
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 2);
    expect(game.globalEffects.fastReadsRemaining).toBe(2);

    game = act(game, { type: 'switch', problem: 1 });
    game = advanceMatch(game, 1);
    expect(game.problems[1].readTime).toBe(1);
    expect(game.problems[1].readProgress).toBe(1);
    expect(game.globalEffects.fastReadsRemaining).toBe(1);

    game = act(game, { type: 'switch', problem: 2 });
    game = advanceMatch(game, 1);
    expect(game.problems[2].readTime).toBe(1);
    expect(game.problems[2].readProgress).toBe(1);
    expect(game.globalEffects.fastReadsRemaining).toBeUndefined();
  });

  it('stress-test（暴力对拍）：揭示通过率并将 WA 风险减半', () => {
    const base = match();
    base.problems[0].categories = ['基础算法'];
    base.problems[0].difficulty = 1200;
    base.problems[0].table = [table('enumerate')];
    const withoutStress = evaluateTable(base, 0);
    expect(withoutStress.revealedChance).toBe(false);

    const withStress = structuredClone(base);
    withStress.problems[0].table.push(table('stress-test'));
    const evalStress = evaluateTable(withStress, 0);
    expect(evalStress.revealedChance).toBe(true);
    expect(evalStress.risks.wa).toBeCloseTo(withoutStress.risks.wa * 0.5, 6);
  });

  it('coffee（咖啡）：全局持续 60 分钟卡牌耗时 −25%，到期不影响已开始处理的卡', () => {
    let game = withHand(match(), ['coffee', 'enumerate', 'binary-search']);
    ready(game);
    game = act(game, { type: 'play', uids: ['test-0', 'test-1'] });
    game = advanceMatch(game, 2);
    expect(game.globalEffects.coffee).toEqual({ expiresAt: 62, factor: 0.75 });
    game = advanceMatch(game, 1);
    expect(game.problems[0].table[1]).toMatchObject({ duration: 3, progress: 1 });
  });

  it('const-opt（卡常优化）：本题后续卡牌耗时 −20% 且 TLE 风险清零', () => {
    let game = withHand(match(), ['const-opt', 'quick-sort', 'enumerate']);
    ready(game);
    game.problems[0].difficulty = 800;
    game = act(game, { type: 'play', uids: ['test-0', 'test-1', 'test-2'] });
    game = advanceMatch(game, 2);
    expect(game.problems[0].table[0].active).toBe(true);
    game = advanceMatch(game, 0.5);
    expect(game.problems[0].table[1].duration).toBeCloseTo(4 * 0.8, 2);

    // 高耗时超出预算时，const-opt 仍将 TLE 风险清零
    const heavy = match();
    heavy.problems[0].difficulty = 800;
    heavy.problems[0].table = [
      table('link-cut-tree'),
      table('tree-of-trees'),
      table('persistent-segment-tree'),
      table('const-opt'),
    ];
    expect(evaluateTable(heavy, 0).risks.tle).toBe(0);
  });

  it('fast-io（快读快写）：读题耗时加速且每题首张卡牌耗时 −20%', () => {
    let game = withHand(match(), ['fast-io', 'enumerate']);
    ready(game, 0);
    game.problems[1].readTime = 4;
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 2);
    expect(game.globalEffects.fastIo).toEqual({ expiresAt: 47, readDelta: -1, firstCardFactor: 0.8 });

    // 切到题 1：readTime 4 + (-1) = 3 分钟读完，且第 0 张牌 4 * 0.8 = 3.2 分钟
    game = act(game, { type: 'switch', problem: 1 });
    game = advanceMatch(game, 3);
    expect(game.problems[1].readProgress).toBe(4);
    game = act(game, { type: 'play', uids: ['test-1'] });
    expect(game.problems[1].table[0].duration).toBeCloseTo(3.2, 2);
  });

  it('maimai（舞萌曲谱）：抽牌间隔缩短为 3 分钟，到期恢复 4 分钟', () => {
    let game = withHand(match(), ['maimai']);
    ready(game);
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 4);
    expect(game.globalEffects.draw).toEqual({ expiresAt: 49, interval: 3 });
    const count = game.hand.length;
    game = advanceMatch(game, 2);
    expect(game.hand).toHaveLength(count);
    game = advanceMatch(game, 1);
    expect(game.hand).toHaveLength(count + 1);
    game = advanceMatch(game, 42);
    expect(game.globalEffects.draw).toBeUndefined();
  });

  it('memory-gc（空间回收）：清除 MLE 风险，AC 时将桌末最后一张算法卡回收至手牌', () => {
    let game = match();
    ready(game);
    game.hand = [];
    game.problems[0].difficulty = 800;
    game.problems[0].table = [
      table('enumerate', 'a1'),
      table('quick-sort', 'a2'),
      table('memory-gc', 'gc'),
      table('precise-debug', 'pd'),
    ];
    expect(evaluateTable(game, 0).risks.mle).toBe(0);
    game = act(game, { type: 'submit' });
    game = advanceJudging(game, 5000);
    expect(game.problems[0].acTime).toBe(0);
    expect(game.hand.map(c => c.uid)).toEqual(['a2']);
    expect(game.discard.map(c => c.uid)).toEqual(['a1']);
  });

  it('refactor（重构代码）：立即弃置本题桌上所有算法卡并抽取等量新牌', () => {
    let game = withHand(match(), ['refactor']);
    ready(game);
    game.deck = [
      { uid: 'd1', cardId: 'bfs' },
      { uid: 'd2', cardId: 'dfs' },
      { uid: 'd3', cardId: 'gcd' },
    ];
    game.problems[0].table = [table('enumerate', 'a1'), table('quick-sort', 'a2')];
    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 2);
    // refactor 自身移除，2 张算法卡进入 discard，手牌补抽 2 张
    expect(game.problems[0].table).toHaveLength(0);
    expect(game.discard.map(c => c.uid)).toEqual(['a1', 'a2']);
    expect(game.hand.map(c => c.uid)).toEqual(['d1', 'd2']);
  });

  it('dice（骰子）：点数为 150..900，掷出 6 点（900 分）额外提供 +20% 技巧倍率', () => {
    let game = withHand(match(), ['dice']);
    ready(game);
    game = act(game, { type: 'play', uids: ['test-0'] });
    expect(game.problems[0].table[0].dice).toBeUndefined();
    game = advanceMatch(game, 2);
    const rolled = game.problems[0].table[0].dice!;
    expect([150, 300, 450, 600, 750, 900]).toContain(rolled);

    // 验证 6 点满点加成
    const sixGame = match();
    sixGame.problems[0].table = [{ ...table('dice'), dice: 900 }];
    const ev = evaluateTable(sixGame, 0);
    expect(ev.techMult).toBe(1.2);
    expect(ev.totalScore).toBe(Math.floor(900 * 1.2));
  });

  it('follow-board（跟榜策略）：公开榜 < 3 队 AC 时加速 −25%；≥ 3 队 AC 时加难度 35% 基础分', () => {
    const oppBase = startMatch(profileWithDeck(), 'regional', 99).opponents.slice(0, 4);
    oppBase.forEach((o, i) => {
      o.results = [{ attempts: i < 2 ? [{ time: 50, accepted: true }] : [], acTime: i < 2 ? 50 : null }];
    });

    let fast = withHand(match('regional'), ['follow-board', 'enumerate']);
    fast.opponents = structuredClone(oppBase);
    ready(fast);
    fast = act(fast, { type: 'play', uids: ['test-0', 'test-1'] });
    gameAdvance: {
      fast = advanceMatch(fast, 2);
      break gameAdvance;
    }
    expect(fast.problems[0].table[0].active).toBe(true);
    // 公开榜仅 2 队过题 -> 触发加速 0.75x (4 * 0.75 = 3)
    fast = advanceMatch(fast, 0.5);
    expect(fast.problems[0].table[1].duration).toBe(3);
    expect(evaluateTable(fast, 0).baseScore).toBe(0);

    // 第 3 队在封榜前过题 -> 触发 +35% 难度基础分
    fast.opponents[2].results[0] = { attempts: [{ time: 100, accepted: true }], acTime: 100 };
    fast.problems[0].difficulty = 1000;
    expect(evaluateTable(fast, 0).cardOutputs['test-0'].score).toBe(350);
  });

  it('precise-debug（精准 Debug）：清除 WA 与 RE 风险，有失败记录时额外 +400 分', () => {
    const game = match();
    game.problems[0].categories = ['基础算法'];
    game.problems[0].difficulty = 2000;
    game.problems[0].table = [table('bfs'), table('precise-debug')]; // bfs 跨类别本来有 RE 风险
    const firstEval = evaluateTable(game, 0);
    expect(firstEval.risks.re).toBe(0);
    expect(firstEval.risks.wa).toBe(0);
    expect(firstEval.cardOutputs['precise-debug'].score).toBe(0);

    game.problems[0].attempts.push({ time: 30, result: 'WA', verdict: 'WA', score: 200 });
    const retryEval = evaluateTable(game, 0);
    expect(retryEval.cardOutputs['precise-debug'].score).toBe(400);
  });

  it('blueprint（临场灵感）：复制左侧紧邻已激活算法卡的基础分与能力', () => {
    const game = match();
    game.problems[0].categories = ['基础算法'];
    game.problems[0].table = [table('quick-sort', 'qs'), table('two-pointers', 'tp'), table('blueprint', 'bp')];
    const ev = evaluateTable(game, 0);
    // quick-sort = 350; two-pointers = 350 + 100(qs) + 120(requires-left sort) = 570
    // blueprint 复制 two-pointers = 350 + 120(requires-left sort) = 470
    expect(ev.cardOutputs.qs.score).toBe(350);
    expect(ev.cardOutputs.tp.score).toBe(570);
    expect(ev.cardOutputs.bp.score).toBe(470);
    expect(ev.baseScore).toBe(1390);
  });

  it('tutor-search（赛场通宵复习）：检索至多 2 张匹配高稀有度算法卡入手，并减少 2 层洗牌疲劳', () => {
    let game = withHand(match('regional'), ['tutor-search']);
    ready(game);
    game.problems[0].categories = ['图论'];
    game.reshuffleCount = 3; // regional free = 1 -> fatigue = 2 -> tutor-search 耗时 2 * 1.24 = 2.48
    game.deck = [
      { uid: 'd1', cardId: 'enumerate' },
      { uid: 'd2', cardId: 'dijkstra' }, // 图论 rarity 2
      { uid: 'd3', cardId: 'link-cut-tree' }, // 图论 rarity 7
      { uid: 'd4', cardId: 'bfs' }, // 图论 rarity 0
    ];

    game = act(game, { type: 'play', uids: ['test-0'] });
    game = advanceMatch(game, 2.6);
    expect(game.hand.map(c => c.cardId)).toEqual(['link-cut-tree', 'dijkstra']);
    expect(game.reshuffleCount).toBe(1);
    expect(fatigueLevel(game)).toBe(0);
  });
});

describe('判题、封榜与赛果结算', () => {
  it('判题随机等待 1～5 秒，暂停冻结，AC 清桌回收，WA 保留牌桌', () => {
    let game = match();
    ready(game);
    game.time = 70;
    game.problems[0].table = [table('enumerate'), table('precise-debug')];
    game.problems[0].difficulty = 800;
    game.problems[0].attempts = [{ time: 10, result: 'WA', verdict: 'WA', score: 1 }];
    game = act(game, { type: 'submit' });
    const judging = game.problems[0].judging!;
    expect(judging.duration).toBeGreaterThanOrEqual(1000);
    expect(judging.duration).toBeLessThanOrEqual(5000);
    expect(canSubmit(game)).toBe(false);

    game = setPaused(game, true);
    expect(advanceJudging(game, 10000)).toBe(game);
    game = setPaused(game, false);
    game = advanceJudging(game, judging.duration);
    expect(game.problems[0].acTime).toBe(70);
    expect(game.problems[0].table).toHaveLength(0);
    expect(game.discard.some(c => c.uid === 'enumerate')).toBe(true);

    game.problems[1].attempts = [{ time: 30, result: 'WA', verdict: 'WA', score: 1 }];
    const player = standings(game)[0];
    expect(player.solved).toBe(1);
    expect(player.penalty).toBe(90);
    expect(player.lastAc).toBe(70);
  });

  it('通过概率同分 82%、+400 为 96%，上限 98.5%', () => {
    expect(acceptanceChance(1000, 1000)).toBeCloseTo(0.82, 6);
    expect(acceptanceChance(1400, 1000)).toBeCloseTo(0.96, 6);
    expect(acceptanceChance(10000, 1000)).toBe(0.985);
  });

  it('封榜时间：regional/ecf/wf 默认 240，Ascension ≥ 7 提前至 220；respectFreeze 隐藏封榜后尝试并记录 frozenPending', () => {
    expect(startMatch(createProfile(), 'school', 1).freezeTime).toBeNull();
    expect(startMatch(createProfile(), 'online', 1).freezeTime).toBeNull();
    expect(startMatch(createProfile(), 'regional', 1).freezeTime).toBe(240);
    expect(startMatch(createProfile(), 'ecf', 1).freezeTime).toBe(240);
    expect(startMatch(createProfile(), 'wf', 1).freezeTime).toBe(240);

    const asc7 = { ...createProfile(), ascension: 7, maxAscensionUnlocked: 7 };
    expect(startMatch(asc7, 'school', 1).freezeTime).toBeNull();
    expect(startMatch(asc7, 'online', 1).freezeTime).toBeNull();
    expect(startMatch(asc7, 'regional', 1).freezeTime).toBe(220);
    expect(startMatch(asc7, 'provincial', 1).freezeTime).toBe(220);

    const game = match('regional');
    game.opponents = [
      {
        id: 't1',
        name: 'Team 1',
        strength: 1500,
        preference: '基础算法',
        order: [0, 1],
        target: 2,
        nextAction: 300,
        results: [
          { attempts: [{ time: 100, accepted: true }], acTime: 100 },
          { attempts: [{ time: 245, accepted: false }, { time: 260, accepted: true }], acTime: 260 },
          ...Array.from({ length: game.problems.length - 2 }, () => ({ attempts: [], acTime: null })),
        ],
      },
    ];

    const frozen = standings(game, { respectFreeze: true }).find(r => r.id === 't1')!;
    expect(frozen.solved).toBe(1);
    expect(frozen.problems[1]).toMatchObject({ result: null, attempts: 0, time: null, frozenPending: 2 });

    const final = standings(game, { respectFreeze: false }).find(r => r.id === 't1')!;
    expect(final.solved).toBe(2);
    expect(final.problems[1]).toMatchObject({ result: 'AC', attempts: 2, time: 260, frozenPending: 0 });
  });

  it('主线晋级、支线、一血奖励与开包保底（无单技巧卡垄断）完整运作', () => {
    let profile = createProfile();
    for (const event of events.filter(e => e.kind === 'main')) {
      expect(availableEvents(profile).some(item => item.id === event.id)).toBe(true);
      const game = startMatch(profile, event.id, 3);
      game.status = 'finished';
      game.time = 300;
      game.problems[0].acTime = 30;
      game.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 2000 }];
      game.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
      profile = settleMatch(profile, game).profile;
    }
    expect(profile.seasonEnded).toBe(true);
    expect(profile.playedEvents).toEqual(['school', 'online', 'regional', 'ecf', 'wf']);
    expect(profile.maxAscensionUnlocked).toBe(1);

    profile = nextSeason(profile);
    expect(profile.playedEvents).toEqual([]);
    expect(availableEvents(profile).map(e => e.id)).toEqual(['school']);

    for (const guarantee of [0, 2, 3, 4]) {
      const contents = rollPack(guarantee, rngSequence([0, 0, 0]));
      expect(contents).toHaveLength(5);
      expect(contents.some(id => cardById[id].rarity >= guarantee)).toBe(true);
    }

    const onePackProfile = createProfile();
    onePackProfile.packs = [{ id: 'one', eventId: 'school', guarantee: 0 }];
    const opened = openPack(onePackProfile);
    expect(opened.profile.packs).toHaveLength(0);
    const collected = collectCard(opened.profile, opened.cards[0]);
    expect(collected.collection[opened.cards[0]]).toBe(1);
    expect(collected.achievements.collected).toContain(opened.cards[0]);
  });
});
