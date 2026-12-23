import { defineConfig, devices } from '@playwright/test'

// 무엇: E2E 설정. 왜: 시나리오는 M7에서 채우고, 지금은 실행기만 준비한다.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
