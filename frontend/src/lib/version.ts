/** '0.10.0'이 '0.9.9'보다 새 버전인지. 글자 순서가 아니라 숫자로 본다. */
export function isNewer(candidate: string, current: string): boolean {
  const a = candidate.split('.').map(Number)
  const b = current.split('.').map(Number)
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] || 0) - (b[i] || 0)
    if (difference !== 0) return difference > 0
  }
  return false
}
