# الربط بالموقع الحالي

## زر جاهز

```html
<a href="https://donate.example.org/iftar?utm_source=website&utm_medium=button"
   style="display:inline-block;padding:14px 26px;border-radius:10px;background:#17503c;color:#fff;font-weight:700;text-decoration:none">
  فطّر صائمًا
</a>
```

## التضمين

1. أضف نطاق الموقع إلى `EMBED_ALLOWED_ORIGINS`، مثل `https://www.example.org`. بدون ذلك يمنع المتصفح عرض الإطار.
2. ضع الوسم في الصفحة:

```html
<div data-salam-iftar="https://donate.example.org"></div>
<script src="https://donate.example.org/embed.js" async></script>
```

لا يقبل السكربت رسالة الارتفاع إلا من أصل النظام ومن الإطار نفسه، ولا يرسلها الإطار إلا لنطاق مسجل. يُفتح الدفع في الصفحة العليا، ومعه رابط بديل إن منعه المتصفح. تُمرر معلمات UTM الأربع وحدها، ويسقط منها ما يشبه بريدًا أو رقم جوال.
