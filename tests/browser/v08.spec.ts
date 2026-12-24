import { test } from '@playwright/test';
import { crisisResponse } from './v08';
test('v0.8 schedules a currency crisis, intervenes and arranges international rescue', async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto('/#sandbox');
  await crisisResponse(page);
});
