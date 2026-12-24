# سُفرة سلام

صفحة تبرع لإفطار الصائمين. يختار المتبرع عدد الوجبات بلمسة أو يضعها على السُّفرة بنفسه، ثم يتابع الدفع ويشارك رابط السُّفرة لإكمالها.

**الوضع الحالي:** تجربة محلية كاملة بمحاكي دفع. لا تُحصّل أموالًا، ووضع الإنتاج مغلق حتى تكتمل [قائمة الإطلاق](docs/launch-checklist.md).

## التشغيل

يلزم Node.js 22 وPostgreSQL 16 (أو Docker).

```bash
npm install
cp .env.example .env
docker compose up -d --wait
npm run db:setup
npm run dev
```

من دون Docker: أنشئ مستخدمًا وقاعدة باسم `iftar`، وعدّل `DATABASE_URL` في `.env`.

| الصفحة | الرابط |
|---|---|
| السيناريو الأول، سُفرة ١٥ من ٢٠ | http://localhost:3000/iftar/t/demo-a2-1 |
| صفحة المتبرع | http://localhost:3000/iftar |
| التمويل المشترك | http://localhost:3000/iftar?campaign=salam-shared |
| نسخة التضمين | http://localhost:3000/iftar/embed |
| لوحة الجمعية | http://localhost:3000/admin |

حسابات العرض: `manager` و`finance` و`field`، وكلمة المرور `sufra-demo-2027`. تُرفض هذه الحسابات في الإنتاج.

رابط مباشر لموقع ويوم وسُفرة: `/iftar?site=sinaiyah-a&day=2027-02-10&table=3`

### نسخة عرض في ملف واحد

```bash
npm run demo:static
```

ينتج `dist/sufra-salam-demo.html`، ويعمل دون خادم. منطقه في الذاكرة لعرض التجربة فقط، ولا يختبر الخادم أو قاعدة البيانات.

## الأوامر

| الأمر | الغرض |
|---|---|
| `npm run db:migrate` | تطبيق ترحيلات قاعدة البيانات |
| `npm run db:seed` | إعادة بناء بيانات العرض وحدها، وتُرفض في الإنتاج |
| `npm run reconcile` | تسوية الدفعات المعلقة وتحرير الحجوزات المنتهية |
| `ADMIN_PASSWORD=… npm run admin:create -- sara manager "سارة"` | إنشاء مستخدم فعلي |
| `npm run build` ثم `npm run start:demo` | تشغيل البناء النهائي في وضع العرض |

## الاختبارات

```bash
npm run typecheck
npm run test:unit
npm run test:integration
npm run build
npm run test:e2e
```

- اختبارات التكامل تحتاج قاعدة `iftar_test` (`createdb`)، **وتمسح محتواها**. يتغير رابطها بـ`TEST_DATABASE_URL`.
- اختبارات المتصفح تنشئ أربع قواعد باسم `iftar_e2e_0..3` وتعيد بناءها، فيلزم أن يملك المستخدم صلاحية `CREATEDB`. ثبّت المتصفح أول مرة بـ`npx playwright install chromium`.

## البنية

| المسار | المحتوى |
|---|---|
| `src/domain` | تخصيص الوجبات والتسعير والصياغة العربية، دوال خالصة |
| `src/server` | الحجز والدفع والتسوية والإدارة، مع PostgreSQL |
| `src/server/providers` | عقد `PaymentProvider` والمحاكي المحلي |
| `src/ui` | واجهة المتبرع. `Sufra.tsx` مستقل عن الدفع |
| `src/app` | صفحات Next.js وواجهات API |
| `db/migrations` | المخطط والقيود الفريدة |

**منع الازدواج:** فهرس فريد جزئي يمنع أي موضع من حمل أكثر من تخصيص فعّال، وتُقفل المواضع بترتيب ثابت داخل معاملة واحدة. لكل إشعار مفتاح فريد، ولا يتغير التحصيل إلا من `applyEvent`.

**الإنتاج:** `next start` دون `APP_ENV` يعمل كإنتاج مغلق.

## التوثيق

- [واجهات API مع أمثلة الطلب والأخطاء](docs/api.md)
- [ربط مزود الدفع](docs/payment-provider.md)
- [التضمين وزر الموقع الحالي](docs/embed.md)
- [قائمة الإطلاق](docs/launch-checklist.md)

## الخط

يستخدم الموقع خط ثمانية إن وُضعت ملفاته في `public/fonts/thmanyah`، وإلا Readex Pro المرفق (رخصة OFL). ملفات ثمانية غير مرفقة لأن رخصتها تمنع إعادة توزيعها.
