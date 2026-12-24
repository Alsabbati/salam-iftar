import { test as base, expect, type Page } from '@playwright/test';
export const test = base.extend<{ reset: void }>({
  baseURL: async ({}, use, info) => use(`http://localhost:${3100 + info.parallelIndex}`),
  reset: [async ({ request }, use) => { const r = await request.post('/api/iftar/demo/reset', { data: {} }); expect(r.ok()).toBe(true); await use(); }, { auto: true }],
});
export { expect };
export const ui = (page: Page) => ({
  quick: (n: RegExp | string) => page.locator('.quick').getByRole('button', { name: n }),
  pay: page.locator('.btn-pay'), eq: page.locator('.equation'), selected: page.locator('.seat[data-state=selected]'), seat: (n: number) => page.locator(`.seat[data-seat="${n}"]`),
  count: page.getByRole('textbox', { name: 'عدد الوجبات' }),
  async open(path = '/iftar') { await page.goto(path); await expect(page.locator('.sufra').first()).toBeVisible(); await page.waitForLoadState('networkidle'); },
  async toProvider() { await page.locator('.btn-pay').click(); await page.getByRole('button', { name: /محاكاة الدفع بـ/ }).click(); await page.waitForURL('**/mock-pay/**'); },
  async other(name: RegExp) { await page.getByText('حالات اختبار أخرى').click(); await page.getByRole('button', { name }).click(); await page.waitForURL('**/iftar/o/**'); },
});
