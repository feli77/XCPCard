import { test, expect } from '@playwright/test';
import { createProfile, settleMatch, startMatch } from '../src/game/engine';
import { createTestProfile, STORAGE_KEY } from './fixtures';

test('non-v2 saves reset cleanly while v2 seasons, modifiers, ascension and honors persist', async ({ page }) => {
  await page.addInitScript(key => {
    localStorage.setItem(key, JSON.stringify({ profile: { season: 3, history: [] }, match: null }));
  }, STORAGE_KEY);
  await page.goto('/');
  const fresh = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);
  expect(fresh.profile.version).toBe(2);
  expect(fresh.profile.season).toBe(2026);
  expect(fresh.profile.ascension).toBe(0);
});

test('season rollover, modifier badges, ascension selector and honors persistence across seasons', async ({ page }) => {
  const profile = createTestProfile();
  profile.maxAscensionUnlocked = 3;
  profile.seasonModifiers = {
    school: ['tight-tl'],
    regional: ['theme-focus', 'heavy-penalty'],
    provincial: ['fast-opponents'],
  };
  profile.seasonThemeCategory = '图论';
  const prevProfile = { ...profile, season: 2026 };
  const regional = startMatch(prevProfile, 'regional', 42);
  regional.opponents = regional.opponents.slice(0, 19);
  const regionalResult = { ...settleMatch(prevProfile, regional).result, rank: 2, medal: 'gold' as const, title: 'runner-up' as const, seasonEnded: false };
  const ecf = startMatch({ ...prevProfile, season: 2027 }, 'ecf', 42);
  ecf.opponents = ecf.opponents.slice(0, 19);
  const ecfResult = { ...settleMatch({ ...prevProfile, season: 2027 }, ecf).result, rank: 4, medal: 'silver' as const, title: null, seasonEnded: true };

  profile.season = 2028;
  profile.seasonEnded = true;
  profile.history = [regionalResult, ecfResult];

  await page.addInitScript(({ key, session }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(session));
  }, { key: STORAGE_KEY, session: { profile, match: null, result: null, openedPack: null } });
  await page.goto('/');

  await expect(page.locator('.header-season')).toContainText('2028');
  await expect(page.getByRole('button', { name: '开启下一季' })).toBeVisible();
  await page.getByRole('button', { name: '开启下一季' }).click();
  await expect(page.locator('.header-season')).toContainText('2029');

  // Ascension selector Lv.0..3 unlocked when mainIndex === 0 && playedEvents.length === 0
  const ascGroup = page.getByRole('group', { name: '选择进阶等级' });
  await expect(ascGroup.locator('.ascension-btn')).toHaveCount(4);
  await ascGroup.getByRole('button', { name: 'Lv.2', exact: true }).click();
  await expect(ascGroup.getByRole('button', { name: 'Lv.2', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.header-season .ascension-badge')).toHaveText('Lv.2');
  await expect(page.locator('.ticket-top')).toContainText('2029 · LV.2');

  await page.getByRole('button', { name: '成就', exact: true }).click();
  await expect(page.locator('.highest-honor')).toContainText('2027 赛季 EC-Final');
  await expect(page.locator('.highest-honor')).toContainText('银牌');
  await expect(page.locator('.history-table tbody tr').last()).toContainText('2026 赛季');

  await page.reload();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), STORAGE_KEY);
  expect(saved.profile.season).toBe(2029);
  expect(saved.profile.ascension).toBe(2);
  expect(saved.profile.history).toHaveLength(2);
});
