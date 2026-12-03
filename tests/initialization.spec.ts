import { test, expect, type Page } from '@playwright/test';
import type { Profile } from '../src/game/types';
import { STORAGE_KEY } from './fixtures';

async function state(page: Page) {
  return page.evaluate(
    key => JSON.parse(localStorage.getItem(key)!) as {
      profile: Profile;
      openedPack: { revealed: number[]; newIndices?: number[] } | null;
    },
    STORAGE_KEY,
  );
}

function collectionSize(profile: Profile) {
  return Object.values(profile.collection).reduce((sum, count) => sum + count, 0);
}

test('new players receive eight packs and opening cards persists without granting a deck', async ({ page }) => {
  await page.goto('/');
  const initial = (await state(page)).profile;
  expect(initial.version).toBe(2);
  expect(initial.ascension).toBe(0);
  expect(initial.maxAscensionUnlocked).toBe(0);
  expect(initial.collection).toEqual({});
  expect(initial.deck).toEqual([]);
  expect(initial.packs).toHaveLength(8);
  expect(new Set(initial.packs.map(pack => pack.id)).size).toBe(8);
  expect(initial.packs.every(pack => pack.guarantee === 0)).toBe(true);
  await expect(page.getByRole('button', { name: '参加比赛' })).toBeDisabled();
  await expect(page.locator('.ticket-bottom')).toContainText('请先开包并至少携带 1 张卡牌');

  await page.reload();
  expect((await state(page)).profile).toEqual(initial);
  await page.getByRole('button', { name: /^卡包/ }).click();
  await expect(page.locator('.pack-item')).toHaveCount(8);
  await expect(page.locator('.pack-item').first()).toContainText('新手礼包');
  await page.locator('.pack-item').first().click();
  await expect(page.locator('.pack-open-heading')).toContainText('新手礼包');
  expect((await state(page)).profile.packs).toHaveLength(7);
  expect(collectionSize((await state(page)).profile)).toBe(0);
  await expect(page.locator('.reveal-new-stamp')).toHaveCount(0);
  await page.getByRole('button', { name: '翻开第 1 张卡', exact: true }).click();
  expect(collectionSize((await state(page)).profile)).toBe(1);
  await expect(page.locator('.reveal-slot').first().locator('.reveal-new-stamp')).toHaveText('NEW');

  await page.reload();
  const reloadedPack = (await state(page)).openedPack!;
  expect(reloadedPack.revealed).toEqual([0]);
  await expect(page.locator('.reveal-slot').first().locator('.reveal-new-stamp')).toHaveText('NEW');
  expect(collectionSize((await state(page)).profile)).toBe(1);
  await page.getByRole('button', { name: '一键全开 →', exact: true }).click();
  await expect(page.locator('.reveal-new-stamp')).toHaveCount(reloadedPack.newIndices!.length);
  expect(collectionSize((await state(page)).profile)).toBe(5);
  await page.getByRole('button', { name: '收好，下一包。 →', exact: true }).click();
  await page.getByRole('button', { name: '收藏', exact: true }).click();
  await expect(page.locator('.deck-count')).toHaveText('0 / 32');
  await page.locator('.collection-cards .game-card').first().click();
  await expect(page.locator('.deck-count')).toHaveText('1 / 32');
  await page.getByRole('button', { name: '大厅', exact: true }).click();
  await expect(page.getByRole('button', { name: '参加比赛' })).toBeEnabled();
  const assembled = (await state(page)).profile;
  await page.reload();
  expect((await state(page)).profile).toEqual(assembled);
  expect(assembled.packs).toHaveLength(7);
});
