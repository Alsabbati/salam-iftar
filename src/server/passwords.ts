import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
export function hashPassword(p: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(p, salt, 32).toString('hex')}`;
}
export function checkPassword(p: string, stored: string): boolean {
  const [s, h] = stored.split(':');
  return timingSafeEqual(scryptSync(p, Buffer.from(s, 'hex'), 32), Buffer.from(h, 'hex'));
}
