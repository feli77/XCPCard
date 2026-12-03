import { test, expect, type Page } from '@playwright/test';
import { cardById, startMatch } from '../src/game/engine';
import { createTestProfile, STORAGE_KEY } from './fixtures';

const storageKey = STORAGE_KEY;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ key, profile }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ profile, match: null, result: null, openedPack: null }));
    }
  }, { key: storageKey, profile: createTestProfile() });
});

async function state(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)!), storageKey);
}

async function start(page: Page, freezeClock = false) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  if (freezeClock) await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('/');
  await page.getByRole('button', { name: '参加比赛' }).click();
  await expect(page.locator('.hand-cards .game-card')).toHaveCount(8);
}

async function elapsed(page: Page, seconds: number) {
  await page.clock.runFor(seconds * 1000);
}

test('contest speed switches across 0.5x, 1x, 2x and 4x and respects pause', async ({ page }) => {
  await start(page, true);
  const slider = page.getByRole('slider', { name: '比赛速度' });
  await expect(slider).toHaveAttribute('min', '0');
  await expect(slider).toHaveAttribute('max', '3');
  await expect(slider).toHaveAttribute('aria-valuetext', '1x');
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(2);

  await slider.press('Home');
  await expect(slider).toHaveAttribute('aria-valuetext', '0.5x');
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(3);

  await slider.press('ArrowRight');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '2x');
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(7);
  const problem = (await state(page)).match.problems[0];
  expect(problem.readProgress).toBe(Math.min(7, problem.readTime));

  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', '4x');
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(15);
  await expect(page.locator('.score-strip')).toBeVisible();

  await page.getByRole('button', { name: 'Ⅱ 暂停', exact: true }).click();
  const paused = (await state(page)).match;
  await slider.press('ArrowLeft');
  await elapsed(page, 2);
  expect((await state(page)).match).toEqual(paused);
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(19);

  await slider.press('End');
  await elapsed(page, 75);
  await expect(page.locator('.result-modal')).toBeVisible();
  expect((await state(page)).match.time).toBe(300);
  await expect(slider).toBeDisabled();
  await page.getByRole('button', { name: '领取卡包 →', exact: true }).click();
  await page.getByRole('button', { name: '大厅', exact: true }).click();
  await page.getByRole('button', { name: '开启下一季' }).click();
  await page.getByRole('button', { name: '参加比赛' }).click();
  await expect(slider).toHaveAttribute('aria-valuetext', '1x');
});

test('leaderboard highlights first blood and preserves tied winners after reload', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 7);
  match.time = 90;
  match.problems[0].acTime = 30;
  match.problems[0].attempts = [{ time: 30, result: 'AC', verdict: 'AC', score: 1000 }];
  match.problems[1].acTime = 90;
  match.problems[1].attempts = [{ time: 90, result: 'AC', verdict: 'AC', score: 1000 }];
  for (const opponent of match.opponents.slice(0, 2)) {
    opponent.results[0] = { acTime: 30, attempts: [{ time: 30, accepted: true }] };
    opponent.results[1] = { acTime: 60, attempts: [{ time: 60, accepted: true }] };
  }
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();
  const firstBloods = page.locator('.team-problems button.first-blood');
  await expect(firstBloods).toHaveCount(2);
  const playerFirst = page.locator('.rank-table .you .team-problems button').nth(0);
  await expect(playerFirst).toHaveAttribute('title', /一血/);
  await expect(playerFirst).toHaveCSS('background-color', 'rgb(79, 112, 61)');
  await expect(page.locator('.rank-table .you .team-problems button').nth(1)).toHaveCSS('background-color', 'rgb(153, 170, 125)');
  const winner = await firstBloods.evaluateAll(buttons => buttons.map(button => button.closest('tr')!.textContent));
  await page.reload();
  await expect(firstBloods).toHaveCount(2);
  expect(await firstBloods.evaluateAll(buttons => buttons.map(button => button.closest('tr')!.textContent))).toEqual(winner);
});

test('screen-edge countdown follows contest time, pause, warning thresholds and viewport size', async ({ page }) => {
  await start(page, true);
  const frame = page.locator('.contest-countdown');
  const path = frame.locator('path');
  await expect(frame).toHaveCSS('color', 'rgb(105, 126, 85)');
  await expect(path).toHaveAttribute('stroke-dasharray', '1000 1000');
  await expect(frame).toHaveCSS('pointer-events', 'none');

  await elapsed(page, 150);
  await expect(path).toHaveAttribute('stroke-dasharray', '500 1000');
  await expect(path).toHaveAttribute('stroke-dashoffset', '-500');
  await page.getByRole('button', { name: 'Ⅱ 暂停', exact: true }).click();
  await elapsed(page, 10);
  await expect(path).toHaveAttribute('stroke-dashoffset', '-500');
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(frame).toHaveJSProperty('clientWidth', 1366);
  await expect(frame).toHaveJSProperty('clientHeight', 768);
  await expect.poll(() => path.evaluate(element => (element as SVGPathElement).getBBox().width)).toBe(1356);
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();

  await elapsed(page, 89);
  await expect(frame).toHaveCSS('color', 'rgb(105, 126, 85)');
  await elapsed(page, 1);
  await expect(frame).toHaveCSS('color', 'rgb(179, 154, 75)');
  await elapsed(page, 29);
  await expect(frame).toHaveCSS('color', 'rgb(179, 154, 75)');
  await elapsed(page, 1);
  await expect(frame).toHaveCSS('color', 'rgb(176, 103, 93)');
  await elapsed(page, 30);
  await expect(path).toHaveAttribute('stroke-dasharray', '0 1000');
  await expect(page.locator('.result-modal')).toBeVisible();
});

test('lobby and deck edits allow fewer cards and obey owned copies and the 32-card limit', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /下一站，校赛/ })).toBeVisible();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await page.locator('.deck-slots button').filter({ hasText: '枚举' }).click();
  await expect(page.locator('.deck-count')).toHaveText('23 / 32');
  await expect(page.locator('.deck-state')).toHaveText('■ 可以参赛 · 点击或拖出');
  await page.getByRole('button', { name: '大厅', exact: true }).click();
  await expect(page.getByRole('button', { name: '参加比赛' })).toBeEnabled();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ }).click();
  await expect(page.locator('.deck-count')).toHaveText('24 / 32');
  await expect(page.locator('.collection-item').filter({ hasText: '枚举' })).toContainText('已带 2 / 2');
  await page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ }).click();
  expect((await state(page)).profile.deck).toHaveLength(24);
  await page.reload();
  expect((await state(page)).profile.deck).toHaveLength(24);
  expect(errors).toEqual([]);
});

test('0-card decks cannot start a match while 1 and 23-card decks can enter', async ({ page }) => {
  for (const eventId of ['school', 'provincial'] as const) {
    const emptyProfile = createTestProfile();
    emptyProfile.deck = [];
    if (eventId === 'provincial') emptyProfile.mainIndex = 1;
    await page.goto('/');
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [storageKey, JSON.stringify({ profile: emptyProfile, match: null, result: null, openedPack: null })],
    );
    await page.reload();
    const entry = eventId === 'school'
      ? page.getByRole('button', { name: '参加比赛' })
      : page.locator('.side-ticket').filter({ hasText: '省赛' });
    await expect(entry).toBeDisabled();
    await expect(page.locator('.ticket-bottom')).toContainText('请先开包并至少携带 1 张卡牌');
  }

  for (const count of [1, 23]) {
    for (const eventId of ['school', 'provincial'] as const) {
      const profile = createTestProfile();
      profile.deck = profile.deck.slice(0, count);
      if (eventId === 'provincial') profile.mainIndex = 1;
      await page.clock.install();
      await page.goto('/');
      await page.evaluate(
        ([key, value]) => localStorage.setItem(key, value),
        [storageKey, JSON.stringify({ profile, match: null, result: null, openedPack: null })],
      );
      await page.reload();
      const entry = eventId === 'school'
        ? page.getByRole('button', { name: '参加比赛' })
        : page.locator('.side-ticket').filter({ hasText: '省赛' });
      await expect(entry).toBeEnabled();
      await entry.click();
      await expect(page.locator('.match-page')).toBeVisible();
      const match = (await state(page)).match;
      expect(match.eventId).toBe(eventId);
      expect([...match.hand, ...match.deck].map((card: { cardId: string }) => card.cardId).sort()).toEqual([...profile.deck].sort());
    }
  }
});

test('collection drag and drop moves one copy in either direction and persists the deck', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  const before = await state(page);
  const deckCard = page.locator('.deck-slots button').filter({ hasText: '枚举' });
  const collectionCard = page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ });
  await deckCard.dragTo(page.locator('.collection-library'), { targetPosition: { x: 10, y: 10 } });
  await expect(page.locator('.deck-count')).toHaveText('23 / 32');
  await expect(deckCard.locator('b')).toHaveText('×1');
  await expect(collectionCard.locator('.card-count')).toHaveText('×2');
  expect((await state(page)).profile.collection).toEqual(before.profile.collection);
  await collectionCard.dragTo(page.locator('.deck-editor .section-heading'));
  await expect(page.locator('.deck-count')).toHaveText('24 / 32');
  await expect(deckCard.locator('b')).toHaveText('×2');
  await expect(page.locator('.collection-item').filter({ hasText: '枚举' })).toContainText('已带 2 / 2');
  const after = await state(page);
  expect(after.profile.collection).toEqual(before.profile.collection);
  await page.reload();
  expect((await state(page)).profile.deck).toEqual(after.profile.deck);
});

test('collection drag and drop respects deck capacity and owned copies', async ({ page }) => {
  const profile = createTestProfile();
  profile.deck.push(...Array(8).fill('enumerate'));
  profile.collection.enumerate += 8;
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match: null, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  const before = await state(page);
  const deck = page.locator('.deck-editor .section-heading');
  const collectionCard = page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ });
  await collectionCard.dragTo(deck);
  await expect(page.getByRole('status')).toHaveText('卡组已满，先移出一张。');
  expect((await state(page)).profile.deck).toEqual(before.profile.deck);
  await page.locator('.deck-slots button').filter({ hasText: '枚举' }).dragTo(page.locator('.collection-library'), { targetPosition: { x: 10, y: 10 } });
  await expect(page.locator('.deck-count')).toHaveText('31 / 32');
  const reducedDeck = (await state(page)).profile.deck;
  await page.locator('.collection-cards').getByRole('button', { name: /^快速排序，/ }).dragTo(deck);
  await expect(page.getByRole('status')).toHaveText('这张卡已经全部带上了。');
  expect((await state(page)).profile.deck).toEqual(reducedDeck);
  await collectionCard.dragTo(deck);
  await expect(page.locator('.deck-count')).toHaveText('32 / 32');
});

test('collection drags within the same area or outside both areas leave the deck unchanged', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  const before = await state(page);
  const deckCard = page.locator('.deck-slots button').filter({ hasText: '枚举' });
  await page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ }).dragTo(page.locator('.collection-toolbar h3'));
  expect((await state(page)).profile.deck).toEqual(before.profile.deck);
  await deckCard.dragTo(page.locator('.deck-editor .section-heading'));
  expect((await state(page)).profile.deck).toEqual(before.profile.deck);
  await deckCard.dragTo(page.locator('.header-meta'));
  expect((await state(page)).profile.deck).toEqual(before.profile.deck);
  await expect(page.locator('.deck-count')).toHaveText('24 / 32');
});

test('collection drag and drop supports adding to and removing the last card from an empty deck', async ({ page }) => {
  const profile = createTestProfile();
  profile.deck = [];
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match: null, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await page.locator('.collection-cards').getByRole('button', { name: /^枚举，/ }).dragTo(page.locator('.deck-editor .empty-copy'));
  await expect(page.locator('.deck-count')).toHaveText('1 / 32');
  await expect(page.locator('.deck-slots button')).toHaveCount(1);
  await page.locator('.deck-slots button').dragTo(page.locator('.collection-library'), { targetPosition: { x: 10, y: 10 } });
  await expect(page.locator('.deck-count')).toHaveText('0 / 32');
  await expect(page.locator('.deck-editor .empty-copy')).toBeVisible();
  expect((await state(page)).profile.collection).toEqual(profile.collection);
});

test('pause is read-only: allows inspecting problems without mutating match state and restores active problem on resume', async ({ page }) => {
  await start(page, true);
  await elapsed(page, 9);
  await expect(page.locator('.score-strip')).toBeVisible();

  await page.getByRole('button', { name: 'Ⅱ 暂停', exact: true }).click();
  await expect(page.locator('.pause-banner')).toBeVisible();
  await expect(page.locator('.hand-selection')).toHaveText('比赛暂停中 · 不可出牌或弃牌');

  // Clicking another problem switches view to inspect without advancing or mutating match.currentProblem
  await page.locator('.problem-button').nth(1).click();
  await expect(page.locator('.problem-letter')).toHaveText('B');
  expect((await state(page)).match.currentProblem).toBe(0);

  await page.locator('.problem-button').nth(0).click();
  await expect(page.locator('.problem-letter')).toHaveText('A');
  await page.locator('.hand-cards .game-card').first().click();
  await expect(page.getByRole('button', { name: '出牌 →', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: '弃牌', exact: true })).toBeDisabled();

  const paused = (await state(page)).match;
  await elapsed(page, 12);
  expect((await state(page)).match).toEqual(paused);

  // Switch to B while paused, then resume -> returns to A (match.currentProblem = 0)
  await page.locator('.problem-button').nth(1).click();
  await expect(page.locator('.problem-letter')).toHaveText('B');
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await expect(page.locator('.problem-letter')).toHaveText('A');
  expect((await state(page)).match.currentProblem).toBe(0);
  await elapsed(page, 2);
  expect((await state(page)).match.problems[1].readProgress).toBe(0);
});

test('automatic submission survives reload and switching and waits for all cards', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 222);
  match.hand = [{ uid: 'auto-first', cardId: 'enumerate' }, { uid: 'auto-last', cardId: 'binary-search' }];
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[0].difficulty = 3500;
  await page.clock.install();
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  for (const card of match.hand) await page.locator(`.hand-cards [data-card-uid="${card.uid}"]`).click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  const autoSubmit = page.getByRole('button', { name: '自动提交 ↵', exact: true });
  await expect(autoSubmit).toBeEnabled();
  await elapsed(page, 3);
  await autoSubmit.click();
  await expect(autoSubmit).toBeDisabled();
  expect((await state(page)).match.problems[0].submitQueued).toBe(true);
  await expect(page.locator('.table-bottom')).toContainText('已设为自动提交');
  await page.reload();
  await expect(autoSubmit).toBeDisabled();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await page.locator('.problem-button').nth(1).click();
  await elapsed(page, 5);
  expect((await state(page)).match.problems[0].attempts).toHaveLength(0);
  await elapsed(page, 1);
  const judging = (await state(page)).match;
  expect(judging.currentProblem).toBe(1);
  expect(judging.problems[0].judging?.attempt.time).toBe(9);
  expect(judging.problems[0].attempts).toHaveLength(0);
  expect(judging.problems[0].submitQueued).toBe(false);
  await elapsed(page, 5);
  const after = (await state(page)).match;
  expect(after.currentProblem).toBe(1);
  expect(after.problems[0].attempts).toHaveLength(1);
  expect(after.problems[0].attempts[0].time).toBe(9);
  expect(after.problems[0].submitQueued).toBe(false);
  await elapsed(page, 20);
  expect((await state(page)).match.problems[0].attempts).toHaveLength(1);
});

test('switching keeps independent reading progress and opponents keep moving', async ({ page }) => {
  await start(page);
  await elapsed(page, 1);
  await page.locator('.problem-button').nth(1).click();
  await elapsed(page, 1);
  const b = await state(page);
  expect(b.match.problems[0].readProgress).toBe(1);
  expect(b.match.problems[1].readProgress).toBe(1);
  await page.locator('.problem-button').nth(0).click();
  await elapsed(page, 9);
  expect((await state(page)).match.problems[1].readProgress).toBe(1);
  await page.locator('.problem-button').nth(1).click();
  await elapsed(page, 9);
  expect((await state(page)).match.problems[1].readProgress).toBeGreaterThan(1);
  await elapsed(page, 40);
  expect((await state(page)).match.opponents.some((team: any) => team.results.some((p: any) => p.attempts.length > 0))).toBe(true);
});

test('drag hand card to table and table card to discard', async ({ page }) => {
  await start(page);
  await elapsed(page, 9);
  await page.locator('.hand-cards .game-card').first().dragTo(page.locator('.table-panel'));
  await expect(page.locator('.table-cards .game-card')).toHaveCount(1);
  const before = (await state(page)).match;
  const expectedDiscard = before.discard.length + (cardById[before.problems[0].table[0].cardId].type === 'algorithm' ? 1 : 0);
  await page.locator('.table-cards .game-card').first().dragTo(page.locator('.discard-pile'));
  await expect(page.locator('.table-cards .game-card')).toHaveCount(0);
  expect((await state(page)).match.discard.length).toBe(expectedDiscard);
  await page.locator('.hand-cards .game-card').first().dragTo(page.locator('.discard-pile'));
  expect((await state(page)).match.discard.length).toBe(expectedDiscard + 1);
});

test('cards keep resolving in order after switching problems and freeze while paused', async ({ page }) => {
  await start(page);
  await elapsed(page, 9);
  const game = (await state(page)).match;
  const algCards = game.hand.filter((card: { cardId: string }) => cardById[card.cardId].type === 'algorithm').slice(0, 2);
  for (const card of algCards) await page.locator(`.hand-cards [data-card-uid="${card.uid}"]`).click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await elapsed(page, 1);
  await page.locator('.problem-button').nth(1).click();
  await elapsed(page, 1);
  expect((await state(page)).match.problems[0].table.map((card: { progress: number }) => card.progress)).toEqual([2, 0]);
  await page.getByRole('button', { name: 'Ⅱ 暂停', exact: true }).click();
  const paused = (await state(page)).match;
  await elapsed(page, 10);
  expect((await state(page)).match).toEqual(paused);
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await elapsed(page, algCards.reduce((sum: number, card: { cardId: string }) => sum + cardById[card.cardId].time, 0));
  const resolved = (await state(page)).match.problems[0];
  expect(resolved.table.every((card: { active: boolean }) => card.active)).toBe(true);
  expect(resolved.attempts).toHaveLength(0);
  await page.locator('.problem-button').first().click();
  await expect(page.locator('.score-note')).toHaveText('2 / 2 张已生效');
});

test('reload freezes saved match and preserves cards, queue and per-problem progress', async ({ page }) => {
  await start(page);
  await elapsed(page, 9);
  await page.locator('.hand-cards .game-card').first().click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await elapsed(page, 2);
  const before = await state(page);
  await page.reload();
  await expect(page.getByRole('button', { name: '▶ 继续比赛', exact: true })).toBeVisible();
  const after = await state(page);
  expect(after.match.paused).toBe(true);
  expect(after.match.time).toBe(before.match.time);
  expect(after.match.hand).toEqual(before.match.hand);
  expect(after.match.problems).toEqual(before.match.problems);
  await elapsed(page, 20);
  expect((await state(page)).match.time).toBe(before.match.time);
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await elapsed(page, 2);
  expect((await state(page)).match.time).toBe(before.match.time + 2);
});

test('finish, claim reward, reveal one card, reload, reveal rest and start next season', async ({ page }) => {
  await start(page);
  await elapsed(page, 300);
  await expect(page.locator('.result-modal')).toBeVisible();
  const finished = await state(page);
  expect(finished.result.solved).toBe(0);
  expect(finished.profile.packs).toHaveLength(1);
  expect(finished.profile.seasonEnded).toBe(true);
  await page.getByRole('button', { name: '领取卡包 →' }).click();
  await page.locator('.pack-item').first().click();
  const count = (profile: any) => Object.values(profile.collection).reduce((a: number, b) => a + (b as number), 0);
  const before = await state(page);
  expect(count(before.profile)).toBe(24);
  await page.getByRole('button', { name: '翻开第 1 张卡', exact: true }).click();
  expect(count((await state(page)).profile)).toBe(25);
  await page.reload();
  expect((await state(page)).openedPack.revealed).toEqual([0]);
  expect(count((await state(page)).profile)).toBe(25);
  await page.getByRole('button', { name: '一键全开 →', exact: true }).click();
  expect(count((await state(page)).profile)).toBe(29);
  await page.getByRole('button', { name: '收好，下一包。 →', exact: true }).click();
  await page.getByRole('button', { name: '大厅', exact: true }).click();
  await page.getByRole('button', { name: '开启下一季' }).click();
  const next = await state(page);
  expect(next.profile.season).toBe(2027);
  expect(count(next.profile)).toBe(29);
  expect(next.profile.mainIndex).toBe(0);
  await expect(page.getByRole('button', { name: '参加比赛' })).toBeEnabled();
});

test('settled result survives reload without duplicating rewards', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 111);
  match.time = 299;
  match.paused = true;
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.clock.install();
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛' }).click();
  await elapsed(page, 2);
  await expect(page.locator('.result-modal')).toBeVisible();
  const before = await state(page);
  await page.reload();
  await expect(page.locator('.result-modal')).toBeVisible();
  const after = await state(page);
  expect(after.profile.packs).toHaveLength(before.profile.packs.length);
  expect(after.profile.history).toHaveLength(1);
});

test('WA requires a changed table or order before another submission and adds Debug stack', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 222);
  const instance = match.hand.shift()!;
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[0].difficulty = 3500;
  match.problems[0].table = [{ ...instance, progress: 6, duration: 6, active: true }];
  match.problems[0].revision = 1;
  match.paused = true;
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.clock.install();
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await page.getByRole('button', { name: '提交 ↵', exact: true }).click();
  await elapsed(page, 5);
  expect((await state(page)).match.problems[0].attempts[0].result).toBe('WA');
  await expect(page.locator('.risk-debug')).toHaveText('Debug ×1');
  await expect(page.getByRole('button', { name: '提交 ↵', exact: true })).toBeDisabled();
  await page.locator('.problem-button').nth(1).click();
  await elapsed(page, 10);
  await page.locator('.problem-button').first().click();
  await expect(page.getByRole('button', { name: '提交 ↵', exact: true })).toBeDisabled();
  await page.locator('.hand-cards .game-card').first().click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await expect(page.getByRole('button', { name: '自动提交 ↵', exact: true })).toBeEnabled();
  await elapsed(page, 7);
  await expect(page.getByRole('button', { name: '提交 ↵', exact: true })).toBeEnabled();
  await page.getByRole('button', { name: '提交 ↵', exact: true }).click();
  await elapsed(page, 5);
  expect((await state(page)).match.problems[0].attempts).toHaveLength(2);
});

test('PC laptop viewport keeps hand actions and card values accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await start(page);
  await elapsed(page, 9);
  await page.locator('.hand-cards .game-card').first().click();
  await expect(page.getByRole('button', { name: '出牌 →', exact: true })).toBeInViewport();
  await page.evaluate(() => window.scrollTo(0, 0));
  const lastCard = page.locator('.hand-cards .game-card').last();
  await expect(lastCard.locator('.card-stats')).toBeInViewport();
  const stats = await lastCard.locator('.card-stats').boundingBox();
  expect(stats!.y + stats!.height).toBeLessThanOrEqual(768);
});

test('table card details escape the scrolling desk and stay inside the viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await start(page);
  await elapsed(page, 9);
  await page.locator('.hand-cards .game-card').first().click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  const tableCard = page.locator('.table-cards .game-card').first();
  await expect(tableCard).toBeVisible();
  await tableCard.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toBeVisible();
  const bounds = await tooltip.boundingBox();
  expect(bounds!.x).toBeGreaterThanOrEqual(0);
  expect(bounds!.y).toBeGreaterThanOrEqual(0);
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1366);
  expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(768);
  const discard = tableCard.locator('.card-discard');
  const discardBounds = await discard.boundingBox();
  const deskBounds = await page.locator('.table-cards').boundingBox();
  expect(discardBounds!.y).toBeGreaterThanOrEqual(deskBounds!.y);
  expect(discardBounds!.y + discardBounds!.height).toBeLessThanOrEqual(deskBounds!.y + deskBounds!.height);
  await discard.click();
  await expect(page.locator('.table-cards .game-card')).toHaveCount(0);
});

// --- v2.0 Gameplay Features ---

test('3-person-1-computer coding queue and focus-coding抢占机时上机', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 55);
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[1].readProgress = match.problems[1].readTime;
  match.hand = [
    { uid: 'q-a', cardId: 'knapsack' },
    { uid: 'q-b', cardId: 'bfs' },
  ];
  match.paused = true;
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();

  // Play card on Problem A -> A takes the single coding slot
  await page.locator('.hand-cards [data-card-uid="q-a"]').click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await expect(page.locator('.coding-chip')).toContainText('1/1 机时');
  await expect(page.locator('.coding-inline-pill')).toContainText('正在敲代码');

  // Switch to Problem B and play card -> B is queued behind A
  await page.locator('.problem-button').nth(1).click();
  await page.locator('.hand-cards [data-card-uid="q-b"]').click();
  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await expect(page.locator('.coding-banner.queued')).toContainText('排队等待机时中');

  // Advance 2 minutes: only A progresses, B stays at 0
  await elapsed(page, 2);
  let current = (await state(page)).match;
  expect(current.codingProblems).toEqual([0]);
  expect(current.problems[0].table[0].progress).toBe(2);
  expect(current.problems[1].table[0].progress).toBe(0);

  // Click focus-coding on B -> B preempts A!
  await page.getByRole('button', { name: /抢占机时上机/ }).click();
  await expect(page.locator('.coding-inline-pill')).toContainText('正在敲代码');
  await elapsed(page, 2);
  current = (await state(page)).match;
  expect(current.codingProblems).toEqual([1]);
  expect(current.problems[1].table[0].progress).toBe(2);
  expect(current.problems[0].table[0].progress).toBe(2);
});

test('ordered table evaluation and synergy multiplier strip update on play and reorder', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 88);
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[0].categories = ['基础算法'];
  match.problems[0].table = [
    { uid: 'ord-1', cardId: 'quick-sort', progress: 4, duration: 4, active: true },
    { uid: 'ord-2', cardId: 'two-pointers', progress: 4, duration: 4, active: true },
  ];
  match.paused = true;
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();

  await expect(page.locator('.score-formula')).toContainText('连击 1.32');
  await expect(page.locator('.synergy-chip')).toContainText(['双指针：增益(快速排序) +100 +10%', '双指针：前置协同 +120 +12%']);
  expect(await page.locator('.table-cards .table-synergy-svg path.table-synergy-path').count()).toBeGreaterThanOrEqual(2);
  const scoreWithOrder = await page.locator('.score-value strong').textContent();

  // Drag two-pointers to the left of quick-sort -> breaks both boost-right and requires-left!
  const slots = page.locator('.table-cards .game-card');
  const firstBox = (await slots.nth(0).boundingBox())!;
  const secondBox = (await slots.nth(1).boundingBox())!;
  await page.mouse.move(secondBox.x + 25, secondBox.y + 20);
  await page.mouse.down();
  await page.mouse.move(firstBox.x + 8, firstBox.y + 35, { steps: 10 });
  await page.mouse.up();

  await expect(page.locator('.score-formula')).toContainText('连击 1.10');
  const scoreReversed = await page.locator('.score-value strong').textContent();
  expect(Number(scoreReversed?.replace(/,/g, ''))).toBeLessThan(Number(scoreWithOrder?.replace(/,/g, '')));
});

test('4D risk warning chips (TLE/MLE/RE) and stress-test exact pass chance appear on table', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 99);
  match.modifiers = ['tight-tl', 'tight-ml'];
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[0].categories = ['基础算法'];
  match.problems[0].difficulty = 1000;
  match.problems[0].debugStacks = 2;
  match.problems[0].table = [
    { uid: 'r-1', cardId: 'bubble-sort', progress: 5, duration: 5, active: true },
    { uid: 'r-2', cardId: 'dfs', progress: 5, duration: 5, active: true },
    { uid: 'r-3', cardId: 'knapsack', progress: 6, duration: 6, active: true },
    { uid: 'r-4', cardId: 'sieve', progress: 5, duration: 5, active: true },
    { uid: 'r-5', cardId: 'stress-test', progress: 2, duration: 2, active: true },
  ];
  match.paused = true;
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();

  await expect(page.locator('.risk-pass')).toContainText('预计通过率');
  await expect(page.locator('.risk-tle')).toContainText('TLE');
  await expect(page.locator('.risk-mle')).toContainText('MLE');
  await expect(page.locator('.risk-re')).toContainText('RE');
  await expect(page.locator('.risk-debug')).toHaveText('Debug ×2');
  await expect(page.locator('.modifier-chip')).toHaveCount(2);
});

test('frozen leaderboard and post-match ScrollboardModal step/skip into result-modal', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'regional', 77);
  match.time = 299;
  match.paused = true;
  match.problems[0].acTime = 260;
  match.problems[0].attempts = [{ time: 260, result: 'AC', verdict: 'AC', score: 2200 }];
  match.opponents.forEach(opp => {
    opp.target = opp.order.length;
  });
  match.opponents[0].results[0] = { attempts: [{ time: 255, accepted: true }], acTime: 255 };
  match.opponents[1].results[1] = { attempts: [{ time: 270, accepted: false }, { time: 280, accepted: true }], acTime: 280 };

  await page.clock.install();
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();

  await expect(page.locator('.freeze-chip')).toContainText('已封榜');
  await expect(page.locator('.frozen-badge')).toContainText('FROZEN');
  await expect(page.locator('.frozen-badge svg.pixel-art')).toBeVisible();
  await expect(page.locator('.team-problems button.frozen-pending').first()).toHaveText('?');

  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();
  await elapsed(page, 2);

  const scrollboard = page.locator('.scrollboard-modal');
  await expect(scrollboard).toBeVisible();
  await expect(scrollboard).toContainText('终榜揭晓');
  await expect(scrollboard.locator('.scrollboard-table tbody tr[data-team-id]')).toHaveCount(match.opponents.length + 1);
  await expect(scrollboard.locator('.scrollboard-table tr.sb-zone-gold .sb-medal-tag.zone-gold').first()).toHaveText('金');
  await expect(scrollboard.locator('.scrollboard-table tr.sb-zone-silver .sb-medal-tag.zone-silver').first()).toHaveText('银');
  await expect(scrollboard.locator('.scrollboard-table tr.sb-zone-bronze .sb-medal-tag.zone-bronze').first()).toHaveText('铜');
  expect(await scrollboard.locator('.scrollboard-table tr.sb-zone-divider').count()).toBeGreaterThanOrEqual(3);
  await page.getByRole('button', { name: '揭晓下一题 →', exact: true }).click();
  await expect(scrollboard).toContainText('1 / 3 已揭晓');
  await page.getByRole('button', { name: '跳过直达终榜', exact: true }).click();
  await expect(scrollboard).toContainText('3 / 3 已揭晓');
  await page.getByRole('button', { name: '查看结算 →', exact: true }).click();

  await expect(scrollboard).toHaveCount(0);
  await expect(page.locator('.result-modal')).toBeVisible();
  const settled = await state(page);
  expect(settled.profile.history[0].frozenFinal).toBe(true);
  expect(settled.profile.history[0].ascension).toBe(0);
});

test('lobby displays contest modifiers, theme focus and ascension selector', async ({ page }) => {
  const profile = createTestProfile();
  profile.mainIndex = 2; // regional
  profile.maxAscensionUnlocked = 4;
  profile.ascension = 3;
  profile.seasonModifiers = {
    regional: ['theme-focus', 'tight-tl'],
    provincial: ['fast-opponents'],
  };
  profile.seasonThemeCategory = '数据结构';

  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match: null, result: null, openedPack: null })],
  );
  await page.reload();

  await expect(page.locator('.ascension-bar')).toContainText('Lv.3');
  await expect(page.locator('.ascension-bar')).toContainText('训练点 ×1.3');
  await expect(page.locator('.ascension-locked-badge')).toContainText('本季已锁定 Lv.3');
  await expect(page.locator('.modifier-badge.is-theme')).toContainText('主题专场');
  await expect(page.locator('.modifier-badge.is-theme')).toContainText('数据结构');
  await expect(page.locator('.modifier-badge', { hasText: '卡常专场' })).toBeVisible();
  await expect(page.locator('.side-ticket .modifier-pill', { hasText: '快节奏赛场' })).toBeVisible();
});

test('hand highlights match/synergy cards, selection shows score preview and table synergy renders SVG paths', async ({ page }) => {
  const profile = createTestProfile();
  const match = startMatch(profile, 'school', 101);
  match.problems[0].readProgress = match.problems[0].readTime;
  match.problems[0].categories = ['基础算法'];
  match.problems[0].table = [
    { uid: 't-sieve', cardId: 'sieve', progress: 5, duration: 5, active: true },
  ];
  match.hand = [
    { uid: 'h-match', cardId: 'enumerate' },
    { uid: 'h-syn', cardId: 'gcd' },
    { uid: 'h-plain', cardId: 'bfs' },
  ];
  match.paused = true;

  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('/');
  await page.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
  );
  await page.reload();
  await page.getByRole('button', { name: '▶ 继续比赛', exact: true }).click();

  const matchCard = page.locator('.hand-cards [data-card-uid="h-match"]');
  const synCard = page.locator('.hand-cards [data-card-uid="h-syn"]');
  const plainCard = page.locator('.hand-cards [data-card-uid="h-plain"]');

  await expect(matchCard).toHaveClass(/is-match-highlight/);
  await expect(matchCard).not.toHaveClass(/synergy-ready/);
  await expect(synCard).toHaveClass(/synergy-ready/);
  await expect(synCard.locator('.card-synergy-badge.is-ready')).toBeVisible();
  await expect(plainCard).not.toHaveClass(/is-match-highlight/);
  await expect(plainCard).not.toHaveClass(/synergy-ready/);

  await expect(page.locator('.score-preview')).toHaveCount(0);
  await synCard.click();
  const preview = page.locator('.score-headline .score-preview');
  await expect(preview).toBeVisible();
  await expect(preview).toContainText('→');
  await expect(preview).toHaveClass(/up/);

  await page.getByRole('button', { name: '出牌 →', exact: true }).click();
  await elapsed(page, 6);
  await expect(page.locator('.table-cards .table-synergy-svg path.table-synergy-path')).toHaveCount(1);
});

test('match keyboard shortcuts control pause, speed, problem switch and clear selection without affecting inputs', async ({ page }) => {
  await start(page, true);
  await elapsed(page, 9);

  // 1-4 speed shortcuts
  const slider = page.getByRole('slider', { name: '比赛速度' });
  await page.keyboard.press('1');
  await expect(slider).toHaveAttribute('aria-valuetext', '0.5x');
  await page.keyboard.press('3');
  await expect(slider).toHaveAttribute('aria-valuetext', '2x');
  await page.keyboard.press('4');
  await expect(slider).toHaveAttribute('aria-valuetext', '4x');
  await page.keyboard.press('2');
  await expect(slider).toHaveAttribute('aria-valuetext', '1x');

  // w/s switch active problem
  await expect(page.locator('.problem-letter')).toHaveText('A');
  await page.keyboard.press('s');
  await expect(page.locator('.problem-letter')).toHaveText('B');
  await page.keyboard.press('w');
  await expect(page.locator('.problem-letter')).toHaveText('A');

  // Escape clears hand selection
  await page.locator('.hand-cards .game-card').first().click();
  await expect(page.locator('.hand-selection')).toContainText('已选 1 张');
  await expect(page.locator('.score-preview')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.hand-selection')).toContainText('点击多选');
  await expect(page.locator('.score-preview')).toHaveCount(0);

  // Space toggles pause/resume when focus is outside interactive buttons
  await page.locator('.problem-heading').click();
  await page.keyboard.press(' ');
  await expect(page.locator('.pause-banner')).toBeVisible();
  await page.keyboard.press(' ');
  await expect(page.locator('.pause-banner')).toHaveCount(0);

  // Shortcuts do not hijack when an <input> is focused
  await slider.focus();
  await page.keyboard.press('s');
  await expect(page.locator('.problem-letter')).toHaveText('A');
  await page.keyboard.press(' ');
  await expect(page.locator('.pause-banner')).toHaveCount(0);
});

for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test(`viewport ${viewport.width}x${viewport.height} keeps card-stats inside viewport and all 5 table cards unclipped`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const profile = createTestProfile();
    const match = startMatch(profile, 'school', 303);
    match.problems[0].readProgress = match.problems[0].readTime;
    match.problems[0].table = [
      { uid: 'v-1', cardId: 'quick-sort', progress: 4, duration: 4, active: true },
      { uid: 'v-2', cardId: 'two-pointers', progress: 4, duration: 4, active: true },
      { uid: 'v-3', cardId: 'prefix-sum', progress: 5, duration: 5, active: true },
      { uid: 'v-4', cardId: 'enumerate', progress: 4, duration: 4, active: true },
      { uid: 'v-5', cardId: 'template', progress: 2, duration: 2, active: true },
    ];
    match.paused = true;

    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
    await page.goto('/');
    await page.evaluate(
      ([key, value]) => localStorage.setItem(key, value),
      [storageKey, JSON.stringify({ profile, match, result: null, openedPack: null })],
    );
    await page.reload();

    const handStats = await page.locator('.hand-cards .game-card .card-stats').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().toJSON()),
    );
    expect(handStats).toHaveLength(8);
    for (const box of handStats) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }

    const deskBox = (await page.locator('.table-cards').boundingBox())!;
    const tableCards = await page.locator('.table-cards .game-card').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().toJSON()),
    );
    expect(tableCards).toHaveLength(5);
    for (const box of tableCards) {
      expect(box.x).toBeGreaterThanOrEqual(deskBox.x - 1);
      expect(box.x + box.width).toBeLessThanOrEqual(deskBox.x + deskBox.width + 1);
      expect(box.y).toBeGreaterThanOrEqual(deskBox.y - 1);
      expect(box.y + box.height).toBeLessThanOrEqual(deskBox.y + deskBox.height + 1);
    }

    const tableStats = await page.locator('.table-cards .game-card .card-stats').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().toJSON()),
    );
    expect(tableStats).toHaveLength(5);
    for (const box of tableStats) {
      expect(box.y + box.height).toBeLessThanOrEqual(deskBox.y + deskBox.height + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }

    const pileHints = await page.locator('.card-pile .pile-hint').evaluateAll(els =>
      els.map(el => el.getBoundingClientRect().toJSON()),
    );
    expect(pileHints).toHaveLength(2);
    for (const box of pileHints) {
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
  });
}
