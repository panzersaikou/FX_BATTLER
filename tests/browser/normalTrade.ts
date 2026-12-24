import { expect, type Page } from '@playwright/test';

// The everyday terminal should have neither a character gate nor a closing bell.
export async function normalTrade(page: Page) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const clock = page.locator('.session-name strong');
  const chart = page.getByRole('region', { name: 'EUR/USD K 线图' });
  const account = page.getByRole('region', { name: '模拟账户' });
  const identity = page.getByRole('dialog', { name: '我的身份' });
  const positions = page.locator('.open-positions tbody tr');
  const note = '观察欧元回调，六小时后复盘';
  const setIdentity = async (from: RegExp, to: RegExp) => {
    await button('我的身份').click();
    await expect(identity.getByRole('button', { name: from, pressed: true })).toBeVisible();
    await identity.getByRole('button', { name: to }).click();
    await identity.getByRole('button', { name: '使用这个身份' }).click();
    await expect(identity).toBeHidden();
  };

  await expect(clock).toHaveText('09:00:00');
  await expect(button('开始模拟')).toBeEnabled();
  await expect(chart).toBeVisible();
  await expect(account).toContainText('$10,000.00');
  await expect(button('开始交易日')).toHaveCount(0);
  await expect(page.getByRole('region', { name: '剧情进度' })).toHaveCount(0);
  const opening = await page.locator('.chart-last strong').innerText();
  const basis = button('切换涨跌基准');
  await expect(basis).toContainText('较08:00');
  await basis.click();
  await expect(basis).toContainText('本局');
  await expect(page.locator('.watch-item.selected small')).toHaveText('0.00%');
  await basis.click();
  await setIdentity(/自己/, /凛/);
  await expect(page.locator('.watch-item b').first()).toHaveText('USD/JPY');
  await expect(chart).toBeVisible();
  await expect(page.locator('.chart-last strong')).toHaveText(opening);
  await expect(account).toContainText('$10,000.00');
  const memo = page.getByRole('textbox', { name: '交易笔记' });
  await memo.fill(note);
  await memo.press('Enter');
  await expect(positions).toHaveCount(0);
  await expect(memo).toHaveValue(note);
  await button('买入做多 EUR').click();
  await expect(positions).toHaveCount(1);
  await expect(memo).toHaveValue('');
  await expect(positions).toContainText('EUR/USD');
  const entry = positions.locator('[data-label="开仓价格"]');
  const initialEntry = await entry.innerText();
  const initialAccount = await account.innerText();
  await setIdentity(/凛/, /空/);
  await expect(page.locator('.watch-item b').first()).toHaveText('GBP/USD');
  await expect(positions).toContainText('白浦凛');
  await expect(positions).toHaveCount(1);
  await expect(entry).toHaveText(initialEntry);
  await expect(account).toHaveText(initialAccount, { useInnerText: true });

  for (let hour = 10; hour <= 15; hour++) {
    await button('推进一小时').click();
    await expect(clock).toHaveText(hour + ':00:00', { timeout: 15000 });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button('推进一小时')).toBeEnabled();
    await expect(entry).toHaveText(initialEntry);
  }
  await expect(basis).toContainText('较14:00');
  await button('平仓').click();
  await expect(button('平仓')).toHaveCount(0);
  const review = async () => {
    await button('交易复盘').click();
    const journal = page.getByRole('region', { name: '平仓复盘' });
    await expect(journal).toContainText('手动平仓');
    await expect(journal).toContainText(note);
    await expect(journal).toContainText('凛');
  };
  await review();

  // Reload a saved trade while using another identity. The entry should keep its author.
  const dialog = page.getByRole('dialog', { name: '游戏存档' });
  const slot = dialog.getByRole('region', { name: '存档 1' });
  await button('游戏存档').click();
  await slot.getByRole('button', { name: '保存进度' }).click();
  await expect(slot).toContainText('15:00:00', { timeout: 15000 });
  await button('关闭存档').click();
  await button('推进一小时').click();
  await expect(clock).toHaveText('16:00:00', { timeout: 15000 });
  await page.reload();
  await expect(chart).toBeVisible();
  await button('我的身份').click();
  await expect(identity.getByRole('button', { name: /空/, pressed: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(identity).toBeHidden();
  await button('游戏存档').click();
  await slot.getByRole('button', { name: '读档', exact: true }).click();
  await slot.getByRole('button', { name: '确认读档' }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await expect(clock).toHaveText('15:00:00');
  await review();
}
