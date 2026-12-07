export function webLink(value: unknown): URL | null {
  if (typeof value !== 'string' || !/^https?:\/\//i.test(value)) return null
  try {
    const url = new URL(value)
    return url.hostname ? url : null
  } catch {
    return null
  }
}

export function normalizeEditorLink(value: string, card: boolean): string | null {
  const address = value.trim()
  if (!address || /[\s\\]/.test(address)) return null
  if (!card && /^(?:mailto:|tel:|sms:|ftp:\/\/|\/(?!\/)|#|\?)/i.test(address)) return address
  if (address.startsWith('//')) return webLink(`https:${address}`)?.href ?? null

  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(address)
  const hasPort = /^(?:localhost|[\w.-]+\.[\w.-]+):\d+(?:[/?#]|$)/i.test(address)
  return webLink(hasScheme && !hasPort ? address : `https://${address}`)?.href ?? null
}
