export function generateKey(prefix: string): string {
  // 16 random bytes (128-bit entropy), formatted as PREFIX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX.
  // Existing 64-bit legacy keys remain compatible because lookups match exact strings.
  const seg = (): string => {
    const buf = new Uint8Array(4)
    crypto.getRandomValues(buf)
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  }

  return `${prefix.toUpperCase().slice(0, 8)}-${seg()}-${seg()}-${seg()}-${seg()}`
}
