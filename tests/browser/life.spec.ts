import { expect, test } from '@playwright/test';
import { lifeAccount } from './life';

test('opt-in trader life keeps yen receipts and transfers separate from trading profit', async ({
  page,
}) => {
  test.setTimeout(150000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await lifeAccount(page);
  expect(errors).toEqual([]);
});
