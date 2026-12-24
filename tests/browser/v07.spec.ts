import { test } from '@playwright/test';
import { internationalTrade } from './v07';
test('v0.7 diplomacy, sanctions, delayed response, and trade navigation', async ({ page }) => {
  test.setTimeout(90000);
  await page.goto('/#sandbox');
  await internationalTrade(page);
});
