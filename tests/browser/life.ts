import { expect, type Page } from '@playwright/test';

// Exercise the same opt-in account in the server and single-file builds.
export async function lifeAccount(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const identity = page.getByRole('dialog', { name: '我的身份' });
  const ledger = page.getByRole('dialog', { name: '生活账本' });
  const wallet = ledger.getByTestId('wallet-balance');
  const clock = page.locator('.session-name strong');
  const metric = (name: RegExp) =>
    page.locator('.metrics-grid .metric').filter({ hasText: name }).locator('strong');
  const equity = metric(/账户净值/);
  const profit = metric(/本局(总)?盈亏/);
  const positions = page.locator('.open-positions tbody tr');
  const entry = positions.locator('[data-label="开仓价格"]');

  const enroll = async () => {
    await button('我的身份').click();
    await identity.getByRole('button', { name: /白浦凛/ }).click();
    await button('开启生活账户').click();
    await expect(button('确认开户')).toBeVisible();
  };
  await expect(equity).toHaveText('$10,000.00');
  const opening = await page.locator('.chart-last strong').innerText();
  await enroll();
  await button('返回选择').click();
  await button('关闭身份选择').click();
  await expect(equity).toHaveText('$10,000.00');
  await expect(page.getByRole('region', { name: 'EUR/USD K 线图' })).toBeVisible();
  await expect(page.locator('.chart-last strong')).toHaveText(opening);
  await expect(clock).toHaveText('09:00:00');
  await expect(button('生活账本')).toHaveCount(0);

  await enroll();
  await button('确认开户').click();
  await expect(page.getByRole('region', { name: 'USD/JPY K 线图' })).toBeVisible();
  await expect(equity).toHaveText('$800.00');
  await expect(page.getByLabel('交易数量')).toHaveValue('100');
  await expect(button('开始模拟')).toBeEnabled();
  await expect(page.getByRole('region', { name: '剧情进度' })).toHaveCount(0);
  await button('买入做多 USD').click();
  await expect(positions).toHaveCount(1);
  await expect(positions).toContainText('白浦凛');
  await expect(positions).toContainText('USD/JPY');
  await expect(positions.locator('[data-label="数量"]')).toHaveText('100');
  const price = await entry.innerText();

  const desktop = page.viewportSize()!;
  await page.setViewportSize({ width: 390, height: 844 });
  await button('生活账本').click();
  await expect(wallet).toHaveText('¥18,000');
  for (const [time, balance] of [
    ['12:00:00', '¥17,380'],
    ['16:00:00', '¥24,980'],
  ]) {
    await button('快进到下一笔').click();
    await expect(wallet).toHaveText(balance, { timeout: 30000 });
    await expect(clock).toHaveText(time);
    await expect(ledger).toBeVisible();
  }
  expect(await ledger.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await button('关闭账本').click();
  await page.setViewportSize(desktop);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(entry).toHaveText(price);
  await expect(button('开始模拟')).toBeEnabled();

  // Both transfers settle at the same paused quote, so the spread cannot be a source of profit.
  const before = await equity.innerText();
  const pnl = await profit.innerText();
  const transfer = async (direction: '转入交易账户' | '转回生活费') => {
    await button('生活账本').click();
    await button(direction).click();
    const amount = ledger.getByLabel('转账金额（美元）');
    await amount.fill('10');
    await button('确认转账').click();
    await expect(amount).toBeHidden();
    await expect(wallet).toBeVisible();
    const yen = Number((await wallet.innerText()).replace(/[¥,]/g, ''));
    await button('关闭账本').click();
    await expect(profit).toHaveText(pnl);
    await expect(clock).toHaveText('16:00:00');
    await expect(entry).toHaveText(price);
    return yen;
  };
  const deposited = await transfer('转入交易账户');
  expect(deposited).toBeGreaterThan(0);
  expect(deposited).toBeLessThan(24980);
  const after = await equity.innerText();
  expect(Number(after.slice(1)) - Number(before.slice(1))).toBeCloseTo(10, 2);

  const dialog = page.getByRole('dialog', { name: '游戏存档' });
  const slot = dialog.getByRole('region', { name: '存档 1' });
  await button('游戏存档').click();
  await slot.getByRole('button', { name: '保存进度' }).click();
  await expect(slot).toContainText('16:00:00', { timeout: 20000 });
  await button('关闭存档').click();
  const returned = await transfer('转回生活费');
  expect(returned).toBeGreaterThan(deposited);
  expect(returned).toBeLessThanOrEqual(24980);
  await expect(equity).toHaveText(before);
  await button('推进一小时').click();
  await expect(clock).toHaveText('17:00:00', { timeout: 15000 });
  await page.reload();

  // Restore the checkpoint before the withdrawal, including the signed open order.
  await button('游戏存档').click();
  await slot.getByRole('button', { name: '读档', exact: true }).click();
  await slot.getByRole('button', { name: '确认读档' }).click();
  await expect(dialog).toBeHidden({ timeout: 20000 });
  await expect(clock).toHaveText('16:00:00');
  await expect(equity).toHaveText(after);
  await expect(profit).toHaveText(pnl);
  await expect(entry).toHaveText(price);
  await expect(positions).toContainText('白浦凛');
  await button('生活账本').click();
  await expect(ledger).toContainText('白浦凛');
  await expect(wallet).toHaveText('¥' + deposited.toLocaleString('en-US'));
  await button('关闭账本').click();

  // The only link from household expenses into the market opens a chart.
  await button('新的一局').click();
  await button('选择生活账户').click();
  await identity.getByRole('button', { name: /浅井空/ }).click();
  await button('开启生活账户').click();
  await button('确认开户').click();
  await expect(equity).toHaveText('$3,500.00');
  await expect(page.getByLabel('交易数量')).toHaveValue('500');
  await button('生活账本').click();
  await button('未来 7 天').click();
  await expect(ledger).toContainText('合租房租金');
  await button('查看 GBP/JPY 行情').click();
  await expect(page.getByRole('region', { name: 'GBP/JPY K 线图' })).toBeVisible();
  await expect(positions).toHaveCount(0);
  await button('生活账本').click();
  await button('转回生活费').click();
  await ledger.getByLabel('转账金额（美元）').fill('3500.01');
  await expect(button('确认转账')).toBeDisabled();
  await button('返回账本').click();
  await button('想买的东西').click();
  await expect(ledger).toContainText('二手监听耳机');
  const expectedWallet = await ledger
    .locator('.life-item')
    .filter({ hasText: '剩余生活费' })
    .locator('b')
    .innerText();
  await button('确认购买').click();
  await expect(wallet).toHaveText(expectedWallet);
  await expect(equity).toHaveText('$3,500.00');
  await expect(profit).toHaveText('0.00');
  await button('想买的东西').click();
  await expect(ledger).toContainText('已购入');
  await expect(button('确认购买')).toHaveCount(0);
  await button('关闭账本').click();
}
