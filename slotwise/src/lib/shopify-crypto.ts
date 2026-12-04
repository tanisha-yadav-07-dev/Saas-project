import 'server-only'
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

function secret() {
  const value = process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY
  if (!value) throw new Error('SHOPIFY_TOKEN_ENCRYPTION_KEY is not configured')
  const key = Buffer.from(value, 'base64')
  if (key.length !== 32) throw new Error('SHOPIFY_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key')
  return key
}

export function encryptShopifyToken(value: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv)
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
  return ['v1', iv.toString('base64url'), cipher.getAuthTag().toString('base64url'), encrypted.toString('base64url')].join('.')
}

export function decryptShopifyToken(value: string) {
  const [version, iv, tag, ciphertext] = value.split('.')
  if (version !== 'v1' || !iv || !tag || !ciphertext) throw new Error('Invalid encrypted Shopify token')
  const decipher = createDecipheriv('aes-256-gcm', secret(), Buffer.from(iv, 'base64url'))
  decipher.setAuthTag(Buffer.from(tag, 'base64url'))
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64url')), decipher.final()]).toString('utf8')
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function shopifyHmac(message: string) {
  const key = process.env.SHOPIFY_API_SECRET
  if (!key) throw new Error('SHOPIFY_API_SECRET is not configured')
  return createHmac('sha256', key).update(message).digest('base64')
}

export function signShopifyState(payload: string) {
  const key = process.env.SHOPIFY_API_SECRET
  if (!key) throw new Error('SHOPIFY_API_SECRET is not configured')
  return createHmac('sha256', key).update(payload).digest('base64url')
}

/** Exact allowlist: a demo install must never accept an arbitrary merchant domain. */
export function isAllowedShopDomain(shop: string) {
  const allowed = (process.env.SHOPIFY_ALLOWED_SHOPS ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
  return allowed.length > 0 && allowed.includes(shop.toLowerCase())
}

export function allowedShopifyScopes() {
  const allowedScopes = new Set(['read_products', 'read_orders', 'read_inventory'])
  const scopes = (process.env.SHOPIFY_SCOPES ?? 'read_products')
    .split(',')
    .map((scope) => scope.trim())
    .filter(Boolean)
  if (!scopes.length || scopes.some((scope) => !allowedScopes.has(scope))) {
    throw new Error('Shopify scopes must be explicitly approved read-only scopes')
  }
  return scopes
}

export function hashShopifyNonce(nonce: string) {
  return createHash('sha256').update(nonce).digest('hex')
}
