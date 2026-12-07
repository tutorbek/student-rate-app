import { test, expect } from '@playwright/test';

for (const width of [320, 768, 1440]) {
  test(`Login controls remain readable and usable at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 700 });
    await page.addInitScript(() => {
      localStorage.clear();
      localStorage.setItem('rsa_landing_lang', 'uz');
      localStorage.setItem('rsa_theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    });
    await page.goto('/?auth=login');
    await expect(page.locator('html')).toHaveAttribute('data-theme', testInfo.project.name === 'mobile' ? 'dark' : 'light');
    const language = page.getByRole('button', {name: 'Tilni tanlash / Выбор языка / Select language'});
    await language.click();
    await expect(page.getByRole('button', {name: 'English', exact: true})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(language).toBeFocused();
    const back = page.getByRole('button', { name: 'Bosh sahifa', exact: true });
    await expect(back).toBeVisible();
    await expect(back.locator('span')).toHaveText('Bosh sahifa');
    await expect(page.locator('#loginPassword')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Admin / Teacher', exact: true }).click();
    await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
    expect(await page.locator('#loginEmail').evaluate(el => getComputedStyle(el).backgroundColor)).toEqual(await page.locator('#loginPassword').evaluate(el => getComputedStyle(el).backgroundColor));
    await page.locator('#loginEmail').fill('demo@example.com');
    await page.locator('#loginPassword').fill('example-password');
    await page.getByRole('button', { name: 'Parolni koʻrsatish', exact: true }).click();
    await expect(page.locator('#loginPassword')).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'O‘quvchi', exact: true }).click();
    await expect(page.locator('#loginPassword')).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Admin / Teacher', exact: true }).click();
    await page.route('**/auth/v1/token**', route => route.fulfill({status: 400, json: { error: 'invalid_grant', error_description: 'Invalid login credentials' }}));
    await page.locator('form button[type=submit]').click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.locator('form button[type=submit]')).toBeEnabled();
    await page.screenshot({path: testInfo.outputPath(`login-${width}.png`), fullPage: true});
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.setViewportSize({width, height: 360});
    await page.locator('form button[type=submit]').scrollIntoViewIfNeeded();
    await expect(page.locator('form button[type=submit]')).toBeInViewport();
    await back.click();
    await expect(page.locator('.ep-login')).toHaveCount(0);
  });
}
