/** 6자리 코드로 이 기기를 맥에 연결한다. 직접 입력과 QR 주소(#pair=코드)가 같은 길을 쓴다. */

import { api } from './api'
import { deviceName } from './platform'
import { updateSettings } from './settings'

export async function joinWithCode(code: string): Promise<void> {
  const paired = await api.pair(code, deviceName())
  updateSettings({ token: paired.token })
}

/** QR로 연 주소의 코드. 코드는 한 번만 쓸 수 있으니 주소에서 바로 지운다. */
export function takeCodeFromLink(): string | null {
  const code = /^#pair=(\d{6})$/.exec(location.hash)?.[1] ?? null
  if (code) history.replaceState(history.state, '', location.pathname + location.search)
  return code
}
