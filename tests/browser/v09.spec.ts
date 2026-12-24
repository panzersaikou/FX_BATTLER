import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('a market round trip with an odd size exactly matches the estimate and export', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/#sandbox');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByLabel('交易数量').fill('1137');
  const cost = await page
    .locator('.order-summary div')
    .filter({ hasText: '预计往返成本' })
    .locator('dd')
    .innerText();
  await button('买入做多 EUR').click();
  await expect(button('平仓')).toBeInViewport();
  await button('平仓').click();
  await button('交易复盘').click();
  const journal = page.getByRole('region', { name: '平仓复盘' });
  await expect(journal.locator('tbody tr')).toHaveCount(1);
  const downloading = page.waitForEvent('download');
  await button('导出平仓 CSV').click();
  const file = await downloading;
  const rows = (await readFile((await file.path())!, 'utf8')).split('\r\n');
  expect(rows).toHaveLength(2);
  const line = rows[1].split(',');
  expect(line[5]).toBe('1137');
  expect(Number(line[11])).toBeCloseTo(+line[8] - Number(line[9]) - Number(line[10]), 10);
  expect('$' + (-Number(line[11])).toFixed(2)).toBe(cost);
  await button('历史数据').click();
  await expect(page.locator('.model-note')).toContainText('2026-04-27');
  await page.getByLabel('历史基础货币').selectOption('DKK');
  await expect(page.locator('.model-note')).toContainText('欧元汇率区间');
  await page.getByLabel('历史基础货币').selectOption('TRY');
  await expect(page.locator('.model-note')).toContainText('未校准');
});

test('a phone can reach held positions directly and adjust risk without scrolling sideways', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#sandbox');
  await page.getByRole('button', { name: '买入做多 EUR' }).click();
  await page.getByRole('link', { name: /持仓与挂单/ }).click();
  for (const name of ['设置止盈止损', '部分平仓', '平仓']) {
    const control = page.getByRole('button', { name, exact: true });
    await expect(control).toBeInViewport();
    const box = await control.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
  await expect(page.locator('.open-positions')).toContainText('EUR/USD');
  await page.screenshot({ path: 'artifacts/v0.9-mobile-positions.png' });
});

test('narrow phones show both exit costs and net result and indicate costs below one cent', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/#sandbox');
  await page.getByRole('button', { name: '买入做多 EUR' }).click();
  await page.getByRole('button', { name: '平仓', exact: true }).click();
  await page.getByRole('button', { name: '交易复盘', exact: true }).click();
  const row = page.locator('.review-panel tbody tr');
  await expect(row.locator('[data-label="费用"]')).toBeVisible();
  await expect(row.locator('[data-label="净盈亏"]')).toBeInViewport();
  for (const sel of ['.session-strip', '.review-panel .table-scroll']) {
    expect(await page.locator(sel).evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);
  }
  await page.getByRole('button', { name: '交易终端', exact: true }).click();
  await page.getByLabel('搜索货币对').fill('VND/USD');
  await page.locator('.watch-item').click();
  await expect(page.locator('.order-summary')).toContainText('<$0.01');
});
