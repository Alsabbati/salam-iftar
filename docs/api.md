# واجهات API

الأصل `/api/iftar`. الطلبات والردود JSON، والمبالغ بالهللات أعدادًا صحيحة. يُعاد حساب السعر والتوافر على الخادم دائمًا.

شكل الخطأ:

```json
{ "error": { "code": "seats_unavailable", "message": "سبقك متبرع آخر إلى بعض المواضع. لم يُخصم منك شيء." } }
```

## عامة

| الطلب | الغرض |
|---|---|
| `GET /campaign?campaign=salam` | الإعدادات والمواقع والأيام المعتمدة. في التمويل المشترك تعود المواقع والأيام فارغة |
| `GET /availability?siteDay=<id>` | سُفر الموقع في اليوم، وحالة كل موضع `available` أو `held` أو `funded` |
| `GET /tables/<code>` | المتبقي الآن على سُفرة، وتستخدمه المشاركة |
| `POST /quote` | تسعير دون حجز |
| `POST /holds` | حجز ذري مؤقت |
| `POST /events` | مؤشر مجهول: `page_open` أو `selection_start` أو `checkout_start` أو `share` |

### التسعير

```json
POST /quote
{ "seatIds": ["<uuid>", "<uuid>"], "expectedUnitPriceHalalas": 1500 }
```
```json
{ "mealCount": 2, "unitPriceHalalas": 1500, "totalHalalas": 3000, "currency": "SAR", "priceChanged": false, "unavailableSeatIds": [], "tables": [{ "tableNumber": 1, "tableCode": "demo-a2-1", "meals": 2, "completes": false }] }
```

### الحجز المؤقت

```json
POST /holds
{ "campaign": "salam", "seatIds": ["<uuid>"], "expectedUnitPriceHalalas": 1500, "idempotencyKey": "9f2c4e…", "utm": { "utm_source": "whatsapp" } }
```

للتمويل المشترك يُرسل `"meals": 5` بدل `seatIds`. الرد يحوي `token` و`followUrl` و`order.holdExpiresAt`. إعادة الطلب بالمفتاح نفسه تعيد الحجز نفسه.

| الحالة | `code` | المعنى |
|---|---|---|
| 409 | `seats_unavailable` | مع `unavailableSeatIds` و`alternative` (أقرب بديل وسعره) |
| 409 | `price_changed` | مع `unitPriceHalalas` الجديد، وتلزم موافقة جديدة |
| 409 | `closed` | أُغلق اليوم أو الموقع، مع `alternative` |
| 409 | `sold_out` | العدد يتجاوز هدف الحملة المشتركة |
| 409 | `idempotency_conflict` | المفتاح مستخدم مع اختيار مختلف |
| 422 | `invalid_selection`، `mixed_site_day` | اختيار غير صالح |
| 429 | `rate_limited` | محاولات كثيرة |
| 503 | `campaign_not_live` | الحملة مغلقة |

## خاصة بصاحب رابط المتابعة

`token` سر: لا يوضع في التحليلات أو السجلات.

| الطلب | الغرض |
|---|---|
| `GET /orders/<token>` | حالة الطلب والمواضع والتقارير الميدانية |
| `POST /orders/<token>/payments` | يبدأ الدفع ويعيد `checkoutUrl`، أو يعيد الجلسة المفتوحة نفسها |
| `POST /orders/<token>/cancel` | يلغي قبل فتح الدفع أو بعد فشله |

أخطاء بدء الدفع: `410 hold_expired`، `409 already_settled`، `409 order_cancelled`، `503 provider_not_configured`.

حالات الطلب: `held`، `pending_payment`، `paid`، `failed`، `cancelled`، `expired`، `review`، `refunded`.

## الخادم إلى الخادم

**`POST /payments/webhook/<provider>`** يتحقق المزود من التوقيع على النص الخام. الرد `{ "received": true, "outcome": "funded" }`، والنتائج الأخرى `duplicate` و`already_settled` و`review` و`failed` و`cancelled` و`ignored`. التوقيع الخاطئ يعيد `401 invalid_signature`.

**`POST /internal/reconcile`** بترويسة `Authorization: Bearer <INTERNAL_TASK_SECRET>`. تُستدعى كل دقيقة، وتسأل المزود عن الدفعات المعلقة وتحرر الحجوزات المنتهية.
