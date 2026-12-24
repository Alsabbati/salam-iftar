import { createServer } from 'node:http';
import { expect, test, ui } from './base';

test('التضمين: نطاق مسموح فقط، ارتفاع متحقق المصدر، والدفع في السياق العلوي', async ({ page, baseURL, request }) => {
  const html = `<!doctype html><html lang="ar" dir="rtl"><body><script>window.bad=0</script><div data-salam-iftar="${baseURL}"></div><script src="${baseURL}/embed.js"></script></body></html>`;
  const s = createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }); await new Promise<void>((r) => s.listen(3199, '127.0.0.1', r));
  try {
    expect((await request.get('/iftar')).headers()['content-security-policy']).toContain("frame-ancestors 'none'");
    expect((await request.get('/iftar/embed')).headers()['content-security-policy']).toContain('frame-ancestors http://127.0.0.1:3199;');
    await page.goto('http://127.0.0.1:3199/?utm_source=site'); const f = page.frameLocator('iframe');
    await expect(f.locator('.sufra')).toBeVisible();
    await expect.poll(() => page.locator('iframe').evaluate((e) => e.style.height)).not.toBe('1400px');
    const h = await page.locator('iframe').evaluate((e) => e.style.height);
    await page.evaluate(() => window.postMessage({ type: 'salam-iftar:height', height: 333 }, '*')); await page.waitForTimeout(200);
    expect(await page.locator('iframe').evaluate((e) => e.style.height)).toBe(h);
    await f.locator('.quick').getByRole('button', { name: /صائم واحد/ }).click(); await f.locator('.btn-pay').click(); await f.getByRole('button', { name: /محاكاة الدفع بـ/ }).click();
    await page.waitForURL('**/mock-pay/**');
    await page.goto('http://localhost:3199/').catch(() => {}); // أصل غير مسجل لا يعرض الإطار
  } finally { s.closeAllConnections(); s.close(); }
});
test('المشرف الميداني يسجل والمتبرع يرى تقرير الموقع، والكشف يُصدّر بلا بيانات متبرعين', async ({ page }) => {
  const u = ui(page); await u.open('/iftar?utm_source=whatsapp'); await u.quick(/صائم واحد/).click(); await u.toProvider(); await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click();
  await expect(page.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible(); const follow = page.url(); await page.reload();
  const login = async (n: string) => { await page.goto('/admin/login'); await page.getByLabel('اسم المستخدم').fill(n); await page.getByLabel('كلمة المرور').fill('sufra-demo-2027'); await page.getByRole('button', { name: 'دخول' }).click(); await page.waitForURL('**/admin'); };
  await login('field'); await expect(page.getByText('المبالغ')).toHaveCount(0);
  await page.goto('/admin/manifest'); await page.getByRole('link', { name: 'اليوم التجريبي ٢' }).click(); await page.waitForURL(/day=/);
  const csv = await (await page.request.get((await page.getByRole('link', { name: 'تصدير CSV' }).getAttribute('href'))!)).text(); expect(csv).toContain('الوجبات المموّلة'); expect(csv).not.toContain('SL-');
  await page.getByLabel('عدد الوجبات').fill('50'); await page.getByLabel('مرجع التوثيق').fill('محضر ١'); await page.getByRole('button', { name: 'تسجيل التقرير' }).click(); await expect(page.getByText('سُجّل التقرير الميداني.')).toBeVisible();
  await page.goto(follow); await expect(page.getByText('تقرير الموقع أ: جُهزت ٥٠ وجبة')).toBeVisible(); await expect(page.getByText('لم يُسجَّل بعد')).toHaveCount(1);
  await login('manager'); const row = page.getByRole('row', { name: /whatsapp/ }); await expect(row).toContainText('١٠٠٪'); await expect(row.getByRole('cell').nth(5)).toHaveText('١'); // التحديث لم يُحسب تبرعًا
});
test('الصفحات المحمية وروابط المتابعة لا تُفتح بالتخمين', async ({ page, request }) => {
  for (const p of ['/admin', '/admin/finance', '/admin/setup']) { await page.goto(p); expect(page.url()).toContain('/admin/login'); }
  expect((await request.get('/admin/manifest/export')).status()).toBe(401);
  expect((await request.get('/api/iftar/orders/abc')).status()).toBe(404);
  expect((await request.post('/api/iftar/payments/webhook/mock', { data: { status: 'captured' } })).status()).toBe(401);
  expect((await request.post('/api/iftar/demo/reset', { data: {}, headers: { host: 'example.org' } })).status()).toBe(404);
});
