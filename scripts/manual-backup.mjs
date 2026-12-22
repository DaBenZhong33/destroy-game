export async function manualBackup(page) {
  await page.locator('#pause').click();
  await page.locator('#save-backup').click();
  await page.waitForFunction(() => !document.querySelector('#save-backup').disabled &&
    document.querySelector('#save-message').textContent === '已备份当前进度');
  await page.locator('#resume').click();
}
