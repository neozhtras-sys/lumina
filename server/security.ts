import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';

const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, params, (error, value) => error ? reject(error) : resolve(value)));
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return `scrypt-v1$32768$8$3$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [version, n, r, p, salt, expected] = stored.split('$');
  if (version !== 'scrypt-v1' || n !== '32768' || r !== '8' || p !== '3' || !/^[0-9a-f]{32}$/.test(salt ?? '') || !/^[0-9a-f]{128}$/.test(expected ?? '')) return false;
  const result = await derive(password, Buffer.from(salt, 'hex'));
  return timingSafeEqual(result, Buffer.from(expected, 'hex'));
}
export const token = () => randomBytes(32).toString('hex');
export const tokenHash = (value: string) => createHash('sha256').update(value).digest('hex');
export function constantEqual(a: string, b: string): boolean {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
