/** UUIDv7. http 주소(아이패드)에서는 crypto.randomUUID가 없어서 직접 만든다. */
export function uuidv7(now: number = Date.now()): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  for (let i = 0; i < 6; i++) bytes[i] = Math.floor(now / 2 ** (8 * (5 - i))) & 0xff
  bytes[6] = (bytes[6] & 0x0f) | 0x70
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** 맥이 꺼진 동안 이 기기에서만 만든 논문 번호. 올리면 서버 번호로 바뀐다. */
export function isLocalId(id: unknown): boolean {
  return typeof id === 'string' && id.startsWith('local-')
}
