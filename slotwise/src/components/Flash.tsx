import { cookies } from 'next/headers'

export default async function Flash() {
  const v = (await cookies()).get('flash')?.value
  if (!v) return null
  const i = v.indexOf(':')
  return <p className={`flash ${v.slice(0, i) === 'ok' ? 'ok' : 'err'}`} role="status">{v.slice(i + 1)}</p>
}
