import { describe, expect, it } from 'vitest';
import { achievementDefinitions } from '../content/achievements';
import { cards, events } from '../content/data';
import { acknowledgeAchievementNotifications, evaluateAchievements, getAchievementView, processMatchAchievements } from './achievements';
import { act, advanceJudging, collectCard, createProfile, nextSeason, settleMatch, startMatch } from './engine';
import { recycleCard } from './economy';
import type { Attempt, Match, MatchResult, Profile, Verdict } from './types';

const sorting = ['quick-sort', 'insertion-sort', 'bubble-sort', 'selection-sort', 'counting-sort', 'merge-sort'];
const ac = (time = 100, score = 5000): Attempt => ({ time, score, result: 'AC', verdict: 'AC' });
const failed = (verdict: Verdict = 'WA', time = 20): Attempt => ({ time, score: 0, result: 'WA', verdict });
function gameWith(attempts: Attempt[], profile = createProfile()) {
  const match = startMatch(profile, 'school', 42);
  match.problems[0].attempts = attempts;
  match.problems[0].acTime = attempts.find(attempt => attempt.result === 'AC')?.time ?? null;
  return match;
}
function process(attempts: Attempt[]) {
  return processMatchAchievements(createProfile(), gameWith(attempts));
}
function finish(match: Match, profile = createProfile()) {
  match.status = 'finished';
  match.time = 300;
  return settleMatch(profile, match).profile;
}
function gold(profile: Profile, eventId: string) {
  const match = startMatch(profile, eventId, 42);
  match.problems[0].attempts = [ac()];
  match.problems[0].acTime = 100;
  match.opponents.forEach(opponent => opponent.results.forEach(problem => { problem.acTime = null; }));
  return finish(match, profile);
}

describe('成就条件和奖励', () => {
  it('排序使用六个明确 ID，重复卡、拓扑排序和相似 art 不计数，奖励卡不加入卡组', () => {
    let profile = createProfile();
    for (const id of [...sorting.slice(0, -1), 'quick-sort', 'topological-sort', 'greedy']) profile = collectCard(profile, id);
    expect(profile.achievements.unlocked).not.toContain('sorting:1');
    const view = getAchievementView(profile).find(item => item.id === 'sorting')!;
    if (!view.hidden) expect(view.levels[0]).toMatchObject({ progress: 5, target: 6, unlocked: false });
    profile = collectCard(profile, 'merge-sort');
    expect(profile.achievements.unlocked).toContain('sorting:1');
    expect(profile.collection['binary-heap']).toBe(1);
    expect(profile.achievements.collected).toContain('binary-heap');
    expect(profile.deck).toEqual([]);
  });
  it('计算几何按不同 ID 累计，分解不回退，达标只发一包', () => {
    const ids = cards.filter(card => card.categories.includes('计算几何')).slice(0, 5).map(card => card.id);
    let profile = ids.slice(0, 4).reduce(collectCard, createProfile());
    profile = collectCard(profile, ids[0]);
    expect(profile.achievements.unlocked).not.toContain('geometry:1');
    profile = recycleCard(profile, ids[1]);
    profile = collectCard(profile, ids[4]);
    expect(profile.achievements.unlocked).toContain('geometry:1');
    expect(profile.packs.filter(pack => pack.eventId === 'achievement')).toEqual([
      { id: 'achievement:geometry:1', eventId: 'achievement', achievementId: 'geometry', levelId: '1', guarantee: 0 },
    ]);
    expect(evaluateAchievements(profile)).toBe(profile);
  });
  it.each([0, 1, 2, 3, 4, 5])('%i 次失败后 AC 按门槛解锁，包含 TLE、MLE、RE', count => {
    const profile = process([...Array.from({ length: count }, (_, i) => failed((['WA', 'TLE', 'MLE', 'RE'] as Verdict[])[i % 4])), ac()]);
    expect(profile.achievements.unlocked.filter(id => id.startsWith('retry:'))).toEqual([1, 3, 5].filter(target => count >= target).map(target => `retry:${target}`));
    expect(profile.trainingPoints).toBe(count === 0 ? 50 : (count >= 1 ? 50 : 0) + (count >= 3 ? 100 : 0));
    if (count >= 5) expect(profile.packs.some(pack => pack.achievementId === 'retry')).toBe(true);
  });
  it('失败未 AC 不解锁重试成就；首交 AC 仅限没有失败的题目', () => {
    expect(process([failed(), failed(), failed()]).achievements.unlocked).toEqual([]);
    expect(process([failed(), ac()]).achievements.unlocked).not.toContain('sample:1');
    expect(process([ac()]).achievements.unlocked).toContain('sample:1');
  });
  it.each([294, 295, 299, 300])('压线 AC 按提交时间 %i 判定', time => {
    expect(process([ac(time)]).achievements.unlocked.includes('last-minute:1')).toBe(time >= 295 && time < 300);
  });
  it.each([239, 240, 299])('四小时热身首 AC 时间边界 %i', time => {
    const match = gameWith([ac(time)]);
    expect(processMatchAchievements(createProfile(), match).achievements.unlocked).not.toContain('warmup:1');
    expect(finish(match).achievements.unlocked.includes('warmup:1')).toBe(time >= 240);
  });
  it('较早的 AC 会阻止热身成就，未通过提交不影响首 AC 时间', () => {
    const match = gameWith([ac(239)]);
    match.problems[1].attempts = [ac(250)];
    match.problems[1].acTime = 250;
    expect(finish(match).achievements.unlocked).not.toContain('warmup:1');
    expect(finish(gameWith([failed(), ac(240)])).achievements.unlocked).toContain('warmup:1');
    expect(finish(gameWith([])).achievements.unlocked).not.toContain('warmup:1');
  });
  it.each(['AC', 'WA'] as const)('四小时热身等待跨题较早提交公布 %s 后结算，不因公布顺序误发奖', result => {
    let profile = createProfile();
    let match = gameWith([], profile);
    match.problems[0].judging = { duration: 2000, remaining: 2000, attempt: result === 'AC' ? ac(239) : failed('WA', 239), text: result };
    match.problems[1].judging = { duration: 1000, remaining: 1000, attempt: ac(240), text: 'AC' };
    match = advanceJudging(match, 1000);
    profile = processMatchAchievements(profile, match);
    expect(match.problems[1].acTime).toBe(240);
    expect(match.problems[0].judging).toBeDefined();
    expect(profile.achievements.unlocked).not.toContain('warmup:1');
    expect(profile.collection.coffee).toBeUndefined();
    expect(profile.achievements.notifications).not.toContain('warmup:1');
    match = advanceJudging(match, 1000);
    profile = processMatchAchievements(profile, match);
    expect(profile.achievements.unlocked).not.toContain('warmup:1');
    profile = finish(match, profile);
    expect(profile.achievements.unlocked.includes('warmup:1')).toBe(result === 'WA');
    expect(profile.collection.coffee ?? 0).toBe(result === 'WA' ? 1 : 0);
    expect(profile.achievements.notifications.filter(id => id === 'warmup:1')).toHaveLength(result === 'WA' ? 1 : 0);
    expect(settleMatch(profile, match).profile).toBe(profile);
  });
  it('证明略只接受严格低于难度的已公布 AC', () => {
    const profile = createProfile();
    const match = gameWith([ac()], profile);
    match.problems[0].attempts[0].score = match.problems[0].difficulty;
    expect(processMatchAchievements(profile, match).achievements.unlocked).not.toContain('proof:1');
    match.problems[0].attempts[0].score--;
    expect(processMatchAchievements(profile, match).collection.template).toBe(1);
    match.problems[0].attempts = [failed()];
    match.problems[0].acTime = null;
    expect(processMatchAchievements(profile, match).achievements.unlocked).not.toContain('proof:1');
  });
  it('四种失败必须来自同题的明确 verdict，旧版无 verdict 不充当 WA', () => {
    expect(process(['WA', 'TLE', 'MLE', 'RE'].map(value => failed(value as Verdict)).concat(ac())).achievements.unlocked).toContain('verdicts:1');
    expect(process([failed('WA'), failed('TLE'), failed('MLE'), ac()]).achievements.unlocked).not.toContain('verdicts:1');
    expect(process([{ time: 1, score: 0, result: 'WA' }, failed('TLE'), failed('MLE'), failed('RE'), ac()]).achievements.unlocked).not.toContain('verdicts:1');
    const match = gameWith([failed('WA'), failed('TLE'), ac()]);
    match.problems[1].attempts = [failed('MLE'), failed('RE'), ac()];
    match.problems[1].acTime = 100;
    expect(processMatchAchievements(createProfile(), match).achievements.unlocked).not.toContain('verdicts:1');
  });
  it('来都来了仅在至少一次提交且零 AC 完赛后奖励训练点', () => {
    const match = gameWith([failed()]);
    expect(processMatchAchievements(createProfile(), match).achievements.unlocked).not.toContain('attendance:1');
    const profile = finish(match);
    expect(profile.achievements.unlocked).toContain('attendance:1');
    expect(profile.trainingPoints).toBe(120);
    expect(finish(gameWith([])).achievements.unlocked).not.toContain('attendance:1');
    expect(finish(gameWith([ac()])).achievements.unlocked).not.toContain('attendance:1');
  });
  it.each([2, 3])('罚时管理大师至少 3 AC，%i AC 边界', count => {
    const match = gameWith([]);
    for (const problem of match.problems.slice(0, count)) { problem.attempts = [ac()]; problem.acTime = 100; }
    expect(finish(match).achievements.unlocked.includes('penalty:1')).toBe(count >= 3);
    match.problems[0].attempts.unshift(failed());
    expect(finish(match).achievements.unlocked).not.toContain('penalty:1');
  });
  it.each(['regional', 'ecf', 'wf'])('%s 金牌独立记录进度和发奖', eventId => {
    const profile = gold(createProfile(), eventId);
    expect(profile.achievements.unlocked.filter(id => id.startsWith('gold:'))).toEqual([`gold:${eventId}`]);
    expect(profile.achievements.progress[`gold:${eventId}`]).toBe(1);
    expect(profile.packs.filter(pack => pack.achievementId === 'gold')).toEqual([
      { id: `achievement:gold:${eventId}`, eventId: 'achievement', achievementId: 'gold', levelId: eventId, guarantee: ['regional', 'ecf', 'wf'].indexOf(eventId) + 2 },
    ]);
  });
  it('金牌不限制获得顺序，各赛事重复获金只发一次奖', () => {
    let profile = gold(createProfile(), 'wf');
    profile = gold(profile, 'ecf');
    profile = gold(profile, 'regional');
    for (const eventId of ['regional', 'ecf', 'wf']) profile = gold(profile, eventId);
    for (const ids of [profile.achievements.unlocked, profile.achievements.rewarded, profile.achievements.notifications]) {
      expect(ids.filter(id => id.startsWith('gold:'))).toEqual(['gold:wf', 'gold:ecf', 'gold:regional']);
    }
    expect(profile.packs.filter(pack => pack.achievementId === 'gold').map(pack => pack.guarantee)).toEqual([4, 3, 2]);
  });
  it('区域赛银牌不解锁金牌成就，随后 EC-Final 和 WF 金牌独立解锁', () => {
    const match = startMatch(createProfile(), 'regional', 42);
    match.problems[0].attempts = [ac()]; match.problems[0].acTime = 100;
    match.opponents.forEach((opponent, index) => {
      if (index < Math.ceil(match.opponents.length * 0.15)) {
        opponent.results[0].acTime = 50;
        opponent.results[0].attempts = [{ time: 50, accepted: true }];
      }
    });
    let profile = finish(match);
    expect(profile.history[0].medal).toBe('silver');
    expect(profile.achievements.unlocked).not.toContain('gold:regional');
    profile = gold(profile, 'ecf');
    profile = gold(profile, 'wf');
    expect(profile.achievements.unlocked.filter(id => id.startsWith('gold:'))).toEqual(['gold:ecf', 'gold:wf']);
  });
});

describe('成就持久化和重复调用', () => {
  it('已全部解锁的成就排在最前，部分解锁的系列仍在进行中，隐藏成就排在最后', () => {
    const profile = createProfile();
    profile.achievements.unlocked = ['geometry:1', 'sample:1', 'gold:regional', 'gold:ecf', 'gold:wf', 'retry:1'];
    expect(getAchievementView(profile).map(achievement => achievement.id)).toEqual([
      'geometry', 'gold', 'sample', 'sorting', 'retry', 'penalty', 'segment-tree', 'automaton', 'reader',
      'poly-synergy', 'coding-switches', 'frozen-comeback', 'const-opt-ac', 'high-fatigue-ac', 'ascension',
      'last-minute', 'warmup', 'proof', 'verdicts', 'attendance',
      'false-advertising', 'unlucky', 'brute-force', 'gambler', 'caffeine-rhythm', 'ancestor',
    ]);
  });
  it('隐藏条目未解锁时只投影 ID 和隐藏状态，解锁后提供完整条件奖励', () => {
    const profile = createProfile();
    const hidden = getAchievementView(profile).find(item => item.id === 'proof');
    expect(hidden).toEqual({ id: 'proof', hidden: true });
    const unlocked = process([ac(100, 0)]);
    const view = getAchievementView(unlocked).find(item => item.id === 'proof');
    expect(view).toMatchObject({ hidden: false, title: '证明略', levels: [{ unlocked: true, rewardText: '祖传模板 ×1' }] });
  });
  it('奖励卡继续触发先前遍历过的收集成就，循环只发奖一次', () => {
    const geometry = achievementDefinitions.find(item => item.id === 'geometry')!.levels[0];
    const oldCondition = geometry.condition;
    geometry.condition = { kind: 'cards', cardIds: ['template'] };
    try {
      const profile = process([ac(100, 0)]);
      expect(profile.achievements.unlocked).toEqual(expect.arrayContaining(['proof:1', 'geometry:1']));
      expect(profile.collection.template).toBe(1);
      expect(profile.packs.filter(pack => pack.achievementId === 'geometry')).toHaveLength(1);
      expect(evaluateAchievements(profile)).toBe(profile);
    } finally { geometry.condition = oldCondition; }
  });
  it('预生成的 judging 不计入，公布一次同时检查所有题，不读取最后 feedback', () => {
    const profile = createProfile();
    const match = gameWith([], profile);
    match.problems[0].judging = { duration: 1000, remaining: 1000, attempt: ac(299, 0), text: 'AC' };
    match.problems[1].attempts = [failed(), failed(), failed()];
    match.problems[1].judging = { duration: 1000, remaining: 1000, attempt: ac(200), text: 'AC' };
    const before = processMatchAchievements(profile, match);
    expect(before.achievements.unlocked).toEqual([]);
    const published = advanceJudging(match, 1000);
    expect(published.feedback?.problem).toBe(1);
    const after = processMatchAchievements(before, published);
    expect(after.achievements.unlocked).toEqual(expect.arrayContaining(['last-minute:1', 'proof:1', 'retry:1', 'retry:3', 'sample:1']));
    expect(processMatchAchievements(after, published)).toEqual(after);
  });
  it('输入不可变，通知、发奖记录和已解锁等级可序列化；确认仅移除指定通知，换季保留', () => {
    const profile = createProfile();
    const match = gameWith([failed(), failed(), failed(), ac(299, 0)]);
    const snapshot = structuredClone({ profile, match });
    const unlocked = processMatchAchievements(profile, match);
    expect({ profile, match }).toEqual(snapshot);
    const reloaded = JSON.parse(JSON.stringify(unlocked)) as Profile;
    expect(reloaded).toEqual(unlocked);
    expect(processMatchAchievements(reloaded, match)).toEqual(unlocked);
    const acknowledged = acknowledgeAchievementNotifications(reloaded, ['proof:1']);
    expect(acknowledged.achievements.notifications).not.toContain('proof:1');
    expect(acknowledged.achievements.notifications).toContain('last-minute:1');
    expect(acknowledged.achievements.rewarded).toEqual(unlocked.achievements.rewarded);
    const next = nextSeason({ ...acknowledged, seasonEnded: true });
    expect(next.achievements).toEqual(acknowledged.achievements);
    expect(evaluateAchievements(next)).toEqual(next);
  });
  it('失败进度跨比赛取最高值', () => {
    const profile = process([failed(), failed(), failed(), ac()]);
    const nextMatch = gameWith([failed(), ac()]);
    const updated = processMatchAchievements(profile, nextMatch);
    expect(updated.achievements.progress.retries).toBe(3);
    expect(updated.trainingPoints).toBe(profile.trainingPoints);
    expect(updated.achievements.unlocked).toEqual(profile.achievements.unlocked);
  });
  it('存在待公布结果时不触发完赛成就，压线结果在结束后公布仍可解锁', () => {
    const profile = createProfile();
    const match = gameWith([failed()], profile);
    match.status = 'finished'; match.time = 300;
    match.problems[0].judging = { duration: 1000, remaining: 1000, attempt: ac(299), text: 'AC' };
    const result: MatchResult = {
      matchId: match.id, eventId: match.eventId, season: profile.season, ascension: 0, frozenFinal: false,
      rank: 50, teams: 50, solved: 0, penalty: 0, packs: 1, promoted: false, seasonEnded: true, medal: null, title: null,
    };
    expect(processMatchAchievements(profile, match, result).achievements.unlocked).not.toContain('attendance:1');
    const published = advanceJudging(match, 1000);
    const unlocked = processMatchAchievements(profile, published);
    expect(unlocked.achievements.unlocked).toContain('last-minute:1');
    expect(unlocked.achievements.unlocked).not.toContain('attendance:1');
  });
  it('正式结算可重复调用且不重复发放成就资产和通知', () => {
    const profile = createProfile();
    const match = gameWith([failed(), failed(), failed(), ac(299, 0)], profile);
    match.status = 'finished'; match.time = 300;
    const settled = settleMatch(profile, match);
    const second = settleMatch(settled.profile, match);
    expect(second.profile).toBe(settled.profile);
    expect(second.result).toEqual(settled.result);
    expect(new Set(second.profile.achievements.rewarded).size).toBe(second.profile.achievements.rewarded.length);
  });
});

describe('成就解锁时间', () => {
  it('收藏解锁记录当时赛季和待参加主线比赛，序列化和换季后保持原记录', () => {
    const initial = { ...createProfile(), season: 2029, mainIndex: 2 };
    const profile = sorting.reduce(collectCard, initial);
    expect(profile.achievements.unlockedAt['sorting:1']).toEqual({ season: 2029, eventId: 'regional' });
    const view = getAchievementView(profile).find(item => item.id === 'sorting')!;
    if (!view.hidden) expect(view.levels[0].unlockedAt).toEqual({ season: 2029, eventId: 'regional' });
    const reloaded = JSON.parse(JSON.stringify(profile)) as Profile;
    const next = nextSeason({ ...reloaded, seasonEnded: true });
    expect(evaluateAchievements(next).achievements.unlockedAt).toEqual(profile.achievements.unlockedAt);
  });

  it.each([2, events.filter(event => event.kind === 'main').length])('赛季结束后的收藏解锁归入下一赛季校赛，主线索引 %i', mainIndex => {
    const initial = { ...createProfile(), season: 2029, seasonEnded: true, mainIndex };
    const profile = sorting.reduce(collectCard, initial);
    expect(profile.achievements.unlockedAt['sorting:1']).toEqual({ season: 2030, eventId: 'school' });
    expect(profile.season).toBe(2029);
    expect(evaluateAchievements(nextSeason(profile)).achievements.unlockedAt).toEqual(profile.achievements.unlockedAt);
  });

  it('比赛内解锁和奖励卡连锁解锁均记录本场比赛，而非待参加主线比赛', () => {
    const geometry = achievementDefinitions.find(item => item.id === 'geometry')!.levels[0];
    const oldCondition = geometry.condition;
    geometry.condition = { kind: 'cards', cardIds: ['template'] };
    try {
      const profile = { ...createProfile(), season: 2030, mainIndex: 2 };
      const match = startMatch(profile, 'provincial', 42);
      match.problems[0].attempts = [ac(100, 0)];
      match.problems[0].acTime = 100;
      const unlocked = processMatchAchievements(profile, match);
      for (const key of ['sample:1', 'proof:1', 'geometry:1']) {
        expect(unlocked.achievements.unlockedAt[key]).toEqual({ season: 2030, eventId: 'provincial' });
      }
    } finally { geometry.condition = oldCondition; }
  });

  it('系列各级保留各自的解锁时间，重复达成不覆盖旧记录', () => {
    let profile = { ...createProfile(), season: 2031 };
    profile = processMatchAchievements(profile, gameWith([failed(), ac()], profile));
    expect(profile.achievements.unlockedAt['retry:1']).toEqual({ season: 2031, eventId: 'school' });
    profile = { ...profile, season: 2032 };
    profile = processMatchAchievements(profile, gameWith([failed(), failed(), failed(), ac()], profile));
    expect(profile.achievements.unlockedAt['retry:1']).toEqual({ season: 2031, eventId: 'school' });
    expect(profile.achievements.unlockedAt['retry:3']).toEqual({ season: 2032, eventId: 'school' });
  });

  it('完赛成就记录比赛所在赛季和赛事', () => {
    const profile = gold({ ...createProfile(), season: 2033 }, 'wf');
    expect(profile.achievements.unlockedAt['gold:wf']).toEqual({ season: 2033, eventId: 'wf' });
    expect(profile.seasonEnded).toBe(true);
  });

  it('已有结算结果时使用比赛结果所记录的赛季', () => {
    const profile = { ...createProfile(), season: 2033 };
    const match = gameWith([failed()], profile);
    const result = settleMatch(profile, match).result;
    const unlocked = processMatchAchievements({ ...profile, season: 2034 }, match, result);
    expect(unlocked.achievements.unlockedAt['attendance:1']).toEqual({ season: 2033, eventId: 'school' });
  });
});

describe('新增成就条件和奖励', () => {
  const segmentTrees = ['segment-tree', 'li-chao-tree', 'segment-tree-merge', 'persistent-segment-tree', 'segment-tree-divide-conquer'];
  const automatons = ['aho-corasick', 'subsequence-automaton', 'suffix-automaton', 'palindromic-tree'];

  it('万物皆可线段树：集齐五种线段树卡后解锁并赠送树套树', () => {
    let profile = segmentTrees.slice(0, 4).reduce(collectCard, createProfile());
    expect(profile.achievements.unlocked).not.toContain('segment-tree:1');
    const view = getAchievementView(profile).find(item => item.id === 'segment-tree')!;
    if (!view.hidden) expect(view.levels[0]).toMatchObject({ progress: 4, target: 5, unlocked: false });
    profile = collectCard(profile, segmentTrees[4]);
    expect(profile.achievements.unlocked).toContain('segment-tree:1');
    expect(profile.collection['tree-of-trees']).toBe(1);
    expect(profile.achievements.collected).toContain('tree-of-trees');
    expect(profile.deck).toEqual([]);
  });

  it('全自动解题：集齐四种自动机后解锁并发放紫保底包', () => {
    let profile = automatons.slice(0, 3).reduce(collectCard, createProfile());
    expect(profile.achievements.unlocked).not.toContain('automaton:1');
    profile = collectCard(profile, automatons[3]);
    expect(profile.achievements.unlocked).toContain('automaton:1');
    expect(profile.packs.filter(pack => pack.achievementId === 'automaton')).toEqual([
      { id: 'achievement:automaton:1', eventId: 'achievement', achievementId: 'automaton', levelId: '1', guarantee: 4 },
    ]);
  });

  it('我们仨都是读题位：读完所有题面即解锁，差一题不解锁', () => {
    const profile = createProfile();
    const match = startMatch(profile, 'school', 42);
    for (const problem of match.problems.slice(0, -1)) problem.readProgress = problem.readTime;
    const before = processMatchAchievements(profile, match);
    expect(before.achievements.unlocked).not.toContain('reader:1');
    match.problems.at(-1)!.readProgress = match.problems.at(-1)!.readTime;
    const after = processMatchAchievements(before, match);
    expect(after.achievements.unlocked).toContain('reader:1');
    expect(after.trainingPoints).toBe(50);
    expect(processMatchAchievements(after, match)).toBe(after);
  });

  it('虚假宣传：牌桌含 AC 自动机且未通过解锁；AC 或无 AC 自动机 WA 不解锁', () => {
    const waWithAcam = processMatchAchievements(createProfile(), gameWith([{ time: 20, result: 'WA', verdict: 'WA', score: 0, cards: ['aho-corasick'] }]));
    expect(waWithAcam.achievements.unlocked).toContain('false-advertising:1');
    expect(waWithAcam.trainingPoints).toBe(50);
    const acWithAcam = processMatchAchievements(createProfile(), gameWith([{ time: 20, result: 'AC', verdict: 'AC', score: 5000, cards: ['aho-corasick'] }]));
    expect(acWithAcam.achievements.unlocked).not.toContain('false-advertising:1');
    const waWithoutAcam = processMatchAchievements(createProfile(), gameWith([{ time: 20, result: 'WA', verdict: 'WA', score: 0, cards: ['enumerate'] }]));
    expect(waWithoutAcam.achievements.unlocked).not.toContain('false-advertising:1');
  });

  it('被卡常了：分数不低于难度却未通过解锁；低分 WA 或高分 AC 不解锁', () => {
    const match = gameWith([]);
    const difficulty = match.problems[0].difficulty;
    match.problems[0].attempts = [{ time: 20, result: 'WA', verdict: 'TLE', score: difficulty - 1 }];
    expect(processMatchAchievements(createProfile(), match).achievements.unlocked).not.toContain('unlucky:1');
    match.problems[0].attempts = [{ time: 20, result: 'AC', verdict: 'AC', score: difficulty }];
    match.problems[0].acTime = 20;
    expect(processMatchAchievements(createProfile(), match).achievements.unlocked).not.toContain('unlucky:1');
    const unluckyMatch = gameWith([{ time: 20, result: 'WA', verdict: 'TLE', score: difficulty }]);
    const unlocked = processMatchAchievements(createProfile(), unluckyMatch);
    expect(unlocked.achievements.unlocked).toContain('unlucky:1');
    expect(unlocked.trainingPoints).toBe(50);
  });

  it('大力出奇迹：仅用不匹配算法卡 AC 解锁并送模拟退火；含匹配卡或未通过不解锁', () => {
    const match = gameWith([]);
    const targetCat = match.problems[0].categories[0];
    const mismatched = cards.find(c => c.type === 'algorithm' && !c.categories.some(cat => match.problems[0].categories.includes(cat)))!;
    const matched = cards.find(c => c.type === 'algorithm' && c.categories.includes(targetCat))!;
    match.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 5000, cards: [mismatched.id, 'template'] }];
    match.problems[0].acTime = 30;
    const unlocked = processMatchAchievements(createProfile(), match);
    expect(unlocked.achievements.unlocked).toContain('brute-force:1');
    expect(unlocked.collection['simulated-annealing']).toBe(1);

    const mixedMatch = gameWith([{ time: 30, result: 'AC', verdict: 'AC', score: 5000, cards: [mismatched.id, matched.id] }]);
    expect(processMatchAchievements(createProfile(), mixedMatch).achievements.unlocked).not.toContain('brute-force:1');
    const failedMatch = gameWith([{ time: 30, result: 'WA', verdict: 'WA', score: 0, cards: [mismatched.id] }]);
    expect(processMatchAchievements(createProfile(), failedMatch).achievements.unlocked).not.toContain('brute-force:1');
  });

  it('阳寿做题：牌桌无算法卡 AC 解锁并送骰子；含算法卡或未通过不解锁', () => {
    const unlocked = processMatchAchievements(createProfile(), gameWith([{ time: 25, result: 'AC', verdict: 'AC', score: 5000, cards: ['dice', 'template'] }]));
    expect(unlocked.achievements.unlocked).toContain('gambler:1');
    expect(unlocked.collection.dice).toBe(1);
    const withAlgo = processMatchAchievements(createProfile(), gameWith([{ time: 25, result: 'AC', verdict: 'AC', score: 5000, cards: ['dice', 'enumerate'] }]));
    expect(withAlgo.achievements.unlocked).not.toContain('gambler:1');
    const waOnlyTech = processMatchAchievements(createProfile(), gameWith([{ time: 25, result: 'WA', verdict: 'WA', score: 0, cards: ['dice'] }]));
    expect(waOnlyTech.achievements.unlocked).not.toContain('gambler:1');
  });

  it('咖啡配音游：双全局效果同时激活解锁并送舞萌曲谱；单效果或过期不解锁', () => {
    const profile = createProfile();
    const match = startMatch(profile, 'school', 42);
    match.time = 10;
    match.globalEffects = { coffee: { expiresAt: 50, factor: 0.75 } };
    expect(processMatchAchievements(profile, match).achievements.unlocked).not.toContain('caffeine-rhythm:1');
    match.globalEffects = { coffee: { expiresAt: 10, factor: 0.75 }, draw: { expiresAt: 50, interval: 3 } };
    expect(processMatchAchievements(profile, match).achievements.unlocked).not.toContain('caffeine-rhythm:1');
    match.globalEffects = { coffee: { expiresAt: 50, factor: 0.75 }, draw: { expiresAt: 50, interval: 3 } };
    const unlocked = processMatchAchievements(profile, match);
    expect(unlocked.achievements.unlocked).toContain('caffeine-rhythm:1');
    expect(unlocked.collection.maimai).toBe(1);
    expect(processMatchAchievements(unlocked, match)).toBe(unlocked);
  });

  it('违背祖宗的决定：知识回炉分解祖传模板解锁并加 50 训练点，分解其它卡不解锁', () => {
    let profile = collectCard(createProfile(), 'enumerate');
    profile = recycleCard(profile, 'enumerate');
    expect(profile.achievements.unlocked).not.toContain('ancestor:1');
    expect(profile.trainingPoints).toBe(5);

    profile = collectCard(profile, 'template');
    profile = recycleCard(profile, 'template');
    expect(profile.achievements.unlocked).toContain('ancestor:1');
    expect(profile.trainingPoints).toBe(60);
  });

  it('完整提交流程自动记录牌桌卡牌到 attempt.cards 并触发牌桌相关成就', () => {
    const profile = createProfile();
    let match = startMatch(profile, 'school', 42);
    const problem = match.problems[0];
    problem.readProgress = problem.readTime;
    problem.difficulty = 800;
    problem.table = [
      { uid: 't1', cardId: 'dice', progress: 2, duration: 2, active: true, dice: 600 },
      { uid: 't2', cardId: 'precise-debug', progress: 3, duration: 3, active: true },
    ];
    match = act(match, { type: 'submit' });
    expect(match.problems[0].judging?.attempt.cards).toEqual(['dice', 'precise-debug']);
    match = advanceJudging(match, 5000);
    expect(match.problems[0].attempts[0].cards).toEqual(['dice', 'precise-debug']);
    const unlocked = processMatchAchievements(profile, match);
    expect(unlocked.achievements.unlocked).toContain('gambler:1');
    expect(unlocked.collection.dice).toBe(1);
  });

  it('千层套路 (poly-synergy)：单题触发至少 3 条组合联动并 AC 后解锁且奖励蓝保底包', () => {
    const profile = createProfile();
    const match = startMatch(profile, 'school', 42);
    match.problems[0].categories = ['基础算法'];
    // quick-sort (boost-right) -> two-pointers (requires-left sort) -> binary-search (requires-left sort) + topic combo = 4 notes
    const comboCards = ['quick-sort', 'two-pointers', 'binary-search'];
    const waMatch = structuredClone(match);
    waMatch.problems[0].attempts = [{ time: 20, result: 'WA', verdict: 'WA', score: 2000, cards: comboCards }];
    expect(processMatchAchievements(profile, waMatch).achievements.unlocked).not.toContain('poly-synergy:1');

    const shallowMatch = structuredClone(match);
    shallowMatch.problems[0].attempts = [{ time: 20, result: 'AC', verdict: 'AC', score: 2000, cards: ['enumerate', 'simulation'] }];
    shallowMatch.problems[0].acTime = 20;
    expect(processMatchAchievements(profile, shallowMatch).achievements.unlocked).not.toContain('poly-synergy:1');

    match.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 2500, cards: comboCards }];
    match.problems[0].acTime = 30;
    const unlocked = processMatchAchievements(profile, match);
    expect(unlocked.achievements.unlocked).toContain('poly-synergy:1');
    expect(unlocked.packs.filter(p => p.achievementId === 'poly-synergy')).toEqual([
      { id: 'achievement:poly-synergy:1', eventId: 'achievement', achievementId: 'poly-synergy', levelId: '1', guarantee: 3 },
    ]);
  });

  it('切机狂魔 (coding-switches)：单场主动抢占切换机时 ≥ 3 次且完赛 ≥ 5 AC 解锁并送双线程上机', () => {
    let profile = createProfile();
    let match = startMatch(profile, 'school', 42);
    match.opponents = [];
    for (let i = 0; i < 4; i++) {
      match.problems[i].readProgress = match.problems[i].readTime;
      match.problems[i].table = [{ uid: `u-${i}`, cardId: 'enumerate', progress: 0, duration: i === 0 ? 4 : null, active: false }];
    }
    match.codingProblems = [0];
    match = act(match, { type: 'focus-coding', problem: 1 });
    match = act(match, { type: 'focus-coding', problem: 2 });
    match = act(match, { type: 'focus-coding', problem: 3 });
    profile = processMatchAchievements(profile, match);
    expect(profile.achievements.codingSwitches).toBe(3);

    // Fewer than 5 solved does NOT unlock
    const fourSolved = structuredClone(match);
    for (let i = 0; i < 4; i++) {
      fourSolved.problems[i].acTime = 40 + i;
      fourSolved.problems[i].attempts = [ac(40 + i)];
    }
    fourSolved.status = 'finished';
    expect(settleMatch(profile, fourSolved).profile.achievements.unlocked).not.toContain('coding-switches:1');

    // 5 solved unlocks and grants dual-coding
    for (let i = 0; i < 5; i++) {
      match.problems[i].acTime = 40 + i;
      match.problems[i].attempts = [ac(40 + i)];
    }
    match.status = 'finished';
    const settled = settleMatch(profile, match).profile;
    expect(settled.achievements.unlocked).toContain('coding-switches:1');
    expect(settled.collection['dual-coding']).toBe(1);
  });

  it('封榜翻盘 (frozen-comeback)：封榜后 AC 且最终获得奖牌或晋级时解锁，无封榜或未晋级夺牌不解锁', () => {
    const profile = createProfile();
    // Non-frozen event (school) does NOT unlock even with late AC + promotion
    const schoolMatch = startMatch(profile, 'school', 42);
    schoolMatch.problems[0].attempts = [ac(260)];
    schoolMatch.problems[0].acTime = 260;
    schoolMatch.status = 'finished';
    expect(settleMatch(profile, schoolMatch).profile.achievements.unlocked).not.toContain('frozen-comeback:1');

    // Regional with only pre-freeze AC does NOT unlock
    const preFreeze = startMatch(profile, 'regional', 42);
    preFreeze.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    preFreeze.problems[0].attempts = [ac(200)];
    preFreeze.problems[0].acTime = 200;
    preFreeze.status = 'finished';
    expect(settleMatch(profile, preFreeze).profile.achievements.unlocked).not.toContain('frozen-comeback:1');

    // Regional with frozen-era AC (>= 240) and promotion/medal unlocks
    const comeback = startMatch(profile, 'regional', 42);
    comeback.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    comeback.problems[0].attempts = [ac(250)];
    comeback.problems[0].acTime = 250;
    comeback.status = 'finished';
    const settled = settleMatch(profile, comeback).profile;
    expect(settled.achievements.unlocked).toContain('frozen-comeback:1');
    expect(settled.packs.some(p => p.achievementId === 'frozen-comeback' && p.guarantee === 4)).toBe(true);
  });

  it('卡常战神 (const-opt-ac)：携带卡常优化 AC 或高耗时配合负 TLE 风险卡 AC 时解锁并送卡常优化', () => {
    const profile = createProfile();
    const waConst = gameWith([{ time: 20, result: 'WA', verdict: 'WA', score: 0, cards: ['const-opt', 'enumerate'] }], profile);
    expect(processMatchAchievements(profile, waConst).achievements.unlocked).not.toContain('const-opt-ac:1');

    const acConst = gameWith([{ time: 20, result: 'AC', verdict: 'AC', score: 1000, cards: ['const-opt', 'enumerate'] }], profile);
    const unlocked1 = processMatchAchievements(profile, acConst);
    expect(unlocked1.achievements.unlocked).toContain('const-opt-ac:1');
    expect(unlocked1.collection['const-opt']).toBe(1);

    // High raw time > budget with negative TLE risk card (e.g. two-pointers has tle: -0.02, plus heavy time cards)
    const heavyCards = ['link-cut-tree', 'tree-of-trees', 'two-pointers'];
    const acNegTle = gameWith([{ time: 30, result: 'AC', verdict: 'AC', score: 2500, cards: heavyCards }], profile);
    acNegTle.problems[0].difficulty = 800; // budget ~ 16, rawCardTime > 16
    const unlocked2 = processMatchAchievements(profile, acNegTle);
    expect(unlocked2.achievements.unlocked).toContain('const-opt-ac:1');
  });

  it('绝境手速 (high-fatigue-ac)：洗牌疲劳 ≥ 3 层且难度 ≥ 2000 的题目 AC 时解锁并奖励 150 训练点', () => {
    const profile = createProfile();
    const lowDiff = gameWith([ac(100)], profile); // school freeReshuffles = 2
    lowDiff.reshuffleCount = 5; // fatigue = 3
    lowDiff.problems[0].difficulty = 1950;
    expect(processMatchAchievements(profile, lowDiff).achievements.unlocked).not.toContain('high-fatigue-ac:1');

    const lowFatigue = gameWith([ac(100)], profile);
    lowFatigue.reshuffleCount = 4; // fatigue = 2 on school
    lowFatigue.problems[0].difficulty = 2000;
    expect(processMatchAchievements(profile, lowFatigue).achievements.unlocked).not.toContain('high-fatigue-ac:1');

    const qualified = gameWith([ac(100)], profile);
    qualified.reshuffleCount = 5; // fatigue = 3
    qualified.problems[0].difficulty = 2000;
    const unlocked = processMatchAchievements(profile, qualified);
    expect(unlocked.achievements.unlocked).toContain('high-fatigue-ac:1');
    expect(unlocked.trainingPoints).toBe(200); // 50 (sample:1) + 150 (high-fatigue-ac:1)
  });

  it('登峰造极 (ascension)：在进阶 Lv.1 / Lv.5 / Lv.10 夺得 WF 奖牌按档位解锁并发奖', () => {
    let profile = createProfile();
    profile.maxAscensionUnlocked = 10;

    // Non-WF medal does not unlock ascension achievement
    const regMatch = startMatch({ ...profile, ascension: 5 }, 'regional', 42);
    regMatch.problems[0].attempts = [ac()];
    regMatch.problems[0].acTime = 100;
    regMatch.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    regMatch.status = 'finished';
    expect(settleMatch(profile, regMatch).profile.achievements.unlocked).not.toContain('ascension:1');

    // WF Lv.1 medal unlocks ascension:1 (+150 points)
    const wf1 = startMatch({ ...profile, ascension: 1 }, 'wf', 42);
    wf1.problems[0].attempts = [ac()];
    wf1.problems[0].acTime = 100;
    wf1.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    wf1.status = 'finished';
    const res1 = settleMatch(profile, wf1);
    expect(res1.profile.achievements.unlocked).toContain('ascension:1');
    expect(res1.profile.achievements.unlocked).not.toContain('ascension:5');

    // WF Lv.5 medal unlocks ascension:5 (+guarantee 4 pack)
    const wf5 = startMatch({ ...res1.profile, ascension: 5 }, 'wf', 42);
    wf5.problems[0].attempts = [ac()];
    wf5.problems[0].acTime = 100;
    wf5.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    wf5.status = 'finished';
    const res5 = settleMatch(res1.profile, wf5);
    expect(res5.profile.achievements.unlocked).toContain('ascension:5');
    expect(res5.profile.packs.some(p => p.achievementId === 'ascension' && p.levelId === '5' && p.guarantee === 4)).toBe(true);

    // WF Lv.10 medal unlocks ascension:10 (+guarantee 6 pack)
    const wf10 = startMatch({ ...res5.profile, ascension: 10 }, 'wf', 42);
    wf10.problems[0].attempts = [ac()];
    wf10.problems[0].acTime = 100;
    wf10.opponents.forEach(o => o.results.forEach(r => { r.acTime = null; r.attempts = []; }));
    wf10.status = 'finished';
    const res10 = settleMatch(res5.profile, wf10);
    expect(res10.profile.achievements.unlocked).toContain('ascension:10');
    expect(res10.profile.packs.some(p => p.achievementId === 'ascension' && p.levelId === '10' && p.guarantee === 6)).toBe(true);
  });
});
