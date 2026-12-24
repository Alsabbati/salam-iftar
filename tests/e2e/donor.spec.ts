import AxeBuilder from '@axe-core/playwright';
import { expect, test, ui } from './base';

test('السيناريو الأول: موضعان ٣٠، إكمال ٧٥، تراجع ٣٠، ثم إكمال ودفع', async ({ page }) => {
  const u = ui(page); await u.open('/iftar/t/demo-a2-1');
  await expect(page.locator('.seat[data-state=funded]')).toHaveCount(15);
  await expect(page.locator('.seat[data-state=available]')).toHaveCount(5);
  await expect(u.pay).toBeDisabled();
  await u.seat(8).click(); await u.seat(12).click();
  await expect(u.eq).toHaveText('وجبتان × ١٥ ريالًا = ٣٠ ريالًا');
  await expect(page.getByText('بقيت ٣ وجبات لتكتمل السُّفرة بعد مساهمتك')).toBeVisible();
  await expect(page.getByText('مُوّلت ١٥ من ٢٠ وجبة')).toBeVisible(); // الاختيار لا يدخل العداد العام
  await page.getByRole('button', { name: 'أكمل السُّفرة بـ٧٥ ريالًا إجمالًا' }).click();
  await expect(u.eq).toHaveText('٥ وجبات × ١٥ ريالًا = ٧٥ ريالًا');
  await expect(u.selected).toHaveCount(5);
  await page.getByRole('button', { name: /تراجع/ }).click();
  await expect(u.eq).toContainText('= ٣٠ ريالًا'); await expect(u.selected).toHaveCount(2);
  await u.seat(8).click(); await expect(u.eq).toContainText('= ١٥ ريالًا'); await u.seat(8).click();
  await page.getByRole('button', { name: /أكمل السُّفرة/ }).click();
  await u.toProvider(); await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click();
  await expect(page.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible();
  await expect(page.getByText('بمساهمتك اكتمل تمويل هذه السُّفرة')).toBeVisible();
  await expect(page.getByText('لم يُسجَّل بعد')).toHaveCount(2); // لا ادعاء تجهيز أو توزيع
  // من يفتح الرابط بعد الاكتمال: احتفال موجز وبديل اختياري
  await u.open('/iftar/t/demo-a2-1');
  await expect(page.getByText('اكتمل تمويل هذه السُّفرة، والحمد لله.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'السُّفرة ١' })).toBeVisible();
  await page.getByRole('button', { name: 'شاهد سُفرة أخرى' }).click();
  await expect(page.getByRole('heading', { name: 'السُّفرة ٦' })).toBeVisible();
});
test('مساهمة جزئية ثم مشاركة الرابط دون بيانات خاصة', async ({ page, request }) => {
  const u = ui(page); await u.open();
  await u.quick(/صائم واحد/).click(); await page.getByRole('button', { name: 'زيادة وجبة' }).click();
  await u.toProvider(); await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click();
  const link = page.getByRole('link', { name: 'مشاركة عبر واتساب' }); await expect(link).toBeVisible();
  const r = await request.get((await link.getAttribute('href'))!, { maxRedirects: 0 });
  const text = decodeURIComponent(r.headers().location);
  expect(text).toContain('بقيت ٣ وجبات على سُفرة إفطار في الدمام وقت المشاركة. شاركونا إكمالها'); expect(text).toContain('/iftar/t/demo-a2-1');
  expect(text).not.toMatch(/SL-|ريال|\/o\//);
});
test('الاختيار السريع لا يتراكم: ١٥ ثم ٧٥ ثم ١٥٠ ثم ٣٠٠', async ({ page }) => {
  const u = ui(page); await u.open();
  for (const [b, t, n] of [[/صائم واحد/, '١٥ ريالًا', 1], [/^٥ وجبات/, '٧٥ ريالًا', 5], [/^١٠ وجبات/, '١٥٠ ريالًا', 10], [/سُفرة كاملة/, '٣٠٠ ريال', 20]] as const) {
    await u.quick(b).click(); await expect(u.pay).toHaveText(`متابعة الدفع بـ${t}`); await expect(u.selected).toHaveCount(n);
  }
});
test('التقسيم يحتاج موافقة، والعدد غير الصالح يُرفض، والميزانية لا تُرفع', async ({ page }) => {
  const u = ui(page); await u.open();
  await u.count.fill('٢٥'); await u.count.press('Enter');
  await expect(page.getByText('الإجمالي ٣٧٥ ريالًا')).toBeVisible(); await expect(u.pay).toBeDisabled();
  await page.getByRole('button', { name: 'أوافق على التوزيع' }).click();
  await expect(u.eq).toContainText('= ٣٧٥ ريالًا'); await expect(page.locator('.tabs button')).toHaveCount(2);
  for (const bad of ['1.5', '-3', '0', 'abc']) { await u.count.fill(bad); await u.count.press('Enter'); await expect(page.getByText('اكتب عددًا صحيحًا')).toBeVisible(); await expect(u.eq).toContainText('٣٧٥'); }
  await u.count.fill('60'); await u.count.press('Enter');
  await expect(page.getByText('المتاح في هذا الموقع واليوم ٤٣ وجبة فقط.')).toBeVisible();
  await expect(page.getByRole('button', { name: /٦٠ وجبة في .* بـ٩٠٠ ريال/ })).toBeVisible();
  await page.getByText('حسب ميزانيتي').click(); await page.getByLabel('المبلغ بالريال').fill('100');
  await expect(page.getByText('٦ وجبات بـ٩٠ ريالًا. الباقي ١٠ ريالات لن يُخصم.')).toBeVisible();
  await page.getByRole('button', { name: 'اختر ٦ وجبات' }).click(); await expect(u.eq).toContainText('= ٩٠ ريالًا');
});
test('سعر ١٢ وسعة ٢٤: ٢٨٨ ريالًا في الرسم والطلب والدفع', async ({ page }) => {
  await page.goto('/admin/login'); await page.getByLabel('اسم المستخدم').fill('manager'); await page.getByLabel('كلمة المرور').fill('sufra-demo-2027'); await page.getByRole('button', { name: 'دخول' }).click();
  await page.waitForURL('**/admin'); await page.goto('/admin/setup');
  await page.getByLabel('سعر الوجبة بالهللة').fill('1200'); await page.getByLabel('سعة السُّفرة المعتادة').fill('24'); await page.getByRole('button', { name: 'حفظ الإعدادات' }).click();
  await expect(page.getByText('حُفظت إعدادات الحملة.')).toBeVisible();
  await page.getByText(/اليوم التجريبي ٢،/).click();
  const d = page.locator('details[open] .sd').first(); await d.getByLabel('سُفرة جديدة بسعة').fill('24'); await d.getByRole('button', { name: 'إضافة سُفرة' }).click();
  await expect(page.getByText('أُضيفت السُّفرة.')).toBeVisible();
  const u = ui(page); await u.open('/iftar?site=sinaiyah-a&table=7');
  await expect(page.locator('.seat')).toHaveCount(24);
  await u.seat(1).click(); await page.getByRole('button', { name: 'أكمل السُّفرة بـ٢٨٨ ريالًا إجمالًا' }).click();
  await expect(u.eq).toHaveText('٢٤ وجبة × ١٢ ريالًا = ٢٨٨ ريالًا');
  await u.toProvider(); await expect(page.getByRole('heading', { name: '٢٨٨ ريالًا' })).toBeVisible();
  await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click(); await expect(page.locator('.facts-total')).toContainText('٢٨٨ ريالًا');
});
test('متبرعان على آخر موضع: واحد يحجز والآخر يرى بديلًا دون خصم', async ({ browser, baseURL }) => {
  const pages = await Promise.all([0, 1].map(async () => (await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } })).newPage()));
  for (const p of pages) { const u = ui(p); await u.open('/iftar/t/demo-a2-1'); await u.seat(18).click(); await u.pay.click(); await expect(p.getByRole('dialog')).toBeVisible(); }
  await Promise.all(pages.map((p) => p.getByRole('button', { name: /محاكاة الدفع بـ/ }).click()));
  await expect.poll(async () => pages.filter((p) => p.url().includes('mock-pay')).length).toBe(1);
  const loser = pages.find((p) => !p.url().includes('mock-pay'))!;
  await expect(loser.getByText('سبقك متبرع آخر')).toBeVisible();
  await expect(loser.locator('.seat[data-seat="18"]')).toHaveAttribute('data-state', 'held');
  await loser.getByRole('button', { name: /وجبة واحدة في الموقع أ.*بـ١٥ ريالًا/ }).click();
  await expect(ui(loser).eq).toContainText('= ١٥ ريالًا');
});
test('العودة بلا تأكيد تبقى قيد التحقق، ثم تلتقطها التسوية', async ({ page, request }) => {
  const u = ui(page); await u.open(); await u.quick(/صائم واحد/).click(); await u.toProvider();
  await u.other(/عودة بلا إشعار/);
  await expect(page.getByRole('heading', { name: 'نتحقق من الدفع' })).toBeVisible(); await expect(page.getByText('لم يصلنا تأكيد التحصيل بعد')).toBeVisible();
  await page.reload(); await expect(page.getByRole('heading', { name: 'نتحقق من الدفع' })).toBeVisible();
  expect((await request.post('/api/iftar/internal/reconcile')).status()).toBe(401);
  expect((await request.post('/api/iftar/internal/reconcile', { headers: { authorization: 'Bearer e2e-internal-task-secret-000' } })).ok()).toBe(true);
});
test('تأخر الإشعار: تتحدث الصفحة وحدها', async ({ page }) => {
  const u = ui(page); await u.open(); await u.quick(/صائم واحد/).click(); await u.toProvider(); await u.other(/تأخر التأكيد/);
  await expect(page.getByRole('heading', { name: 'نتحقق من الدفع' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible({ timeout: 16_000 });
});
test('تكرار الإشعار لا يضاعف، والمخالف والمتأخر يُعزلان في المالية', async ({ page, request }) => {
  const u = ui(page);
  const pay = async (s: RegExp) => { await u.open(); await u.quick(/صائم واحد/).click(); await u.toProvider(); await u.other(s); };
  await pay(/تكرار الإشعار/); await expect(page.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible();
  expect((await (await request.get('/api/iftar/tables/demo-a2-1')).json()).funded).toBe(16);
  await pay(/مبلغ مخالف/); await expect(page.getByRole('heading', { name: 'دفعتك قيد المراجعة المالية' })).toBeVisible(); await expect(page.getByRole('button', { name: /الدفع/ })).toHaveCount(0);
  await pay(/تحصيل بعد انتهاء الحجز/); await expect(page.getByText('لا تدفع مرة أخرى')).toBeVisible();
  await page.goto('/admin/login'); await page.getByLabel('اسم المستخدم').fill('finance'); await page.getByLabel('كلمة المرور').fill('sufra-demo-2027'); await page.getByRole('button', { name: 'دخول' }).click(); await page.waitForURL('**/admin');
  await page.goto('/admin/finance'); await expect(page.getByRole('heading', { name: 'حالات تحتاج مراجعة (٢)' })).toBeVisible();
  await page.goto('/admin/setup'); await expect(page.getByText('لا تملك صلاحية هذه الصفحة.')).toBeVisible();
});
test('فشل الدفع ثم إغلاق الصفحة والعودة وإعادة المحاولة', async ({ page, context }) => {
  const u = ui(page); await u.open(); await u.quick(/^٥ وجبات/).click(); await u.toProvider(); await u.other(/فشل الدفع/);
  await expect(page.getByRole('heading', { name: 'لم يكتمل الدفع' })).toBeVisible(); await page.close();
  const p2 = await context.newPage(); await p2.goto('/iftar'); await expect(p2.getByText('لديك عملية لم تكتمل: ٥ وجبات بـ٧٥ ريالًا.')).toBeVisible();
  await p2.getByRole('link', { name: 'متابعة العملية' }).click(); await p2.getByRole('button', { name: 'إعادة محاولة الدفع' }).click();
  await p2.getByRole('button', { name: 'محاكاة دفع ناجح' }).click(); await expect(p2.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible();
});
test('الاختيار محفوظ عند إعادة الفتح وانقطاع الاتصال، دون دفع تلقائي', async ({ page, context }) => {
  const u = ui(page); await u.open(); await u.quick(/^٥ وجبات/).click(); await page.reload(); await expect(u.eq).toContainText('= ٧٥ ريالًا');
  await context.setOffline(true); await expect(page.getByText('لا يوجد اتصال.')).toBeVisible(); await expect(u.pay).toBeDisabled();
  await context.setOffline(false); await expect(page.getByText('لا يوجد اتصال.')).toBeHidden(); await expect(u.eq).toContainText('= ٧٥ ريالًا'); expect(page.url()).toContain('/iftar');
});
test('التمويل المشترك بلا وعد بمكان أو يوم', async ({ page }) => {
  const u = ui(page); await u.open('/iftar?campaign=salam-shared'); await u.quick(/^٥ وجبات/).click();
  await expect(page.getByText('رسم توضيحي لمساهمتك في إجمالي وجبات الحملة')).toBeVisible();
  for (const t of ['الصناعية', 'اليوم التجريبي', 'استكشف موقع الإفطار']) await expect(page.getByText(t)).toHaveCount(0);
  await u.toProvider(); await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click();
  await expect(page.getByText('وجبات الحملة عمومًا')).toBeVisible(); await expect(page.getByText('الصناعية')).toHaveCount(0);
});
test('الرحلة كاملة بلوحة المفاتيح دون لمس الرسم', async ({ page }) => {
  const u = ui(page); await u.open();
  const reach = async (name: RegExp) => { for (let i = 0; i < 60; i++) { await page.keyboard.press('Tab'); if (name.test(await page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute('aria-label') ?? e.innerText ?? ''; }))) return; } throw new Error(`لم يصل التركيز إلى ${name}`); };
  await reach(/٥ وجبات/); await page.keyboard.press('Enter');
  await expect(page.locator('[role=status][aria-live=polite].sr').first()).toHaveText('اختيارك ٥ وجبات، الإجمالي ٧٥ ريالًا');
  await reach(/متابعة الدفع/); await page.keyboard.press('Enter'); await expect(page.getByRole('dialog', { name: 'راجع مساهمتك' })).toBeVisible();
  await reach(/محاكاة الدفع/); await page.keyboard.press('Enter'); await page.waitForURL('**/mock-pay/**');
  await reach(/محاكاة دفع ناجح/); await page.keyboard.press('Enter'); await expect(page.getByRole('heading', { name: 'تقبّل الله منك' })).toBeVisible();
});
test('تغيير الموقع واليوم والسُّفرة من المخطط والقائمة', async ({ page }) => {
  const u = ui(page); await u.open(); await page.getByRole('button', { name: 'استكشف موقع الإفطار' }).click();
  await expect(page.getByText('مخطط تقريبي')).toBeVisible(); await expect(page.getByRole('button', { name: /السُّفرة ٥، مغلقة/ })).toBeDisabled();
  await page.getByRole('button', { name: 'قائمة' }).click(); await page.locator('.option', { hasText: 'الموقع ب' }).click();
  await page.getByRole('button', { name: /السُّفرة ٣، متاح ٢٠ وجبة/ }).click();
  await expect(page.getByRole('heading', { name: 'السُّفرة ٣' })).toBeVisible(); await expect(page.locator('.place')).toContainText('الموقع ب');
  const seat = page.getByRole('button', { name: 'الموضع ٨، متاح، ١٥ ريالًا' }); await seat.click(); await expect(page.getByRole('button', { name: /الموضع ٨، ضمن اختيارك/ })).toHaveAttribute('aria-pressed', 'true');
});
test('حجز معلق لغيرك: لا وعد بالاكتمال', async ({ page }) => {
  const u = ui(page); await u.open('/iftar?site=sinaiyah-a&table=4'); await page.locator('.seat[data-state=available]').first().click();
  await expect(page.getByText(/منها ٢ قيد الدفع لدى غيرك/)).toBeVisible(); await page.getByRole('button', { name: 'أضف المتاح كله بـ١٥٠ ريالًا إجمالًا' }).click();
  await expect(page.getByText('يكتمل تمويل هذه السُّفرة')).toHaveCount(0); await expect(page.getByText(/بقيت وجبتان/)).toBeVisible();
});
for (const width of [320, 390, 768, 1440]) test(`عرض ${width}: لا تمرير أفقي، أهداف لمس كافية، ولا مخالفات وصول`, async ({ page }) => {
  await page.setViewportSize({ width, height: width > 700 ? 900 : 700 }); const u = ui(page); await u.open(); await u.quick(/صائم واحد/).click();
  // القاعدة المستثناة تلصق رقم الموضع بحالته («٨متاح») فلا تجدها في «الموضع ٨، متاح»، مع أن الكلمتين في الاسم
  const check = async (label: string) => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), label).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, summary, input:not([type=hidden]):not([type=radio]), a.btn, a.brand, a.about-link, .option')].filter((e) => e.checkVisibility()).map((e) => [e.innerText || e.getAttribute('aria-label'), e.getBoundingClientRect().width, e.getBoundingClientRect().height] as const).filter(([, w, h]) => w > 0 && (w < 43.5 || h < 43.5)));
    expect(small, label).toEqual([]);
    expect((await new AxeBuilder({ page: page as never }).disableRules(['label-content-name-mismatch']).analyze()).violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 160)}`), label).toEqual([]);
  };
  await check('الرئيسة'); await page.getByRole('button', { name: 'تغيير' }).click(); await check('الموقع'); await page.keyboard.press('Escape');
  await u.pay.click(); await check('المراجعة'); await page.getByRole('button', { name: /محاكاة الدفع بـ/ }).click(); await page.waitForURL('**/mock-pay/**'); await page.getByRole('button', { name: 'محاكاة دفع ناجح' }).click();
  await expect(page.getByRole('heading', { name: 'أكملوها معنا' })).toBeVisible(); await check('المتابعة');
});
