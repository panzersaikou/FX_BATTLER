import { test, expect } from '@playwright/test';
import { advancedTrade } from './v06';
test('v0.6 orders, trailing stops, partial closes and persistent saves', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto('/#sandbox');
  await advancedTrade(page);
  expect(errors).toEqual([]);
});
