/** 서버 주소가 암호화되지 않은 채 네트워크를 지나는지. */

const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']

export function isLoopbackUrl(url: string): boolean {
  try {
    return LOOPBACK.includes(new URL(url).hostname)
  } catch {
    return false
  }
}

/** '192.168.0.5:8000'처럼 앞부분 없이 적으면 http로(그대로 두면 지금 화면 주소 뒤에 붙는다). */
export function withScheme(input: string): string {
  const text = input.trim()
  return !text || /^https?:\/\//i.test(text) ? text : `http://${text}`
}

/** 이 컴퓨터 안(localhost)과 Tailscale(100.64~100.127, *.ts.net)은 밖에서 엿볼 수 없다. */
export function isPlainRemote(server: string): boolean {
  let url: URL
  try {
    url = new URL(server)
  } catch {
    return false
  }
  if (url.protocol !== 'http:') return false
  const host = url.hostname
  if (LOOPBACK.includes(host) || host.endsWith('.ts.net')) return false
  const tailscale = /^100\.(\d+)\.\d+\.\d+$/.exec(host)
  return !(tailscale && Number(tailscale[1]) >= 64 && Number(tailscale[1]) <= 127)
}
