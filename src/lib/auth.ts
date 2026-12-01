import 'server-only';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { env } from './env';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const COOKIE = 'session';
const MAX_AGE = 7 * 24 * 3600;

const key = () => {
  const secret = env('SESSION_SECRET');
  if (secret.length < 32) throw new Error('SESSION_SECRET must be at least 32 characters');
  return new TextEncoder().encode(secret);
};

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString('hex')}:${hash.toString('hex')}`;
}

let dummyHash: Promise<string> | undefined;

/** Always does one scrypt run, even for unknown users, to keep login timing uniform. */
export async function verifyPassword(password: string, stored?: string): Promise<boolean> {
  const [saltHex, hashHex] = (stored ?? (await (dummyHash ??= hashPassword('dummy')))).split(':');
  const expected = Buffer.from(hashHex, 'hex');
  const actual = await scryptAsync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected) && stored !== undefined;
}

export async function createSession(userId: string, domain?: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
    ...(domain ? { domain } : {}),
  });
}

export async function destroySession() {
  const jar = await cookies();
  jar.delete(COOKIE);
  if (process.env.NODE_ENV === 'production') {
    const root = env('ROOT_DOMAIN').split(':')[0];
    jar.set(COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', domain: `.${root}`, maxAge: 0 });
  }
}

export async function readSession(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ['HS256'] });
    return payload.sub ?? null;
  } catch {
    return null;
  }
}
