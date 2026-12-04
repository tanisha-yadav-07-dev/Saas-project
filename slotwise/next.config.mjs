import path from 'node:path'

const security = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

export default {
  webpack(config) {
    config.resolve.alias['@'] = path.resolve(process.cwd(), 'src')
    return config
  },
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: '6mb' } }, // 5 MB resume + multipart overhead
  async headers() { return [{ source: '/(.*)', headers: security }]; },
};
