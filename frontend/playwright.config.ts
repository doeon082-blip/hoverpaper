import { defineConfig, devices } from '@playwright/test'
import { devNull, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { API, API_PORT, WEB, WEB_PORT } from './e2e/env'

// 무엇: E2E 설정. 백엔드는 fake LLM과 임시 DB, 화면은 빌드한 결과를 띄운다.
// 왜: 네트워크·Ollama·내 데이터 없이 실제 빌드로 전체 흐름을 본다.
const data = join(tmpdir(), `hoverpaper-e2e-${process.pid}`)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: WEB, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `uv run uvicorn app.main:app --host 127.0.0.1 --port ${API_PORT}`,
      cwd: fileURLToPath(new URL('../backend', import.meta.url)),
      url: `${API}/health`,
      env: {
        HOVERPAPER_ENV_FILE: devNull,
        LLM_PROVIDER: 'fake',
        PDF_PARSER: 'pypdfium2',
        SQLITE_PATH: join(data, 'e2e.db'),
        UPLOAD_DIR: join(data, 'uploads'),
        CORS_ORIGINS: WEB,
      },
    },
    {
      // 테스트용 서버 주소가 박힌 빌드는 dist-e2e에 따로 둔다.
      command: `npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB,
      env: { VITE_API_BASE_URL: API },
      timeout: 120_000,
    },
  ],
})
