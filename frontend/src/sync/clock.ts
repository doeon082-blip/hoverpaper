/** 하이브리드 논리 시계. backend/app/sync/clock.py와 같은 규칙. */

const TIMESTAMP = /^(\d{13})-(\d{4})-([A-Za-z0-9_.-]{1,80})$/
const MAX_COUNTER = 9999

export class Clock {
  private ms = 0
  private counter = 0
  readonly deviceId: string
  private readonly physical: () => number

  constructor(deviceId: string, physical: () => number = Date.now) {
    this.deviceId = deviceId.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 80) || 'unknown'
    this.physical = physical
  }

  private set(ms: number, counter: number): void {
    if (counter > MAX_COUNTER) {
      this.ms = ms + 1
      this.counter = 0
    } else {
      this.ms = ms
      this.counter = counter
    }
  }

  /** 이번 수정에 붙일 시각. 부를 때마다 커진다. */
  now(): string {
    const current = this.physical()
    if (current > this.ms) this.set(current, 0)
    else this.set(this.ms, this.counter + 1)
    const ms = String(this.ms).padStart(13, '0')
    return `${ms}-${String(this.counter).padStart(4, '0')}-${this.deviceId}`
  }

  /** 받은 시각보다 내 시계를 뒤로 보내지 않는다. */
  receive(remote: string): void {
    const match = TIMESTAMP.exec(remote)
    if (!match) return
    const ms = Number(match[1])
    const counter = Number(match[2])
    if (ms > this.ms || (ms === this.ms && counter > this.counter)) {
      this.ms = ms
      this.counter = counter
    }
  }
}
