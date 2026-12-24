import { test, expect } from '@playwright/test';

test('open, edit and trigger protection without leaking the draft to other trades', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/#sandbox');
  const ticket = page.locator('.order-panel');
  const edit = ticket.getByRole('button', { name: /止盈止损/ });
  const dialog = page.getByRole('dialog');
  const positions = page.locator('.positions-panel');
  const take = dialog.getByLabel('止盈价', { exact: true });
  const stop = dialog.getByLabel('止损价', { exact: true });
  const save = dialog.getByRole('button', { name: '应用到本单' });
  await edit.click();
  await expect(dialog).toContainText('BID');
  await stop.fill('bad');
  await expect(save).toBeDisabled();
  await stop.fill('10');
  await expect(dialog.getByRole('alert')).toContainText('低于');
  await dialog.getByRole('button', { name: '止损 0.5%' }).click();
  await dialog.getByRole('button', { name: '止盈 1%' }).click();
  await expect(dialog.locator('.protection-estimate .positive')).toHaveCount(1);
  await expect(dialog.locator('.protection-estimate .negative')).toHaveCount(1);
  await dialog.screenshot({ path: 'artifacts/protection-order.png' });
  await save.click();
  await expect(edit).toContainText('盈 ');
  await expect(positions.getByRole('button', { name: /当前持仓/ })).toContainText('0');
  await ticket.getByRole('button', { name: /做空 \/ 卖出/ }).click();
  await expect(edit).toContainText('可选');
  await edit.click();
  await expect(dialog).toContainText('ASK');
  await expect(stop).toHaveValue('');
  await stop.fill('2');
  await take.fill('0.5');
  await save.click();
  await ticket.getByRole('button', { name: '卖出做空 EUR' }).click();
  const change = positions.getByRole('button', { name: /修改止盈止损/ });
  await expect(change).toContainText('损 2');
  await expect(edit).toContainText('可选');
  await page.setViewportSize({ width: 390, height: 844 });
  await change.click();
  await dialog.getByRole('button', { name: '清除止损' }).click();
  await dialog.getByRole('button', { name: '保存设置' }).click();
  await expect(change).not.toContainText('损 2');
  await change.click();
  await expect(stop).toHaveValue('');
  await expect(take).toHaveValue('0.5');
  const mark = Number(await dialog.locator('.protection-quote strong').innerText());
  // A tiny move in the right direction still fails to cover costs.
  await take.fill((mark - 0.00001).toFixed(5));
  await stop.fill((mark + 0.00001).toFixed(5));
  await expect(dialog.locator('.protection-estimate .negative')).toHaveCount(2);
  expect(
    await dialog.evaluate(
      (el) =>
        el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= window.innerWidth,
    ),
  ).toBe(true);
  await dialog.screenshot({ path: 'artifacts/protection-mobile.png' });
  await dialog.getByRole('button', { name: '保存设置' }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: '推进一小时' }).click();
  await expect(positions.getByRole('button', { name: /当前持仓/ })).toContainText('0');
  await expect(page.getByRole('status')).toContainText(/已止[盈损]平仓/);
  await positions.getByRole('button', { name: /成交记录/ }).click();
  await expect(positions.locator('tbody tr')).toHaveCount(2);
  await expect(positions.locator('tbody tr').first()).toContainText(/止[盈损]平仓 · 买入/);
  await expect(positions.locator('.trigger-detail')).toContainText(/设定 .* · 触发/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
