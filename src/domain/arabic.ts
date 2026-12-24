/** صياغة عربية صحيحة للأعداد والمبالغ، دون الاعتماد على لغة المتصفح. */
const DIGITS = '٠١٢٣٤٥٦٧٨٩';
export const ar = (v: number | string): string => String(v).replace(/\d/g, (d) => DIGITS[+d]);

/** يقبل الأرقام العربية والفارسية واللاتينية، ويرفض الكسور والسالب والصفر والنصوص. */
export function parseCount(input: string): number | null {
  const s = latinDigits(input).trim();
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}
export function latinDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}
/** ميزانية بالريال، قد تحوي هللات. تعيد هللات صحيحة. */
export function parseRiyals(input: string): number | null {
  const s = latinDigits(input).replace('٫', '.').trim();
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return null;
  const [r, h = ''] = s.split('.');
  const halalas = Number(r) * 100 + Number(h.padEnd(2, '0'));
  return halalas > 0 ? halalas : null;
}

function counted(n: number, f: { one: string; two: string; few: string; many: string; hundred: string }): string {
  if (n === 1) return f.one;
  if (n === 2) return f.two;
  const m = n % 100;
  if (m >= 3 && m <= 10) return `${ar(n)} ${f.few}`;
  if (m >= 11) return `${ar(n)} ${f.many}`;
  return `${ar(n)} ${f.hundred}`;
}
export const meals = (n: number) =>
  counted(n, { one: 'وجبة واحدة', two: 'وجبتان', few: 'وجبات', many: 'وجبة', hundred: 'وجبة' });
export const mealsObj = (n: number) => (n === 2 ? 'وجبتين' : meals(n));
export const tables = (n: number) =>
  counted(n, { one: 'سُفرة واحدة', two: 'سُفرتان', few: 'سُفر', many: 'سُفرة', hundred: 'سُفرة' });
export const tablesObj = (n: number) => (n === 2 ? 'سُفرتين' : tables(n));
export const fasting = (n: number) =>
  counted(n, { one: 'صائمًا واحدًا', two: 'صائمَين', few: 'صائمين', many: 'صائمًا', hundred: 'صائم' });

/** يُكتب الرقم دائمًا في الأسعار: «١٥ ريالًا»، «٣٠٠ ريال»، «٦ ريالات». */
export function sar(halalas: number): string {
  const r = Math.floor(halalas / 100);
  const h = halalas % 100;
  if (h) return `${ar(r)}٫${ar(String(h).padStart(2, '0'))} ريالًا`;
  const m = r % 100;
  const unit = m >= 3 && m <= 10 ? 'ريالات' : m >= 11 ? 'ريالًا' : 'ريال';
  return `${ar(r)} ${unit}`;
}
/** «بقيت ٣ وجبات»، «بقيت وجبتان»… */
export const remainingPhrase = (n: number) => `بقيت ${meals(n)}`;

export function formatDate(iso: string): string {
  return ar(
    new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
      weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    }).format(new Date(`${iso}T12:00:00Z`)),
  );
}
export function formatTime(iso: string): string {
  return ar(
    new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
      hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh',
    }).format(new Date(iso)),
  );
}
export function formatDateTime(iso: string): string {
  return ar(
    new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', {
      day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh',
    }).format(new Date(iso)),
  );
}
