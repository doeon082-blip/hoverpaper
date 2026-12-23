/** 이 기기를 구분하는 id. 동기화 시각(논리 시계)에 들어간다. */

import { uuidv7 } from './id'

const KEY = 'hp.deviceId'

export function deviceId(): string {
  let id = localStorage.getItem(KEY)
  if (!id) {
    id = uuidv7()
    localStorage.setItem(KEY, id)
  }
  return id
}
