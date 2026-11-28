export function generateKey(prefix: string): string {
  const seg = (): string => {
    const buf = new Uint8Array(2)
    crypto.getRandomValues(buf)
    return Array.from(buf, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
      .slice(0, 4)
  }

  return `${prefix.toUpperCase().slice(0, 8)}-${seg()}-${seg()}-${seg()}-${seg()}`
}
