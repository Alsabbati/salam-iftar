import type { ApiErrorBody } from '@/domain/types';
export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400, public extra: Partial<ApiErrorBody['error']> = {}) {
    super(message);
  }
}
