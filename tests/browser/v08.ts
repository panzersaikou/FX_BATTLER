import { expect, type Page } from '@playwright/test';

export async function crisisResponse(page: Page, offline = false) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const view = page.locator('.crisis-view');
  const choices = page.getByRole('region', { name: '危机决策' });
  const log = page.getByRole('region', { name: '危机记录' });
  const step = button('推进危机 1 小时并暂停');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await button('金融危机').click();
  await expect(view.locator('.global-risk button')).toHaveCount(30);
  await page.getByRole('combobox', { name: '风险监测经济体' }).selectOption('EUR');
  await button('主权债务危机').click();
  await button('安排主权债务危机').click();
  await button('撤回危机排期').click();
  await expect(log).toContainText('排期已撤回');
  await button('返回危机推演').click();
  await button('货币崩盘').click();
  if (!offline) await view.screenshot({ path: 'artifacts/v0.8-risk.png' });
  await button('安排货币崩盘').click();
  await expect(choices).toContainText('待生效');
  await step.click();
  await expect(log).toContainText('货币崩盘爆发', { timeout: 20000 });
  await button('央行紧急干预').click();
  await expect(choices).toContainText('央行干预将在下个整点复核执行');
  await expect(button('申请国际救助')).toBeDisabled();
  await step.click();
  await expect(log).toContainText('央行紧急干预', { timeout: 20000 });
  await expect(button('央行紧急干预')).toBeDisabled();
  await expect(button('申请国际救助')).toBeEnabled();
  await expect(page.getByRole('img', { name: 'EUR 风险变化曲线' })).toBeVisible();
  if (!offline) await view.screenshot({ path: 'artifacts/v0.8-crisis.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (!offline)
    await view.screenshot({
      path: 'artifacts/v0.8-mobile.png',
      style: '.sidebar {visibility:hidden}',
    });
  await button('申请国际救助').click();
  await expect(choices).toContainText('救助申请将在下个整点复核执行');
  await step.click();
  await expect(log).toContainText('国际救助到账', { timeout: 20000 });
  await expect(choices).toContainText('还款');
  await expect(choices).toContainText('修复中');
  await button('交易 EUR/USD').click();
  await expect(button('买入做多 EUR')).toBeEnabled();
  await page.locator('.crisis-news').click();
  await expect(log).toContainText('进入修复期');
  expect(errors).toEqual([]);
}
