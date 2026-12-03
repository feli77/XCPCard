import { test, expect } from '@playwright/test';
import { cards, rarities } from '../src/content/data';
import { createProfile } from '../src/game/engine';
import { STORAGE_KEY } from './fixtures';

test('rarity filters show owned cards and combine with category filters', async ({ page }) => {
  const profile = createProfile();
  profile.collection = Object.fromEntries(cards.map(card => [card.id, card.id === 'half-plane' ? 0 : 1]));
  profile.deck = [];
  await page.addInitScript(({ key, profile }) => {
    localStorage.setItem(key, JSON.stringify({ profile, match: null, result: null, openedPack: null }));
  }, { key: STORAGE_KEY, profile });
  await page.goto('/');
  await page.getByRole('button', { name: '收藏', exact: true }).click();

  const rarityFilter = page.getByRole('group', { name: '稀有度筛选' });
  const categoryFilter = page.getByRole('group', { name: '类别筛选' });
  const names = page.locator('.collection-cards .card-name');
  const owned = cards.filter(card => profile.collection[card.id]);
  await expect(rarityFilter.getByRole('button', { name: '全部', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(names).toHaveText(owned.map(card => card.name));

  for (const [index, rarity] of rarities.entries()) {
    const button = rarityFilter.getByRole('button', { name: rarity.name, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(rarityFilter.getByRole('button', { pressed: true })).toHaveCount(1);
    await expect(names).toHaveText(owned.filter(card => card.rarity === index).map(card => card.name));
  }

  await rarityFilter.getByRole('button', { name: '绿', exact: true }).click();
  await categoryFilter.getByRole('button', { name: '数学', exact: true }).click();
  await expect(names).toHaveText(owned.filter(card => card.rarity === 1 && card.categories.includes('数学')).map(card => card.name));
  await categoryFilter.getByRole('button', { name: '技巧', exact: true }).click();
  await expect(names).toHaveText(owned.filter(card => card.rarity === 1 && card.type === 'technique').map(card => card.name));
  await rarityFilter.getByRole('button', { name: '黑红', exact: true }).click();
  await expect(names).toHaveCount(0);
  await expect(page.getByText('没有符合筛选条件的卡牌。', { exact: true })).toBeVisible();
  await rarityFilter.getByRole('button', { name: '全部', exact: true }).click();
  await expect(names).toHaveText(owned.filter(card => card.type === 'technique').map(card => card.name));
  await expect(page.getByText('没有符合筛选条件的卡牌。', { exact: true })).toHaveCount(0);

  await rarityFilter.getByRole('button', { name: '灰', exact: true }).click();
  await page.getByRole('button', { name: '大厅', exact: true }).click();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  const grayTechNames = owned.filter(card => card.rarity === 0 && card.type === 'technique').map(card => card.name);
  await expect(names).toHaveText(grayTechNames);
  await expect(rarityFilter.getByRole('button', { name: '灰', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);
  expect(saved.profile).toEqual(profile);

  await page.locator('.collection-cards .game-card').first().click();
  await expect(page.locator('.deck-count')).toHaveText('1 / 32');
  await page.locator('.deck-entry').click();
  await expect(page.locator('.deck-count')).toHaveText('0 / 32');
  await expect(names).toHaveText(grayTechNames);
  await categoryFilter.getByRole('button', { name: '全部', exact: true }).click();
  await rarityFilter.getByRole('button', { name: '全部', exact: true }).click();
  await expect(names).toHaveText(owned.map(card => card.name));
});

test('collection supports search filter, one-click deck builder and live deck diagnostics', async ({ page }) => {
  const profile = createProfile();
  profile.collection = Object.fromEntries(cards.map(card => [card.id, 1]));
  profile.deck = [];
  await page.addInitScript(({ key, profile }) => {
    localStorage.setItem(key, JSON.stringify({ profile, match: null, result: null, openedPack: null }));
  }, { key: STORAGE_KEY, profile });
  await page.goto('/');
  await page.getByRole('button', { name: '收藏', exact: true }).click();

  await expect(page.locator('.deck-state')).toContainText('至少携带 1 张卡牌');
  await expect(page.locator('.deck-diagnostics')).toContainText('缺 7 类');
  await expect(page.locator('.diag-fatigue')).toContainText('尚未携带卡牌');

  const searchInput = page.getByLabel('搜索卡牌名称、标签或机制');
  await searchInput.fill('双线程');
  await expect(page.locator('.collection-cards .card-name')).toHaveText(['双线程上机']);
  await page.getByRole('button', { name: '清空搜索', exact: true }).click();
  await expect(searchInput).toHaveValue('');
  await searchInput.fill('线段树');
  await expect(page.locator('.collection-cards .card-name').first()).toContainText('线段树');
  await page.getByRole('button', { name: '清空搜索', exact: true }).click();

  await page.getByRole('button', { name: '一键组卡', exact: true }).click();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);
  expect(saved.profile.deck.length).toBeGreaterThanOrEqual(24);
  expect(saved.profile.deck.length).toBeLessThanOrEqual(28);
  await expect(page.locator('.deck-count')).toHaveText(`${saved.profile.deck.length} / 32`);
  await expect(page.locator('.deck-state')).toContainText('可以参赛');
  await expect(page.locator('.deck-diagnostics')).toContainText('7 类齐备');
  await expect(page.locator('.diag-fatigue')).toContainText('均衡厚卡组');
  await expect(page.locator('.cov-pill.is-covered')).toHaveCount(7);
});

test('collection supports unowned codex toggle, sorting, clear deck and synergy hover highlights', async ({ page }) => {
  const profile = createProfile();
  const ownedIds = ['quick-sort', 'two-pointers', 'insertion-sort', 'enumerate', 'bfs', 'sieve'];
  profile.collection = Object.fromEntries(ownedIds.map(id => [id, 1]));
  profile.deck = ['quick-sort', 'two-pointers'];
  await page.addInitScript(({ key, profile }) => {
    localStorage.setItem(key, JSON.stringify({ profile, match: null, result: null, openedPack: null }));
  }, { key: STORAGE_KEY, profile });
  await page.goto('/');
  await page.getByRole('button', { name: '收藏', exact: true }).click();

  const names = page.locator('.collection-cards .card-name');
  const ownedCards = cards.filter(card => ownedIds.includes(card.id));

  // Unowned toggle shows locked cards and prevents adding them
  const unownedToggle = page.getByRole('button', { name: '显示未拥有', exact: true });
  await expect(unownedToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.collection-cards .game-card.is-locked')).toHaveCount(0);

  await unownedToggle.click();
  await expect(unownedToggle).toHaveAttribute('aria-pressed', 'true');
  const lockedCards = page.locator('.collection-cards .game-card.is-locked');
  await expect(lockedCards).toHaveCount(cards.length - ownedIds.length);
  await expect(lockedCards.first().locator('.card-locked-tag')).toHaveText('未入藏');
  await expect(lockedCards.first()).toHaveAttribute('aria-disabled', 'true');
  await lockedCards.first().click({ force: true });
  await expect(page.locator('.deck-count')).toHaveText('2 / 32');

  await unownedToggle.click();
  await expect(lockedCards).toHaveCount(0);

  // Sort controls reorder owned cards properly
  const sortGroup = page.getByRole('group', { name: '排序方式' });
  await expect(names).toHaveText(ownedCards.map(c => c.name));

  await sortGroup.getByRole('button', { name: '稀有度', exact: true }).click();
  await expect(names).toHaveText([...ownedCards].sort((a, b) => b.rarity - a.rarity).map(c => c.name));

  await sortGroup.getByRole('button', { name: '分数', exact: true }).click();
  await expect(names).toHaveText([...ownedCards].sort((a, b) => b.score - a.score).map(c => c.name));

  await sortGroup.getByRole('button', { name: '耗时', exact: true }).click();
  await expect(names).toHaveText([...ownedCards].sort((a, b) => a.time - b.time).map(c => c.name));

  await sortGroup.getByRole('button', { name: '默认', exact: true }).click();
  await expect(names).toHaveText(ownedCards.map(c => c.name));

  // Hovering a card highlights only synergistic cards in collection and deck (not unrelated cards)
  const quickSortItem = page.locator('.collection-item').filter({ hasText: '快速排序' });
  await quickSortItem.hover();
  const twoPointersItem = page.locator('.collection-item').filter({ hasText: '双指针' });
  const insertionSortItem = page.locator('.collection-item').filter({ hasText: '插入排序' });
  const bfsItem = page.locator('.collection-item').filter({ hasText: 'BFS' });
  await expect(twoPointersItem).toHaveClass(/is-synergy-match/);
  await expect(twoPointersItem.locator('.game-card')).toHaveClass(/synergy-ready/);
  await expect(twoPointersItem.locator('.synergy-match-pill')).toHaveText('⚡协同');
  await expect(insertionSortItem).toHaveClass(/is-synergy-match/);
  await expect(bfsItem).not.toHaveClass(/is-synergy-match/);
  await expect(bfsItem.locator('.game-card')).not.toHaveClass(/synergy-ready/);
  await expect(page.locator('.deck-entry').filter({ hasText: '双指针' })).toHaveClass(/is-deck-synergy/);

  // Clear deck button clears deck and disables when empty
  const clearBtn = page.getByRole('button', { name: '清空', exact: true });
  await expect(clearBtn).toBeEnabled();
  await clearBtn.click();
  await expect(page.locator('.deck-count')).toHaveText('0 / 32');
  await expect(clearBtn).toBeDisabled();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);
  expect(saved.profile.deck).toEqual([]);
});
