import { expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

async function saveSlot(page: Page, slotNumber: number, time: string) {
  await page.getByRole('button', { name: '游戏存档' }).click();
  const dialog = page.getByRole('dialog', { name: '游戏存档' });
  const slot = dialog.getByRole('region', { name: '存档 ' + slotNumber });
  await slot.getByRole('button', { name: '保存进度' }).click();
  await expect(slot).toContainText('202612', { timeout: 15000 });
  await expect(slot).toContainText(time);
  await dialog.getByRole('button', { name: '关闭存档' }).click();
}

async function restoreSlot(page: Page, slotNumber: number) {
  await page.getByRole('button', { name: '游戏存档' }).click();
  const dialog = page.getByRole('dialog', { name: '游戏存档' });
  const slot = dialog.getByRole('region', { name: '存档 ' + slotNumber });
  await slot.getByRole('button', { name: '读档', exact: true }).click();
  await slot.getByRole('button', { name: '确认读档' }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
}

// The same public challenge must be playable from the web and the downloaded document.
export async function harborShift(page: Page, offline = false) {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const call = page.getByRole('dialog', { name: '来电抉择' });
  const report = page.getByRole('dialog', { name: '收盘战报' });
  const play = page.locator('.playback').getByRole('button', { name: '推进一小时' });
  const clock = page.locator('.session-name strong');
  const opening = page.locator('.chart-last strong');
  const advance = async (hour: number) => {
    await play.click();
    await expect(clock).toHaveText(hour + ':00:00', { timeout: 15000 });
  };
  await expect(page.locator('.code-pair')).toContainText('H1-202612');
  await expect(page.getByRole('checkbox', { name: '新手引导' })).toBeChecked();
  await button('开始交易日').click();
  await expect(clock).toHaveText('09:00:00');
  await expect(page.getByLabel('交易数量')).toHaveValue('1000');
  const startRate = await opening.innerText();
  await button('去下单').click();
  await button('买入做多 EUR').click();
  await expect(page.locator('.open-positions')).toContainText('EUR/USD');
  await page.mouse.move(2, 2);
  await expect(page.locator('.entry-mark')).toHaveCount(1);
  await page
    .getByRole('region', { name: '剧情进度' })
    .getByRole('button', { name: '推进一小时' })
    .click();
  await expect(clock).toHaveText('10:00:00');
  await expect(button('查看持仓')).toBeVisible();
  await advance(11);
  await expect(call).toContainText('一辆空着的冷藏车');
  await button('先看行情，暂不答复').click();
  await expect(play).toBeDisabled();
  await expect(button('请先答复来电')).toBeDisabled();
  await saveSlot(page, 1, '11:00:00');
  await button('接听来电').click();
  // Take the other branch first. Loading the earlier save must restore the
  // unanswered call, including the held position and original reputation.
  await call.getByRole('button', { name: /只保原合同的舱位/ }).click();
  await expect(page.locator('.live-band .story-goals')).toContainText('35 / 50');
  if (offline) await page.reload();
  await restoreSlot(page, 1);
  await expect(call).toContainText('一辆空着的冷藏车');
  await expect(call.locator('.story-goals')).toContainText('50 / 50');
  await call.getByRole('button', { name: /替小货主分摊运费/ }).click();
  await expect(page.locator('.live-band .story-goals')).toContainText('65 / 50');
  await expect(page.locator('.open-positions')).toContainText('EUR/USD');
  await advance(12);
  await advance(13);
  await call.getByRole('button', { name: /优先保全整排冷柜/ }).click();
  await expect(page.locator('.live-band .story-goals')).toContainText('80 / 50');
  await advance(14);
  await advance(15);

  await expect(report.locator('.grade > b')).toHaveText('S');
  await expect(report.locator('.story-goals .ok')).toHaveCount(4);
  await expect(report.locator('.debrief')).toHaveCount(2);
  await expect(report).toContainText('H1-202612');
  await expect(report).toContainText('生涯最佳');
  const result = await report.locator('.grade').innerText();
  await button('复盘明细').click();
  await expect(play).toBeDisabled();
  const replay = page.getByRole('region', { name: '交易日回放' });
  await expect(replay.getByRole('button')).toHaveCount(7);
  await expect(replay).toContainText('收盘结算');
  await replay.getByRole('button', { name: '11:00 整点净值' }).click();
  await expect(replay).toContainText('替小货主分摊运费');
  await replay.getByRole('button', { name: '09:00 整点净值' }).click();
  await expect(replay).toContainText('集装箱闸口停止放行');
  await expect(replay).toContainText('$3,000.00');
  const review = page.getByRole('region', { name: '平仓复盘' });
  await expect(review.locator('tbody tr')).toHaveCount(1);
  await expect(review).toContainText('收盘结算');
  const download = page.waitForEvent('download');
  await button('导出平仓 CSV').click();
  const rows = (await readFile((await (await download).path())!, 'utf8')).trim().split(/\r?\n/);
  expect(rows).toHaveLength(2);
  const [, pair, side, opened, closed, units, , , gross, entryFee, exitFee, net, reason] =
    rows[1].split(',');
  expect([pair, side, opened, closed, units, reason]).toEqual([
    'EUR/USD',
    'buy',
    '0',
    '21600',
    '1000',
    'storyClose',
  ]);
  expect(+net).toBeCloseTo(+gross - Number(entryFee) - Number(exitFee), 10);
  expect(+net).toBeGreaterThanOrEqual(3);
  await saveSlot(page, 2, '15:00:00');
  await button('收盘战报').click();
  await button('同局重试').click();
  await expect(clock).toHaveText('09:00:00');
  // A retry from the replay panel must unmount the old native modal and its timeline.
  await expect(report).toHaveCount(0);
  await expect(page.getByRole('region', { name: '剧情进度' })).toHaveCount(1);
  await expect(replay).toHaveCount(0);
  await expect(button('任务手册')).toBeVisible();
  await expect(opening).toHaveText(startRate);
  await expect(page.getByRole('button', { name: /成交记录/ })).toHaveText('成交记录 0');
  await restoreSlot(page, 2);
  await expect(report.locator('.grade')).toHaveText(result, { useInnerText: true });
  await button('换个故事').click();
  await button('生涯记录').click();
  const records = page.getByRole('dialog', { name: '生涯记录' });
  await expect(records.getByRole('heading')).toContainText('1 / 9');
  const best = records.getByRole('button', { name: '港口罢工 林澈' });
  await expect(best).toContainText(/S\s*(9[5-9]|100) 分/);
  await best.click();
  await expect(page.locator('.code-pair')).toContainText('H1-202612');
}
