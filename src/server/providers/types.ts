/** عقد الربط مع أي بوابة دفع. التفاصيل في docs/payment-provider.md */
export type ProviderStatus = 'pending' | 'captured' | 'failed' | 'cancelled';
export interface CreateSessionInput {
  /** مفتاح عدم التكرار: الطلب نفسه والمحاولة نفسها يعيدان الجلسة نفسها */
  idempotencyKey: string;
  orderRef: string; amountHalalas: number; currency: string; description: string; returnUrl: string;
}
export interface VerifiedEvent {
  eventId: string; providerRef: string; status: ProviderStatus; amountHalalas: number; currency: string;
}
export interface PaymentProvider {
  readonly name: string;
  createSession(input: CreateSessionInput): Promise<{ providerRef: string; checkoutUrl: string }>;
  /** يتحقق من توقيع الإشعار على النص الخام، ويرمي خطأ عند أي خلل. */
  verifyWebhook(rawBody: string, headers: Headers): Promise<VerifiedEvent>;
  /** استعلام من خادم إلى خادم، تستخدمه مهمة التسوية. */
  getPayment(providerRef: string): Promise<Omit<VerifiedEvent, 'eventId'>>;
}
