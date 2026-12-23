import { expect, type Page } from '@playwright/test';
export async function internationalTrade(page: Page, offline = false) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const zone = page.locator('.world-view');
  const panel = page.getByRole('region', { name: '贸易推演' });
  const step = button('推进 1 小时并暂停');
  await page.setViewportSize({ width: 1440, height: 1080 });
  await button('国际局势').click();
  await expect(zone).toContainText('435 组双边关系');
  await expect(page.locator('.relation-grid button')).toHaveCount(29);
  const select = page.getByRole('combobox', { name: '关系对象' });
  await select.selectOption('NZD');
  await expect(panel).toContainText('没有直接进口路线');
  await select.selectOption('USD');
  await expect(button('交易 EUR/USD')).toBeVisible();
  await button('贸易协定').click();
  await button('安排贸易协定').click();
  await button('撤回排期').click();
  await expect(panel).toContainText('已撤回');
  await button('返回推演').click();
  await button('贸易制裁').click();
  await button('50%').click();
  if (!offline) await zone.screenshot({ path: 'artifacts/v0.7-planning.png' });
  await button('安排贸易制裁').click();
  await expect(panel).toContainText('待生效');
  await step.click();
  await expect(panel).toContainText('贸易制裁生效', { timeout: 18000 });
  await expect(button('撤回排期')).toHaveCount(0);
  await step.click();
  await expect(panel).toContainText('订单转移', { timeout: 18000 });
  await expect(page.locator('.state-policy')).toHaveCount(3);
  await expect(page.locator('.trade-map')).toHaveAccessibleName(/涉及/);
  await step.click();
  await expect(panel).toContainText(/出口方反制|双方磋商/, { timeout: 18000 });
  await expect(page.locator('.trade-effect')).toHaveCount(3);
  if (!offline) await zone.screenshot({ path: 'artifacts/v0.7-world.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (!offline)
    await zone.screenshot({
      path: 'artifacts/v0.7-mobile.png',
      style: '.sidebar {visibility:hidden}',
    });
  await button('交易 EUR/USD').click();
  await expect(button('买入做多 EUR')).toBeVisible();
  await page.locator('.world-news').click();
  await expect(panel).toContainText('订单转移');
  await page.getByRole('combobox', { name: '发起方' }).selectOption('CAD');
  await expect(button('交易 CAD/USD')).toBeVisible();
  await button('交易 CAD/USD').click();
  await expect(button('买入做多 CAD')).toBeVisible();
  expect(errors).toEqual([]);
}
