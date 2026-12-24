import { expect, test } from '@playwright/test';
import { harborShift } from './story';

test('opt-in story from the trading terminal restores calls and final results, settles trades and records the S run', async ({
  page,
}) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: '新的一局', exact: true }).click();
  await page.getByRole('button', { name: '改玩「收盘之前」剧情模式 →', exact: true }).click();
  await expect(page.getByRole('button', { name: '继续当前游戏' })).toBeVisible();
  await harborShift(page);
  expect(errors).toEqual([]);
});

test('mobile challenge import preserves leading zeros and applies the selected market, character and guide', async ({
  page,
}) => {
  test.setTimeout(60000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#story');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const guide = page.getByRole('checkbox', { name: '新手引导' });
  await page.getByRole('button', { name: /能源寒潮/ }).click();
  await page.getByRole('button', { name: /周野/ }).click();
  await expect(page.locator('.code-pair')).toContainText('E3-202612');
  await guide.uncheck();
  await button('好友挑战').click();
  const challenge = page.getByRole('dialog', { name: '好友挑战' });
  const code = challenge.getByRole('textbox', { name: /输入朋友的挑战码/ });
  await code.fill('Q2-0000045');
  await button('应用挑战码').click();
  await expect(challenge.getByRole('alert')).toBeVisible();
  await code.fill('FX BATTLER · q2-000045 · 震后重建 / 叶岚 · A 级 90 分');
  await button('应用挑战码').click();
  await expect(challenge).toBeHidden();
  await expect(page.locator('.code-pair')).toContainText('Q2-000045');
  await expect(page.getByRole('button', { name: /震后重建/, pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /叶岚/, pressed: true })).toBeVisible();
  await expect(guide).not.toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button('开始交易日').click();
  await expect(page.getByRole('region', { name: 'USD/JPY K 线图' })).toBeVisible();
  await expect(page.getByLabel('交易数量')).toHaveValue('2000');
  await expect(page.getByRole('region', { name: '模拟账户' })).toContainText('$5,000.00');
  await page.reload();
  await expect(page.getByRole('region', { name: 'USD/JPY K 线图' })).toBeVisible();
  await expect(button('随行引导')).toBeVisible();
  await button('任务手册').click();
  const manual = page.getByRole('dialog', { name: '任务手册' });
  await expect(manual).toContainText('Q2-000045');
  await expect(manual).toContainText('叶岚');
  await expect(manual).toContainText('USD/JPY');
  await button('开启随行引导').click();
  await button('回到交易台').click();
  await expect(button('去下单')).toBeVisible();
  await button('换剧本').click();
  await expect(guide).toBeChecked();
  await button('开始交易日').click();
  await page
    .getByRole('dialog', { name: '开始新游戏' })
    .getByRole('button', { name: '取消' })
    .click();
  await button('继续当前游戏').click();
  await expect(page.getByRole('region', { name: 'USD/JPY K 线图' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
