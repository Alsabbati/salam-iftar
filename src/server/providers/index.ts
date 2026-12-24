import { isProd, providerName } from '../env';
import { AppError } from '../errors';
import { mockProvider } from './mock';
import type { PaymentProvider } from './types';

/** سجّل هنا مزود الجمعية بعد كتابته وفق docs/payment-provider.md */
const registry: Record<string, PaymentProvider> = { mock: mockProvider };

export function getProvider(name = providerName()): PaymentProvider {
  const p = registry[name];
  if (!p || (isProd() && name === 'mock')) throw new AppError('provider_not_configured', 'لم تُضبط بوابة الدفع بعد.', 503);
  return p;
}
