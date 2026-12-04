/** Read an untrusted request body with a hard byte ceiling before allocating it. */
export async function readBoundedText(request: Request, maxBytes: number): Promise<string | null> {
  const length = request.headers.get('content-length')
  if (length !== null) {
    if (!/^\d+$/.test(length) || Number(length) > maxBytes) return null
  }
  if (!request.body) return null

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  } finally {
    try { reader.releaseLock() } catch {}
  }

  if (total === 0) return null
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}
